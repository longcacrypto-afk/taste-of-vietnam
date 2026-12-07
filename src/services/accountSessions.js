// =============================================================================
// Hồ sơ đợt 3 (03/12) — phiên đăng nhập theo thiết bị + xóa tài khoản có hạn chờ.
// No migration: both live in module_records (migration 012) as M1 records owned by the user,
// so they are exported with /me/export and removed with the account like other M1 data.
//
// Sessions (M1 'session', id M1-SES-…): created when a signed-in account receives a token
// (OTP, Google). The token carries `sid`; authenticate() refuses a token whose session record
// is gone (= "Đăng xuất thiết bị này" from another device). Tokens issued before this change
// have no sid: they still work until "Đăng xuất mọi thiết bị khác" (sessions_valid_after) and
// are listed as one "phiên cũ" line. Only a device label from the User-Agent is kept (browser +
// OS), never the raw UA string or an IP address. last_seen_at is written at most every 5 min.
// Guests have one session per browser: no records.
//
// Deletion (M1 'deletion', id M1-DEL-<user>): POST /me/deletion schedules deletion after
// DELETION_GRACE_DAYS and signs the account out everywhere; signing in again shows the
// pending request and DELETE /me/deletion cancels it. purgeDueDeletions() runs at start-up and
// hourly (server.js) and deletes accounts whose time is up. Guests are deleted at once.
// The old immediate DELETE /me stays for old clients.
// =============================================================================
import crypto from 'node:crypto';
import { moduleStore } from '../modules/moduleStore.js';
import { deleteModuleData } from '../modules/index.js';
import { deleteUser } from './authService.js';
import { suggestionCache } from './cacheService.js';

export const DELETION_GRACE_DAYS = 14;
export const SESSION_TOUCH_MS = 5 * 60000;
export const MAX_SESSIONS = 20;
const DAY = 86400000;
const safeId = id => String(id).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80);
export const deletionId = userId => `M1-DEL-${safeId(userId)}`;

/** "Chrome · Android" from a User-Agent; the raw string is not stored. */
export function deviceLabel(ua) {
  const s = String(ua || '').slice(0, 400);
  if (!s) return { browser: 'Không rõ trình duyệt', os: 'Không rõ thiết bị', label: 'Thiết bị không rõ' };
  const os = /iPhone/.test(s) ? 'iPhone' : /iPad/.test(s) ? 'iPad' : /Android/.test(s) ? 'Android'
    : /Windows/.test(s) ? 'Windows' : /Mac OS X|Macintosh/.test(s) ? 'macOS' : /CrOS/.test(s) ? 'ChromeOS' : /Linux/.test(s) ? 'Linux' : 'Thiết bị khác';
  const browser = /Zalo/i.test(s) ? 'Zalo' : /Edg\//.test(s) ? 'Edge' : /OPR\/|Opera/.test(s) ? 'Opera' : /SamsungBrowser/.test(s) ? 'Samsung Internet'
    : /CocCoc|coc_coc/i.test(s) ? 'Cốc Cốc' : /Firefox\/|FxiOS/.test(s) ? 'Firefox' : /Chrome\/|CriOS/.test(s) ? 'Chrome'
    : /Safari\//.test(s) ? 'Safari' : /Dart|okhttp|Flutter/i.test(s) ? 'Ứng dụng di động' : /node|curl|undici|axios/i.test(s) ? 'Công cụ lập trình' : 'Trình duyệt khác';
  return { browser, os, label: `${browser} · ${os}` };
}
const uaOf = headers => headers?.['user-agent'] || headers?.['User-Agent'] || '';

/** Create a session record for `user`; returns its id (null for guests). */
export async function startSession(repo, user, headers = {}) {
  if (!user || user.guest) return null;
  const ms = moduleStore(repo);
  const now = new Date().toISOString();
  const sid = `M1-SES-${crypto.randomBytes(9).toString('hex')}`;
  const dev = deviceLabel(uaOf(headers));
  await ms.insert({ module: 'M1', kind: 'session', id: sid, ownerId: user.id, data: { ...dev, signed_in_at: now, last_seen_at: now } });
  // Keep the newest MAX_SESSIONS: very old devices fall off (they sign in again).
  const all = await ms.list('M1', 'session', { ownerId: user.id });
  if (all.length > MAX_SESSIONS) {
    const old = all.sort((a, b) => String(a.last_seen_at).localeCompare(String(b.last_seen_at))).slice(0, all.length - MAX_SESSIONS);
    for (const r of old) await ms.remove(r.id);
  }
  return sid;
}

/** The session behind a token: { ok, record } — ok=false when the device was signed out. */
export async function checkSession(repo, userId, sid) {
  const ms = moduleStore(repo);
  const rec = await ms.get(sid).catch(() => null);
  if (!rec || rec.module !== 'M1' || rec.kind !== 'session' || rec.owner_id !== userId) return { ok: false };
  if (Date.now() - Date.parse(rec.last_seen_at || 0) > SESSION_TOUCH_MS) {
    await ms.update(sid, cur => ({ ...cur, last_seen_at: new Date().toISOString() })).catch(() => null);
  }
  return { ok: true, record: rec };
}

export async function listSessions(repo, user, currentSid) {
  const ms = moduleStore(repo);
  const rows = await ms.list('M1', 'session', { ownerId: user.id });
  const items = rows.map(r => ({ id: r.id, label: r.label, browser: r.browser, os: r.os, signed_in_at: r.signed_in_at, last_seen_at: r.last_seen_at, current: r.id === currentSid }))
    .sort((a, b) => Number(b.current) - Number(a.current) || String(b.last_seen_at).localeCompare(String(a.last_seen_at)));
  return { items, current_id: currentSid || null,
    // A token from before device sessions existed: it cannot be listed one by one.
    legacy_current: !currentSid,
    legacy_note: 'Thiết bị đăng nhập trước ngày 03/12/2026 không hiện tên ở đây; dùng "Đăng xuất mọi thiết bị khác" để thoát hết.' };
}

export async function removeSession(repo, user, sid) {
  const ms = moduleStore(repo);
  const rec = await ms.get(sid).catch(() => null);
  if (!rec || rec.kind !== 'session' || rec.owner_id !== user.id) return false;
  await ms.remove(sid);
  return true;
}

/** Remove every session record of the user except `keepSid`. */
export async function removeOtherSessions(repo, userId, keepSid = null) {
  const ms = moduleStore(repo);
  for (const r of await ms.list('M1', 'session', { ownerId: userId })) if (r.id !== keepSid) await ms.remove(r.id);
}

// ── Deletion with a grace period ────────────────────────────────────────────
export async function pendingDeletion(repo, userId) {
  const rec = await moduleStore(repo).get(deletionId(userId)).catch(() => null);
  if (!rec || rec.owner_id !== userId) return null;
  const left = Math.max(0, Math.ceil((Date.parse(rec.due_at) - Date.now()) / DAY));
  return { requested_at: rec.requested_at, due_at: rec.due_at, days_left: left, grace_days: rec.grace_days || DELETION_GRACE_DAYS };
}

export async function scheduleDeletion(repo, user, now = Date.now()) {
  const ms = moduleStore(repo);
  const data = { requested_at: new Date(now).toISOString(), due_at: new Date(now + DELETION_GRACE_DAYS * DAY).toISOString(), grace_days: DELETION_GRACE_DAYS };
  if (await ms.get(deletionId(user.id))) await ms.update(deletionId(user.id), () => data);
  else await ms.insert({ module: 'M1', kind: 'deletion', id: deletionId(user.id), ownerId: user.id, data });
  // Signed out everywhere (this device included): the request is cancelled by signing in again.
  await repo.saveProfile(user.id, { ...user.profile, sessions_valid_after: now + 1 });
  await removeOtherSessions(repo, user.id, null);
  suggestionCache.invalidateUser(user.id);
  return pendingDeletion(repo, user.id);
}

export async function cancelDeletion(repo, userId) {
  const ms = moduleStore(repo);
  if (!(await ms.get(deletionId(userId)))) return false;
  await ms.remove(deletionId(userId));
  return true;
}

/** Delete accounts whose grace period is over. Returns the ids deleted. */
export async function purgeDueDeletions(repo, now = Date.now(), log = () => {}) {
  const ms = moduleStore(repo);
  const due = (await ms.list('M1', 'deletion')).filter(r => r.owner_id && Date.parse(r.due_at) <= now);
  const done = [];
  for (const r of due) {
    try {
      const user = await repo.getUser(r.owner_id);
      if (!user) { await ms.remove(r.id); continue; }
      const ok = await deleteUser(repo, user.id);
      if (!ok) { log(`account deletion ${user.id}: last super admin, kept`); continue; }
      await deleteModuleData(repo, user.id, user);
      suggestionCache.invalidateUser(user.id);
      done.push(user.id);
    } catch (e) { log(`account deletion ${r.owner_id} failed: ${e.message}`); }
  }
  return done;
}

/** Start-up + hourly run (server.js). The timer does not keep the process alive. */
export function startDeletionJob(repo, { everyMs = 3600000, log = console.log } = {}) {
  const run = () => purgeDueDeletions(repo, Date.now(), log)
    .then(ids => { if (ids.length) log(`🗑️  Đã xóa ${ids.length} tài khoản hết hạn chờ xóa`); })
    .catch(e => log(`account deletion job: ${e.message}`));
  run();
  const t = setInterval(run, everyMs);
  t.unref?.();
  return t;
}
