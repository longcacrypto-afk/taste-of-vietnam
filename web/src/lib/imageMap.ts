export const IMAGE_MAP: Record<string, string> = {
    "048":  "/assets/img/uid_048.0e9e0e585dac.jpg",
    "342":  "/assets/img/uid_342.f118ff2df36b.jpg",
    "484":  "/assets/img/uid_484.1a26e326af7a.jpg",
    "760":  "/assets/img/uid_760.4849cccb47dd.jpg",
    "310":  "/assets/img/uid_310.8e9342078dbf.jpg",
    "045":  "/assets/img/uid_045.8469781b2964.jpg",
    "652":  "/assets/img/uid_652.de6e50859fba.jpg",
    "034":  "/assets/img/uid_034.6adb56742c7b.jpg",
    "412":  "/assets/img/uid_412.32690ec810e4.jpg",
    "477":  "/assets/img/uid_477.b67084986e12.jpg",
    "768":  "/assets/img/uid_768.4a8819ba78b3.jpg",
    "417":  "/assets/img/uid_417.15031b65a26f.jpg",
    "304":  "/assets/img/uid_304.e0c9aa7b9f06.jpg",
    "697":  "/assets/img/uid_697.aadf22082fd7.jpg",
    "298":  "/assets/img/uid_298.b43988b130d9.jpg",
    "402":  "/assets/img/uid_402.cd5ae8fcf2c7.jpg",
    "470":  "/assets/img/uid_470.a96d3b52a3eb.jpg",
    "751":  "/assets/img/uid_751.f8d4f1f3dce2.jpg",
    "592":  "/assets/img/uid_592.41f37f567a7b.jpg",
    "559":  "/assets/img/uid_559.87c9d5a5a0c9.jpg",
    "764":  "/assets/img/uid_764.8ea94857e862.jpg",
    "747":  "/assets/img/uid_747.f02f2629d97c.jpg",
    "263":  "/assets/img/uid_263.e610a04c95e7.jpg",
    "755":  "/assets/img/uid_755.3ad5704dfc5d.jpg",
    "622":  "/assets/img/uid_622.1aaea9f62a26.jpg",
    "321":  "/assets/img/uid_321.11a938e759c8.jpg",
    "117":  "/assets/img/uid_117.16dd55b32695.jpg",
    "672":  "/assets/img/uid_672.6f3e9e45be82.jpg",
    "081":  "/assets/img/uid_081.22b7d959fa74.jpg",
    "042":  "/assets/img/uid_042.630dc7fa97ab.jpg",
    "105":  "/assets/img/uid_105.a3e7b9a7e116.jpg",
    "093":  "/assets/img/uid_093.ad63d08d345b.jpg",
    "407":  "/assets/img/uid_407.820bd8867aaa.jpg",
    "772":  "/assets/img/uid_772.b81652146229.jpg"
};
// Verified editorial Vietnamese food photography only (never UI mockups/screenshots)
const FOOD_FALLBACK_KEYS = ['298', '304', '310', '470', '034'] as const;
const FOOD_FALLBACK_URLS = FOOD_FALLBACK_KEYS.map((k) => IMAGE_MAP[k]).filter(Boolean);

function hashPick(seed?: string): string {
  if (!seed || FOOD_FALLBACK_URLS.length === 0) return IMAGE_MAP['298'] || '';
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return FOOD_FALLBACK_URLS[h % FOOD_FALLBACK_URLS.length] || IMAGE_MAP['298'] || '';
}

export function dishImageUrl(key?: string | null, seed?: string): string {
  if (!key) return hashPick(seed);
  const raw = String(key).trim();
  if (raw.startsWith('/api/v1/media/') || raw.startsWith('/') || /^https?:\/\//i.test(raw)) {
    return raw;
  }
  const clean = raw.replace(/^uid_/, '');
  if (clean && IMAGE_MAP[clean] && (FOOD_FALLBACK_KEYS as readonly string[]).includes(clean)) {
    return IMAGE_MAP[clean];
  }
  if (clean === '477' && IMAGE_MAP['477']) return IMAGE_MAP['477'];
  return hashPick(seed || clean);
}
export function getDishImage(key?: string | null, dishId?: string): string {
  return dishImageUrl(key, dishId);
}
