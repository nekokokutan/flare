const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { cleanTheme, setTheme } = require('../src/core/theme');
const { THEMES } = require('../src/ui/temas');
const { createStore } = require('../src/core/store');
const { pack, unpack } = require('../src/core/transfer');
const i18n = require('../src/ui/i18n');
const crypt = { encrypt: (s) => Buffer.from(s).toString('base64'), decrypt: (s) => Buffer.from(s, 'base64').toString() };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'flare-temas-'));
const V = '2.19.0', OLD = { fx: 'neve', color: '#12ab34', level: 140, size: 80, opacity: 70 };
const open = (screen) => { const d = tmp(); if (screen) fs.writeFileSync(path.join(d, 'avisante.json'), JSON.stringify({ version: 2, sources: [], channels: [], screen })); return createStore(d, crypt); };

test('existing users keep the default look and their border', () => {
  const s = open({ on: true, sound: 'pop', border: OLD }).config.screen;
  assert.equal(s.theme, ''); assert.deepEqual(s.border, OLD); assert.equal('borders' in s, false);
  assert.equal(open().config.screen.theme, '');
});
test('each theme keeps its own border, and the default comes back as it was', () => {
  const s = { theme: '', border: { ...OLD }, nets: { x: { border: '#ffffff' } } };
  assert.equal(setTheme(s, 'neon'), true);
  assert.deepEqual(s.border, { ...THEMES.neon.border, color: OLD.color }, 'suggested border, with the color already chosen');
  s.border.level = 60; setTheme(s, 'pixel'); setTheme(s, 'neon'); assert.equal(s.border.level, 60);
  setTheme(s, ''); assert.deepEqual(s.border, OLD); assert.deepEqual(s.nets, { x: { border: '#ffffff' } });
  assert.equal(THEMES.neon.border.level, 170, 'the table is never changed');
});
test('unknown themes are refused', () => {
  for (const id of ['outro', '__proto__', 'constructor', 'toString', null, undefined, 1, {}, ['neon']]) { const s = { theme: 'neon', border: { ...OLD } }; assert.equal(setTheme(s, id), false); assert.equal(s.theme, 'neon'); assert.deepEqual(s.border, OLD); }
});
test('damaged settings fall back to the default look', () => {
  for (const t of ['x"><script>', '__proto__', 5, null, {}]) assert.equal(open({ theme: t }).config.screen.theme, '');
  for (const b of [null, 'x', [], 7]) assert.deepEqual(cleanTheme({ theme: 'mini', borders: b }), { theme: 'mini' });
  assert.deepEqual(cleanTheme(JSON.parse('{"theme":"mini","borders":{"":{"fx":"x","color":"red;}","level":9999,"size":"1","opacity":50,"extra":1},"mini":{"fx":"fade"},"zzz":{"fx":"fade"},"__proto__":{"fx":"fade"}}}')),
    { theme: 'mini', borders: { '': { fx: 'simples', color: '', level: 100, size: 100, opacity: 50 } } });
});
test('the theme survives a restart and travels to another PC', () => {
  const a = open({ border: OLD }); setTheme(a.config.screen, 'fofo'); a.saveConfig();
  const again = createStore(a.dir, crypt).config; assert.equal(again.screen.theme, 'fofo'); assert.deepEqual(again.screen.borders[''], OLD);
  const file = JSON.parse(JSON.stringify(pack(again, V))), here = open().config, n = unpack(file, here, V).config.screen;
  assert.equal(n.theme, 'fofo'); assert.deepEqual(n.border, again.screen.border); assert.deepEqual(n.borders, again.screen.borders);
  file.screen.theme = 'javascript:'; file.screen.borders = { neon: 3 }; const m = unpack(file, again, V).config.screen;
  assert.equal(m.theme, ''); assert.equal('borders' in m, false);
  delete file.screen.theme; assert.equal(unpack(file, again, V).config.screen.theme, '', 'file from an older version');
});
test('names in English, fonts with their license and no outside address', () => {
  for (const k of [...Object.values(THEMES).map((t) => t.name), 'Tema do aviso', 'Oi!']) assert.ok(i18n.EN[k], k);
  const ui = path.join(__dirname, '../src/ui'), css = fs.readFileSync(path.join(ui, 'temas.css'), 'utf8');
  for (const [, u] of css.matchAll(/url\(([^)]+)\)/g)) { assert.match(u, /^fontes\/[\w-]+\.woff2$/); assert.ok(fs.statSync(path.join(ui, u)).size < 60000); assert.match(fs.readFileSync(path.join(ui, u.replace('.woff2', '-OFL.txt')), 'utf8'), /SIL OPEN FONT LICENSE/i); }
  for (const f of ['index.html', 'banner.html']) assert.match(fs.readFileSync(path.join(ui, f), 'utf8'), /default-src 'none';.*font-src 'self'[;"]/);
});
