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
  diet_mode: ['balanced', 'vegetarian', 'vegan', 'low_carb', 'eat_clean', 'high_protein', 'low_fat']
};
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
const reserved = ['id', 'phone', 'role', 'consent_at']; // old clients send these; never writable
export function validateProfilePatch(profile, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return { error: 'Hồ sơ phải là đối tượng JSON' };
  const changes = {};
  for (let [key, value] of Object.entries(patch)) {
    if (reserved.includes(key)) continue;
    let valid = false;
    if (key === 'hard_allergies' && Array.isArray(value)) value = value.map(v => ALLERGY_ALIASES[v] || v);
    if (Object.hasOwn(enums, key)) {
      const allowed = enums[key];
      valid = key === 'diet_mode' ? typeof value === 'string' && allowed.includes(value)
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
    } else if (key === 'pdpd_consent' || key === 'location_set') valid = typeof value === 'boolean';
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
  const { consent_at: _c, avatar: _a, ...rest } = source;
  // An uploaded picture belongs to the guest id's record; a preset carries over.
  const avatar = account.avatar ?? (guest.avatar?.kind === 'preset' ? guest.avatar : undefined);
  return { ...rest, id: account.id, phone: account.phone,
    ...(account.consent_at ? { consent_at: account.consent_at } : {}),
    ...(avatar ? { avatar } : {}),
    hard_allergies: [...new Set([...(account.hard_allergies || []), ...(guest.hard_allergies || [])])],
    disliked_dish_ids: [...new Set([...(account.disliked_dish_ids || []), ...(guest.disliked_dish_ids || [])])],
    // Consent belongs to this account, not a transferable guest flag.
    pdpd_consent: account.pdpd_consent === true };
}
