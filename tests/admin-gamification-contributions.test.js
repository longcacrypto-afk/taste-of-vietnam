import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';

function req(store, method, path, body = {}, token = null) {
  const url = new URL('http://localhost' + path);
  const headers = token ? { authorization: 'Bearer ' + token } : {};
  return handleApiRequest(store, method, url.pathname, url.searchParams, body, headers);
}

async function loginPhone(store, phone) {
  const prev = process.env.OTP_SANDBOX;
  process.env.OTP_SANDBOX = 'true';
  try {
    const r = await req(store, 'POST', '/api/v1/auth/otp/request', { phone });
    assert.equal(r.status, 200);
    const v = await req(store, 'POST', '/api/v1/auth/otp/verify', { phone, code: r.data.dev_code });
    assert.equal(v.status, 200);
    return { token: v.data.access_token, user: v.data.user };
  } finally {
    if (prev === undefined) delete process.env.OTP_SANDBOX;
    else process.env.OTP_SANDBOX = prev;
  }
}

test('admin contributions/minigames/gamification: RBAC enforces 401 anonymous and 403 consumer', async () => {
  process.env.ADMIN_PHONES = '0900000001';
  const store = createInitialStore();
  for (const p of ['/api/v1/admin/contributions', '/api/v1/admin/minigames', '/api/v1/admin/gamification/overview']) {
    const anon = await req(store, 'GET', p);
    assert.equal(anon.status, 401);
  }
  const user = await loginPhone(store, '0901112223');
  for (const p of ['/api/v1/admin/contributions', '/api/v1/admin/minigames', '/api/v1/admin/gamification/overview']) {
    const forb = await req(store, 'GET', p, {}, user.token);
    assert.equal(forb.status, 403);
  }
  const admin = await loginPhone(store, '0900000001');
  for (const p of ['/api/v1/admin/contributions', '/api/v1/admin/minigames', '/api/v1/admin/gamification/overview']) {
    const ok = await req(store, 'GET', p, {}, admin.token);
    assert.equal(ok.status, 200);
  }
});

test('Contribution Hub: user place suggestion & feedback -> Admin approves -> points credited + M8 notification sent', async () => {
  process.env.ADMIN_PHONES = '0900000001';
  const store = createInitialStore();
  const admin = await loginPhone(store, '0900000001');
  const user = await loginPhone(store, '0902223334');

  // User submits a place suggestion with real coords + an app feedback
  const sub = await req(store, 'POST', '/api/v1/community/place-suggestions', {
    name: 'Quán Bún Đậu Cô Ba Biên Hòa',
    address: '55 Đồng Khởi, Biên Hòa',
    lat: 10.958,
    lng: 106.842,
    signature_dishes: 'Phở Bò'
  }, user.token);
  assert.equal(sub.status, 201);

  const fb = await req(store, 'POST', '/api/v1/community/feedback', {
    category: 'idea',
    message: 'Thêm bộ lọc món không hành trên trang khám phá nhé!'
  }, user.token);
  assert.equal(fb.status, 201);

  // Admin sees both in unified Contribution Hub
  const queue = await req(store, 'GET', '/api/v1/admin/contributions', {}, admin.token);
  assert.equal(queue.status, 200);
  assert.ok(queue.data.counts.place_pending >= 1);
  assert.ok(queue.data.counts.feedbacks_open >= 1);
  assert.ok(queue.data.place_suggestions.some(p => p.id === sub.data.id));

  // Admin approves place with +20 bonus points
  const dec = await req(store, 'POST', `/api/v1/admin/contributions/${sub.data.id}/decide`, {
    decision: 'approve',
    reason: 'Đã xác minh địa chỉ thực tế tại Đồng Khởi',
    bonus_points: 20
  }, admin.token);
  assert.equal(dec.status, 200);
  assert.equal(dec.data.bonus_awarded, 20);
  assert.equal(dec.data.notified_user, true);

  // Admin marks feedback implemented with +10 thank-you points
  const fbRes = await req(store, 'POST', `/api/v1/admin/feedbacks/${fb.data.id}/status`, {
    status: 'implemented',
    reason: 'Đã cập nhật bộ lọc món',
    reward_points: 10
  }, admin.token);
  assert.equal(fbRes.status, 200);

  // User sees points in Gamification Hub (30 approved + 20 bonus + 10 feedback = 60) and receives M8 notifications
  const hub = await req(store, 'GET', '/api/v1/gamification/hub', {}, user.token);
  assert.equal(hub.status, 200);
  assert.ok(hub.data.lifetime_points >= 60);
  assert.ok(hub.data.recent_ledger.some(l => l.source === 'contribution_bonus' && l.delta === 20));

  const inbox = await req(store, 'GET', '/api/v1/notifications', {}, user.token);
  assert.equal(inbox.status, 200);
  assert.ok((inbox.data.items || []).some(n => n.title.includes('Quán Bún Đậu Cô Ba Biên Hòa')));
});

test('Mini-game Studio: Admin configures modes/campaign/cap -> user plays & commits -> daily cap & real analytics work', async () => {
  process.env.ADMIN_PHONES = '0900000001';
  const store = createInitialStore();
  const admin = await loginPhone(store, '0900000001');
  const user = await loginPhone(store, '0903334445');

  // Admin updates Mini-game config
  const upd = await req(store, 'PUT', '/api/v1/admin/minigames/config', {
    reason: 'Mở chiến dịch Tuần lễ Miền Trung và đặt hạn mức 1 lượt thưởng/ngày',
    daily_reward_limit: 1,
    modes: {
      wheel: { enabled: true, label: 'Vòng quay 3 Miền', subtitle: 'Quay món ngon', reward_points: 12 },
      duel: { enabled: true, label: 'Đấu cặp 1v1', subtitle: 'So kèo món', reward_points: 10 },
      blindbox: { enabled: true, label: 'Hộp mù', subtitle: '4 hộp', reward_points: 15 },
      fortune: { enabled: true, label: 'Quẻ bói', subtitle: 'Ống xăm tre', reward_points: 15 }
    },
    campaign: { active: true, title: 'Tuần lễ Miền Trung', subtitle: 'Bún bò & Mì Quảng chuẩn vị', region: 'trung', budget_max: 60000 }
  }, admin.token);
  assert.equal(upd.status, 200);
  assert.equal(upd.data.config.daily_reward_limit, 1);

  // Public config reflects Admin update
  const pubCfg = await req(store, 'GET', '/api/v1/minigames/config', {}, user.token);
  assert.equal(pubCfg.status, 200);
  assert.equal(pubCfg.data.campaign.title, 'Tuần lễ Miền Trung');
  assert.equal(pubCfg.data.remaining_daily_rewards, 1);

  // Play & commit #1 -> awards 12 points
  const play1 = await req(store, 'POST', '/api/v1/minigames/play', { mode: 'wheel', dish_id: 'DISH-101', dish_name: 'Phở Bò' }, user.token);
  assert.equal(play1.status, 201);
  const c1 = await req(store, 'POST', '/api/v1/minigames/commit', { mode: 'wheel', play_id: play1.data.play_id, dish_id: 'DISH-101', dish_name: 'Phở Bò' }, user.token);
  assert.equal(c1.status, 200);
  assert.equal(c1.data.reward_points, 12);
  assert.equal(c1.data.remaining_daily_rewards, 0);

  // Commit #2 on same day -> daily cap hit (0 points, still allowed to play)
  const c2 = await req(store, 'POST', '/api/v1/minigames/commit', { mode: 'blindbox', dish_id: 'DISH-102', dish_name: 'Cơm Tấm' }, user.token);
  assert.equal(c2.status, 200);
  assert.equal(c2.data.reward_points, 0);
  assert.equal(c2.data.daily_cap_reached, true);

  // Admin analytics sees real plays & commits
  const analytics = await req(store, 'GET', '/api/v1/admin/minigames', {}, admin.token);
  assert.equal(analytics.status, 200);
  assert.equal(analytics.data.stats.total_plays, 2);
  assert.equal(analytics.data.stats.total_commits, 2);
  assert.equal(analytics.data.stats.total_points_awarded, 12);
});

test('Gamification Engine: Quest claim (no double-claim), M13 Voucher & Title redemption, Rank preserved, Leaderboard moderation', async () => {
  process.env.ADMIN_PHONES = '0900000001';
  const store = createInitialStore();
  const admin = await loginPhone(store, '0900000001');
  const user = await loginPhone(store, '0904445556');

  // Ensure M13 demo vouchers exist by hitting vouchers list once
  await req(store, 'GET', '/api/v1/vouchers', {}, user.token);

  // User commits 1 minigame -> completes QUEST-DAILY-GAME
  await req(store, 'POST', '/api/v1/minigames/commit', { mode: 'wheel', dish_id: 'DISH-101', dish_name: 'Phở Bò' }, user.token);

  const claim1 = await req(store, 'POST', '/api/v1/gamification/quests/QUEST-DAILY-GAME/claim', {}, user.token);
  assert.equal(claim1.status, 200);
  assert.equal(claim1.data.claimed, true);
  assert.equal(claim1.data.reward_points, 15);

  // Double-claim blocked (409)
  const claim2 = await req(store, 'POST', '/api/v1/gamification/quests/QUEST-DAILY-GAME/claim', {}, user.token);
  assert.equal(claim2.status, 409);

  // Admin grants +100 points + special badge with audit reason
  const adj = await req(store, 'POST', `/api/v1/admin/gamification/users/${user.user.id}/adjust-points`, {
    delta: 100,
    grant_badge_id: 'pho-bac',
    reason: 'Thưởng sự kiện khai trương Biên Hòa'
  }, admin.token);
  assert.equal(adj.status, 200);

  // User redeems Community Title (40 pts) + real M13 Voucher (50 pts)
  const redTitle = await req(store, 'POST', '/api/v1/gamification/rewards/RWD-TITLE-THODIA/redeem', {}, user.token);
  assert.equal(redTitle.status, 200);

  const redVc = await req(store, 'POST', '/api/v1/gamification/rewards/RWD-VC-OXUAN/redeem', {}, user.token);
  assert.equal(redVc.status, 200);
  assert.ok(redVc.data.wallet?.id);

  // Verify voucher actually landed in M13 Voucher Wallet & spendable dropped while lifetime stayed high
  const wallet = await req(store, 'GET', '/api/v1/vouchers', {}, user.token);
  assert.equal(wallet.status, 200);
  assert.ok((wallet.data.wallet || []).some(w => w.voucher_id === 'VC-OXUAN-DRINK'));

  const hubAfter = await req(store, 'GET', '/api/v1/gamification/hub', {}, user.token);
  assert.ok(hubAfter.data.lifetime_points > hubAfter.data.spendable_points);
  assert.equal(hubAfter.data.equipped_title?.title, 'Thổ Địa Biên Hòa ★');

  // Public leaderboard shows user with equipped title; Admin hides user -> disappears from public leaderboard
  const lb1 = await req(store, 'GET', '/api/v1/gamification/leaderboard?period=all');
  assert.equal(lb1.status, 200);
  assert.ok(lb1.data.items.some(x => x.user_id === user.user.id && x.equipped_title?.title === 'Thổ Địa Biên Hòa ★'));

  const hide = await req(store, 'POST', `/api/v1/admin/gamification/leaderboard/${user.user.id}/visibility`, {
    hidden: true,
    reason: 'Tạm ẩn tài khoản kiểm thử khỏi bảng xếp hạng'
  }, admin.token);
  assert.equal(hide.status, 200);

  const lb2 = await req(store, 'GET', '/api/v1/gamification/leaderboard?period=all');
  assert.ok(!lb2.data.items.some(x => x.user_id === user.user.id));
});

test('Viral Loop: 2-Way Referral credits both parties, notifies referrer via M8, blocks self/duplicate claim', async () => {
  process.env.ADMIN_PHONES = '0900000001';
  const store = createInitialStore();
  const admin = await loginPhone(store, '0900000001');
  const userA = await loginPhone(store, '0905556667');
  const userB = await loginPhone(store, '0906667778');

  const refA = await req(store, 'GET', '/api/v1/gamification/referral', {}, userA.token);
  assert.equal(refA.status, 200);
  assert.match(refA.data.code, /^TOV-[A-F0-9]{6}$/);

  // Self-referral blocked (400)
  const selfTry = await req(store, 'POST', '/api/v1/gamification/referral/claim', { code: refA.data.code }, userA.token);
  assert.equal(selfTry.status, 400);

  // User B claims User A's code -> both get +30 pts
  const claim = await req(store, 'POST', '/api/v1/gamification/referral/claim', { code: refA.data.code }, userB.token);
  assert.equal(claim.status, 200);
  assert.equal(claim.data.claimed, true);
  assert.equal(claim.data.bonus_points, 30);

  // Duplicate claim blocked (409)
  const dup = await req(store, 'POST', '/api/v1/gamification/referral/claim', { code: refA.data.code }, userB.token);
  assert.equal(dup.status, 409);

  // Both hubs reflect +30 pts & User A got M8 notification
  const hubA = await req(store, 'GET', '/api/v1/gamification/hub', {}, userA.token);
  const hubB = await req(store, 'GET', '/api/v1/gamification/hub', {}, userB.token);
  assert.ok(hubA.data.spendable_points >= 30);
  assert.ok(hubB.data.spendable_points >= 30);

  const inboxA = await req(store, 'GET', '/api/v1/notifications', {}, userA.token);
  assert.ok((inboxA.data.items || []).some(n => n.title.includes('giới thiệu bạn bè')));

  const adminOv = await req(store, 'GET', '/api/v1/admin/gamification/overview', {}, admin.token);
  assert.ok(adminOv.data.referrals.total >= 1);
});

test('Viral Loop: Taste Match (zero-friction public persona & % compatibility with real Lá Guard dishes)', async () => {
  const store = createInitialStore();
  const qs = await req(store, 'GET', '/api/v1/viral/taste-match/questions');
  assert.equal(qs.status, 200);
  assert.equal(qs.data.questions.length, 5);

  // Anonymous challenger creates a Taste Match card
  const created = await req(store, 'POST', '/api/v1/viral/taste-match', {
    display_name: 'Minh Anh',
    answers: ['A', 'A', 'A', 'B', 'A']
  });
  assert.equal(created.status, 201);
  assert.match(created.data.code, /^TM-[A-Z0-9]{6}$/);
  assert.ok(created.data.persona?.title);
  assert.ok(created.data.recommended_dishes.length >= 1);

  // Anonymous friend opens link & compares answers
  const fetched = await req(store, 'GET', `/api/v1/viral/taste-match/${created.data.code}`);
  assert.equal(fetched.status, 200);
  assert.equal(fetched.data.display_name, 'Minh Anh');

  const cmp = await req(store, 'POST', `/api/v1/viral/taste-match/${created.data.code}/compare`, {
    display_name: 'Hoàng Nam',
    answers: ['A', 'A', 'A', 'B', 'B']
  });
  assert.equal(cmp.status, 200);
  assert.equal(cmp.data.comparison.matches, 4);
  assert.equal(cmp.data.comparison.score_pct, 91);
  assert.ok(cmp.data.shared_dishes.length >= 1);
});

