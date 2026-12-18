// M20 — Bếp sáng tạo & tip VietQR (M20-S01 community feed, M20-S02 tip an author).
// The recipes themselves are core data (repo.listRecipes/createRecipe/likeRecipe/tipRecipe,
// table community_recipes). This module adds only what was missing:
//  - GET /community/recipes: + q / max_minutes filters, is_demo for the seeded sample recipes,
//    liked_by_me and payout_ready (author saved a bank account). Shape stays { total, recipes }.
//  - POST /community/recipes/:id/like: one like per account (repeat = no change).
//  - GET/PUT /community/payout-account: the author's own bank account for tips.
//  - POST /community/recipes/:id/tip-intent → a pending tip with a VietQR (paymentService)
//    to the author's account; without an account the QR is sandbox (not payable).
//  - POST /community/tips/:id/confirm: the tipper says they transferred → the core counter
//    (repo.tipRecipe) goes up, marked "người ủng hộ tự xác nhận, chưa đối soát ngân hàng".
//    Nothing is ever confirmed with a bank; money never passes through the app.
// The legacy one-step POST /community/recipes/:id/tip stays in the core router unchanged.
import { buildVietQrTransfer, VIETQR_BANKS } from '../services/paymentService.js';
import { removeVietnameseTones } from '../services/textUtils.js';
import { inferredDishAllergens, dietConflict } from '../services/allergenLexicon.js';
import { uploadCommunityMedia } from '../services/mediaStore.js';
import { pushUserNotification } from '../services/notifyUser.js';

const M = 'M20';
const PRESETS = [10000, 20000, 50000, 100000];
const DIFFICULTY = ['Rất dễ', 'Dễ', 'Trung bình', 'Khó'];
const ALLERGEN_VOCAB = new Set(['shrimp', 'shellfish', 'shrimp_paste', 'fish', 'egg', 'soy', 'peanut', 'gluten', 'dairy']);

// Community recipes are food suggestions too (AGENTS.md rule 4): allergens are inferred from the
// title + every ingredient line (allergenLexicon, only adds) PLUS any extra_allergens declared by author.
export const recipeAllergens = (r, extra = []) => {
  const inferred = inferredDishAllergens({ name: r?.title || '', ingredients: Array.isArray(r?.ingredients) ? r.ingredients : [] });
  const declared = [...(Array.isArray(r?.extra_allergens) ? r.extra_allergens : []), ...(Array.isArray(extra) ? extra : [])]
    .filter(t => typeof t === 'string' && ALLERGEN_VOCAB.has(t));
  return [...new Set([...inferred, ...declared])];
};
export function recipeBlocked(r, profile) {
  const allergies = (profile?.hard_allergies || []).filter(t => typeof t === 'string');
  const ings = Array.isArray(r?.ingredients) ? r.ingredients.filter(i => typeof i === 'string' && i.trim()) : [];
  if (allergies.length) {
    if (!ings.length) return 'allergy_unknown';
    if (recipeAllergens(r).some(t => allergies.includes(t))) return 'allergy';
  }
  const diet = profile?.diet_mode;
  if (diet === 'vegetarian' || diet === 'vegan') {
    const lines = [r?.title || '', ...ings];
    if (lines.some(l => dietConflict(l) === 'meat')) return 'diet';
    if (diet === 'vegan' && lines.some(l => dietConflict(l) === 'egg_dairy')) return 'diet';
  }
  return null;
}

async function payoutOf(ms, userId) {
  if (!userId) return null;
  return (await ms.list(M, 'payout', { ownerId: userId }))[0] || null;
}
const pubPayout = p => p && ({ bank_bin: p.bank_bin, bank_name: VIETQR_BANKS[p.bank_bin] || p.bank_bin,
  account_number_masked: '•••• ' + String(p.account_number).slice(-4), account_name: p.account_name, updated_at: p.updated_at });
const pubTip = t => ({ tip_id: t.id, recipe_id: t.recipe_id, recipe_title: t.recipe_title, author: t.author, amount_vnd: t.amount_vnd,
  status: t.status, sandbox: t.sandbox, vietqr: t.vietqr || null, created_at: t.created_at, confirmed_at: t.confirmed_at || null,
  note: t.sandbox ? 'Sandbox: tác giả chưa khai báo tài khoản nhận, mã QR không dùng để chuyển tiền.'
    : t.status === 'CONFIRMED_BY_TIPPER' ? 'Người ủng hộ tự xác nhận đã chuyển khoản; ứng dụng không đối soát với ngân hàng.'
      : 'Quét mã bằng app ngân hàng. Tiền chuyển thẳng tới tài khoản tác giả, không qua ứng dụng.' });

export default {
  id: M,
  personalKinds: ['payout', 'tip', 'like', 'recipe_comment'],
  async routeEarly(ctx) {
    const { ms, repo, method, pathname, searchParams, userId, util } = ctx;
    if (pathname === '/api/v1/community/recipes' && method === 'GET') {
      let recipes = await repo.listRecipes();
      if (searchParams.get('tag') === 'zero_waste') recipes = recipes.filter(r => r.zero_waste_tag);
      const q = removeVietnameseTones(util.cleanText(searchParams.get('q'), 60));
      if (q) recipes = recipes.filter(r => removeVietnameseTones([r.title, r.author, r.zero_waste_tag, ...(r.ingredients || [])].join(' ')).includes(q));
      const maxMin = Number(searchParams.get('max_minutes'));
      if (Number.isFinite(maxMin) && maxMin > 0) recipes = recipes.filter(r => (r.prep_time_minutes || 0) <= maxMin);
      const likes = userId ? new Set((await ms.list(M, 'like', { ownerId: userId })).map(l => l.recipe_id)) : new Set();
      const metas = new Map((await ms.list(M, 'recipe_meta')).map(m => [m.recipe_id, m]));
      const allComments = await ms.list(M, 'recipe_comment');
      const commentCounts = new Map();
      for (const c of allComments) commentCounts.set(c.recipe_id, (commentCounts.get(c.recipe_id) || 0) + 1);
      const authors = [...new Set(recipes.map(r => r.author_id).filter(Boolean))];
      const ready = new Set();
      for (const a of authors) if (await payoutOf(ms, a)) ready.add(a);
      const profile = ctx.profile || {};
      const before = recipes.length;
      recipes = recipes.map(r => {
        const meta = metas.get(r.id);
        const extra = Array.isArray(meta?.extra_allergens) ? meta.extra_allergens : [];
        return { ...r, _meta: meta, extra_allergens: extra };
      }).filter(r => !recipeBlocked(r, profile));
      recipes = recipes.map(r => {
        const meta = r._meta;
        const { _meta, ...rest } = r;
        return {
          ...rest,
          steps: Array.isArray(rest.steps) && rest.steps.length ? rest.steps : (Array.isArray(meta?.steps) ? meta.steps : []),
          photo_url: rest.photo_url || meta?.photo_url || null,
          calories: rest.calories ?? null, allergen_tags: recipeAllergens(rest, rest.extra_allergens), is_demo: !rest.author_id, liked_by_me: likes.has(rest.id), payout_ready: !!(rest.author_id && ready.has(rest.author_id)),
          comments_count: commentCounts.get(rest.id) || 0,
          is_mine: !!(userId && rest.author_id === userId)
        };
      });
      return { status: 200, data: { total: recipes.length, recipes, tip_presets_vnd: PRESETS, hidden_by_profile: before - recipes.length,
        applied_allergies: [...(profile.hard_allergies || [])], applied_diet: ['vegetarian', 'vegan'].includes(profile.diet_mode) ? profile.diet_mode : null } };
    }
      // Community media upload (stored in persistent M9/media instead of bloating JSONB)
    if (pathname === '/api/v1/community/media' && method === 'POST') {
      if (!userId) return util.unauthorized();
      try {
        const out = await uploadCommunityMedia(repo, userId, ctx.body || {});
        return { status: 201, data: out };
      } catch (e) {
        return { status: e.status || 400, data: { error: e.message || 'Không tải được ảnh' } };
      }
    }

    // Post a recipe (replaces the core one-step POST): nothing is invented — no default calories
    // or prep time, no self-like; at least one ingredient line so allergens can be inferred.
    if (pathname === '/api/v1/community/recipes' && method === 'POST') {
      if (!userId) return util.unauthorized();
      const body = ctx.body || {};
      const title = util.cleanText(body.title, 120);
      if (title.length < 2) return util.bad('Tên công thức 2–120 ký tự');
      const ingredients = (Array.isArray(body.ingredients) ? body.ingredients : String(body.ingredients || '').split('\n'))
        .map(i => util.cleanText(i, 60)).filter(Boolean).slice(0, 30);
      if (!ingredients.length) return util.bad('Ghi ít nhất 1 nguyên liệu (mỗi dòng một thứ) để kiểm tra dị ứng');
      const prep = Number(body.prep_time_minutes);
      if (!Number.isInteger(prep) || prep < 1 || prep > 1440) return util.bad('Thời gian nấu từ 1 đến 1440 phút');
      let calories = null;
      if (body.calories !== undefined && body.calories !== null && body.calories !== '') {
        calories = Number(body.calories);
        if (!Number.isInteger(calories) || calories < 0 || calories > 10000) return util.bad('Calo mỗi phần từ 0 đến 10000 kcal (để trống nếu chưa biết)');
      }
      const difficulty = DIFFICULTY.includes(body.difficulty) ? body.difficulty : 'Dễ';
      const steps = (Array.isArray(body.steps) ? body.steps : typeof body.steps === 'string' ? body.steps.split('\n') : [])
        .map(s => util.cleanText(typeof s === 'string' ? s : s?.text || s?.title || '', 300)).filter(Boolean).slice(0, 20);
      const extraAllergens = (Array.isArray(body.extra_allergens) ? body.extra_allergens : [])
        .filter(t => typeof t === 'string' && ALLERGEN_VOCAB.has(t));
      let photoUrl = null;
      if (typeof body.photo_url === 'string' && body.photo_url.trim()) {
        const raw = body.photo_url.trim();
        if (/^\/api\/v1\/media\/[A-Za-z0-9_-]+$/.test(raw)) {
          photoUrl = raw;
        } else if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(raw)) {
          try {
            const uploaded = await uploadCommunityMedia(repo, userId, { data_url: raw, filename: `recipe-${Date.now()}.jpg` });
            photoUrl = uploaded.url;
          } catch {
            if (raw.length <= 650000) photoUrl = raw;
          }
        }
      }
      const author = util.cleanText(ctx.profile?.name || ctx.authUser?.display_name || ctx.authUser?.name, 60) || 'Thành viên cộng đồng';
      const rec = await repo.createRecipe({
        id: `CREC-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, title, author, author_id: userId, author_avatar: '👨‍🍳',
        prep_time_minutes: prep, difficulty, calories, likes_count: 0, tips_received_vnd: 0,
        zero_waste_tag: util.cleanText(body.zero_waste_tag, 40) || null, ingredients, steps });
      if (photoUrl || steps.length || extraAllergens.length) {
        await ms.insert({ module: M, kind: 'recipe_meta', ownerId: userId, data: { recipe_id: rec.id, photo_url: photoUrl, steps, extra_allergens: extraAllergens } }).catch(() => {});
      }
      return { status: 201, data: { ...rec, steps, photo_url: photoUrl, extra_allergens: extraAllergens, calories: rec.calories ?? null, allergen_tags: recipeAllergens(rec, extraAllergens), is_mine: true, is_demo: false } };
    }
    const like = pathname.match(/^\/api\/v1\/community\/recipes\/([^/]+)\/like$/);
    if (like && method === 'POST') {
      if (!userId) return util.unauthorized();
      const id = decodeURIComponent(like[1]);
      const rec = await repo.getRecipe(id);
      if (!rec) return util.notFound('Recipe not found');
      const key = `M20-LIKE-${id}-${userId}`;
      try { await ms.insert({ module: M, kind: 'like', id: key, ownerId: userId, data: { recipe_id: id } }); }
      catch (e) {
        if (e.status !== 409) throw e;
        return { status: 200, data: { id: rec.id, likes_count: rec.likes_count, liked_by_me: true, already_liked: true } };
      }
      const upd = await repo.likeRecipe(id);
      return { status: 200, data: { id: upd.id, likes_count: upd.likes_count, liked_by_me: true, already_liked: false } };
    }
    if (like && method === 'DELETE') {
      if (!userId) return util.unauthorized();
      const id = decodeURIComponent(like[1]);
      const rec = await repo.getRecipe(id);
      if (!rec) return util.notFound('Recipe not found');
      const key = `M20-LIKE-${id}-${userId}`;
      const existing = await ms.get(key);
      if (!existing) return { status: 200, data: { id: rec.id, likes_count: rec.likes_count, liked_by_me: false, already_unliked: true } };
      await ms.remove(key);
      const upd = typeof repo.unlikeRecipe === 'function' ? await repo.unlikeRecipe(id) : rec;
      return { status: 200, data: { id: upd.id, likes_count: upd.likes_count, liked_by_me: false, already_unliked: false } };
    }

    const commentsM = pathname.match(/^\/api\/v1\/community\/recipes\/([^/]+)\/comments$/);
    if (commentsM && method === 'GET') {
      const id = decodeURIComponent(commentsM[1]);
      const rec = await repo.getRecipe(id);
      if (!rec) return util.notFound('Recipe not found');
      const items = (await ms.list(M, 'recipe_comment', { where: c => c.recipe_id === id }))
        .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
        .slice(0, 60)
        .map(c => ({ id: c.id, recipe_id: c.recipe_id, author: c.author, text: c.text, is_mine: !!(userId && c.owner_id === userId), created_at: c.created_at }));
      return { status: 200, data: { recipe_id: id, total: items.length, items } };
    }
    if (commentsM && method === 'POST') {
      if (!userId) return util.unauthorized();
      const id = decodeURIComponent(commentsM[1]);
      const rec = await repo.getRecipe(id);
      if (!rec) return util.notFound('Recipe not found');
      const text = util.cleanText(ctx.body?.text, 400);
      if (text.length < 2) return util.bad('Bình luận cần từ 2 đến 400 ký tự');
      const author = util.cleanText(ctx.profile?.name || ctx.authUser?.display_name || ctx.authUser?.name, 60) || 'Thành viên cộng đồng';
      const saved = await ms.insert({ module: M, kind: 'recipe_comment', ownerId: userId, data: { recipe_id: id, author, text } });
      if (rec.author_id && rec.author_id !== userId) {
        await pushUserNotification(repo, rec.author_id, {
          slot: 'community',
          title: `💬 ${author} vừa bình luận công thức của bạn`,
          body: `"${text.slice(0, 120)}" — trên món ${rec.title}`,
          link: '/community?tab=kitchen',
          meta: { type: 'recipe_comment', recipe_id: id, comment_id: saved.id }
        });
      }
      return { status: 201, data: { id: saved.id, recipe_id: id, author, text, is_mine: true, created_at: saved.created_at } };
    }
    const delCommentM = pathname.match(/^\/api\/v1\/community\/recipes\/([^/]+)\/comments\/([^/]+)$/);
    if (delCommentM && method === 'DELETE') {
      if (!userId) return util.unauthorized();
      const recipeId = decodeURIComponent(delCommentM[1]);
      const commentId = decodeURIComponent(delCommentM[2]);
      const c = await ms.get(commentId);
      if (!c || c.module !== M || c.kind !== 'recipe_comment' || c.recipe_id !== recipeId) return util.notFound('Không tìm thấy bình luận');
      const rec = await repo.getRecipe(recipeId).catch(() => null);
      const canDelete = c.owner_id === userId || (rec && rec.author_id === userId) || ctx.authUser?.role === 'super_admin';
      if (!canDelete) return util.forbidden('Chỉ người viết bình luận, tác giả bài viết hoặc quản trị viên mới xóa được');
      await ms.remove(c.id);
      return { status: 200, data: { deleted: true, id: c.id, recipe_id: recipeId } };
    }
    return null;
  },
  async route(ctx) {
    const { ms, repo, method, pathname, body, userId, util } = ctx;
    if (!pathname.startsWith('/api/v1/community/')) return null;

    const one = pathname.match(/^\/api\/v1\/community\/recipes\/([^/]+)$/);
    if (one && method === 'GET') {
      const r = await repo.getRecipe(decodeURIComponent(one[1]));
      if (!r) return util.notFound('Recipe not found');
      const tips = (await ms.list(M, 'tip', { where: t => t.recipe_id === r.id && t.status === 'CONFIRMED_BY_TIPPER' }));
      const meta = (await ms.list(M, 'recipe_meta', { where: m => m.recipe_id === r.id }))[0] || null;
      const blocked = recipeBlocked(r, ctx.profile || {});
      const steps = Array.isArray(r.steps) && r.steps.length ? r.steps : (Array.isArray(meta?.steps) ? meta.steps : []);
      return { status: 200, data: { ...r, steps, photo_url: r.photo_url || meta?.photo_url || null, calories: r.calories ?? null, allergen_tags: recipeAllergens(r), is_demo: !r.author_id, payout_ready: !!(await payoutOf(ms, r.author_id)), confirmed_tip_count: tips.length, tip_presets_vnd: PRESETS,
        ...(blocked ? { profile_warning: blocked === 'diet' ? 'Công thức có nguyên liệu không hợp chế độ ăn của bạn.' : 'Công thức có nguyên liệu bạn khai báo dị ứng (hoặc chưa ghi nguyên liệu) — đừng nấu theo.' } : {}) } };
    }

    if (pathname === '/api/v1/community/payout-account') {
      if (!userId) return util.unauthorized();
      const cur = await payoutOf(ms, userId);
      if (method === 'GET') return { status: 200, data: { payout: pubPayout(cur), banks: VIETQR_BANKS } };
      if (method === 'DELETE') { if (cur) await ms.remove(cur.id); return { status: 200, data: { deleted: !!cur } }; }
      if (method === 'PUT' || method === 'POST') {
        const bin = String(body.bank_bin || '');
        const acc = String(body.account_number || '').replace(/\s+/g, '');
        const name = removeVietnameseTones(util.cleanText(body.account_name, 60)).toUpperCase();
        if (!VIETQR_BANKS[bin]) return util.bad('Ngân hàng không hợp lệ (mã BIN NAPAS)');
        if (!/^\d{6,19}$/.test(acc)) return util.bad('Số tài khoản 6–19 chữ số');
        if (name.length < 3) return util.bad('Tên chủ tài khoản không hợp lệ');
        const data = { bank_bin: bin, account_number: acc, account_name: name };
        const rec = cur ? await ms.update(cur.id, data) : await ms.insert({ module: M, kind: 'payout', ownerId: userId, data });
        return { status: 200, data: { payout: pubPayout(rec) } };
      }
    }

    const intent = pathname.match(/^\/api\/v1\/community\/recipes\/([^/]+)\/tip-intent$/);
    if (intent && method === 'POST') {
      if (!userId) return util.unauthorized();
      const r = await repo.getRecipe(decodeURIComponent(intent[1]));
      if (!r) return util.notFound('Recipe not found');
      if (r.author_id && r.author_id === userId) return util.bad('Không thể tự ủng hộ công thức của mình');
      const amount = Number(body.amount_vnd);
      if (!Number.isInteger(amount) || amount < 1000 || amount > 5000000) return util.bad('Số tiền ủng hộ từ 1.000đ đến 5.000.000đ');
      const payout = await payoutOf(ms, r.author_id);
      const rec = await ms.insert({ module: M, kind: 'tip', ownerId: userId, data: {
        recipe_id: r.id, recipe_title: r.title, author: r.author, author_id: r.author_id || null, amount_vnd: amount,
        status: payout ? 'PENDING_TRANSFER' : 'SANDBOX', sandbox: !payout } });
      let vietqr = null;
      if (payout) {
        vietqr = buildVietQrTransfer({ bankBin: payout.bank_bin, accountNumber: payout.account_number, accountName: payout.account_name,
          amountVnd: amount, memo: `TOV TIP ${rec.id.slice(-8)}` });
      } else {
        vietqr = { sandbox: true, qr_emvco_raw: null, qr_image_url: null, amount_vnd: amount, transfer_memo: `TOV TIP ${rec.id.slice(-8)}`,
          bank_name: null, account_name: null, label: 'SANDBOX · chưa có tài khoản nhận' };
      }
      const saved = await ms.update(rec.id, { vietqr });
      return { status: 201, data: pubTip(saved) };
    }

    const confirm = pathname.match(/^\/api\/v1\/community\/tips\/([^/]+)\/confirm$/);
    if (confirm && method === 'POST') {
      if (!userId) return util.unauthorized();
      const t = await ms.get(decodeURIComponent(confirm[1]));
      if (!t || t.module !== M || t.kind !== 'tip') return util.notFound('Không tìm thấy lượt ủng hộ');
      if (t.owner_id !== userId) return util.forbidden('Lượt ủng hộ không phải của bạn');
      if (t.sandbox) return { status: 409, data: { error: 'Tác giả chưa có tài khoản nhận, đây là mã sandbox nên không có chuyển khoản để xác nhận', sandbox: true } };
      let first = false;
      const upd = await ms.update(t.id, cur => {
        if (cur.status !== 'PENDING_TRANSFER') return null;
        first = true;
        return { ...cur, status: 'CONFIRMED_BY_TIPPER', confirmed_at: new Date().toISOString() };
      });
      let total = null;
      if (first) total = (await repo.tipRecipe(t.recipe_id, t.amount_vnd))?.tips_received_vnd ?? null;
      else total = (await repo.getRecipe(t.recipe_id))?.tips_received_vnd ?? null;
      return { status: 200, data: { ...pubTip(upd), already_confirmed: !first, total_tips_vnd: total } };
    }

    if (pathname === '/api/v1/community/tips' && method === 'GET') {
      if (!userId) return util.unauthorized();
      const items = (await ms.list(M, 'tip', { ownerId: userId })).reverse().slice(0, 50).map(pubTip);
      return { status: 200, data: { total: items.length, items } };
    }
    return null;
  }
};
