export const IMAGE_MAP: Record<string, string> = {
  "048": "/assets/img/uid_048.0e9e0e585dac.jpg",
  "342": "/assets/img/uid_342.f118ff2df36b.jpg",
  "484": "/assets/img/uid_484.1a26e326af7a.jpg",
  "760": "/assets/img/uid_760.4849cccb47dd.jpg",
  "310": "/assets/img/uid_310.8e9342078dbf.jpg",
  "045": "/assets/img/uid_045.8469781b2964.jpg",
  "652": "/assets/img/uid_652.de6e50859fba.jpg",
  "034": "/assets/img/uid_034.6adb56742c7b.jpg",
  "412": "/assets/img/uid_412.32690ec810e4.jpg",
  "477": "/assets/img/uid_477.b67084986e12.jpg",
  "768": "/assets/img/uid_768.4a8819ba78b3.jpg",
  "417": "/assets/img/uid_417.15031b65a26f.jpg",
  "304": "/assets/img/uid_304.e0c9aa7b9f06.jpg",
  "697": "/assets/img/uid_697.aadf22082fd7.jpg",
  "298": "/assets/img/uid_298.b43988b130d9.jpg",
  "402": "/assets/img/uid_402.cd5ae8fcf2c7.jpg",
  "470": "/assets/img/uid_470.a96d3b52a3eb.jpg",
  "751": "/assets/img/uid_751.f8d4f1f3dce2.jpg",
  "592": "/assets/img/uid_592.41f37f567a7b.jpg",
  "559": "/assets/img/uid_559.87c9d5a5a0c9.jpg",
  "764": "/assets/img/uid_764.8ea94857e862.jpg",
  "747": "/assets/img/uid_747.f02f2629d97c.jpg",
  "263": "/assets/img/uid_263.e610a04c95e7.jpg",
  "755": "/assets/img/uid_755.3ad5704dfc5d.jpg",
  "622": "/assets/img/uid_622.1aaea9f62a26.jpg",
  "321": "/assets/img/uid_321.11a938e759c8.jpg",
  "117": "/assets/img/uid_117.16dd55b32695.jpg",
  "672": "/assets/img/uid_672.6f3e9e45be82.jpg",
  "081": "/assets/img/uid_081.22b7d959fa74.jpg",
  "042": "/assets/img/uid_042.630dc7fa97ab.jpg",
  "105": "/assets/img/uid_105.a3e7b9a7e116.jpg",
  "093": "/assets/img/uid_093.ad63d08d345b.jpg",
  "407": "/assets/img/uid_407.820bd8867aaa.jpg",
  "772": "/assets/img/uid_772.b81652146229.jpg",
};

// 22 curated Vietnamese editorial culinary photographs (never UI mockups or recycled Phở)
export const DISH_ARCHETYPE_PHOTOS: Record<string, string> = {
  pho: IMAGE_MAP["298"],
  com_tam: IMAGE_MAP["304"],
  bun_bo_hue: IMAGE_MAP["310"],
  banh_mi: IMAGE_MAP["470"],
  canh_chua: "/assets/dishes/canh_chua.jpg",
  canh_nha: "/assets/dishes/canh_chua.jpg",
  rau_xao_luoc: "/assets/dishes/rau_xao_luoc.jpg",
  nem_ran_cha_gio: "/assets/dishes/nem_ran_cha_gio.jpg",
  goi_cuon_nom: "/assets/dishes/goi_cuon_nom.jpg",
  bun_cha_thit_nuong: "/assets/dishes/bun_cha_thit_nuong.jpg",
  bun_rieu_hai_san: "/assets/dishes/bun_rieu_hai_san.jpg",
  hu_tieu_banh_canh: "/assets/dishes/hu_tieu_banh_canh.jpg",
  mi_quang_cao_lau: "/assets/dishes/mi_quang_cao_lau.jpg",
  banh_xeo_khot: "/assets/dishes/banh_xeo_khot.jpg",
  banh_cuon_hue: "/assets/dishes/banh_cuon_hue.jpg",
  com_nha_kho: "/assets/dishes/com_nha_kho.jpg",
  com_ga_chien: "/assets/dishes/com_ga_chien.jpg",
  xoi_chao: "/assets/dishes/xoi_chao.jpg",
  nuong_chao: "/assets/dishes/nuong_chao.jpg",
  che_dessert: "/assets/dishes/che_dessert.jpg",
  ca_phe_vn: "/assets/dishes/ca_phe_vn.jpg",
  tra_nuoc_mat: "/assets/dishes/tra_nuoc_mat.jpg",
};

const LEGACY_FOOD_KEYS = ["298", "304", "310", "470", "034"] as const;

const MEAL_FALLBACK_POOL = [
  DISH_ARCHETYPE_PHOTOS.pho,
  DISH_ARCHETYPE_PHOTOS.com_tam,
  DISH_ARCHETYPE_PHOTOS.bun_bo_hue,
  DISH_ARCHETYPE_PHOTOS.banh_mi,
  DISH_ARCHETYPE_PHOTOS.canh_chua,
  DISH_ARCHETYPE_PHOTOS.bun_cha_thit_nuong,
  DISH_ARCHETYPE_PHOTOS.com_nha_kho,
  DISH_ARCHETYPE_PHOTOS.banh_xeo_khot,
  DISH_ARCHETYPE_PHOTOS.mi_quang_cao_lau,
  DISH_ARCHETYPE_PHOTOS.hu_tieu_banh_canh,
  DISH_ARCHETYPE_PHOTOS.nem_ran_cha_gio,
  DISH_ARCHETYPE_PHOTOS.goi_cuon_nom,
  DISH_ARCHETYPE_PHOTOS.com_ga_chien,
  DISH_ARCHETYPE_PHOTOS.banh_cuon_hue,
  DISH_ARCHETYPE_PHOTOS.bun_rieu_hai_san,
  DISH_ARCHETYPE_PHOTOS.xoi_chao,
  DISH_ARCHETYPE_PHOTOS.nuong_chao,
  DISH_ARCHETYPE_PHOTOS.rau_xao_luoc,
];

function foldVi(input: string): string {
  return String(input || "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function inferDishArchetype(name?: string | null): string | null {
  if (!name) return null;
  const s = foldVi(name);
  if (!s) return null;

  // 1. Drinks & Vietnamese desserts
  if (/(ca phe|bac xiu|caphe|espresso|phin)/.test(s)) return "ca_phe_vn";
  if (/(tra |tra$|nuoc mia|rau ma|sinh to|nuoc ep|chanh muoi|nuoc sam|sua dau nanh|sua bap|da me|yaourt|sua chua)/.test(s)) {
    return "tra_nuoc_mat";
  }
  if (/(^che | che |banh flan|tau hu|tao pho|banh chuoi|banh da lon|banh bo|banh troi|suong sa|kem bo|kem xoi)/.test(s)) {
    return "che_dessert";
  }

  // 2. Canh & Soups
  if (/canh chua/.test(s)) return "canh_chua";
  if (/(^canh | canh |^sup | sup |canh cua|canh rau|canh bi|canh kho qua|canh mong toi|canh ngao|canh chua)/.test(s)) {
    return "canh_nha";
  }

  // 3. Vegetables (boiled / stir-fried)
  if (/(rau muong|bap cai|rau cu|rau luoc|rau xao|cai thia|cai ngot|bong cai|su hao|su su|bi xanh|muop|dau que|dau bap|ca tim|mang xao|gia xao|nam xao)/.test(s)) {
    return "rau_xao_luoc";
  }

  // 4. Crispy fried rolls & cakes
  if (/(nem ran|nem chua ran|cha gio|banh ran|banh goi|banh tom|ram cuon|cha ram|hoanh thanh chien|banh cong)/.test(s)) {
    return "nem_ran_cha_gio";
  }

  // 5. Fresh rolls & salads
  if (/(goi cuon|pho cuon|bo bia|cuon diep|^goi |^nom | goi | nom |salad)/.test(s)) {
    return "goi_cuon_nom";
  }

  // 6. Signature noodle dishes
  if (/bun bo hue|bun bo /.test(s)) return "bun_bo_hue";
  if (/(^pho\b|pho bo|pho ga|pho tai|pho tron|pho xao)/.test(s)) return "pho";
  if (/(bun cha|bun thit nuong|bun dau|bun nem|banh hoi|bun tron)/.test(s)) return "bun_cha_thit_nuong";
  if (/(bun rieu|bun oc|bun ca|bun mam|bun thai|banh da cua|bun moc|bun thang|bun mang|bun hai san|bun suon)/.test(s)) {
    return "bun_rieu_hai_san";
  }
  if (/(hu tieu|banh canh|mien |mi van than|mi hoanh thanh|mi vit|mi xao|nui )/.test(s)) {
    return "hu_tieu_banh_canh";
  }
  if (/(mi quang|cao lau)/.test(s)) return "mi_quang_cao_lau";

  // 7. Bánh mì, Bánh xèo, Bánh cuốn & Huế cakes
  if (/banh mi/.test(s)) return "banh_mi";
  if (/(banh xeo|banh khot|banh khoai|banh can)/.test(s)) return "banh_xeo_khot";
  if (/(banh cuon|banh uot|banh beo|banh bot loc|banh nam|banh it|banh duc|banh gio|banh chung|banh tet|banh bao)/.test(s)) {
    return "banh_cuon_hue";
  }

  // 8. Rice, Sticky Rice & Porridge
  if (/com chay|chay/.test(s) && !/(canh|bun|pho|mi|banh|goi|che)/.test(s)) return "nem_ran_cha_gio";
  if (/com tam/.test(s)) return "com_tam";
  if (/(com ga|com chien|com rang|com hen|com niu)/.test(s)) return "com_ga_chien";
  if (/(^xoi\b| xoi |^chao\b| chao )/.test(s)) return "xoi_chao";
  if (/(ca kho|thit kho|bo kho|bo ham|ga kho|suon xao|suon rim|tom rim|dau hu|dau phu|trung chien|trung duc|trung op|ba chi|thit luoc|ca chien|ca sot|cha ca|com |mam com|ga luoc|vit kho|bo xao)/.test(s)) {
    return "com_nha_kho";
  }

  // 9. Grilled / Skillet / Hotpot / Street food
  if (/(bo la lot|nem nuong|bo nuong|thit nuong|ga nuong|cha nuong|nuong|lau |oc |banh trang|pha lau|bo ne)/.test(s)) {
    return "nuong_chao";
  }

  return null;
}

function hashPick(seed?: string): string {
  if (!seed || MEAL_FALLBACK_POOL.length === 0) return DISH_ARCHETYPE_PHOTOS.pho;
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return MEAL_FALLBACK_POOL[h % MEAL_FALLBACK_POOL.length] || DISH_ARCHETYPE_PHOTOS.pho;
}

export function dishImageUrl(key?: string | null, seed?: string, dishName?: string | null): string {
  const raw = key ? String(key).trim() : "";

  // 1. Real uploaded media or explicit asset/HTTP URL always wins
  if (raw && (raw.startsWith("/api/v1/media/") || raw.startsWith("/") || /^https?:\/\//i.test(raw))) {
    return raw;
  }

  // 2. Named archetype key (e.g. 'canh_chua', 'banh_xeo_khot')
  if (raw && DISH_ARCHETYPE_PHOTOS[raw]) {
    return DISH_ARCHETYPE_PHOTOS[raw];
  }

  // 3. Semantic match from dishName overrides recycled legacy placeholder keys (298/304/310/470/034)
  if (dishName) {
    const inferred = inferDishArchetype(dishName);
    if (inferred && DISH_ARCHETYPE_PHOTOS[inferred]) {
      return DISH_ARCHETYPE_PHOTOS[inferred];
    }
  }

  // 4. Verified legacy food keys or restaurant photo
  const clean = raw.replace(/^uid_/, "");
  if (clean && IMAGE_MAP[clean] && (LEGACY_FOOD_KEYS as readonly string[]).includes(clean)) {
    return IMAGE_MAP[clean];
  }
  if (clean === "477" && IMAGE_MAP["477"]) return IMAGE_MAP["477"];

  // 5. Diverse deterministic fallback across all real Vietnamese food photos
  return hashPick(dishName || seed || clean);
}

export function getDishImage(key?: string | null, dishId?: string, dishName?: string | null): string {
  return dishImageUrl(key, dishId, dishName);
}

/** Deterministic local Vietnamese food photo fallback when an uploaded or external image fails to load. */
export function fallbackDishImage(seed?: string, dishName?: string | null): string {
  if (dishName) {
    const inferred = inferDishArchetype(dishName);
    if (inferred && DISH_ARCHETYPE_PHOTOS[inferred]) return DISH_ARCHETYPE_PHOTOS[inferred];
  }
  return hashPick(dishName || seed);
}

/** Loop-safe React onError handler for dish & restaurant <img> tags. */
export function handleFoodImgError(
  e: { currentTarget: HTMLImageElement },
  seed?: string,
  dishName?: string | null
): void {
  const img = e.currentTarget;
  if (img.dataset.fb === "1") return;
  img.dataset.fb = "1";
  const next = fallbackDishImage(seed, dishName);
  if (img.src !== next) img.src = next;
}
