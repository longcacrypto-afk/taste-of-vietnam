#!/usr/bin/env node
// =============================================================================
// docs/data/market-prices.csv (bảng giá chợ có nguồn, duyệt được) → docs/data/market-prices.json
// (bảng cho estimateCost). Mỗi dòng có giá: nguyên liệu, đơn vị (kg | lít | quả | ổ | bó | miếng),
// giá đ, nguồn URL, ngày, câu trích nguyên văn. Dòng không tìm được nguồn: gia_vnd trống → không tính.
// piece_g (khối lượng 1 quả/củ/miếng…) là ƯỚC TÍNH bếp. Mọi chi phí tính từ bảng này là ƯỚC TÍNH.
//   node scripts/build-market-prices.mjs
// =============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter(r => r.length > 1).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

export function buildPriceTable(csvText) {
  const items = [], notFound = [];
  for (const r of parseCsv(csvText)) {
    const match = r.match ? r.match.split('|').filter(Boolean) : [];
    if (r.gia_vnd === '') { notFound.push(r.key); continue; }
    const price = Number(r.gia_vnd);
    const base = { key: r.key, term: r.nguyen_lieu, match, ...(r.piece_g ? { piece_g: Number(r.piece_g), piece_g_is_estimate: true } : {}),
      quote: r.trich_dan, source_url: r.nguon_url || null, as_of: r.ngay || null };
    if (r.key === 'water') items.push({ key: r.key, match, per_kg: 0, basis: 'Nước/đá: không tính tiền' });
    else if (r.don_vi === 'kg' || r.don_vi === 'lít') items.push({ ...base, per_kg: price });
    else items.push({ ...base, per_unit: { unit: r.don_vi, vnd: price } });
  }
  return { items, not_found: notFound };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const t = buildPriceTable(fs.readFileSync(path.join(ROOT, 'docs/data/market-prices.csv'), 'utf8'));
  fs.writeFileSync(path.join(ROOT, 'docs/data/market-prices.json'), JSON.stringify({
    note: 'Bảng giá chợ THAM KHẢO để ƯỚC TÍNH chi phí đi chợ cho công thức demo. Sinh từ docs/data/market-prices.csv (scripts/build-market-prices.mjs); giá lấy từ câu trích (quote) ở source_url (siêu thị/chợ TP.HCM, Đồng Nai, miền Tây 2025–2026); piece_g (khối lượng 1 quả/củ/miếng…) là ước tính bếp. Không phải giá thật tại một cửa hàng.',
    generated_from: 'docs/data/market-prices.csv', ...t }, null, 1) + '\n');
  console.log(`prices: ${t.items.length} items, not found: ${t.not_found.join(', ') || '—'}`);
}
