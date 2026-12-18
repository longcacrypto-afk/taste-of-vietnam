import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';
import { reportInput } from '../src/services/reportPolicy.js';
import {
  assertSafeExternalUrl,
  parseVietnameseHours,
  parseGoogleMapsUrl,
  computeDeterministicRubric,
  ingestFromUrl,
  discoverVenuesFromGeo
} from '../src/services/agentIngestion.js';
import { runVenueVerificationAudit } from '../src/services/agentVenueVerifier.js';
import { getRepository } from '../src/db/repository.js';
import { login, loginAdmin } from './helpers/auth.js';

const q = (s = '') => new URLSearchParams(s);

// 1×1 valid PNG buffer (base64)
const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('Phase 1 P0: email+password verified user can submit place report via reportInput', () => {
  const emailUser = { id: 'u-email-1', guest: false, identity_verified: true, email: 'Long@Example.com', role: 'consumer' };
  const out = reportInput(emailUser, { reason: 'wrong_price', evidence: 'Giá mới 50k' });
  assert.equal(out.reason, 'wrong_price');
  assert.equal(out.reporterKey.length, 64);
  // Same email case-insensitively yields identical stable key
  const out2 = reportInput({ ...emailUser, id: 'u-email-2', email: 'long@example.com' }, { reason: 'wrong_price' });
  assert.equal(out.reporterKey, out2.reporterKey);
});

test('Phase 1 P0: place review syncs places.rating & review_count and honors sandbox_checkin flag', async () => {
  const store = createInitialStore();
  const user = await login(store, '0900000111');
  const place = store.places[0];

  // Sandbox checkin must NOT get verified GPS badge
  const sandboxRes = await handleApiRequest(store, 'POST', `/api/v1/places/${place.id}/reviews`, q(), {
    lat: place.lat,
    lng: place.lng,
    rating: 4,
    text: 'Thử chế độ mô phỏng kiểm thử giao diện',
    sandbox_checkin: true
  }, user.headers);
  assert.equal(sandboxRes.status, 200);
  assert.equal(sandboxRes.data.verified, false);
  assert.equal(sandboxRes.data.sandbox_checkin, true);
  assert.match(sandboxRes.data.badge, /Sandbox/i);

  // Synced into store.places
  const updatedPlace = store.places.find(p => p.id === place.id);
  assert.ok(updatedPlace.review_count >= 1);
  assert.ok(updatedPlace.rating > 0);
});

test('Phase 2 Community: Cooksnap upload, helpful upvote, dish edit suggestion, UGC flag, contributor rank & M8 notifications', async () => {
  const store = createInitialStore();
  const userA = await login(store, '0900000121');
  const userB = await login(store, '0900000122');
  const admin = await loginAdmin(store);
  const dish = store.dishes[0];

  // 1. Upload Cooksnap media + attach to dish rating
  const media = await handleApiRequest(store, 'POST', '/api/v1/community/media', q(), {
    data_url: TINY_PNG_DATA_URL,
    filename: 'pho-cooksnap.png'
  }, userA.headers);
  assert.equal(media.status, 201);
  assert.match(media.data.url, /^\/api\/v1\/media\/MED-/);

  const rated = await handleApiRequest(store, 'POST', `/api/v1/dishes/${dish.id}/ratings`, q(), {
    rating: 5,
    tags: ['Chuẩn vị', 'Dễ nấu'],
    comment: 'Nấu theo công thức rất thơm nước dùng!',
    photo_url: media.data.url
  }, userA.headers);
  assert.equal(rated.status, 200);
  assert.equal(rated.data.cooksnaps_count, 1);
  assert.equal(rated.data.cooksnaps[0].photo_url, media.data.url);

  // 2. User B marks rating helpful
  const help = await handleApiRequest(store, 'POST', `/api/v1/dishes/${dish.id}/ratings/${rated.data.rating.id}/helpful`, q(), {}, userB.headers);
  assert.equal(help.status, 200);
  assert.equal(help.data.helpful_count, 1);
  assert.equal(help.data.helpful_by_me, true);

  // 3. Dish edit / allergen suggestion -> Admin approves -> M8 notification delivered to User A
  const editSug = await handleApiRequest(store, 'POST', `/api/v1/dishes/${dish.id}/suggest-edit`, q(), {
    note: 'Nước chấm ăn kèm thường có đậu phộng rang',
    extra_allergens: ['peanut']
  }, userA.headers);
  assert.equal(editSug.status, 201);
  assert.equal(editSug.data.status, 'pending_review');

  const approveEdit = await handleApiRequest(store, 'POST', `/api/v1/admin/ai-proposals/${editSug.data.id}/approve`, q(), {
    publish_now: true,
    reason: 'Xác nhận bổ sung cảnh báo đậu phộng'
  }, admin.headers);
  assert.equal(approveEdit.status, 200);
  assert.ok(approveEdit.data.created.allergen_tags.includes('peanut'));

  // 4. Community recipe comment + delete + UGC flag
  const rec = await handleApiRequest(store, 'POST', '/api/v1/community/recipes', q(), {
    title: 'Trứng hấp nấm hương thanh đạm',
    prep_time_minutes: 15,
    ingredients: ['Trứng gà 2 quả', 'Nấm hương 50g'],
    extra_allergens: ['soy']
  }, userA.headers);
  assert.equal(rec.status, 201);
  assert.ok(rec.data.allergen_tags.includes('egg'));
  assert.ok(rec.data.allergen_tags.includes('soy'));

  const cmt = await handleApiRequest(store, 'POST', `/api/v1/community/recipes/${rec.data.id}/comments`, q(), {
    text: 'Món này dễ làm cho bé quá!'
  }, userB.headers);
  assert.equal(cmt.status, 201);

  const flag = await handleApiRequest(store, 'POST', '/api/v1/community/flag', q(), {
    target_type: 'comment',
    target_id: cmt.data.id,
    reason: 'Kiểm thử báo cáo vi phạm'
  }, userA.headers);
  assert.equal(flag.status, 201);
  assert.equal(flag.data.flagged, true);

  const delCmt = await handleApiRequest(store, 'DELETE', `/api/v1/community/recipes/${rec.data.id}/comments/${cmt.data.id}`, q(), {}, userA.headers);
  assert.equal(delCmt.status, 200);
  assert.equal(delCmt.data.deleted, true);

  // 5. Promote community recipe to catalog queue
  const promo = await handleApiRequest(store, 'POST', `/api/v1/admin/community/recipes/${rec.data.id}/promote`, q(), {}, admin.headers);
  assert.equal(promo.status, 200);
  assert.equal(promo.data.proposal.source, 'community_promoted');

  // 6. Gamification contributor rank & unified contributions hub
  const gami = await handleApiRequest(store, 'GET', '/api/v1/me/gamification', q(), {}, userA.headers);
  assert.equal(gami.status, 200);
  assert.ok(gami.data.contributor_points >= 60);
  assert.ok(gami.data.contributor_rank?.title);
  assert.equal(gami.data.contributor_stats.cooksnaps_count, 1);

  const contrib = await handleApiRequest(store, 'GET', '/api/v1/me/contributions', q(), {}, userA.headers);
  assert.equal(contrib.status, 200);
  assert.equal(contrib.data.counts.cooksnaps, 1);
  assert.equal(contrib.data.counts.dish_suggestions, 1);
  assert.equal(contrib.data.counts.recipes, 1);
});

test('Phase 3 & 4 AI Data Agent: SSRF guard, VN hours parser, Maps URL parser, URL JSON-LD ingest, OSM discovery & Venue Verification Audit', async () => {
  // 1. SSRF Guard blocks private/localhost URLs
  assert.throws(() => assertSafeExternalUrl('http://127.0.0.1:8080/secret'), /SSRF/);
  assert.throws(() => assertSafeExternalUrl('http://192.168.1.1/admin'), /SSRF/);
  assert.ok(assertSafeExternalUrl('https://example.com/recipe'));

  // 2. Vietnamese hours parser -> M4 7-day weekly
  const hrs = parseVietnameseHours('6h30 - 21h, nghỉ T2');
  assert.ok(hrs && hrs.weekly);
  assert.deepEqual(hrs.weekly['1'], []);
  assert.deepEqual(hrs.weekly['0'], [['06:30', '21:00']]);

  // 3. Google Maps URL parser
  const gm = parseGoogleMapsUrl('https://www.google.com/maps/place/Ph%E1%BB%9F+B%C3%B2+H%C3%A0+N%E1%BB%99i/@10.9521,106.8234,17z');
  assert.equal(gm.lat, 10.9521);
  assert.equal(gm.lng, 106.8234);
  assert.match(gm.name, /Phở Bò Hà Nội/);

  // 4. Deterministic confidence rubric
  const rubric = computeDeterministicRubric('place', {
    name: 'Quán Cơm Tấm Thật',
    address: '12 Võ Thị Sáu, Biên Hòa',
    lat: 10.9512,
    lng: 106.8312,
    phone: '0909123456',
    opening_hours: hrs,
    menu: [{ dish_id: 'DISH-101', name: 'Cơm tấm', price: 40000 }]
  }, { citations: [{ title: 'OSM', url: 'https://www.openstreetmap.org/node/1' }] });
  assert.equal(rubric.confidence_score, 100);
  assert.equal(rubric.confidence_tier, 'high');

  // 5. URL Reader (mocked fetch returning schema.org/Recipe JSON-LD)
  const store = createInitialStore();
  const repo = getRepository(store);
  const admin = await loginAdmin(store);
  const mockRecipeHtml = `<html><head><title>Cách nấu Bún Riêu Cua Đồng</title><script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Recipe',
    name: 'Bún Riêu Cua Đồng Chuẩn Vị',
    description: 'Món bún riêu cua đồng đậm đà thơm mùi mắm tôm.',
    prepTime: 'PT15M',
    cookTime: 'PT35M',
    recipeIngredient: ['Cua đồng 500 g', 'Cà chua 300 g', 'Đậu hũ chiên 200 g', 'Mắm tôm 1 muỗng'],
    recipeInstructions: ['Giã nhuyễn cua đồng và lọc lấy nước cốt.', 'Đun sôi nhẹ cho gạch cua nổi lên rồi thêm cà chua.']
  })}</script></head><body>Bún riêu cua đồng 500g cà chua 300g đậu hũ mắm tôm</body></html>`;

  const urlOut = await ingestFromUrl(repo, admin.user, {
    url: 'https://cook-example.vn/bun-rieu-cua',
    entity_type: 'dish',
    _fetch: async () => ({ ok: true, status: 200, text: async () => mockRecipeHtml })
  });
  assert.equal(urlOut.extractor, 'schema_org_recipe');
  assert.equal(urlOut.proposal.status, 'pending_review');
  assert.ok(urlOut.proposal.payload.allergen_tags.includes('shellfish'));
  assert.ok(urlOut.proposal.payload.allergen_tags.includes('shrimp_paste'));
  assert.ok(urlOut.rubric.confidence_score >= 70);
  assert.equal(urlOut.citations[0].url, 'https://cook-example.vn/bun-rieu-cua');

  // 6. OSM Overpass Geo Discovery (mocked Overpass response)
  const osmOut = await discoverVenuesFromGeo(repo, admin.user, {
    city: 'Biên Hòa',
    query: 'phở',
    limit: 5,
    _fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        elements: [
          {
            type: 'node',
            id: 99887766,
            lat: 10.9589,
            lon: 106.8491,
            tags: {
              amenity: 'restaurant',
              name: 'Phở Gia Truyền Hà Thành',
              'addr:street': 'Nguyễn Ái Quốc',
              'addr:housenumber': '220',
              phone: '0909888777',
              opening_hours: '06:00-21:00'
            }
          }
        ]
      })
    })
  });
  assert.equal(osmOut.source, 'osm_overpass');
  assert.equal(osmOut.staged, 1);
  assert.equal(osmOut.items[0].payload.lat, 10.9589);
  assert.match(osmOut.items[0].source_citations[0].url, /openstreetmap\.org\/node\/99887766/);

  // 7. Venue Verification Audit detects stale venue + creates place_update proposal -> Admin approves it
  const targetPlace = store.places[0];
  targetPlace.verified_at = new Date(Date.now() - 120 * 86400000).toISOString(); // 120 days old (stale!)
  const audit = await runVenueVerificationAudit(repo, admin.user, {
    place_id: targetPlace.id,
    create_update_proposals: true
  });
  assert.equal(audit.summary.stale_count, 1);
  assert.equal(audit.staged_proposals.length, 1);
  const updProp = audit.staged_proposals[0];
  assert.equal(updProp.entity_type, 'place_update');

  const approvedUpd = await handleApiRequest(store, 'POST', `/api/v1/admin/ai-proposals/${updProp.id}/approve`, q(), {
    publish_now: true,
    reason: 'Đã gọi xác minh quán vẫn hoạt động bình thường'
  }, admin.headers);
  assert.equal(approvedUpd.status, 200);
  assert.equal(approvedUpd.data.published, true);

  // 8. Agent runs log recorded
  const runsRes = await handleApiRequest(store, 'GET', '/api/v1/admin/agent/runs', q(), {}, admin.headers);
  assert.equal(runsRes.status, 200);
  assert.ok(runsRes.data.total >= 3);
});

test('Desktop Floating Măm AI Feedback: POST /api/v1/community/feedback stores SYS/ticket for Admin', async () => {
  const store = createInitialStore();
  const user = await login(store, '0900000188');
  const admin = await loginAdmin(store);

  const fb = await handleApiRequest(store, 'POST', '/api/v1/community/feedback', q(), {
    category: 'idea',
    rating: 5,
    page_route: '/explore',
    message: 'Nút Măm AI động trên desktop rất tiện, thêm gợi ý quán mở khuya nhé!'
  }, user.headers);
  assert.equal(fb.status, 201);
  assert.equal(fb.data.saved, true);
  assert.match(fb.data.id, /^TKT-FB-/);

  const tickets = await handleApiRequest(store, 'GET', '/api/v1/admin/tickets', q(), {}, admin.headers);
  assert.equal(tickets.status, 200);
  assert.ok((tickets.data.items || []).some(t => t.id === fb.data.id && t.category === 'user_feedback'));
});
