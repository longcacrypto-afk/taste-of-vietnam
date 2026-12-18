// =============================================================================
// PERSISTENT MEDIA STORE (M9)
// Stores validated food/place photos (JPEG/PNG/WebP <= 2 MB) inside PostgreSQL
// `module_records` (or local persistent DB fallback) so Admin/Merchant uploads
// survive Render/container restarts with zero external S3 dependency.
// =============================================================================

import crypto from 'node:crypto';
import { PolicyError } from './adminPolicy.js';
import { moduleStore } from '../modules/moduleStore.js';

const MAX_BYTES = 2 * 1024 * 1024; // 2 MB decoded image cap
const MODULE_ID = 'M9';
const KIND = 'media';

/** Detect real image MIME type strictly from file magic bytes (blocks SVG/HTML/XSS). */
export function detectImageMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) {
    return 'image/png';
  }
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

export async function uploadAdminMedia(repo, actor, body = {}) {
  const raw = typeof body.data_url === 'string' ? body.data_url : (typeof body.base64 === 'string' ? body.base64 : '');
  if (!raw.trim()) throw new PolicyError(400, 'Thiếu dữ liệu ảnh (data_url hoặc base64)');

  let b64 = raw.trim();
  const dataUrlMatch = /^data:image\/(?:jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(b64);
  if (dataUrlMatch) b64 = dataUrlMatch[1];
  b64 = b64.replace(/\s+/g, '');

  const buf = Buffer.from(b64, 'base64');
  if (!buf.length) throw new PolicyError(400, 'Dữ liệu ảnh base64 không hợp lệ');
  if (buf.length > MAX_BYTES) throw new PolicyError(413, 'Ảnh quá lớn (tối đa 2 MB)');

  const mime = detectImageMime(buf);
  if (!mime) throw new PolicyError(400, 'Chỉ hỗ trợ ảnh thật định dạng JPG, PNG hoặc WebP');

  const id = `MED-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
  const filename = typeof body.filename === 'string' ? body.filename.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 80) : `${id}.${mime.split('/')[1]}`;
  const ms = moduleStore(repo);
  await ms.insert({
    module: MODULE_ID,
    kind: KIND,
    id,
    ownerId: actor?.id || null,
    isDemo: false,
    data: {
      mime_type: mime,
      size_bytes: buf.length,
      filename,
      base64: buf.toString('base64'),
      uploaded_by: actor?.id || null,
      uploaded_at: new Date().toISOString()
    }
  });

  return {
    status: 201,
    data: {
      id,
      url: `/api/v1/media/${id}`,
      mime_type: mime,
      size_bytes: buf.length,
      filename
    },
    audit: {
      action: 'UPLOAD_MEDIA',
      target: id,
      before: null,
      after: { id, mime_type: mime, size_bytes: buf.length, filename },
      reason: typeof body.reason === 'string' && body.reason.trim() ? body.reason.trim().slice(0, 300) : `Tải ảnh ${filename} lên hệ thống`
    }
  };
}

export async function uploadCommunityMedia(repo, userId, body = {}) {
  if (!userId) throw new PolicyError(401, 'Cần đăng nhập để tải ảnh');
  const raw = typeof body.data_url === 'string' ? body.data_url : (typeof body.base64 === 'string' ? body.base64 : '');
  if (!raw.trim()) throw new PolicyError(400, 'Thiếu dữ liệu ảnh (data_url hoặc base64)');

  let b64 = raw.trim();
  const dataUrlMatch = /^data:image\/(?:jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(b64);
  if (dataUrlMatch) b64 = dataUrlMatch[1];
  b64 = b64.replace(/\s+/g, '');

  const buf = Buffer.from(b64, 'base64');
  if (!buf.length) throw new PolicyError(400, 'Dữ liệu ảnh base64 không hợp lệ');
  if (buf.length > 1.5 * 1024 * 1024) throw new PolicyError(413, 'Ảnh cộng đồng tối đa 1.5 MB');

  const mime = detectImageMime(buf);
  if (!mime) throw new PolicyError(400, 'Chỉ hỗ trợ ảnh thật định dạng JPG, PNG hoặc WebP');

  const id = `MED-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
  const filename = typeof body.filename === 'string' ? body.filename.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 80) : `${id}.${mime.split('/')[1]}`;
  const ms = moduleStore(repo);
  await ms.insert({
    module: MODULE_ID,
    kind: KIND,
    id,
    ownerId: userId,
    isDemo: false,
    data: {
      mime_type: mime,
      size_bytes: buf.length,
      filename,
      scope: 'community',
      base64: buf.toString('base64'),
      uploaded_by: userId,
      uploaded_at: new Date().toISOString()
    }
  });
  return { id, url: `/api/v1/media/${id}`, mime_type: mime, size_bytes: buf.length, filename };
}

export async function readMediaBinary(repo, rawId) {
  const id = String(rawId || '').trim();
  if (!/^MED-[A-F0-9]{10}$/.test(id)) return null;
  const rec = await moduleStore(repo).get(id);
  if (!rec || rec.module !== MODULE_ID || rec.kind !== KIND || typeof rec.base64 !== 'string') return null;
  return {
    buffer: Buffer.from(rec.base64, 'base64'),
    mime_type: rec.mime_type || 'image/jpeg',
    size_bytes: rec.size_bytes || undefined
  };
}

export async function listAdminMedia(repo) {
  const rows = await moduleStore(repo).list(MODULE_ID, KIND);
  const items = rows
    .sort((a, b) => String(b.uploaded_at || b.created_at || '').localeCompare(String(a.uploaded_at || a.created_at || '')))
    .slice(0, 60)
    .map((r) => ({
      id: r.id,
      url: `/api/v1/media/${r.id}`,
      filename: r.filename || r.id,
      mime_type: r.mime_type || 'image/jpeg',
      size_bytes: r.size_bytes || 0,
      uploaded_by: r.uploaded_by || null,
      uploaded_at: r.uploaded_at || r.created_at || null
    }));
  return { status: 200, data: { total: rows.length, items } };
}

export async function deleteAdminMedia(repo, actor, rawId, body = {}) {
  const id = String(rawId || '').trim();
  if (!/^MED-[A-F0-9]{10}$/.test(id)) throw new PolicyError(404, 'Không tìm thấy tệp ảnh');
  const ms = moduleStore(repo);
  const existing = await ms.get(id);
  if (!existing || existing.module !== MODULE_ID || existing.kind !== KIND) {
    throw new PolicyError(404, 'Không tìm thấy tệp ảnh');
  }
  await ms.remove(id);
  return {
    status: 200,
    data: { deleted: true, id },
    audit: {
      action: 'DELETE_MEDIA',
      target: id,
      before: { id, filename: existing.filename, size_bytes: existing.size_bytes },
      after: null,
      reason: typeof body.reason === 'string' && body.reason.trim() ? body.reason.trim().slice(0, 300) : `Xóa ảnh ${existing.filename || id} khỏi thư viện`
    }
  };
}
