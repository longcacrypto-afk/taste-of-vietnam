export interface RawIngredient {
  name: string;
  quantity?: number;
  amount?: number | null;
  unit?: string;
  note?: string;
  display?: string;
}

export interface GroupedIngredientItem {
  idx: number;
  raw: RawIngredient;
  displayName: string;
  qtyText: string;
}

export interface IngredientGroup {
  id: string;
  label: string;
  isPrimary: boolean;
  items: GroupedIngredientItem[];
}

export interface RawStep {
  step?: number;
  step_no?: number;
  title?: string;
  text?: string;
  duration_min?: number;
}

export function formatIngredientQty(ing: RawIngredient): string {
  if (ing.display) return ing.display;
  if (ing.amount != null && Number.isFinite(Number(ing.amount))) {
    return `${ing.amount} ${ing.unit || ''}`.trim();
  }
  if (ing.quantity) return `${ing.quantity} ${ing.unit || ''}`.trim();
  return ing.note || 'vừa đủ';
}

const PREFIX_GROUP_RULES: Array<{ re: RegExp; id: string; label: string }> = [
  { re: /^(?:phần\s+)?(?:nước\s+)?sốt\s*[:\-–]\s*/i, id: 'sauce', label: 'Phần sốt' },
  { re: /^(?:phần\s+)?nước\s+chấm\s*[:\-–]\s*/i, id: 'dipping', label: 'Nước chấm' },
  { re: /^(?:phần\s+)?nước\s+dùng\s*[:\-–]\s*/i, id: 'broth', label: 'Nước dùng' },
  { re: /^(?:phần\s+)?(?:gia\s+vị\s+)?ướp(?:\s+[^:\-–]{1,18})?\s*[:\-–]\s*/i, id: 'marinade', label: 'Gia vị ướp' },
  { re: /^(?:phần\s+)?nhân\s*[:\-–]\s*/i, id: 'filling', label: 'Phần nhân' },
  { re: /^(?:phần\s+)?vỏ(?:\s+bánh)?\s*[:\-–]\s*/i, id: 'wrapper', label: 'Phần vỏ' },
  { re: /^(?:đồ\s+)?ăn\s+kèm\s*[:\-–]\s*/i, id: 'side', label: 'Ăn kèm' },
  { re: /^(?:phần\s+)?topping\s*[:\-–]\s*/i, id: 'topping', label: 'Topping' },
];

const PAREN_SUFFIX_RULES: Array<{ re: RegExp; id: string; label: string }> = [
  { re: /\s*\((?:[^)]*(?:sốt|nước sốt)[^)]*)\)\s*$/i, id: 'sauce', label: 'Phần sốt' },
  { re: /\s*\((?:[^)]*(?:nước chấm|pha mắm)[^)]*)\)\s*$/i, id: 'dipping', label: 'Nước chấm' },
  { re: /\s*\((?:[^)]*ướp[^)]*)\)\s*$/i, id: 'marinade', label: 'Gia vị ướp' },
  { re: /\s*\((?:[^)]*(?:ăn kèm|trang trí)[^)]*)\)\s*$/i, id: 'side', label: 'Ăn kèm' },
];

const SEASONING_RE =
  /(?:^|\b)(muối|đường|hạt nêm|bột ngọt|mì chính|nước mắm|nước tương|xì dầu|hắc xì dầu|dầu hào|dầu ăn|dầu điều|màu điều|tương ớt|tương cà|sốt tương|sa tế|giấm|dấm|tiêu|ngũ vị hương|bột nghệ|bột cà ri|bột ớt|rượu nấu ăn|rượu trắng|mật ong|nước màu|hành tím|hành khô|tỏi|gừng|sả|ớt|chanh|tắc|lá chanh|quế|hồi|thảo quả|đinh hương|hạt mùi|mắm tôm|mắm ruốc|mè rang|vừng|hành lá|ngò rí|rau mùi)(?:\b|$)/i;

const MAIN_PROTEIN_STARCH_RE =
  /(thịt|sườn|ba chỉ|nạc|bò|gà|đùi gà|cánh gà|vịt|heo|lợn|cá|tôm|cua|ghẹ|ốc|mực|hàu|chả|giò|nem|trứng|đậu hũ|đậu phụ|cơm|gạo|nếp|bún|phở|mì|miến|hủ tiếu|bánh tráng|bánh mì|bánh canh|bánh phở|bột gạo|bột năng|bột mì|xương|sữa|cốt dừa|trà|cà phê|xoài|dưa hấu|chuối|khoai|đậu xanh|đậu đỏ|hạt sen|khổ qua|mướp đắng|dọc mùng|măng|nấm)/i;

function capitalizeFirst(s: string): string {
  const clean = s.trim();
  if (!clean) return clean;
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * Automatically organizes long ingredient lists into clean culinary groups
 * (e.g., Nguyên liệu chính, Phần sốt, Gia vị ướp, Gia vị & nêm nếm) and strips
 * repetitive prefixes like "Sốt: " so recipes with 15-30 items read effortlessly.
 */
export function groupIngredients(ingredients: RawIngredient[]): IngredientGroup[] {
  if (!ingredients.length) return [];

  // Short recipes (<= 6 items) stay as one clean ungrouped list
  if (ingredients.length <= 6) {
    return [
      {
        id: 'main',
        label: 'Nguyên liệu',
        isPrimary: true,
        items: ingredients.map((raw, idx) => ({
          idx,
          raw,
          displayName: raw.name,
          qtyText: formatIngredientQty(raw),
        })),
      },
    ];
  }

  const buckets = new Map<string, IngredientGroup>();
  const ensureBucket = (id: string, label: string, isPrimary: boolean) => {
    let g = buckets.get(id);
    if (!g) {
      g = { id, label, isPrimary, items: [] };
      buckets.set(id, g);
    }
    return g;
  };

  ingredients.forEach((raw, idx) => {
    const originalName = (raw.name || '').trim();
    const qtyText = formatIngredientQty(raw);

    // 1. Explicit prefix ("Sốt: hành tím băm" -> group "Phần sốt", name "Hành tím băm")
    for (const rule of PREFIX_GROUP_RULES) {
      if (rule.re.test(originalName)) {
        const cleaned = capitalizeFirst(originalName.replace(rule.re, ''));
        ensureBucket(rule.id, rule.label, false).items.push({
          idx,
          raw,
          displayName: cleaned || originalName,
          qtyText,
        });
        return;
      }
    }

    // 2. Explicit parenthetical role ("Bột ngọt (ướp cơm)" -> group "Gia vị ướp")
    for (const rule of PAREN_SUFFIX_RULES) {
      if (rule.re.test(originalName)) {
        const cleaned = capitalizeFirst(originalName.replace(rule.re, ''));
        ensureBucket(rule.id, rule.label, false).items.push({
          idx,
          raw,
          displayName: cleaned || originalName,
          qtyText,
        });
        return;
      }
    }

    // 3. Classify into Main vs Seasonings/Aromatics
    const isMain = MAIN_PROTEIN_STARCH_RE.test(originalName);
    const isSeasoning = !isMain && SEASONING_RE.test(originalName);
    if (isSeasoning) {
      ensureBucket('seasoning', 'Gia vị & nêm nếm', false).items.push({
        idx,
        raw,
        displayName: originalName,
        qtyText,
      });
    } else {
      ensureBucket('main', 'Nguyên liệu chính', true).items.push({
        idx,
        raw,
        displayName: originalName,
        qtyText,
      });
    }
  });

  // Sort groups in natural cooking order
  const order = ['main', 'broth', 'filling', 'wrapper', 'marinade', 'sauce', 'dipping', 'side', 'topping', 'seasoning'];
  const list = [...buckets.values()].sort((a, b) => {
    const ia = order.indexOf(a.id);
    const ib = order.indexOf(b.id);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  // Merge tiny 1-item secondary buckets into seasoning/main to avoid visual fragmentation
  if (list.length > 1) {
    const mainGroup = list.find((g) => g.isPrimary) || list[0];
    mainGroup.isPrimary = true;
    const filtered: IngredientGroup[] = [];
    for (const g of list) {
      if (!g.isPrimary && g.items.length === 1 && g.id !== 'seasoning') {
        const target = list.find((x) => x.id === 'seasoning') || mainGroup;
        if (target !== g) {
          target.items.push(...g.items);
          continue;
        }
      }
      filtered.push(g);
    }
    return filtered;
  }

  return list;
}

/**
 * Truncates text cleanly on word boundaries (never chopping mid-word like "dầu hào, ch").
 */
export function cleanTruncateWords(raw: string, maxLen: number): string {
  const s = (raw || '').replace(/\s+/g, ' ').trim();
  if (!s || s.length <= maxLen) return s;
  const slice = s.slice(0, maxLen);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace > Math.floor(maxLen * 0.55) ? slice.slice(0, lastSpace) : slice;
  return cut.replace(/[,;:\-–\s]+$/, '') + '…';
}

/**
 * Returns true ONLY when `step.title` is a genuine distinct heading (e.g. editorial recipes like
 * "Nướng gia vị & Đun nước dùng") rather than a prefix copy of `step.text` (common in imported recipes).
 */
export function hasDistinctStepTitle(step: RawStep): boolean {
  const rawTitle = (step.title || '').replace(/\s+/g, ' ').trim();
  const rawText = (step.text || '').replace(/\s+/g, ' ').trim();
  if (!rawTitle) return false;
  if (!rawText) return true;
  const nt = rawTitle.replace(/[….。,;:\s]+$/, '').toLowerCase();
  const nx = rawText.replace(/[….。,;:\s]+$/, '').toLowerCase();
  if (!nt) return false;
  const probeLen = Math.min(18, nt.length);
  if (nx.startsWith(nt.slice(0, probeLen))) return false;
  if (nt.startsWith(nx.slice(0, Math.min(18, nx.length)))) return false;
  return true;
}

/**
 * Produces a concise, non-redundant step title for compact 30s summary cards and step lists.
 * Never chops mid-word like "dầu hào, ch".
 */
export function buildCleanStepTitle(step: RawStep, idx: number, maxLen = 46): string {
  const rawTitle = (step.title || '').replace(/\s+/g, ' ').trim();
  const rawText = (step.text || '').replace(/\s+/g, ' ').trim();

  if (rawTitle && hasDistinctStepTitle(step) && rawTitle.length <= maxLen) {
    return rawTitle;
  }

  const source = rawText || rawTitle;
  if (!source) return `Bước ${idx + 1}`;

  // Prefer the first natural clause before colon, semicolon, period, or long comma-list
  const firstClause = source.split(/[.;:]/)[0]?.trim() || source;
  if (firstClause.length <= maxLen) {
    return firstClause.replace(/[,;:\-–\s]+$/, '');
  }

  // If the first clause has a short comma-separated opener (e.g. "Tráng chảo nóng với dầu rồi đổ bớt, đánh tơi...")
  const beforeComma = firstClause.split(',')[0]?.trim() || firstClause;
  if (beforeComma.length >= 14 && beforeComma.length <= maxLen) {
    return beforeComma;
  }

  return cleanTruncateWords(firstClause, maxLen);
}

/**
 * Picks the 4-5 most important hero ingredients for the 1-line TL;DR summary
 * (skipping pantry seasonings like salt/oil when main ingredients exist).
 */
export function pickCoreSummaryIngredients(ingredients: RawIngredient[], limit = 5): {
  core: string[];
  extraCount: number;
} {
  if (ingredients.length <= limit) {
    return { core: ingredients.map((i) => i.name), extraCount: 0 };
  }
  const groups = groupIngredients(ingredients);
  const primary = groups.find((g) => g.isPrimary)?.items || [];
  const picked: string[] = [];
  const seen = new Set<string>();

  for (const item of primary) {
    const key = item.displayName.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      picked.push(item.displayName);
      if (picked.length >= limit) break;
    }
  }
  if (picked.length < Math.min(4, limit)) {
    for (const ing of ingredients) {
      const key = ing.name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        picked.push(ing.name);
        if (picked.length >= limit) break;
      }
    }
  }
  return {
    core: picked,
    extraCount: Math.max(0, ingredients.length - picked.length),
  };
}

export interface BaseSubRecipeRef {
  id: string;
  name: string;
}

function normVi(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const SUB_RECIPE_ALIASES: Record<string, string[]> = {
  'nuoc mau': ['nuoc hang', 'nuoc mau duong', 'nuoc mau dua'],
  'nuoc mam chua ngot': ['nuoc mam pha', 'nuoc mam cham', 'nuoc mam toi ot'],
  'do chua': ['cu cai ca rot ngam chua', 'dua gop'],
  'hanh phi': ['hanh tim phi', 'hanh kho phi'],
  'mo hanh': ['dau hanh'],
  'sa te': ['sa te ot', 'sa te tom'],
  'muoi ot xanh': ['muoi cham hai san'],
  'nuoc cot dua': ['cot dua'],
  'nuoc dung xuong heo': ['nuoc leo xuong', 'nuoc ham xuong'],
  'nuoc dung rau cu chay': ['nuoc dung chay'],
};

/**
 * Matches an ingredient name against available base sub-recipes (e.g. MCP-B001..B024)
 * so users can tap "Cách pha ↗" without leaving the dish they are cooking.
 */
export function matchAllBaseSubRecipes(
  text: string,
  baseDishes: BaseSubRecipeRef[],
  currentDishId?: string
): BaseSubRecipeRef[] {
  const ing = normVi(text);
  if (!ing || ing.length < 4 || !baseDishes.length) return [];
  const matches: BaseSubRecipeRef[] = [];
  for (const base of baseDishes) {
    if (!base.id || base.id === currentDishId) continue;
    const bn = normVi(base.name);
    if (!bn || bn.length < 4) continue;
    if (ing.includes(bn)) {
      matches.push(base);
      continue;
    }
    const aliases = SUB_RECIPE_ALIASES[bn];
    if (aliases && aliases.some((al) => ing.includes(al))) {
      matches.push(base);
    }
  }
  return matches;
}

export function matchBaseSubRecipe(
  ingredientName: string,
  baseDishes: BaseSubRecipeRef[],
  currentDishId?: string
): BaseSubRecipeRef | null {
  return matchAllBaseSubRecipes(ingredientName, baseDishes, currentDishId)[0] || null;
}

export type CatalogItemKind = 'main' | 'soup' | 'snack' | 'drink' | 'ingredient_base';

export interface CatalogKindMeta {
  kind: CatalogItemKind;
  label: string;
  shortLabel: string;
  icon: string;
}

export const CATALOG_KIND_META: Record<CatalogItemKind, CatalogKindMeta> = {
  main: { kind: 'main', label: 'Món chính', shortLabel: 'Món chính', icon: '🍽' },
  soup: { kind: 'soup', label: 'Món nước', shortLabel: 'Món nước', icon: '🍜' },
  snack: { kind: 'snack', label: 'Ăn vặt', shortLabel: 'Ăn vặt', icon: '🍡' },
  drink: { kind: 'drink', label: 'Đồ uống', shortLabel: 'Đồ uống', icon: '🥤' },
  ingredient_base: { kind: 'ingredient_base', label: 'Công thức nền', shortLabel: 'Công thức nền', icon: '🧪' },
};

/**
 * Classifies any catalog record strictly from real DB metadata so Explore cleanly
 * separates full meals, soups, snacks, drinks, and base sauces/stocks.
 */
export function classifyCatalogItem(d: {
  id?: string;
  dish_id?: string;
  name?: string;
  dish_name?: string;
  category?: string;
  is_soup?: boolean;
  meal_slots?: string[];
  tags?: string[];
  recipe_meta?: { group_type?: string };
}): CatalogItemKind {
  const id = String(d.dish_id || d.id || '').toUpperCase();
  const group = d.recipe_meta?.group_type;
  const tags = Array.isArray(d.tags) ? d.tags : [];
  const slots = Array.isArray(d.meal_slots) ? d.meal_slots : [];

  if (id.startsWith('MCP-B') || group === 'ingredient_base' || tags.includes('Nguyên liệu cơ bản')) {
    return 'ingredient_base';
  }
  if (d.category === 'drink' || id.startsWith('MCP-N') || group === 'drink' || tags.includes('Đồ uống')) {
    return 'drink';
  }
  if (
    id.startsWith('MCP-A') ||
    group === 'snack' ||
    tags.includes('Ăn vặt') ||
    (slots.length === 1 && slots[0] === 'snack')
  ) {
    return 'snack';
  }
  if (d.is_soup === true || group === 'soup' || tags.includes('Món nước')) {
    return 'soup';
  }
  const nm = normVi(d.name || d.dish_name || '');
  if (/(^|\b)(pho|bun bo|bun rieu|bun oc|bun thang|bun mam|bun cha ca|canh |sup |chao |lau |hu tieu|banh canh|bo kho)\b/.test(nm)) {
    return 'soup';
  }
  return 'main';
}


