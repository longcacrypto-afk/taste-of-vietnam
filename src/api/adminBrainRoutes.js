// =============================================================================
// Admin AI Brain & Memory Governance API (/api/v1/admin/brain/*)
//   - MCP gbrain Connector (OAuth2 client_credentials auto-refresh + Bearer)
//   - Semantic Knowledge & Q&A Trainer (CRUD + 2-way sync to gbrain)
//   - Procedural Playbooks Trainer (CRUD for Măm AI rules)
//   - HITL Memory Governance (Approve/Reject AI-proposed knowledge, User Memory Privacy)
//   - Live Brain Playground (Test query -> inspect recalled docs/playbooks/gbrain + Keep/Fix feedback)
//   - Brain Health, Contradictions & 14-day Knowledge Growth Dashboard
// =============================================================================
import crypto from 'node:crypto';
import { PolicyError } from '../services/adminPolicy.js';
import { cleanText } from './router.js';
import { moduleStore } from '../modules/moduleStore.js';
import { runMamChat } from '../services/mamAi.js';
import { computeDishPopularity } from '../services/mamPopularity.js';
import {
  getPublicBrainConfig,
  saveBrainConfig,
  testMcpConnection,
  scanGbrainHealth,
  pushDocToGbrain,
  listBrainDocs,
  ensureBrainDocsSeeded,
  listBrainPlaybooks,
  ensurePlaybooksSeeded,
  recordBrainEvent,
  recallBrainForQuery,
  buildBrainOverview
} from '../services/aiBrainService.js';

const ok = data => ({ status: 200, data });
const changed = (data, action, target, before, after, reason, status = 200) =>
  ({ status, data, audit: { action, target, before: structuredClone(before ?? null), after: structuredClone(after ?? null), reason } });

function reasonOf(body, min = 3) {
  if (typeof body.reason !== 'string' || body.reason.length > 1000) throw new PolicyError(400, 'Cần lý do bằng chữ, tối đa 1000 ký tự');
  const s = cleanText(body.reason, 1000);
  if (s.length < min) throw new PolicyError(400, `Cần nêu lý do (ít nhất ${min} ký tự)`);
  return s;
}

export async function handleAdminBrainRoutes(repo, actor, method, path, q, body) {
  if (!path.startsWith('/api/v1/admin/brain')) return null;
  const ms = moduleStore(repo);

  // 1. Overview & Growth Dashboard
  if (path === '/api/v1/admin/brain/overview' && method === 'GET') {
    return ok(await buildBrainOverview(repo, ms));
  }

  // 2. Save MCP gbrain & User Memory Policy Config (RBAC: rbac)
  if (path === '/api/v1/admin/brain/config' && method === 'PUT') {
    const reason = reasonOf(body, 3);
    const before = await getPublicBrainConfig(ms);
    const after = await saveBrainConfig(ms, body);
    await recordBrainEvent(ms, { eventType: 'config_updated', title: 'Cập nhật cấu hình AI Brain & MCP gbrain', scope: 'system', detail: reason, actorId: actor.id });
    return changed({ config: after }, 'AI_BRAIN_CONFIG_UPDATE', 'M9-BRAIN-CONFIG', before, after, reason);
  }

  // 3. Test live MCP gbrain connection (OAuth2 / Bearer + initialize + tools/list + health)
  if (path === '/api/v1/admin/brain/mcp/test' && method === 'POST') {
    try {
      const res = await testMcpConnection(ms);
      return ok(res);
    } catch (e) {
      return { status: 502, data: { connected: false, error: (e && e.message) || 'Không thể kết nối tới MCP gbrain' } };
    }
  }

  // 4. Scan Brain Health, Contradictions, Orphans & Wanted Pages
  if (path === '/api/v1/admin/brain/mcp/health' && method === 'POST') {
    const res = await scanGbrainHealth(ms);
    return ok(res);
  }

  // 5. Push unsynced active Knowledge Docs to MCP gbrain
  if (path === '/api/v1/admin/brain/mcp/sync-push' && method === 'POST') {
    const reason = reasonOf(body, 3);
    const docs = await ensureBrainDocsSeeded(ms);
    const targets = docs.filter(d => d.active !== false && (body.force === true || !d.gbrain_synced_at));
    const pushed = [];
    const failed = [];
    for (const d of targets.slice(0, 20)) {
      try {
        const r = await pushDocToGbrain(ms, d);
        await ms.update(d.id, cur => ({ ...cur, gbrain_slug: r.slug, gbrain_synced_at: new Date().toISOString() }));
        pushed.push({ id: d.id, title: d.title, slug: r.slug });
      } catch (e) {
        failed.push({ id: d.id, title: d.title, error: e.message });
      }
    }
    if (pushed.length) {
      await recordBrainEvent(ms, {
        eventType: 'gbrain_sync',
        title: `Đồng bộ ${pushed.length} tài liệu tri thức lên MCP gbrain`,
        scope: 'system',
        detail: pushed.map(x => x.title).join(', ').slice(0, 260),
        actorId: actor.id
      });
    }
    return changed(
      { pushed_count: pushed.length, failed_count: failed.length, pushed, failed },
      'AI_BRAIN_MCP_SYNC_PUSH',
      'M9-BRAIN-SYNC',
      null,
      { pushed_count: pushed.length, failed_count: failed.length },
      reason
    );
  }

  // 6. Semantic Knowledge Docs & Q&A Trainer CRUD
  if (path === '/api/v1/admin/brain/docs' && method === 'GET') {
    return ok({ items: await listBrainDocs(ms) });
  }

  if (path === '/api/v1/admin/brain/docs' && method === 'POST') {
    const reason = reasonOf(body, 3);
    await ensureBrainDocsSeeded(ms);
    const title = cleanText(body.title, 140);
    const content = cleanText(body.content, 4000);
    if (title.length < 3) throw new PolicyError(400, 'Tiêu đề kiến thức tối thiểu 3 ký tự');
    if (content.length < 10) throw new PolicyError(400, 'Nội dung kiến thức tối thiểu 10 ký tự');
    const scope = cleanText(body.scope || 'am_thuc_3_mien', 40) || 'am_thuc_3_mien';
    const kind = ['article', 'qa', 'tip'].includes(body.kind) ? body.kind : 'article';
    const tags = Array.isArray(body.tags)
      ? body.tags.map(t => cleanText(t, 30)).filter(Boolean).slice(0, 10)
      : String(body.tags || '').split(/[,;]+/).map(t => cleanText(t, 30)).filter(Boolean).slice(0, 10);
    const salience = Math.max(1, Math.min(10, Math.trunc(Number(body.salience) || 7)));
    const id = `BDOC-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const docData = {
      slug: cleanText(body.slug || '', 120) || null,
      title,
      scope,
      kind,
      content,
      tags,
      salience,
      active: body.active !== false,
      hits_count: 0,
      gbrain_slug: null,
      gbrain_synced_at: null,
      created_by: actor.id,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    let rec = await ms.insert({ module: 'M9', kind: 'brain_doc', id, data: docData });
    let syncWarning = null;
    if (body.push_to_gbrain === true) {
      try {
        const sr = await pushDocToGbrain(ms, rec);
        rec = await ms.update(id, cur => ({ ...cur, gbrain_slug: sr.slug, gbrain_synced_at: new Date().toISOString() }));
        await recordBrainEvent(ms, { eventType: 'gbrain_sync', title: `Đẩy tri thức "${title}" lên gbrain`, scope, actorId: actor.id });
      } catch (e) {
        syncWarning = e.message;
      }
    }
    await recordBrainEvent(ms, { eventType: 'doc_created', title, scope, detail: reason, actorId: actor.id });
    return changed({ doc: rec, sync_warning: syncWarning }, 'AI_BRAIN_DOC_CREATE', id, null, rec, reason, 201);
  }

  let m = path.match(/^\/api\/v1\/admin\/brain\/docs\/([^/]+)$/);
  if (m && (method === 'PATCH' || method === 'DELETE')) {
    const id = decodeURIComponent(m[1]);
    const reason = reasonOf(body, 3);
    await ensureBrainDocsSeeded(ms);
    const existing = await ms.get(id);
    if (!existing || existing.module !== 'M9' || existing.kind !== 'brain_doc') throw new PolicyError(404, 'Không tìm thấy tài liệu tri thức');
    if (method === 'DELETE') {
      await ms.remove(id);
      await recordBrainEvent(ms, { eventType: 'doc_deleted', title: existing.title, scope: existing.scope, detail: reason, actorId: actor.id });
      return changed({ deleted: true, id }, 'AI_BRAIN_DOC_DELETE', id, existing, null, reason);
    }
    const patch = { updated_at: new Date().toISOString() };
    if (body.title !== undefined) { const t = cleanText(body.title, 140); if (t.length < 3) throw new PolicyError(400, 'Tiêu đề tối thiểu 3 ký tự'); patch.title = t; }
    if (body.content !== undefined) { const c = cleanText(body.content, 4000); if (c.length < 10) throw new PolicyError(400, 'Nội dung tối thiểu 10 ký tự'); patch.content = c; }
    if (body.scope !== undefined) patch.scope = cleanText(body.scope, 40) || existing.scope;
    if (body.salience !== undefined) patch.salience = Math.max(1, Math.min(10, Math.trunc(Number(body.salience) || 7)));
    if (body.active !== undefined) patch.active = body.active === true;
    const next = await ms.update(id, cur => ({ ...cur, ...patch }));
    return changed({ doc: next }, 'AI_BRAIN_DOC_UPDATE', id, existing, next, reason);
  }

  // 7. Procedural Playbooks CRUD
  if (path === '/api/v1/admin/brain/playbooks' && method === 'GET') {
    return ok({ items: await listBrainPlaybooks(ms) });
  }

  if (path === '/api/v1/admin/brain/playbooks' && method === 'POST') {
    const reason = reasonOf(body, 3);
    await ensurePlaybooksSeeded(ms);
    const name = cleanText(body.name, 120);
    const instruction = cleanText(body.instruction, 1000);
    if (name.length < 3) throw new PolicyError(400, 'Tên Playbook tối thiểu 3 ký tự');
    if (instruction.length < 10) throw new PolicyError(400, 'Quy tắc hướng dẫn AI tối thiểu 10 ký tự');
    const kws = Array.isArray(body.trigger_keywords)
      ? body.trigger_keywords.map(k => cleanText(k, 40)).filter(Boolean).slice(0, 15)
      : String(body.trigger_keywords || '').split(/[,;]+/).map(k => cleanText(k, 40)).filter(Boolean).slice(0, 15);
    if (!kws.length) throw new PolicyError(400, 'Cần ít nhất 1 từ khóa kích hoạt Playbook');
    const id = `PB-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const data = {
      name,
      audience: cleanText(body.audience || 'xu_ly_tinh_huong', 40),
      trigger_keywords: kws,
      instruction,
      example_q: cleanText(body.example_q || '', 240),
      example_a: cleanText(body.example_a || '', 400),
      priority: Math.max(1, Math.min(10, Math.trunc(Number(body.priority) || 8))),
      active: body.active !== false,
      created_by: actor.id,
      created_at: new Date().toISOString()
    };
    const rec = await ms.insert({ module: 'M9', kind: 'brain_playbook', id, data });
    await recordBrainEvent(ms, { eventType: 'playbook_created', title: name, scope: data.audience, detail: reason, actorId: actor.id });
    return changed({ playbook: rec }, 'AI_BRAIN_PLAYBOOK_CREATE', id, null, rec, reason, 201);
  }

  m = path.match(/^\/api\/v1\/admin\/brain\/playbooks\/([^/]+)$/);
  if (m && (method === 'PATCH' || method === 'DELETE')) {
    const id = decodeURIComponent(m[1]);
    const reason = reasonOf(body, 3);
    await ensurePlaybooksSeeded(ms);
    const existing = await ms.get(id);
    if (!existing || existing.module !== 'M9' || existing.kind !== 'brain_playbook') throw new PolicyError(404, 'Không tìm thấy Playbook');
    if (method === 'DELETE') {
      await ms.remove(id);
      return changed({ deleted: true, id }, 'AI_BRAIN_PLAYBOOK_DELETE', id, existing, null, reason);
    }
    const patch = {};
    if (body.name !== undefined) patch.name = cleanText(body.name, 120) || existing.name;
    if (body.instruction !== undefined) patch.instruction = cleanText(body.instruction, 1000) || existing.instruction;
    if (body.trigger_keywords !== undefined) {
      patch.trigger_keywords = Array.isArray(body.trigger_keywords)
        ? body.trigger_keywords.map(k => cleanText(k, 40)).filter(Boolean)
        : String(body.trigger_keywords || '').split(/[,;]+/).map(k => cleanText(k, 40)).filter(Boolean);
    }
    if (body.priority !== undefined) patch.priority = Math.max(1, Math.min(10, Math.trunc(Number(body.priority) || 8)));
    if (body.active !== undefined) patch.active = body.active === true;
    const next = await ms.update(id, cur => ({ ...cur, ...patch }));
    return changed({ playbook: next }, 'AI_BRAIN_PLAYBOOK_UPDATE', id, existing, next, reason);
  }

  // 8. HITL Memory Proposals Queue
  if (path === '/api/v1/admin/brain/proposals' && method === 'POST') {
    const title = cleanText(body.title, 140);
    const content = cleanText(body.content, 3000);
    if (title.length < 3 || content.length < 8) throw new PolicyError(400, 'Cần tiêu đề và nội dung đề xuất tri thức');
    const id = `BPROP-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const rec = await ms.insert({
      module: 'M9',
      kind: 'brain_proposal',
      id,
      data: {
        title,
        content,
        scope: cleanText(body.scope || 'am_thuc_3_mien', 40),
        source: cleanText(body.source || 'admin_draft', 40),
        provenance: cleanText(body.provenance || `Tạo bởi ${actor.id}`, 200),
        status: 'pending_review',
        created_at: new Date().toISOString()
      }
    });
    return changed({ proposal: rec }, 'AI_BRAIN_PROPOSAL_CREATE', id, null, rec, 'Đưa kiến thức vào hàng đợi duyệt Brain', 201);
  }

  m = path.match(/^\/api\/v1\/admin\/brain\/proposals\/([^/]+)\/decide$/);
  if (m && method === 'POST') {
    const id = decodeURIComponent(m[1]);
    const decision = cleanText(body.decision || '', 16);
    if (!['approve', 'reject'].includes(decision)) throw new PolicyError(400, 'decision phải là approve hoặc reject');
    const reason = reasonOf(body, 3);
    const prop = await ms.get(id);
    if (!prop || prop.module !== 'M9' || prop.kind !== 'brain_proposal') throw new PolicyError(404, 'Không tìm thấy đề xuất trí nhớ');
    if (prop.status !== 'pending_review') throw new PolicyError(409, 'Đề xuất này đã được xử lý');

    let createdDoc = null;
    if (decision === 'approve') {
      await ensureBrainDocsSeeded(ms);
      const docId = `BDOC-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      createdDoc = await ms.insert({
        module: 'M9',
        kind: 'brain_doc',
        id: docId,
        data: {
          slug: null,
          title: cleanText(body.title || prop.title, 140),
          scope: prop.scope || 'am_thuc_3_mien',
          kind: 'qa',
          content: cleanText(body.content || prop.content, 4000),
          tags: [prop.scope || 'tastevn', 'hitl-approved'],
          salience: 8,
          active: true,
          hits_count: 0,
          gbrain_slug: null,
          gbrain_synced_at: null,
          created_by: actor.id,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        }
      });
      if (body.push_to_gbrain === true) {
        try {
          const sr = await pushDocToGbrain(ms, createdDoc);
          createdDoc = await ms.update(docId, cur => ({ ...cur, gbrain_slug: sr.slug, gbrain_synced_at: new Date().toISOString() }));
        } catch {}
      }
      await recordBrainEvent(ms, { eventType: 'proposal_approved', title: createdDoc.title, scope: createdDoc.scope, detail: reason, actorId: actor.id });
    }
    const next = await ms.update(id, cur => ({
      ...cur,
      status: decision === 'approve' ? 'approved' : 'rejected',
      reviewed_by: actor.id,
      review_reason: reason,
      created_doc_id: createdDoc?.id || null,
      reviewed_at: new Date().toISOString()
    }));
    return changed(
      { proposal: next, created_doc: createdDoc },
      decision === 'approve' ? 'AI_BRAIN_PROPOSAL_APPROVE' : 'AI_BRAIN_PROPOSAL_REJECT',
      id,
      { status: prop.status },
      { status: next.status, created_doc_id: createdDoc?.id || null },
      reason
    );
  }

  // 9. Live Brain Playground (Test query with real Brain Recall + Măm AI)
  if (path === '/api/v1/admin/brain/playground/test' && method === 'POST') {
    const query = cleanText(body.query || '', 300);
    if (query.length < 2) throw new PolicyError(400, 'Vui lòng nhập câu hỏi kiểm thử Măm AI');
    const [recalled, dishes, places, campaigns, popularity] = await Promise.all([
      recallBrainForQuery(ms, query),
      repo.listDishes(),
      repo.listPlaces(),
      repo.listCampaigns(),
      computeDishPopularity(repo, ms)
    ]);
    const simView = {
      dishes,
      places,
      campaigns,
      userProfile: {
        lat: 10.9574,
        lng: 106.8426,
        radius_m: 5000,
        hard_allergies: Array.isArray(body.allergies) ? body.allergies : []
      },
      suggestionHistory: []
    };
    const result = await runMamChat(simView, query, {
      session: null,
      llmBudget: body.use_llm === false ? 0 : 2,
      popularity,
      brainContext: recalled.prompt_block
    });
    return ok({
      query,
      recalled,
      reply: result.reply,
      kind: result.kind,
      ai_source: result.ai_source,
      options: (result.options || []).map(o => ({ dish_id: o.dish_id, dish_name: o.dish_name, place_name: o.place?.place_name || null, price: o.price_per_person_vnd }))
    });
  }

  if (path === '/api/v1/admin/brain/playground/feedback' && method === 'POST') {
    const verdict = cleanText(body.verdict || '', 16);
    if (!['keep', 'fix'].includes(verdict)) throw new PolicyError(400, 'verdict phải là keep hoặc fix');
    const query = cleanText(body.query || '', 300);
    const idealAnswer = cleanText(body.ideal_answer || '', 1200);
    const scope = cleanText(body.scope || 'xu_ly_tinh_huong', 40);
    if (verdict === 'keep') {
      await recordBrainEvent(ms, { eventType: 'playground_keep', title: `Xác nhận đúng: ${query}`, scope, actorId: actor.id });
      return changed({ saved: true, verdict: 'keep' }, 'AI_BRAIN_PLAYGROUND_KEEP', 'M9-PLAYGROUND', null, { query }, 'Admin xác nhận câu trả lời Măm AI đạt chuẩn');
    }
    if (idealAnswer.length < 8) throw new PolicyError(400, 'Cần nhập nội dung sửa / bài học chuẩn (tối thiểu 8 ký tự)');
    const propId = `BPROP-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const prop = await ms.insert({
      module: 'M9',
      kind: 'brain_proposal',
      id: propId,
      data: {
        title: `Bài học Q&A: ${query.slice(0, 80)}`,
        content: `Câu hỏi: ${query}\nHướng dẫn trả lời chuẩn: ${idealAnswer}`,
        scope,
        source: 'playground_feedback',
        provenance: `Admin ${actor.id} sửa trong Playground`,
        status: 'pending_review',
        created_at: new Date().toISOString()
      }
    });
    await recordBrainEvent(ms, { eventType: 'playground_fix', title: `Sửa bài học: ${query.slice(0, 80)}`, scope, detail: idealAnswer.slice(0, 200), actorId: actor.id });
    return changed({ saved: true, verdict: 'fix', proposal: prop }, 'AI_BRAIN_PLAYGROUND_FIX', propId, null, prop, 'Admin tạo bài học mới từ Playground', 201);
  }

  // 10. Privacy: Clear 1 user's Măm memory (Right-to-be-forgotten, audited)
  m = path.match(/^\/api\/v1\/admin\/brain\/users\/([^/]+)\/clear-memory$/);
  if (m && method === 'POST') {
    const uid = decodeURIComponent(m[1]);
    const reason = reasonOf(body, 3);
    const memId = `M3-MEM-${uid.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80)}`;
    const existing = await ms.get(memId);
    if (existing) await ms.remove(memId);
    await recordBrainEvent(ms, { eventType: 'user_memory_cleared', title: `Xóa trí nhớ Măm của user ${uid}`, scope: 'privacy', detail: reason, actorId: actor.id });
    return changed({ cleared: true, user_id: uid, had_memory: !!existing }, 'AI_BRAIN_CLEAR_USER_MEMORY', uid, { facts_count: existing?.facts?.length || 0 }, { facts_count: 0 }, reason);
  }

  return null;
}
