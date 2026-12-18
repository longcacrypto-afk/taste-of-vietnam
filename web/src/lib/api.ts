export interface Dish {
  id: string;
  dish_id?: string;
  name: string;
  dish_name?: string;
  region?: string;
  ref_price?: number;
  price_vnd?: number;
  calories?: number;
  prep_minutes?: number;
  recipe_time_min?: number;
  difficulty?: string;
  description?: string;
  img_key?: string;
  is_sponsored?: boolean;
  is_demo?: boolean;
  verified_badge?: boolean;
  image_verified?: boolean;
  avg_rating?: number | null;
  ratings_count?: number;
  picks_count?: number;
  reason?: string;
  meal_slots?: string[];
  tags?: string[];
  macros?: {
    carbs?: number;
    protein?: number;
    fat?: number;
    fiber?: number;
    carbs_g?: number;
    protein_g?: number;
    fat_g?: number;
    fiber_g?: number;
  };
  scaled_ingredients?: Array<{ name: string; quantity?: number; unit?: string; note?: string }>;
  steps?: Array<{ step_no?: number; title: string; text: string; duration_min?: number }>;
}

export interface Place {
  id: string;
  place_id?: string;
  name: string;
  place_name?: string;
  address?: string;
  distance_m?: number;
  open_status?: string;
  hours?: string;
  rating?: number;
  ref_price?: number;
  dish_price_vnd?: number;
  dish_name?: string;
  img_key?: string;
  is_sponsored?: boolean;
  verified?: boolean;
  has_ac?: boolean;
  has_delivery?: boolean;
  lat?: number;
  lng?: number;
}

export interface Profile {
  name?: string;
  budget_min?: number;
  budget_max?: number;
  spice_level?: number;
  diet_mode?: string;
  regions?: string[];
  hard_allergies?: string[];
  location_name?: string;
  party_size?: number;
  kitchen_tools?: string[];
}

export interface ChatOption {
  dish_id: string;
  dish_name: string;
  img_key?: string;
  prep_minutes?: number;
  estimated_group_cost_vnd?: number;
  price_vnd?: number;
  is_sponsored?: boolean;
  verified_badge?: boolean;
  image_verified?: boolean;
  place?: { place_id: string; place_name: string; distance_m?: number };
}

let guestToken: string | null = null;
let guestReady: Promise<string | null> | null = null;

function readStoredToken(): string | null {
  try {
    return window.localStorage.getItem('tov_guest_token');
  } catch {
    return null;
  }
}

function storeToken(tok: string | null) {
  guestToken = tok;
  try {
    if (tok) window.localStorage.setItem('tov_guest_token', tok);
    else window.localStorage.removeItem('tov_guest_token');
  } catch {
    // ignore storage restrictions
  }
}

export function getAuthToken(): string | null {
  return guestToken || readStoredToken();
}

function notifySwClearApiCache() {
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.controller?.postMessage({ type: 'tov-clear-api-cache' });
    }
  } catch {
    // ignore
  }
}

export function setAuthToken(tok: string | null) {
  storeToken(tok);
  guestReady = tok ? Promise.resolve(tok) : null;
  notifySwClearApiCache();
  try {
    window.dispatchEvent(new Event('tov-auth-changed'));
  } catch {
    // ignore
  }
}

export function clearAuthSession() {
  storeToken(null);
  guestReady = null;
  notifySwClearApiCache();
}

export function ensureGuestSession(force = false): Promise<string | null> {
  if (!force) {
    if (guestToken) return Promise.resolve(guestToken);
    const cached = readStoredToken();
    if (cached) {
      guestToken = cached;
      return Promise.resolve(cached);
    }
    if (guestReady) return guestReady;
  }
  guestReady = fetch('/api/v1/auth/guest', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  })
    .then((r) => r.json())
    .then((d) => {
      const tok = d?.access_token || d?.token || null;
      storeToken(tok);
      return tok;
    })
    .catch(() => null);
  return guestReady;
}

async function apiRequest<T>(
  method: string,
  path: string,
  body?: unknown,
  retried = false,
  timeoutMs = 15000
): Promise<T> {
  const token = await ensureGuestSession(false);
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch('/api/v1' + path, {
      method,
      credentials: 'include',
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      throw new Error('Kết nối máy chủ mất quá nhiều thời gian — vui lòng thử lại.');
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
  if (res.status === 401 && !retried) {
    storeToken(null);
    guestReady = null;
    await ensureGuestSession(true);
    return apiRequest<T>(method, path, body, true, timeoutMs);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data as T;
}

export function apiGet<T>(path: string, opts?: { timeoutMs?: number }): Promise<T> {
  return apiRequest<T>('GET', path, undefined, false, opts?.timeoutMs);
}

export function apiPost<T>(path: string, body: unknown, opts?: { timeoutMs?: number }): Promise<T> {
  return apiRequest<T>('POST', path, body, false, opts?.timeoutMs);
}

export function apiPut<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>('PUT', path, body);
}

export function apiPatch<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>('PATCH', path, body);
}

export function apiDelete<T>(path: string, body?: unknown): Promise<T> {
  return apiRequest<T>('DELETE', path, body);
}

export type StandardEventName =
  | 'app_open'
  | 'suggestion_shown'
  | 'suggestion_swiped'
  | 'dish_view'
  | 'recipe_view'
  | 'place_view'
  | 'order_click'
  | 'direction_click'
  | 'call_click'
  | 'chat_query'
  | 'save_dish'
  | 'ad_impression'
  | 'ad_click'
  | 'report_issue';

function getClientSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem('tov_session_id');
    if (existing) return existing;
    const id = 'web-' + Math.random().toString(36).slice(2, 10) + '-' + Date.now().toString(36);
    window.sessionStorage.setItem('tov_session_id', id);
    return id;
  } catch {
    return 'web-anon';
  }
}

/** Fire-and-forget telemetry to M10 POST /api/v1/events (never blocks UI). */
export function trackEvent(eventName: StandardEventName, properties: Record<string, unknown> = {}): void {
  try {
    const platform = window.innerWidth < 1024 ? 'mobile' : 'web';
    const token = guestToken || readStoredToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    fetch('/api/v1/events', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        event_name: eventName,
        session_id: getClientSessionId(),
        platform,
        properties,
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore telemetry errors
  }
}

export function formatVnd(amount?: number | null): string {
  if (!amount || !Number.isFinite(amount) || amount <= 0) return 'Chưa có giá';
  return Math.round(amount).toLocaleString('vi-VN') + 'đ';
}

export function formatDistance(m?: number | null): string {
  if (!Number.isFinite(m as number) || (m as number) <= 0) return 'Gần bạn';
  return (m as number) >= 1000 ? `${((m as number) / 1000).toFixed(1)}km` : `${Math.round(m as number)}m`;
}

export const REGION_LABEL: Record<string, string> = {
  bac: 'Miền Bắc',
  trung: 'Miền Trung',
  nam: 'Miền Nam',
  toan_quoc: 'Toàn quốc',
};

export const ALLERGY_LABEL: Record<string, string> = {
  shrimp: 'Tôm',
  shellfish: 'Hải sản có vỏ',
  peanut: 'Đậu phộng',
  dairy: 'Sữa',
  gluten: 'Gluten',
  egg: 'Trứng',
  soy: 'Đậu nành',
  fish: 'Cá / Nước mắm',
  shrimp_paste: 'Mắm tôm',
};
