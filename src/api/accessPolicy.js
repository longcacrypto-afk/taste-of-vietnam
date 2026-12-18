// =============================================================================
// ACCESS POLICY (P0 stopgap): who may call which /api/v1 route
//   public   : read-only catalogue routes the UI needs to load, auth, AI chat
//   any token: every write, and everything personal (/me, history, fridge...)
//   merchant : /merchant/*, ads campaigns & payments (merchant or admin)
//   admin    : /admin/*, analytics, system, enterprise, fraud logs
// The PayOS webhook is public but must carry a valid signature (router).
// =============================================================================

import { adminAllowed } from '../services/adminPolicy.js';

const ADMIN_PREFIXES = [
  '/api/v1/admin/',
  '/api/v1/analytics/',
  '/api/v1/system/',
  '/api/v1/enterprise/',
  '/api/v1/ads/fraud-logs',
  '/api/v1/notifications/batch-dispatch',
  '/api/v1/notifications/queue-status'
];

const MERCHANT_PREFIXES = [
  '/api/v1/merchant/',
  '/api/v1/ads/campaigns',
  '/api/v1/ads/payments/',
  '/api/v1/payments/orders/'
];

// Personal data: a token is needed even to read it
const PERSONAL_PREFIXES = [
  '/api/v1/me',
  '/api/v1/auth/me',
  '/api/v1/suggestions/history',
  '/api/v1/fridge/',
  '/api/v1/health/',
  '/api/v1/bookings',
  '/api/v1/groceries/'
];

// Non-GET routes that stay public (no stored data of other people changes)
// "💬 Hỏi Măm khi nấu" is open like POST /chat (anonymous callers share the chat's anonymous LLM bucket).
const PUBLIC_POST_PATTERNS = [
  /^\/api\/v1\/dishes\/[^/]+\/recipe\/ask$/,
  /^\/api\/v1\/recipes\/[^/]+\/ask$/,
  /^\/api\/v1\/viral\/taste-match(?:\/[^/]+\/compare)?$/
];
const PUBLIC_WRITES = new Set([
  'POST /api/v1/auth/register',
  'POST /api/v1/auth/login',
  'POST /api/v1/auth/login/password',
  'POST /api/v1/auth/forgot-password',
  'POST /api/v1/auth/reset-password',
  'POST /api/v1/auth/google',
  'POST /api/v1/auth/otp/request',
  'POST /api/v1/auth/otp/verify',
  'POST /api/v1/auth/guest',
  'POST /api/v1/payments/webhook',
  'POST /api/v1/chat',
  'POST /api/v1/events',
  'POST /api/v1/translate/menu'
]);

// Routes under a merchant prefix that any signed-in user may call
// Merchant claim flow (M6): any signed-in account may see its own claim state and ask to
// become a place's owner; src/modules/m6.js refuses guests and checks membership for every
// other /merchant/* route (403 for a place the caller does not manage).
const USER_ROUTES_UNDER_MERCHANT = [
  /^\/api\/v1\/ads\/campaigns\/[^/]+\/click$/,
  /^\/api\/v1\/merchant\/(me|claim|claims|claimable|tickets)$/,
  /^\/api\/v1\/merchant\/claims\/[^/]+$/,
  /^\/api\/v1\/merchant\/places\/(register-new|submissions)$/
];

// 'x/' = anything under x/ ; 'x' = exactly x or anything under x/
const matches = (path, p) => (p.endsWith('/') ? path.startsWith(p) : path === p || path.startsWith(p + '/'));
const startsWithAny = (path, list) => list.some(p => matches(path, p));

const deny = (status, error) => ({ status, data: { error } });

/** Returns null when allowed, otherwise the 401/403 response to send. */
export function checkAccess(method, pathname, user) {
  const role = user ? user.role : null;
  const key = `${method} ${pathname}`;

  if (startsWithAny(pathname, ADMIN_PREFIXES)) {
    if (!user) return deny(401, 'Cần đăng nhập quản trị');
    if (pathname.startsWith('/api/v1/admin/')) {
      if (!adminAllowed(method, pathname, role)) return deny(403, 'Không có quyền thực hiện thao tác này');
    } else if (role !== 'super_admin') return deny(403, 'Chỉ quản trị viên cấp cao được truy cập');
    return null;
  }

  if (startsWithAny(pathname, MERCHANT_PREFIXES) && !USER_ROUTES_UNDER_MERCHANT.some(r => r.test(pathname))) {
    if (!user) return deny(401, 'Cần đăng nhập tài khoản chủ quán');
    if (!['merchant', 'merchant_owner', 'merchant_staff', 'admin', 'super_admin'].includes(role)) return deny(403, 'Chỉ chủ quán hoặc quản trị viên được truy cập');
    return null;
  }

  if (startsWithAny(pathname, PERSONAL_PREFIXES)) {
    return user ? null : deny(401, 'Cần đăng nhập (Authorization: Bearer <token>)');
  }

  if (method !== 'GET' && method !== 'HEAD' && !PUBLIC_WRITES.has(key) && !(method === 'POST' && PUBLIC_POST_PATTERNS.some(r => r.test(pathname)))) {
    return user ? null : deny(401, 'Cần đăng nhập để thực hiện thao tác này');
  }

  return null;
}
