// Hồ sơ đợt 3 (03/12): mục tiêu kcal (tùy chọn, ưu tiên mềm), phiên đăng nhập theo thiết bị,
// xóa tài khoản có hạn chờ 14 ngày, chuỗi ngày / món mới thử từ dữ liệu thật.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialStore } from '../src/data/seed.js';
import { handleApiRequest } from '../src/api/router.js';
import { guest } from './helpers/auth.js';
import { validateProfilePatch, defaultProfile } from '../src/services/profileService.js';
import { buildCandidates, mealKcalTarget } from '../src/services/candidatePipeline.js';
import { deviceLabel, purgeDueDeletions, DELETION_GRACE_DAYS } from '../src/services/accountSessions.js';
import { buildStreak, kcalToday } from '../src/modules/m1.js';

const q = () => new URLSearchParams();
const DAY = 86400000;
const UA_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const UA_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
async function loginUA(store, phone, ua) {
  const r = await handleApiRequest(store, 'POST', '/api/v1/auth/otp/request', q(), { phone });
  const v = await handleApiRequest(store, 'POST', '/api/v1/auth/otp/verify', q(), { phone, code: r.data.dev_code }, { 'user-agent': ua });
  assert.equal(v.status, 200);
  return { headers: { authorization: `Bearer ${v.data.access_token}`, 'user-agent': ua }, data: v.data };
}
const api = (store, u, m, p, body) => handleApiRequest(store, m, p, q(), body, u.headers);

test('kcal_goal: tùy chọn 1000–4000, null để bỏ; ngoài khoảng bị từ chối', () => {
  const p = defaultProfile('u1');
  assert.equal(validateProfilePatch(p, { kcal_goal: 2000 }).profile.kcal_goal, 2000);
  assert.equal(validateProfilePatch(p, { kcal_goal: null }).profile.kcal_goal, null);
  for (const bad of [500, 9000, 1800.5, '2000']) assert.ok(validateProfilePatch(p, { kcal_goal: bad }).error, String(bad));
});

test('kcal: tiến độ hôm nay chỉ từ món đã ăn có kcal thật; ưu tiên mềm trong gợi ý', () => {
  const now = Date.parse('2026-12-03T12:00:00+07:00');
  const dishes = [{ id: 'A', calories: 600 }, { id: 'B', calories: null }, { id: 'C', calories: 400 }];
  const meals = [{ dish_id: 'A', at: '2026-12-03T07:00:00+07:00' }, { dish_id: 'B', at: '2026-12-03T08:00:00+07:00' }, { dish_id: 'C', at: '2026-12-02T19:00:00+07:00' }];
  const k = kcalToday(meals, dishes, 2000, now);
  assert.deepEqual([k.meals_today, k.meals_with_kcal, k.kcal, k.goal], [2, 1, 600, 2000]);
  assert.equal(kcalToday([], dishes, null, now).goal, null);
  // mealKcalTarget: no goal → null; with goal, remaining clamped to 15–40% of the goal.
  assert.equal(mealKcalTarget({}, {}, now), null);
  const store = { dishes, suggestionHistory: [{ action: 'eaten', dish_id: 'A', created_at: '2026-12-03T00:30:00Z' }] };
  const t = mealKcalTarget({ kcal_goal: 2000 }, store, now);
  assert.deepEqual([t.used_kcal, t.meals_with_kcal, t.target], [600, 1, 800]);
  assert.equal(mealKcalTarget({ kcal_goal: 1000 }, { dishes, suggestionHistory: Array(3).fill(store.suggestionHistory[0]) }, now).target, 150);
  // Real pipeline: same dishes, a goal moves light dishes up and never drops a dish without kcal.
  const s = createInitialStore();
  const base = buildCandidates({ ...s, userProfile: { ...s.userProfile } }, { mode: 'eat_out' });
  const goal = buildCandidates({ ...s, userProfile: { ...s.userProfile, kcal_goal: 1200 } }, { mode: 'eat_out' });
  assert.deepEqual(goal.candidates.map(c => c.dish_id).sort(), base.candidates.map(c => c.dish_id).sort(), 'không lọc món, chỉ xếp');
  for (const c of goal.candidates) {
    const b = base.candidates.find(x => x.dish_id === c.dish_id);
    if (!(Number(c.dish.calories) > 0)) { assert.equal(c.score, b.score); assert.equal(c.kcal_fit, undefined); }
    else assert.equal(c.score - b.score, { within: 5, over: -5, near: 0 }[c.kcal_fit]);
  }
  assert.ok(goal.candidates.some(c => c.kcal_fit === 'within') && goal.candidates.some(c => c.kcal_fit === 'over'));
});

test('chuỗi ngày & món mới thử chỉ từ bữa đã ghi; rỗng = 0', () => {
  const now = Date.parse('2026-12-03T20:00:00+07:00');
  assert.deepEqual(buildStreak([], now), { streak_days: 0, best_streak_days: 0, logged_today: false, active_days: 0, new_dishes_30d: 0 });
  const at = (d, h = 12) => new Date(Date.parse(`2026-${d}T${String(h).padStart(2, '0')}:00:00+07:00`)).toISOString();
  const meals = [
    { dish_id: 'X', at: at('12-02') }, { dish_id: 'Y', at: at('12-01', 23) }, { dish_id: 'X', at: at('11-30', 6) },
    { dish_id: 'Z', at: at('10-01') }, { dish_id: 'Z', at: at('10-02') }, { dish_id: 'Z', at: at('10-03') }, { dish_id: 'Z', at: at('10-04') }
  ];
  const s = buildStreak(meals, now);
  assert.equal(s.streak_days, 3, 'hôm nay chưa ghi nhưng hôm qua có → chuỗi còn');
  assert.equal(s.logged_today, false);
  assert.equal(s.best_streak_days, 4);
  assert.equal(s.new_dishes_30d, 2, 'X, Y mới; Z thử lần đầu > 30 ngày');
  assert.equal(buildStreak(meals, now + 2 * DAY).streak_days, 0, 'đứt chuỗi');
});

test('/me/stats: kcal_today + chuỗi từ "Đã ăn" thật', async () => {
  const store = createInitialStore();
  const u = await guest(store);
  let st = await api(store, u, 'GET', '/api/v1/me/stats');
  assert.equal(st.data.streak_days, 0); assert.equal(st.data.kcal_today.meals_today, 0); assert.equal(st.data.kcal_today.goal, null);
  await api(store, u, 'PATCH', '/api/v1/me/profile', { kcal_goal: 1800 });
  const withKcal = store.dishes.find(d => Number(d.calories) > 0);
  const fb = await api(store, u, 'POST', '/api/v1/suggestions/feedback', { dish_id: withKcal.id, action: 'eaten' });
  assert.equal(fb.status, 200, JSON.stringify(fb.data));
  st = await api(store, u, 'GET', '/api/v1/me/stats');
  assert.equal(st.data.streak_days, 1); assert.equal(st.data.logged_today, true); assert.equal(st.data.new_dishes_30d, 1);
  assert.deepEqual([st.data.kcal_today.goal, st.data.kcal_today.meals_today, st.data.kcal_today.meals_with_kcal, st.data.kcal_today.kcal], [1800, 1, 1, Number(withKcal.calories)]);
  assert.match(st.data.kcal_today.note, /không phải tư vấn y khoa/);
});

test('deviceLabel: chỉ trình duyệt + hệ điều hành', () => {
  assert.equal(deviceLabel(UA_IPHONE).label, 'Safari · iPhone');
  assert.equal(deviceLabel(UA_WIN).label, 'Chrome · Windows');
  assert.equal(deviceLabel('').label, 'Thiết bị không rõ');
  assert.equal(deviceLabel('Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile Safari/537.36 Edg/131').browser, 'Edge');
});

test('phiên đăng nhập: liệt kê theo thiết bị, phiên hiện tại, đăng xuất từng phiên; khách không có danh sách', async () => {
  const store = createInitialStore();
  const a = await loginUA(store, '0912000301', UA_IPHONE);
  const b = await loginUA(store, '0912000301', UA_WIN);
  assert.match(a.data.session_id, /^M1-SES-/);
  let list = await api(store, b, 'GET', '/api/v1/me/sessions');
  assert.equal(list.status, 200);
  assert.equal(list.data.items.length, 2);
  assert.equal(list.data.items[0].current, true);
  assert.equal(list.data.items[0].label, 'Chrome · Windows');
  assert.ok(list.data.items.every(i => i.last_seen_at && i.signed_in_at && !('ua' in i)));
  // cannot sign out the current one here; another user's id → 404
  assert.equal((await api(store, b, 'DELETE', `/api/v1/me/sessions/${b.data.session_id}`)).status, 400);
  const other = await loginUA(store, '0912000302', UA_WIN);
  assert.equal((await api(store, other, 'DELETE', `/api/v1/me/sessions/${a.data.session_id}`)).status, 404);
  // B signs out A: A's token stops working at once, B keeps working.
  const del = await api(store, b, 'DELETE', `/api/v1/me/sessions/${a.data.session_id}`);
  assert.equal(del.status, 200); assert.equal(del.data.items.length, 1);
  assert.equal((await api(store, a, 'GET', '/api/v1/me/profile')).status, 401);
  assert.equal((await api(store, b, 'GET', '/api/v1/me/profile')).status, 200);
  // revoke-others keeps this device's session, drops the rest.
  const c = await loginUA(store, '0912000301', UA_IPHONE);
  const rv = await api(store, b, 'POST', '/api/v1/me/sessions/revoke-others');
  assert.equal(rv.status, 200);
  const b2 = { headers: { authorization: `Bearer ${rv.data.access_token}` } };
  list = await api(store, b2, 'GET', '/api/v1/me/sessions');
  assert.deepEqual(list.data.items.map(i => i.id), [b.data.session_id]);
  assert.equal((await api(store, c, 'GET', '/api/v1/me/profile')).status, 401);
  // export lists sessions (device label only)
  const ex = await api(store, b2, 'GET', '/api/v1/me/export');
  assert.equal(ex.data.modules.M1.session.length, 1);
  const g = await guest(store);
  assert.deepEqual((await api(store, g, 'GET', '/api/v1/me/sessions')).data.items, []);
});

test('xóa có hạn chờ: gõ XÓA; đăng xuất mọi nơi; đăng nhập lại thấy hạn và hủy được; job xóa khi hết hạn; khách xóa ngay', async () => {
  const store = createInitialStore();
  const a = await loginUA(store, '0912000303', UA_IPHONE);
  const uid = Object.values(store.users).find(u => u.phone === '+84912000303' || u.phone === '0912000303')?.id;
  assert.ok(uid);
  assert.equal((await api(store, a, 'POST', '/api/v1/me/deletion', { confirm: 'xoa nhe' })).status, 400);
  const r = await api(store, a, 'POST', '/api/v1/me/deletion', { confirm: 'xóa' });
  assert.equal(r.status, 200); assert.equal(r.data.scheduled, true);
  assert.equal(r.data.pending.days_left, DELETION_GRACE_DAYS);
  assert.equal((await api(store, a, 'GET', '/api/v1/me/profile')).status, 401, 'đã đăng xuất mọi nơi');
  // Job before the due date keeps the account.
  assert.deepEqual(await purgeDueDeletions(handleRepo(store)), []);
  assert.ok(store.users[uid]);
  // Sign in again: the pending request is shown and can be cancelled.
  const b = await loginUA(store, '0912000303', UA_WIN);
  assert.equal(b.data.deletion_pending.days_left, DELETION_GRACE_DAYS);
  assert.ok((await api(store, b, 'GET', '/api/v1/auth/me')).data.deletion_pending);
  assert.equal((await api(store, b, 'DELETE', '/api/v1/me/deletion')).status, 200);
  assert.equal((await api(store, b, 'GET', '/api/v1/me/deletion')).data.pending, null);
  assert.equal((await api(store, b, 'DELETE', '/api/v1/me/deletion')).status, 404);
  // Schedule again; once the grace period is over the job deletes account + module data.
  await api(store, b, 'POST', '/api/v1/me/deletion', { confirm: 'XÓA' });
  assert.deepEqual(await purgeDueDeletions(handleRepo(store), Date.now() + (DELETION_GRACE_DAYS + 1) * DAY), [uid]);
  assert.equal(store.users[uid], undefined);
  assert.equal((store.moduleRecords || []).filter(x => x.owner_id === uid).length, 0);
  // Guest: deleted at once.
  const g = await guest(store);
  const gd = await api(store, g, 'POST', '/api/v1/me/deletion', { confirm: 'XÓA' });
  assert.equal(gd.data.deleted, true); assert.equal(gd.data.scheduled, false);
  assert.equal(store.users[g.user.id], undefined);
  // Old immediate DELETE /me still works.
  const c = await loginUA(store, '0912000304', UA_WIN);
  assert.equal((await api(store, c, 'DELETE', '/api/v1/me')).data.deleted, true);
});

import { getRepository } from '../src/db/repository.js';
function handleRepo(store) { return getRepository(store); }
