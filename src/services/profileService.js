// Profile fields mirror the existing M1 screens. No inferred allergies or consent.
export function defaultProfile(id, name = 'Bạn mới', phone = null) {
  // lat/lng start at a fixed default point so distance queries work; location_set stays
  // false until the user picks an area (M1-S08) or shares GPS, and only then is the point
  // treated as "the user's location" (weather, "Vị trí của bạn" on the map).
  return { id, name, phone, lat: 10.9574, lng: 106.8426, location_set: false, radius_m: 3000,
    regions: [], spice_level: 0, hard_allergies: [], diet_mode: 'balanced',
    budget_min: 0, budget_max: 1000000, disliked_dish_ids: [], pdpd_consent: false,
    meal_reminders: { lunch: '10:30', dinner: '17:00', max_per_day: 0 } };
}
/** True only when the saved lat/lng is a location the user chose or shared (not the default). */
export function locationChosen(profile) {
  return profile?.location_set === true && Number.isFinite(Number(profile?.lat)) && Number.isFinite(Number(profile?.lng));
}
const enums = {
  regions: ['bac', 'trung', 'nam'],
  hard_allergies: ['shrimp', 'peanut', 'shrimp_paste', 'dairy', 'egg', 'gluten', 'fish', 'soy', 'shellfish'],
  diet_mode: ['balanced', 'vegetarian', 'vegan', 'low_carb', 'eat_clean', 'high_protein', 'low_fat'],
  // profile2 (03/12): the user's own allergies; hard_allergies = these ∪ allergies of household
  // members who eat together (recomputed on every save, so every filter path reads the union).
  self_allergies: ['shrimp', 'peanut', 'shrimp_paste', 'dairy', 'egg', 'gluten', 'fish', 'soy', 'shellfish'],
  cook_skill: ['beginner', 'home', 'confident'],
  dislike_mode: ['soft', 'hard'],
  kitchen_tools: ['oven', 'microwave', 'air_fryer', 'pressure_cooker', 'steamer', 'blender'],
  location_source: ['default', 'area', 'gps', 'saved'],
  // UI mới (feat/ui-moi): giao diện người dùng chọn trong Hồ sơ; 'default' = bản sáng gốc, 'dark' = Tối · AI Chef.
  ui_theme: ['default', 'dark', 'system']
};
const SINGLE_ENUMS = ['diet_mode', 'cook_skill', 'dislike_mode', 'location_source', 'ui_theme'];
export const ALLERGY_TAGS = enums.hard_allergies;
export const KITCHEN_TOOLS = enums.kitchen_tools;
export const COOK_MINUTES = [15, 30, 45, 60, 90, 120];
export const KCAL_GOAL_RANGE = [1000, 4000];
export const AGE_GROUPS = ['infant', 'child', 'teen', 'adult', 'senior'];
export const HOUSEHOLD_MAX = 10;
export const SAVED_PLACE_IDS = ['home', 'work', 'other'];
/** Version of the consent wording shown in M1-S10 (Luật 91/2025/QH15, NĐ 356/2025). */
export const CONSENT_NOTICE_VERSION = '2026-12-03';
const CONSENT_LOG_MAX = 100;
const cleanLabel = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max && !/[<>\u0000-\u001f]/.test(v);
const sameSet = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every(x => b.includes(x));
/** Normalise an ingredient word the user typed (lower case, NFC, single spaces). */
export function normalizeTerm(v) { return String(v || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim(); }
function validHousehold(list, before = []) {
  if (!Array.isArray(list) || list.length > HOUSEHOLD_MAX) return false;
  const ids = new Set();
  for (const m of list) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return false;
    if (Object.keys(m).some(k => !['id', 'name', 'age_group', 'allergies', 'eats_with', 'allergy_consent', 'added_at'].includes(k))) return false;
    if (typeof m.id !== 'string' || !/^hh-[a-z0-9]{4,16}$/.test(m.id) || ids.has(m.id)) return false;
    ids.add(m.id);
    if (!cleanLabel(m.name, 40) || !AGE_GROUPS.includes(m.age_group) || typeof m.eats_with !== 'boolean') return false;
    if (!Array.isArray(m.allergies) || !m.allergies.every(a => ALLERGY_TAGS.includes(a))) return false;
    // Health data of another person: saved only when the user confirms that person (or their
    // guardian) agreed (Luật 91/2025 Điều 26; NĐ 356 Điều 4 — dữ liệu nhạy cảm).
    if (m.allergies.length && m.allergy_consent !== true) return false;
    if ('allergy_consent' in m && typeof m.allergy_consent !== 'boolean') return false;
    if ('added_at' in m && (typeof m.added_at !== 'string' || !Number.isFinite(Date.parse(m.added_at)))) return false;
  }
  return true;
}
function validSavedPlaces(list) {
  if (!Array.isArray(list) || list.length > SAVED_PLACE_IDS.length) return false;
  const ids = new Set();
  return list.every(s => s && typeof s === 'object' && !Array.isArray(s)
    && Object.keys(s).every(k => ['id', 'name', 'lat', 'lng', 'source'].includes(k))
    && SAVED_PLACE_IDS.includes(s.id) && !ids.has(s.id) && ids.add(s.id)
    && cleanLabel(s.name, 80) && typeof s.lat === 'number' && Math.abs(s.lat) <= 90 && typeof s.lng === 'number' && Math.abs(s.lng) <= 180
    && ['area', 'gps'].includes(s.source));
}
/** Allergens every filter must apply: the user's own ∪ members who eat together. Only adds. */
export function effectiveHardAllergies(profile) {
  const own = Array.isArray(profile?.self_allergies) ? profile.self_allergies : (profile?.hard_allergies || []);
  const members = (Array.isArray(profile?.household) ? profile.household : []).filter(m => m && m.eats_with !== false);
  return [...new Set([...own, ...members.flatMap(m => Array.isArray(m.allergies) ? m.allergies : [])])].filter(a => ALLERGY_TAGS.includes(a));
}
/** Household members marked "ăn chung" (the user not counted). */
export function eatingMembers(profile) {
  return (Array.isArray(profile?.household) ? profile.household : []).filter(m => m && m.eats_with !== false);
}
/** Diets that filter dishes (dish.diet_flags must carry them). The others are soft goals:
 *  saved and shown, never a reason to drop every dish (no dish has an "eat_clean" flag). */
export const HARD_DIETS = ['vegetarian', 'vegan'];
// Old M1-S05 builds sent "milk" for "Sữa / Lactose": the catalogue tag is "dairy".
const ALLERGY_ALIASES = { milk: 'dairy' };
export const AVATAR_PRESETS = ['mam', 'miu', 'la', 'bep'];
const ranges = { spice_level: [0, 3], budget_min: [0, 1000000000], budget_max: [0, 1000000000], lat: [-90, 90], lng: [-180, 180], radius_m: [100, 100000], party_size: [1, 20] };
/** The user turned "Đồng ý cá nhân hóa bằng AI" off themselves (M1-S10). A profile that never
 *  chose keeps the behaviour it had before the switch existed (owner decision pending). */
export function personalizationOff(profile) {
  return profile?.pdpd_consent === false && typeof profile?.consent_at === 'string';
}
const reserved = ['id', 'phone', 'role', 'consent_at', 'consent_log', 'sessions_valid_after', 'gps_consent_at']; // old clients send these; never writable
export function validateProfilePatch(profile, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return { error: 'Hồ sơ phải là đối tượng JSON' };
  const changes = {};
  for (let [key, value] of Object.entries(patch)) {
    if (reserved.includes(key)) continue;
    let valid = false;
    if ((key === 'hard_allergies' || key === 'self_allergies') && Array.isArray(value)) value = value.map(v => ALLERGY_ALIASES[v] || v);
    if (Object.hasOwn(enums, key)) {
      const allowed = enums[key];
      valid = SINGLE_ENUMS.includes(key) ? typeof value === 'string' && allowed.includes(value)
        : Array.isArray(value) && value.length <= allowed.length && value.every(v => allowed.includes(v));
      if (valid) changes[key] = Array.isArray(value) ? [...new Set(value)] : value;
    } else if (Object.hasOwn(ranges, key)) {
      const [min, max] = ranges[key];
      valid = typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
        && (['lat', 'lng'].includes(key) || Number.isInteger(value));
    } else if (key === 'name') {
      valid = typeof value === 'string' && value.trim().length > 0 && value.length <= 120 && !/[<>\u0000-\u001f]/.test(value);
    } else if (key === 'area_name') {
      valid = value === null || (typeof value === 'string' && value.trim().length > 0 && value.length <= 80 && !/[<>\u0000-\u001f]/.test(value));
    } else if (key === 'avatar') {
      // Only a preset can be set here; an uploaded picture goes through PUT /me/avatar.
      valid = value === null || (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 2
        && value.kind === 'preset' && AVATAR_PRESETS.includes(value.id))
        || JSON.stringify(value) === JSON.stringify(profile?.avatar ?? null); // full-profile saves resend it
      if (valid && value === null && profile?.avatar?.kind === 'upload') valid = false; // removal: DELETE /me/avatar
    } else if (['pdpd_consent', 'location_set', 'gps_consent', 'allergies_reviewed'].includes(key)) valid = typeof value === 'boolean';
    else if (key === 'cook_max_minutes') valid = value === null || COOK_MINUTES.includes(value);
    // Hồ sơ đợt 3: mục tiêu năng lượng tùy chọn (không phải tư vấn y khoa) — chỉ là ưu tiên mềm.
    else if (key === 'kcal_goal') valid = value === null || (Number.isInteger(value) && value >= KCAL_GOAL_RANGE[0] && value <= KCAL_GOAL_RANGE[1]);
    else if (key === 'disliked_ingredients') {
      valid = Array.isArray(value) && value.length <= 30 && value.every(v => cleanLabel(v, 40));
      if (valid) value = [...new Set(value.map(normalizeTerm))].filter(Boolean);
    } else if (key === 'household') valid = validHousehold(value, profile?.household);
    else if (key === 'saved_places') valid = validSavedPlaces(value);
    else if (key === 'disliked_dish_ids') valid = Array.isArray(value) && value.length <= 1000 && value.every(v => typeof v === 'string' && /^DISH-[\w-]{1,50}$/.test(v));
    else if (key === 'meal_reminders') valid = value && typeof value === 'object' && !Array.isArray(value)
      && Object.keys(value).every(k => ['lunch', 'dinner', 'max_per_day'].includes(k))
      && ['lunch', 'dinner'].every(k => typeof value[k] === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value[k]))
      && Number.isInteger(value.max_per_day) && value.max_per_day >= 0 && value.max_per_day <= 2;
    if (!valid) return { error: `Trường hồ sơ không hợp lệ: ${key}` };
    if (!(Object.hasOwn(changes, key))) changes[key] = structuredClone(value);
  }
  const next = { ...profile, ...changes };
  // The switch was used: the value changed, or it was sent on its own (M1-S10 sends only it).
  // Full-profile saves resend the old value and are not a choice.
  if ('pdpd_consent' in changes && (changes.pdpd_consent !== profile?.pdpd_consent || Object.keys(changes).length === 1)) next.consent_at = new Date().toISOString();
  // A real move of the saved point (area picker, GPS, another client) is a chosen location.
  // Re-sending the same lat/lng (full-profile saves) does not count.
  if (('lat' in changes && changes.lat !== profile?.lat) || ('lng' in changes && changes.lng !== profile?.lng)) next.location_set = true;
  if (next.budget_min > next.budget_max) return { error: 'Ngân sách tối thiểu không được lớn hơn tối đa' };
  // Own allergies. A full-profile save resends the old union in hard_allergies: not a change.
  // A client that only knows hard_allergies (older build) edits the user's own list with it;
  // members' allergies are added back below either way (thêm được, bỏ không được).
  const oldSelf = Array.isArray(profile?.self_allergies) ? profile.self_allergies : (profile?.hard_allergies || []);
  let self = oldSelf;
  if ('self_allergies' in changes && !sameSet(changes.self_allergies, oldSelf)) self = changes.self_allergies;
  else if ('hard_allergies' in changes && !sameSet(changes.hard_allergies, profile?.hard_allergies || [])) self = changes.hard_allergies;
  next.self_allergies = [...self];
  next.hard_allergies = effectiveHardAllergies(next);
  // Consent records: who/when/what/notice version (NĐ 356 Điều 6). Appended by the server only.
  const now = new Date().toISOString();
  const log = Array.isArray(profile?.consent_log) ? [...profile.consent_log] : [];
  const record = (purpose, granted, extra = {}) => log.push({ purpose, granted, at: now, notice_version: CONSENT_NOTICE_VERSION, channel: 'app', ...extra });
  if (next.consent_at !== profile?.consent_at) record('ai_personalization', next.pdpd_consent === true);
  if ('gps_consent' in changes && changes.gps_consent !== (profile?.gps_consent === true)) {
    record('precise_location', changes.gps_consent);
    next.gps_consent_at = now;
    if (!changes.gps_consent) {
      // Withdrawn: forget the GPS point and GPS-made saved places (dữ liệu vị trí nhạy cảm).
      if (next.location_source === 'gps') Object.assign(next, { lat: 10.9574, lng: 106.8426, location_set: false, area_name: null, location_source: 'default' });
      next.saved_places = (next.saved_places || []).filter(sp => sp.source !== 'gps');
    }
  }
  if (next.location_source === 'gps' && 'lat' in changes && changes.lat !== profile?.lat && next.gps_consent !== true) return { error: 'Cần đồng ý dùng vị trí GPS trước khi lưu vị trí hiện tại' };
  if ((next.saved_places || []).some(sp => sp.source === 'gps') && next.gps_consent !== true && 'saved_places' in changes) return { error: 'Cần đồng ý dùng vị trí GPS trước khi lưu vị trí GPS' };
  if ('household' in changes) {
    const before = new Map((profile?.household || []).map(m => [m.id, m]));
    const after = new Map((next.household || []).map(m => [m.id, m]));
    for (const m of next.household) {
      const old = before.get(m.id);
      if (!m.added_at) m.added_at = old?.added_at || now;
      const had = (old?.allergies || []).length > 0, has = m.allergies.length > 0;
      if (has && (!had || !sameSet(old.allergies, m.allergies))) record('household_health_data', true, { member_id: m.id });
      if (had && !has) record('household_health_data', false, { member_id: m.id });
    }
    for (const [id, old] of before) if (!after.has(id) && (old.allergies || []).length) record('household_health_data', false, { member_id: id });
  }
  if (log.length) next.consent_log = log.slice(-CONSENT_LOG_MAX);
  return { profile: next };
}

// Same id: union saved dishes, preserving the account collection's name/order.
export function mergeCollections(account, guest) {
  const out = structuredClone(account);
  for (const col of guest) {
    const existing = out.find(c => c.id === col.id);
    if (existing) existing.dish_ids = [...new Set([...existing.dish_ids, ...col.dish_ids])];
    else out.push(structuredClone(col));
  }
  return out;
}
export function mergeProfile(account, guest, isNew) {
  // Existing account preferences win; never discard a recorded allergy/dislike.
  const source = isNew ? guest : account;
  const { consent_at: _c, avatar: _a, consent_log: _l, sessions_valid_after: _s, gps_consent: _g, gps_consent_at: _ga, ...rest } = source;
  const own = p => Array.isArray(p?.self_allergies) ? p.self_allergies : (p?.hard_allergies || []);
  const household = (account.household || []).length ? account.household : (guest.household || []);
  // An uploaded picture belongs to the guest id's record; a preset carries over.
  const avatar = account.avatar ?? (guest.avatar?.kind === 'preset' ? guest.avatar : undefined);
  return { ...rest, id: account.id, phone: account.phone,
    ...(account.consent_at ? { consent_at: account.consent_at } : {}),
    ...(avatar ? { avatar } : {}),
    self_allergies: [...new Set([...own(account), ...own(guest)])],
    ...(household.length ? { household: structuredClone(household) } : {}),
    ...(account.consent_log ? { consent_log: account.consent_log } : {}),
    ...(account.gps_consent === true ? { gps_consent: true, gps_consent_at: account.gps_consent_at } : {}),
    ...(account.sessions_valid_after ? { sessions_valid_after: account.sessions_valid_after } : {}),
    disliked_ingredients: [...new Set([...(account.disliked_ingredients || []), ...(guest.disliked_ingredients || [])])],
    hard_allergies: [...new Set([...(account.hard_allergies || []), ...(guest.hard_allergies || []),
      ...[account, guest].flatMap(p => eatingMembers(p).flatMap(m => m.allergies || []))])],
    disliked_dish_ids: [...new Set([...(account.disliked_dish_ids || []), ...(guest.disliked_dish_ids || [])])],
    // Consent belongs to this account, not a transferable guest flag.
    pdpd_consent: account.pdpd_consent === true };
}

/** "Mức hoàn thiện hồ sơ" (M1-S09): each item says where to fill it in. Display only. */
export function profileCompleteness(profile = {}) {
  const items = [
    { key: 'name', label: 'Tên hiển thị', done: typeof profile.name === 'string' && !['Bạn mới', 'Khách trải nghiệm', ''].includes(profile.name.trim()), screen: 'M1-S09' },
    { key: 'allergies', label: 'Dị ứng (kể cả “không có”)', done: profile.allergies_reviewed === true || (profile.hard_allergies || []).length > 0, screen: 'M1-S05' },
    { key: 'regions', label: 'Vùng miền yêu thích', done: (profile.regions || []).length > 0, screen: 'M1-S03' },
    { key: 'budget', label: 'Ngân sách mỗi bữa', done: Number(profile.budget_max) > 0 && Number(profile.budget_max) < 1000000, screen: 'M1-S07' },
    { key: 'location', label: 'Vị trí tìm quán', done: profile.location_set === true, screen: 'M1-S08' },
    { key: 'party', label: 'Số người ăn / hộ ăn', done: Number.isInteger(profile.party_size) || (profile.household || []).length > 0, screen: 'M1-S09' },
    { key: 'kitchen', label: 'Bếp của tôi (thời gian, trình độ)', done: typeof profile.cook_skill === 'string' || Number.isInteger(profile.cook_max_minutes), screen: 'M1-S09' },
    { key: 'avatar', label: 'Ảnh đại diện', done: !!profile.avatar, screen: 'M1-S09' }
  ];
  const done = items.filter(i => i.done).length;
  return { percent: Math.round(done * 100 / items.length), done, total: items.length, items };
}
