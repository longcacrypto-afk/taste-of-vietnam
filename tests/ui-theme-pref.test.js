// UI mới (feat/ui-moi): giao diện là lựa chọn của người dùng (Hồ sơ → Giao diện), mặc định = bản sáng gốc.
// (a) mặc định không có data-tov-theme; (b) chọn → attribute + localStorage, "Theo hệ thống" theo matchMedia,
// sync từ hồ sơ chỉ khi đã đăng nhập; (c) API hồ sơ nhận trường ui_theme; (d) Hồ sơ có 3 chip tiếng Việt.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { validateProfilePatch } from '../src/services/profileService.js';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const shell = read('ui-design/src/app_shell.html');
const boot = shell.match(/<script data-tov-theme-boot>([\s\S]*?)<\/script>/)?.[1];

function fakeWindow({ stored = null, systemDark = false, role = 'guest' } = {}) {
  const store = new Map();
  if (stored) store.set('tov_theme', stored);
  const html = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; }, getAttribute(k) { return this.attrs[k] ?? null; } };
  const meta = { attrs: { content: '#FBBF24' }, setAttribute(k, v) { this.attrs[k] = v; } };
  const w = {
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    document: { documentElement: html, querySelector: (s) => (s.includes('theme-color') ? meta : null) },
    matchMedia: () => ({ matches: systemDark, addEventListener() {} }),
    TOV_AUTH: { role: () => role },
  };
  w.window = w;
  vm.createContext(w);
  vm.runInContext(boot, w);
  return { w, html, meta, store };
}

test('(a) mặc định: không có data-tov-theme, theme-color gốc #FBBF24, script chạy trong <head> trước <style>', () => {
  assert.ok(boot, 'app_shell.html có <script data-tov-theme-boot>');
  assert.ok(shell.indexOf('data-tov-theme-boot') < shell.indexOf('<style'), 'script đứng trước CSS để không chớp');
  const html = read('ui-design/index.html');
  assert.match(html, /^<!DOCTYPE html>\s*<html lang="vi">/i, 'thẻ <html> không gắn sẵn data-tov-theme');
  assert.ok(html.includes('data-tov-theme-boot'), 'index.html đã build có script khởi động giao diện');
  assert.match(html, /<meta name="theme-color" content="#FBBF24" \/>/);
  const { html: h, meta } = fakeWindow();
  assert.equal(h.getAttribute('data-tov-theme'), null);
  assert.equal(h.getAttribute('data-tov-theme-pref'), 'default');
  assert.equal(meta.attrs.content, '#FBBF24');
});

test('(b) chọn giao diện: attribute + localStorage; "Theo hệ thống" theo thiết bị; giá trị lạ về mặc định', () => {
  const { w, html, meta, store } = fakeWindow();
  assert.equal(w.TOV_THEME.set('dark'), 'dark');
  assert.equal(html.getAttribute('data-tov-theme'), 'dark');
  assert.equal(store.get('tov_theme'), 'dark');
  assert.equal(meta.attrs.content, '#18181B');
  w.TOV_THEME.set('default');
  assert.equal(html.getAttribute('data-tov-theme'), null);
  assert.equal(store.get('tov_theme'), 'default');
  w.TOV_THEME.set('system');
  assert.equal(html.getAttribute('data-tov-theme'), null, 'thiết bị sáng → sáng');
  assert.equal(html.getAttribute('data-tov-theme-pref'), 'system');
  const d = fakeWindow({ stored: 'system', systemDark: true });
  assert.equal(d.html.getAttribute('data-tov-theme'), 'dark', 'thiết bị tối → tối');
  const bad = fakeWindow({ stored: 'neon' });
  assert.equal(bad.html.getAttribute('data-tov-theme'), null);
  assert.equal(bad.w.TOV_THEME.get(), 'default');
  const persisted = fakeWindow({ stored: 'dark' });
  assert.equal(persisted.html.getAttribute('data-tov-theme'), 'dark', 'mở lại trang: áp ngay từ localStorage');
  assert.deepEqual(JSON.parse(JSON.stringify(persisted.w.TOV_THEME.LABELS)), { default: 'Mặc định', dark: 'Tối · AI Chef', system: 'Theo hệ thống' });
});

test('(b2) sync từ hồ sơ: tài khoản đăng nhập theo máy chủ; khách (hồ sơ dùng chung) không đồng bộ', () => {
  const u = fakeWindow({ role: 'user' });
  assert.equal(u.w.TOV_THEME.sync({ ui_theme: 'dark' }), true);
  assert.equal(u.html.getAttribute('data-tov-theme'), 'dark');
  assert.equal(u.w.TOV_THEME.sync({ ui_theme: 'dark' }), false, 'không đổi → không ghi lại');
  assert.equal(u.w.TOV_THEME.sync({}), false, 'hồ sơ chưa có ui_theme → giữ máy');
  const g = fakeWindow({ role: 'guest' });
  assert.equal(g.w.TOV_THEME.sync({ ui_theme: 'dark' }), false);
  assert.equal(g.html.getAttribute('data-tov-theme'), null);
  const rt = read('ui-design/src/product_runtime.js');
  assert.match(rt, /if \(key === "profile"\) \{ try \{ window\.TOV_THEME\?\.sync\?\.\(data\);/, 'product_runtime gọi sync khi tải /me/profile');
});

test('(c) API hồ sơ: ui_theme nhận default | dark | system, từ chối giá trị khác', () => {
  const p = { budget_min: 0, budget_max: 100000 };
  for (const v of ['default', 'dark', 'system']) assert.equal(validateProfilePatch(p, { ui_theme: v }).profile.ui_theme, v);
  for (const bad of ['neon', '', 1, null, ['dark']]) assert.ok(validateProfilePatch(p, { ui_theme: bad }).error, String(bad));
});

test('(d) Hồ sơ: mục "Giao diện" với 3 chip tiếng Việt, khách lưu trên máy, tài khoản PATCH ui_theme', () => {
  const ui = read('ui-design/src/profile_ui.js');
  assert.match(ui, /data-prof-theme/);
  assert.match(ui, /🎨 Giao diện/);
  assert.match(ui, /T\.VALUES\.map\(\(v\) => chip\(cur === v, T\.LABELS\[v\], `PROFILE_UI\.theme\('\$\{v\}'\)`, `data-ui-theme="\$\{v\}"`\)\)/);
  assert.match(ui, /theme\(v\) \{[\s\S]*?T\.set\(v\);[\s\S]*?if \(signedIn\(\)\) return PROFILE_UI\.patch\(\{ ui_theme: v \}/);
  assert.match(ui, /lưu trên máy này/);
  assert.ok(ui.indexOf('+ themeHtml() +') > 0, 'khối Giao diện nằm trong trang Hồ sơ hiện có (không thêm màn)');
  const kit = read('ui-design/src/ui_kit.js');
  assert.match(kit, /'🎨': \['palette', 'amber'\]/);
  assert.match(kit, /^\s{6}palette: '<path/m);
});
