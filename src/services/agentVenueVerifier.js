// =============================================================================
// VENUE VERIFICATION & FRESHNESS MONITORING AGENT (M9)
// Audits canonical places for 6 concrete real-world integrity signals:
//   1. Verification freshness (PLACE_STALE_MS = 90 days; warns at > 75 days)
//   2. Placeholder / invalid coordinates (10.9574, 106.8426 or outside VN)
//   3. Missing or invalid 7-day opening hours (M4)
//   4. Invalid VN phone number format
//   5. Multi-signal duplicate places (GPS < 50m + phone + name similarity)
//   6. Unresolved community place_reports (closed / wrong_price / wrong_location)
// Optionally stages concrete `place_update` proposals into M9/ai_proposal (HITL).
// =============================================================================

import crypto from 'node:crypto';
import { PolicyError, roleHasPermission } from './adminPolicy.js';
import { PLACE_STALE_MS } from './placeHours.js';
import { computeStringSimilarity, haversineDistanceMeters, removeVietnameseTones } from './textUtils.js';
import { computeDeterministicRubric, recordAgentRun } from './agentIngestion.js';
import { moduleStore } from '../modules/moduleStore.js';

const MODULE_ID = 'M9';
const PROPOSAL_KIND = 'ai_proposal';
const WARN_BEFORE_STALE_MS = 75 * 86400000;
const VN_PHONE_RE = /^(\+?84|0)(3|5|7|8|9|2\d)\d{7,8}$/;
const fold = (s) => removeVietnameseTones(String(s || '')).toLowerCase().trim();

function isPlaceholderCoords(lat, lng) {
  const a = Number(lat), b = Number(lng);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return true;
  if (Math.abs(a - 10.9574) < 0.00015 && Math.abs(b - 106.8426) < 0.00015) return true;
  // Rough Vietnam bounding box
  if (a < 8.1 || a > 23.5 || b < 102.0 || b > 109.6) return true;
  return false;
}

function hasValidWeeklyHours(openingHours) {
  const w = openingHours?.weekly;
  if (!w || typeof w !== 'object') return false;
  return Object.keys(w).some(k => Array.isArray(w[k]) && w[k].length > 0);
}

export async function runVenueVerificationAudit(repo, actor, body = {}) {
  if (!roleHasPermission(actor?.role, 'places')) {
    throw new PolicyError(403, 'Cần quyền "places" để chạy Agent xác thực & kiểm tra sức khỏe quán');
  }
  const startedAt = Date.now();
  const now = Date.now();
  const targetPlaceId = body.place_id ? String(body.place_id).trim() : null;
  const createProposals = body.create_update_proposals === true;

  const [allPlaces, allReports] = await Promise.all([
    repo.listPlaces(),
    typeof repo.listPlaceReports === 'function' ? repo.listPlaceReports({}).catch(() => []) : Promise.resolve([])
  ]);

  const places = targetPlaceId ? allPlaces.filter(p => p.id === targetPlaceId) : allPlaces;
  if (targetPlaceId && !places.length) throw new PolicyError(404, 'Không tìm thấy quán cần kiểm chứng');

  // Index pending/open reports by place_id
  const reportsByPlace = new Map();
  for (const r of allReports || []) {
    if (!['pending_review', 'auto_paused'].includes(r.status)) continue;
    const arr = reportsByPlace.get(r.place_id) || [];
    arr.push(r);
    reportsByPlace.set(r.place_id, arr);
  }

  // Pairwise multi-signal duplicate detection across allPlaces
  const duplicatePairs = [];
  const dupByPlace = new Map();
  for (let i = 0; i < allPlaces.length; i++) {
    for (let j = i + 1; j < allPlaces.length; j++) {
      const a = allPlaces[i], b = allPlaces[j];
      const nameSim = computeStringSimilarity(fold(a.name), fold(b.name));
      const pA = String(a.phone || '').replace(/[^\d]/g, '');
      const pB = String(b.phone || '').replace(/[^\d]/g, '');
      const samePhone = Boolean(pA.length >= 9 && pB.length >= 9 && pA.slice(-9) === pB.slice(-9));
      let distM = null;
      if (!isPlaceholderCoords(a.lat, a.lng) && !isPlaceholderCoords(b.lat, b.lng)) {
        distM = Math.round(haversineDistanceMeters(Number(a.lat), Number(a.lng), Number(b.lat), Number(b.lng)));
      }
      const closeNameDup = distM !== null && distM <= 50 && nameSim >= 0.72;
      if (samePhone || closeNameDup || nameSim >= 0.9) {
        const pair = {
          place_a: { id: a.id, name: a.name },
          place_b: { id: b.id, name: b.name },
          distance_m: distM,
          name_similarity: Number(nameSim.toFixed(2)),
          signals: [samePhone && 'trùng SĐT', closeNameDup && `cách ${distM}m`, nameSim >= 0.9 && 'tên gần giống hệt'].filter(Boolean)
        };
        duplicatePairs.push(pair);
        dupByPlace.set(a.id, [...(dupByPlace.get(a.id) || []), pair]);
        dupByPlace.set(b.id, [...(dupByPlace.get(b.id) || []), pair]);
      }
    }
  }

  const audited = [];
  const ms = moduleStore(repo);
  const existingPendingUpdates = createProposals
    ? (await ms.list(MODULE_ID, PROPOSAL_KIND)).filter(p => p.status === 'pending_review' && p.entity_type === 'place_update')
    : [];
  const stagedProposals = [];

  for (const p of places) {
    const issues = [];
    let score = 100;

    // 1. Freshness check (90-day verification SLA)
    const verifiedTs = Date.parse(p.verified_at || p.cms?.verified_at || '');
    const ageDays = Number.isFinite(verifiedTs) ? Math.floor((now - verifiedTs) / 86400000) : null;
    if (!p.is_verified || !Number.isFinite(verifiedTs)) {
      issues.push({ code: 'unverified', severity: 'high', message: 'Quán chưa được xác minh hoặc thiếu mốc verified_at' });
      score -= 30;
    } else if (now - verifiedTs > PLACE_STALE_MS) {
      issues.push({ code: 'stale_verification', severity: 'high', message: `Quá hạn tái xác thực 90 ngày (đã ${ageDays} ngày kể từ lần kiểm tra cuối)` });
      score -= 25;
    } else if (now - verifiedTs > WARN_BEFORE_STALE_MS) {
      issues.push({ code: 'expiring_soon', severity: 'medium', message: `Sắp quá hạn xác thực (${ageDays}/90 ngày)` });
      score -= 10;
    }

    // 2. Coordinates check
    if (isPlaceholderCoords(p.lat, p.lng)) {
      issues.push({ code: 'invalid_or_default_coords', severity: 'high', message: `Tọa độ nghi mặc định hoặc ngoài Việt Nam (${p.lat}, ${p.lng})` });
      score -= 25;
    }

    // 3. Opening hours check
    if (!hasValidWeeklyHours(p.opening_hours)) {
      issues.push({ code: 'missing_hours', severity: 'medium', message: 'Thiếu lịch giờ mở cửa 7 ngày chuẩn M4' });
      score -= 15;
    }

    // 4. Phone validation
    if (p.phone) {
      const cleanedPhone = String(p.phone).replace(/[\s.-]/g, '');
      if (!VN_PHONE_RE.test(cleanedPhone)) {
        issues.push({ code: 'invalid_phone', severity: 'low', message: `Số điện thoại "${p.phone}" không đúng định dạng VN` });
        score -= 8;
      }
    }

    // 5. Menu completeness
    if (!Array.isArray(p.menu) || p.menu.length === 0) {
      issues.push({ code: 'empty_menu', severity: 'high', message: 'Quán chưa gắn món nào từ danh mục thật' });
      score -= 20;
    }

    // 6. Duplicates & unresolved community reports
    const dups = dupByPlace.get(p.id) || [];
    if (dups.length) {
      issues.push({ code: 'duplicate_candidate', severity: 'medium', message: `Nghi trùng với ${dups.length} quán khác (${dups[0].signals.join(', ')})` });
      score -= 15;
    }

    const openReports = reportsByPlace.get(p.id) || [];
    const closedReports = openReports.filter(r => r.reason === 'closed');
    if (openReports.length) {
      issues.push({
        code: 'unresolved_reports',
        severity: closedReports.length >= 2 ? 'high' : 'medium',
        message: `Có ${openReports.length} báo cáo cộng đồng chưa xử lý (${openReports.map(r => r.reason).join(', ')})`
      });
      score -= closedReports.length >= 2 ? 25 : 12;
    }

    const healthScore = Math.max(0, Math.min(100, score));
    const status = healthScore >= 85 && !issues.some(i => i.severity === 'high') ? 'healthy' : healthScore >= 60 ? 'warning' : 'critical';

    audited.push({
      place_id: p.id,
      name: p.name,
      address: p.address,
      is_verified: !!p.is_verified,
      is_paused: !!p.is_paused,
      verified_age_days: ageDays,
      health_score: healthScore,
      status,
      issues,
      open_reports_count: openReports.length
    });

    // Optionally stage a `place_update` HITL proposal for critical/warning venues
    if (createProposals && status !== 'healthy' && !existingPendingUpdates.some(x => x.target_place_id === p.id)) {
      const recommendPause = closedReports.length >= 2;
      const payload = {
        name: p.name,
        address: p.address,
        phone: p.phone,
        lat: p.lat,
        lng: p.lng,
        opening_hours: p.opening_hours,
        menu: p.menu || [],
        is_paused: recommendPause ? true : !!p.is_paused,
        reverify_recommended: true,
        audit_notes: issues.map(i => `[${i.severity}] ${i.message}`)
      };
      const citations = [{
        title: `Venue Verification Agent Audit (${p.id})`,
        url: '',
        snippet: issues.map(i => i.message).join(' | '),
        type: 'venue_verifier_agent',
        fetched_at: new Date().toISOString()
      }];
      const rubric = computeDeterministicRubric('place_update', payload, { citations });
      const prop = await ms.insert({
        module: MODULE_ID,
        kind: PROPOSAL_KIND,
        id: `AIP-VER-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        ownerId: actor.id,
        isDemo: false,
        data: {
          entity_type: 'place_update',
          target_place_id: p.id,
          status: 'pending_review',
          source: 'venue_verifier_agent',
          source_agent: 'Venue Verification Agent',
          generator_mode: 'verification_audit',
          prompt: `Cần xác thực lại "${p.name}": ${issues.map(i => i.message).join(' · ')}`,
          before_snapshot: {
            name: p.name,
            address: p.address,
            phone: p.phone || null,
            lat: p.lat,
            lng: p.lng,
            is_paused: !!p.is_paused,
            verified_at: p.verified_at || null,
            menu_count: (p.menu || []).length
          },
          payload,
          source_citations: citations,
          confidence_score: rubric.confidence_score,
          confidence_tier: rubric.confidence_tier,
          verification_checks: rubric.verification_checks,
          created_by: actor.id
        }
      });
      stagedProposals.push(prop);
    }
  }

  audited.sort((a, b) => a.health_score - b.health_score);

  const summary = {
    total_audited: audited.length,
    healthy: audited.filter(x => x.status === 'healthy').length,
    warning: audited.filter(x => x.status === 'warning').length,
    critical: audited.filter(x => x.status === 'critical').length,
    stale_count: audited.filter(x => x.issues.some(i => i.code === 'stale_verification' || i.code === 'unverified')).length,
    placeholder_coords_count: audited.filter(x => x.issues.some(i => i.code === 'invalid_or_default_coords')).length,
    duplicate_pairs_count: duplicatePairs.length,
    staged_update_proposals: stagedProposals.length
  };

  await recordAgentRun(repo, actor, {
    agent_type: 'venue_verification_audit',
    entity_type: 'place_update',
    input_summary: targetPlaceId ? `Kiểm chứng quán ${targetPlaceId}` : `Kiểm chứng toàn bộ ${audited.length} quán`,
    fetched: audited.length,
    staged: stagedProposals.length,
    duplicates: duplicatePairs.length,
    critical_count: summary.critical,
    duration_ms: Date.now() - startedAt
  });

  return { summary, duplicate_pairs: duplicatePairs, places: audited, staged_proposals: stagedProposals };
}
