#!/usr/bin/env node
// =============================================================================
// OFFLINE MARKET PRICE TABLE for recipe cost estimates (docs/RECIPES_COOKING.md)
//   node scripts/research-market-prices.mjs fetch    # Exa + LLM, cached in scripts/.cache/prices/
//   node scripts/research-market-prices.mjs build --force  # OLD → docs/data/market-prices.json (overwrites the CSV build!)
// Source of the table is docs/data/market-prices.csv → node scripts/build-market-prices.mjs.
// One Exa search per ingredient ("giá … 1kg"), the LLM only copies a quoted retail price
// (VND + quantity) out of the page text; the build keeps a price only when the quote and the
// number really appear in that page. piece_g (weight of one quả/củ/tép…) is a kitchen
// ESTIMATE written below, not researched. Every cost computed from this table is an ESTIMATE.
// =============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { removeVietnameseTones as plain } from '../src/services/textUtils.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'scripts/.cache/prices');
fs.mkdirSync(CACHE, { recursive: true });

// key, search term, match keywords (whole words, accent-insensitive), piece_g estimate, fixed (no research)
export const ITEMS = [
  ['ba_chi', 'thịt ba chỉ heo', ['thịt ba chỉ', 'ba chỉ', 'ba rọi', 'thịt ba rọi', 'thịt ba chỉ quay', 'heo quay']],
  ['pork', 'thịt heo nạc vai', ['thịt nạc', 'nạc vai', 'nạc dăm', 'thịt heo', 'thịt lợn', 'thịt xay', 'thịt băm', 'thịt nạc vai', 'thịt vai', 'giò sống', 'thịt heo xay', 'thịt lợn xay', 'thịt nạc dăm']],
  ['suon', 'sườn non heo', ['sườn non', 'sườn heo', 'sườn', 'sườn cốt lết', 'sườn sụn']],
  ['xuong', 'xương ống heo', ['xương ống', 'xương heo', 'xương lợn', 'xương gà', 'xương bò', 'xương']],
  ['gio_heo', 'giò heo chân giò', ['giò heo', 'chân giò', 'móng giò', 'thịt chân giò']],
  ['beef', 'thịt bò thăn', ['thịt bò', 'bắp bò', 'thăn bò', 'nạm bò', 'bò', 'gân bò', 'bò lát', 'thịt bê', 'bê']],
  ['chicken', 'gà ta nguyên con', ['gà ta', 'gà', 'thịt gà', 'đùi gà', 'gà mái', 'ức gà', 'cánh gà', 'gà ác']],
  ['duck', 'vịt nguyên con', ['vịt', 'ngan', 'thịt vịt', 'thịt ngan']],
  ['shrimp', 'tôm thẻ tươi', ['tôm', 'tôm tươi', 'tôm sú', 'tôm thẻ', 'tôm đất', 'tôm càng', 'tôm bạc']],
  ['dried_shrimp', 'tôm khô', ['tôm khô', 'tôm nõn']],
  ['squid', 'mực ống tươi', ['mực', 'mực ống', 'mực nang', 'mực lá', 'râu mực']],
  ['crab', 'cua đồng', ['cua đồng', 'cua', 'gạch cua', 'riêu cua']],
  ['fish', 'cá lóc', ['cá lóc', 'cá quả', 'cá', 'cá basa', 'cá rô', 'cá phi lê', 'phi lê cá', 'cá thu', 'cá chép', 'cá diêu hồng']],
  ['eel', 'lươn đồng', ['lươn', 'lươn đồng']],
  ['snail', 'ốc bươu', ['ốc', 'ốc bươu', 'ốc len', 'ốc nhồi', 'hến', 'nghêu', 'ngao']],
  ['liver', 'gan heo', ['gan heo', 'gan lợn', 'gan', 'lòng heo', 'lòng lợn', 'lòng', 'dồi', 'tim heo']],
  ['egg', 'trứng gà', ['trứng gà', 'trứng', 'lòng đỏ trứng', 'lòng đỏ trứng gà', 'lòng trắng trứng'], 55],
  ['duck_egg', 'trứng vịt', ['trứng vịt', 'hột vịt', 'hột vịt lộn', 'trứng vịt lộn'], 70],
  ['quail_egg', 'trứng cút', ['trứng cút', 'trứng chim cút'], 11],
  ['lap_xuong', 'lạp xưởng', ['lạp xưởng', 'lạp sườn']],
  ['gio_lua', 'giò lụa chả lụa', ['giò lụa', 'chả lụa', 'chả', 'chả bò', 'chả heo', 'chả cá', 'nem chua', 'chả quế']],
  ['bun', 'bún tươi', ['bún', 'bún tươi', 'bún rối', 'bún sợi', 'bún lá', 'bún sợi to', 'bún sợi nhỏ', 'bánh hỏi', 'bún tươi sợi nhỏ']],
  ['pho', 'bánh phở tươi', ['bánh phở', 'bánh phở tươi', 'hủ tiếu', 'bánh canh', 'sợi bánh canh', 'bánh đa', 'mì quảng', 'sợi mì quảng', 'bánh ướt', 'sợi cao lầu']],
  ['rice', 'gạo tẻ', ['gạo', 'gạo tẻ', 'gạo tấm', 'gạo thơm', 'cơm', 'cơm nguội', 'cơm trắng']],
  ['sticky_rice', 'gạo nếp', ['gạo nếp', 'nếp', 'nếp cái', 'nếp cẩm', 'nếp cái hoa vàng', 'nếp than']],
  ['rice_flour', 'bột gạo', ['bột gạo', 'bột gạo tẻ', 'bột nếp', 'bột gạo nếp', 'bột tẻ']],
  ['tapioca', 'bột năng', ['bột năng', 'bột sắn', 'bột lọc', 'bột sắn dây', 'bột khoai']],
  ['flour', 'bột mì đa dụng', ['bột mì', 'bột mì đa dụng', 'bột mì số 13', 'bột chiên giòn', 'bột chiên xù', 'bột bánh bao']],
  ['glass_noodle', 'miến dong', ['miến', 'miến dong', 'miến dong riềng', 'bún tàu']],
  ['rice_paper', 'bánh tráng', ['bánh tráng', 'bánh tráng phơi sương', 'bánh đa nem', 'bánh tráng cuốn']],
  ['bread', 'bánh mì ổ', ['bánh mì', 'ổ bánh mì', 'bánh mì que'], 80],
  ['shallot', 'hành tím', ['hành tím', 'hành khô', 'hành củ', 'hành phi', 'hành tím băm'], 10],
  ['garlic', 'tỏi', ['tỏi', 'tỏi băm', 'tép tỏi', 'tỏi ta'], 4],
  ['scallion', 'hành lá', ['hành lá', 'hành hoa', 'hành boa rô', 'hẹ', 'lá hẹ'], 15],
  ['onion', 'hành tây', ['hành tây'], 150],
  ['carrot', 'cà rốt', ['cà rốt'], 150],
  ['tomato', 'cà chua', ['cà chua', 'cà chua bi'], 100],
  ['ginger', 'gừng', ['gừng', 'gừng tươi', 'riềng', 'nghệ', 'nghệ tươi'], 30],
  ['lemongrass', 'sả cây', ['sả', 'sả cây', 'sả băm'], 30],
  ['chili', 'ớt tươi', ['ớt', 'ớt tươi', 'ớt hiểm', 'ớt sừng', 'ớt chỉ thiên', 'ớt đỏ', 'ớt băm'], 8],
  ['lime', 'chanh không hạt', ['chanh', 'chanh tươi', 'chanh xanh', 'tắc', 'quất', 'chanh muối'], 50],
  ['radish', 'củ cải trắng', ['củ cải', 'củ cải trắng', 'su hào', 'su su', 'củ sắn', 'củ đậu', 'bí đao', 'bí xanh'], 400],
  ['herbs', 'rau thơm', ['rau thơm', 'rau răm', 'rau sống', 'rau mùi', 'ngò', 'ngò rí', 'ngò gai', 'húng quế', 'rau húng', 'tía tô', 'kinh giới', 'lá lốt', 'rau kinh giới', 'thì là', 'lá chanh', 'lá é', 'lá bạc hà'], 50],
  ['lettuce', 'xà lách', ['xà lách', 'rau muống', 'rau đay', 'cải', 'rau cải', 'cải thảo', 'bắp cải', 'rau ngót', 'mồng tơi', 'rau má', 'bắp chuối', 'hoa chuối', 'cải bẹ xanh', 'rau dền'], 300],
  ['bean_sprout', 'giá đỗ', ['giá', 'giá đỗ', 'giá sống']],
  ['papaya', 'đu đủ xanh', ['đu đủ', 'đu đủ xanh', 'xoài xanh', 'xoài'], 500],
  ['cucumber', 'dưa leo', ['dưa leo', 'dưa chuột', 'khổ qua', 'mướp đắng'], 200],
  ['shiitake', 'nấm hương khô', ['nấm hương', 'nấm hương khô', 'nấm đông cô', 'mộc nhĩ', 'nấm mèo', 'nấm tuyết']],
  ['mushroom', 'nấm rơm', ['nấm rơm', 'nấm', 'nấm bào ngư', 'nấm đùi gà', 'nấm kim châm', 'nấm linh chi']],
  ['sweet_potato', 'khoai lang', ['khoai lang', 'khoai môn', 'khoai sọ', 'khoai mì', 'sắn', 'khoai tây', 'củ sen'], 200],
  ['corn', 'bắp ngô ngọt', ['bắp', 'bắp mỹ', 'ngô', 'ngô ngọt', 'bắp nếp', 'hạt bắp', 'bắp ngọt'], 300],
  ['mung_bean', 'đậu xanh cà vỏ', ['đậu xanh', 'đậu xanh cà vỏ', 'đậu xanh tách vỏ', 'đậu đỏ', 'đậu đen', 'đậu trắng', 'hạt sen', 'đậu ván']],
  ['peanut', 'đậu phộng', ['đậu phộng', 'lạc', 'đậu phộng rang', 'lạc rang', 'mè', 'vừng']],
  ['tofu', 'đậu hũ trắng', ['đậu hũ', 'đậu phụ', 'đậu hũ non', 'tàu hũ', 'đậu hũ trắng', 'đậu hũ chiên', 'tàu hũ ky', 'đậu nành', 'hạt đậu nành'], 150],
  ['pandan', 'lá dứa', ['lá dứa', 'lá chuối', 'lá dong', 'lá gai', 'lá sen'], 5],
  ['pineapple', 'quả dứa thơm', ['thơm', 'dứa', 'quả dứa', 'trái thơm'], 1000],
  ['sugar', 'đường cát trắng', ['đường', 'đường cát', 'đường trắng', 'đường phèn', 'đường vàng', 'đường nâu', 'đường thốt nốt', 'đường mía', 'đường đen']],
  ['fish_sauce', 'nước mắm', ['nước mắm', 'nước mắm ngon', 'nước mắm nguyên chất', 'mắm nêm', 'mắm cá', 'mắm tôm', 'mắm ruốc', 'mắm', 'nước tương', 'xì dầu', 'dầu hào', 'tương']],
  ['oil', 'dầu ăn', ['dầu ăn', 'dầu', 'dầu thực vật', 'mỡ', 'mỡ heo', 'mỡ lợn', 'mỡ gà', 'mỡ hành', 'dầu điều', 'dầu màu điều']],
  ['salt', 'muối', ['muối', 'muối hạt', 'muối ăn', 'muối tôm', 'hạt nêm', 'bột ngọt', 'mì chính', 'bột canh', 'tiêu', 'hạt tiêu', 'tiêu xay']],
  ['milk', 'sữa tươi không đường', ['sữa tươi', 'sữa tươi không đường', 'sữa tươi có đường', 'sữa', 'sữa chua', 'kem tươi', 'whipping cream', 'kem béo']],
  ['condensed_milk', 'sữa đặc', ['sữa đặc', 'sữa đặc có đường']],
  ['coconut_milk', 'nước cốt dừa', ['nước cốt dừa', 'cốt dừa', 'sữa dừa', 'dừa nạo', 'cơm dừa', 'dừa']],
  ['coconut_water', 'nước dừa tươi', ['nước dừa', 'nước dừa tươi'], 300],
  ['coffee', 'cà phê bột', ['cà phê', 'cà phê bột', 'cà phê phin', 'bột cà phê', 'cà phê nguyên chất']],
  ['tea', 'trà', ['trà', 'lá trà', 'trà xanh', 'trà đen', 'chè xanh', 'trà túi lọc', 'trà lài', 'trà Thái Nguyên']],
  ['water', null, ['nước', 'nước lọc', 'nước sôi', 'nước lạnh', 'nước nóng', 'nước ấm', 'nước đun sôi', 'đá', 'đá viên', 'nước đá', 'nước sạch']]
];

const MODEL = 'gemini-2.5-flash-lite';
async function post(url, body) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
      const t = await r.text();
      if (!r.ok) throw new Error(`${r.status} ${t.slice(0, 200)}`);
      return JSON.parse(t);
    } catch (e) { if (i >= 3) throw e; await new Promise(r => setTimeout(r, 1500 * i)); }
  }
}

async function fetchAll() {
  // --retry: the keys build could not price, with a second query wording (cached as <key>.2.json).
  const retry = process.argv.includes('--retry');
  const prev = retry ? (JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/data/market-prices.json'), 'utf8')).not_found || []) : null;
  const list = ITEMS.filter(x => x[1] && (!prev || prev.includes(x[0])));
  let i = 0;
  const worker = async () => {
    while (i < list.length) {
      const [key, term] = list[i++];
      const f = path.join(CACHE, key + (retry ? '.2' : '') + '.json');
      if (fs.existsSync(f) && !process.argv.includes('--refresh')) continue;
      try {
        const q = retry ? `${term} giá bán lẻ siêu thị đồng/kg hoặc đồng/lít` : `giá ${term} bao nhiêu tiền 1kg tại chợ siêu thị 2026`;
        const s = await post('https://api.exa.ai/search', { query: q, numResults: 3, contents: { text: { maxCharacters: 3000 } } });
        const results = (s.results || []).map(r => ({ url: r.url, title: r.title, text: r.text }));
        const user = `Nguyên liệu: ${term}\n\n` + results.map((r, k) => `### NGUỒN ${k}\nURL: ${r.url}\n${r.text}`).join('\n\n');
        const llm = await post('https://api.cometapi.com/v1/chat/completions', { model: MODEL, max_tokens: 1500, temperature: 0, response_format: { type: 'json_object' },
          messages: [{ role: 'system', content: 'Chỉ chép lại GIÁ BÁN LẺ được ghi trong nguồn, không bịa. Trả JSON {"found":bool,"source_index":n,"quote":"câu NGUYÊN VĂN chứa giá","price_vnd":số đồng,"quantity":số,"unit":"kg|g|lít|ml|quả|củ|bó|hộp|gói|chai"} (vd quote "Thịt ba chỉ 145.000đ/kg" → price_vnd 145000, quantity 1, unit kg). Nếu nguồn ghi khoảng giá thì lấy số đầu. found=false nếu không có giá.' },
            { role: 'user', content: user }] });
        fs.writeFileSync(f, JSON.stringify({ key, term, query: q, results, llm: llm.choices?.[0]?.message?.content || '', usage: llm.usage ? { p: llm.usage.prompt_tokens, c: llm.usage.completion_tokens } : null }, null, 1));
        process.stdout.write('.');
      } catch (e) { console.error(key, e.message); }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  console.log('\nprices fetched');
}

function build() {
  const out = [], missing = [];
  for (const [key, term, match, piece_g] of ITEMS) {
    if (!term) { out.push({ key, match, per_kg: 0, basis: 'Nước/đá: không tính tiền' }); continue; }
    const files = [key + '.json', key + '.2.json'].map(n => path.join(CACHE, n)).filter(f => fs.existsSync(f));
    let row = null;
    for (const f of files) {
    if (row) break;
    const c = JSON.parse(fs.readFileSync(f, 'utf8'));
    let parsed; try { parsed = JSON.parse(c.llm); } catch { continue; }
    const cands = (Array.isArray(parsed) ? parsed : [parsed]).filter(Boolean);
    for (const j of cands) {
      const src = c.results[j.source_index];
      const quoteOk = j.found && src && plain(src.text).includes(plain(j.quote).slice(0, 40));
      const digits = String(j.price_vnd || '').replace(/\D/g, '').replace(/0+$/, '');
      const numOk = quoteOk && digits && String(j.quote).replace(/\D/g, '').includes(digits)
        && /kg|ký|kí|gram|\d\s*g\b|lít|ml|lạng|quả|ổ|bó|\/\s*l\b/i.test(j.quote); // the quantity must be in the quote too
      if (!numOk || !(j.price_vnd > 0) || !(j.quantity > 0)) continue;
      const factor = { kg: 1, g: 1000, 'lít': 1, ml: 1000 }[j.unit];
      const base = { key, term, match, ...(piece_g ? { piece_g, piece_g_is_estimate: true } : {}), quote: String(j.quote).replace(/\s+/g, ' ').trim(), source_url: src.url, as_of: '2026-11' };
      if (factor) {
        const perKg = Math.round(j.price_vnd / j.quantity * (j.unit === 'g' || j.unit === 'ml' ? 1000 : 1));
        if (perKg < 2000 || perKg > 3000000) continue;
        row = { ...base, per_kg: perKg };
      } else if (['quả', 'ổ', 'bó'].includes(j.unit)) {
        row = { ...base, per_unit: { unit: j.unit, vnd: Math.round(j.price_vnd / j.quantity) } };
      } else continue;
      break;
    }
    }
    if (row) out.push(row); else missing.push(key);
  }
  fs.writeFileSync(path.join(ROOT, 'docs/data/market-prices.json'), JSON.stringify({
    note: 'Bảng giá chợ THAM KHẢO để ƯỚC TÍNH chi phí đi chợ cho công thức demo. per_kg lấy từ câu trích (quote) ở source_url; piece_g (khối lượng 1 quả/củ/tép…) là ước tính bếp. Không phải giá thật tại một cửa hàng.',
    generated_at: new Date().toISOString(), items: out, not_found: missing }, null, 1) + '\n');
  console.log(`prices: ${out.length} items, not found: ${missing.join(', ') || '—'}`);
}

if (process.argv[2] === 'fetch') await fetchAll();
else if (process.argv[2] === 'build') {
  // docs/data/market-prices.csv (sourced, reviewed) is the source of the table since backlog-3;
  // its build is scripts/build-market-prices.mjs. This old build would overwrite that table.
  if (!process.argv.includes('--force')) { console.error('market-prices.json is built from docs/data/market-prices.csv: run node scripts/build-market-prices.mjs (this build needs --force and would overwrite it).'); process.exitCode = 1; }
  else build();
}
else console.log('usage: node scripts/research-market-prices.mjs fetch|build');
