// =============================================================================
// Zero-dependency sliding-window IP rate limiter for public auth & write routes.
// Respects X-Forwarded-For (first hop on Render/reverse proxies), auto-prunes
// stale buckets, and can be disabled via DISABLE_RATE_LIMIT=true (or NODE_ENV=test).
// =============================================================================

const RULES = [
  {
    name: 'auth_guest',
    match: (method, p) => method === 'POST' && p === '/api/v1/auth/guest',
    limit: 25,
    windowMs: 15 * 60_000,
    message: 'Bạn tạo phiên khách quá nhanh — vui lòng đợi ít phút rồi thử lại.',
  },
  {
    name: 'auth_sensitive',
    match: (method, p) =>
      method === 'POST' &&
      (p === '/api/v1/auth/register' ||
        p === '/api/v1/auth/otp/request' ||
        p === '/api/v1/auth/forgot-password' ||
        p === '/api/v1/auth/reset-password'),
    limit: 12,
    windowMs: 15 * 60_000,
    message: 'Quá nhiều yêu cầu xác thực từ địa chỉ này — vui lòng thử lại sau ít phút.',
  },
  {
    name: 'ugc_write',
    match: (method, p) =>
      method === 'POST' &&
      (/^\/api\/v1\/places\/[^/]+\/(reports|reviews)$/.test(p) ||
        p === '/api/v1/reviews/gps' ||
        p === '/api/v1/community/place-suggestions' ||
        p === '/api/v1/community/recipes' ||
        /^\/api\/v1\/community\/recipes\/[^/]+\/comments$/.test(p) ||
        /^\/api\/v1\/dishes\/[^/]+\/(ratings|suggest-edit)$/.test(p) ||
        p === '/api/v1/community/flag' ||
        p === '/api/v1/community/feedback' ||
        p === '/api/v1/polls'),
    limit: 20,
    windowMs: 15 * 60_000,
    message: 'Bạn gửi đóng góp/báo cáo quá nhanh — vui lòng đợi một lát rồi tiếp tục.',
  },
  {
    name: 'api_general',
    match: (_method, p) => p.startsWith('/api/v1/'),
    limit: 240,
    windowMs: 60_000,
    message: 'Quá nhiều yêu cầu trong 1 phút — vui lòng chậm lại một chút.',
  },
];

export function createRateLimiter() {
  const buckets = new Map();
  let ops = 0;

  function clientIp(req) {
    const xff = req?.headers?.['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      return xff.split(',')[0].trim().slice(0, 64);
    }
    return String(req?.socket?.remoteAddress || '127.0.0.1').slice(0, 64);
  }

  function prune(now) {
    if (buckets.size < 2000) return;
    for (const [k, entry] of buckets.entries()) {
      if (now >= entry.resetAt) buckets.delete(k);
    }
  }

  function check(method, pathname, req, { now = Date.now(), forceEnable = false } = {}) {
    if (!forceEnable && (process.env.DISABLE_RATE_LIMIT === 'true' || process.env.NODE_ENV === 'test')) {
      return null;
    }
    const rule = RULES.find((r) => r.match(method, pathname));
    if (!rule) return null;

    ops += 1;
    if (ops % 500 === 0) prune(now);

    const ip = clientIp(req);
    const key = `${rule.name}:${ip}`;
    let entry = buckets.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + rule.windowMs };
      buckets.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > rule.limit) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      return {
        status: 429,
        retryAfterSec,
        data: {
          error: rule.message,
          code: 'rate_limited',
          retry_after_seconds: retryAfterSec,
        },
      };
    }
    return null;
  }

  function reset() {
    buckets.clear();
  }

  return { check, reset };
}

export const defaultRateLimiter = createRateLimiter();
