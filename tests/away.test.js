const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const gone = require('../src/core/away'), logins = require('../src/core/logins');
const { pack, unpack } = require('../src/core/transfer');
const { createStore } = require('../src/core/store');
const crypt = { encrypt: (s) => Buffer.from(s).toString('base64'), decrypt: (s) => Buffer.from(s, 'base64').toString() };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'flare-fora-'));
const item = (n, o = {}) => ({ at: n, away: true, x: { title: 'T' + n, text: 'segredo', label: 'X · Post', network: 'x', url: 'https://x.com/', ...o } });

test('away: up to 3 one by one; more become the urgent ones plus one summary', () => {
  assert.deepEqual(gone.plan([item(1), item(2), item(3)]).sum, null);
  const p = gone.plan([item(1, { through: true }), item(2), item(3, { through: true }), item(4, { through: true }), item(5)]);
  assert.deepEqual(p.show.map((h) => h.x.title), ['T3', 'T4']); assert.equal(p.sum.length, 5); assert.equal(p.away, true);
  const g = gone.plan([1, 2, 3, 4].map((n) => ({ ...item(n), away: false }))); assert.equal(g.away, false); assert.equal(g.show.length, 0);
});
test('away: what waits survives a restart without the message text; damaged data is dropped', () => {
  const kept = JSON.parse(JSON.stringify(gone.pack([item(1)]))); assert.doesNotMatch(JSON.stringify(kept), /segredo/);
  assert.equal(gone.unpack(kept)[0].x.title, 'T1');
  for (const bad of [null, 5, {}, [null, 1, {}, { at: 'x', x: { title: 'a' } }, { at: 1 }, { at: 1, x: {} }]]) assert.deepEqual(gone.unpack(bad), []);
});
test('away: the list joins the previous one, newest first, with a limit', () => {
  const a = gone.merge(null, [item(1), item(2)]), b = gone.merge(a, [item(3)]);
  assert.deepEqual(b.map((x) => x.title), ['T3', 'T2', 'T1']); assert.equal(gone.merge(b, Array.from({ length: 300 }, (_, i) => item(i))).length, gone.MAX);
  assert.deepEqual(gone.count([{ network: 'x' }, { network: 'vgen' }, { network: 'x' }, {}]), [['x', 2], ['vgen', 1], ['', 1]]);
});
test('login key: kept, put back when lost, never replaced by nothing', () => {
  const d = tmp(), ls = path.join(d, 'Local State'), K = 'k'.repeat(300), key = () => JSON.parse(fs.readFileSync(ls, 'utf8')).os_crypt.encrypted_key;
  assert.equal(logins.keyGuard(d), 'none');
  fs.writeFileSync(ls, JSON.stringify({ os_crypt: { encrypted_key: K, audit_enabled: true }, other: 1 })); assert.equal(logins.keyGuard(d), 'saved'); assert.equal(logins.keyGuard(d), 'same');
  for (const broken of [null, '', '{"os_crypt":', '{}', '{"other":2,"os_crypt":{}}', '[]', '7']) { if (broken === null) fs.unlinkSync(ls); else fs.writeFileSync(ls, broken); assert.equal(logins.keyGuard(d), 'restored', String(broken)); assert.equal(key(), K); }
  const N = 'n'.repeat(300); fs.writeFileSync(ls, JSON.stringify({ os_crypt: { encrypted_key: N } })); logins.keyGuard(d);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(d, logins.SPARE), 'utf8')), { key: N, before: K });
});
test('logins: written again with every attribute, only once, and not at all without the safety copy', async () => {
  const d = tmp(); fs.mkdirSync(path.join(d, 'Partitions', 'x', 'Network'), { recursive: true }); fs.writeFileSync(path.join(d, 'Partitions', 'x', 'Network', 'Cookies'), 'x');
  const C = { name: 'auth', value: 'v', domain: '.x.com', hostOnly: false, path: '/', secure: true, httpOnly: true, session: false, expirationDate: 4e9, sameSite: 'lax' }, jar = [C, { ...C, name: 'own', domain: 'x.com', hostOnly: true }, { ...C, name: 's', session: true, expirationDate: undefined }], sets = [];
  const session = { fromPartition: () => ({ cookies: { get: async () => jar, set: async (c) => { sets.push(c); }, flushStore: async () => {} } }) }, safeStorage = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s), decryptString: (b) => b.toString() };
  const r = await logins.seal({ dir: d, version: '2.19.0', session, safeStorage }); assert.deepEqual(r, { x: { total: 2, bad: 0, lost: 0 } });
  assert.deepEqual(sets.map((c) => c.domain), ['.x.com', undefined]); assert.equal(sets[0].sameSite, 'lax'); assert.equal(sets[0].url, 'https://x.com/'); assert.equal(sets[0].httpOnly, true);
  assert.equal(await logins.seal({ dir: d, version: '2.19.0', session, safeStorage }), null); assert.equal(sets.length, 2);
});
test('priority travels to another PC; history only never keeps "urgent"', () => {
  const c = createStore(tmp(), crypt).config; assert.equal(c.quiet.away, true);
  c.quiet.away = false; c.sources.push({ id: 'aaaaaaaaaaaa', network: 'youtube', enabled: true, pc: true, target: { id: 'UC' + 'a'.repeat(22), name: 'A', url: 'https://www.youtube.com/' }, events: { video: { on: true, channelId: '', mention: '', through: true, calm: true }, live: { on: true, channelId: '', mention: '', through: true } } });
  const n = unpack(JSON.parse(JSON.stringify(pack(c, '2.19.0'))), createStore(tmp(), crypt).config, '2.19.0').config;
  assert.equal(n.quiet.away, false); assert.equal(n.sources[0].events.video.calm, true); assert.equal(n.sources[0].events.video.through, false); assert.equal(n.sources[0].events.live.through, true); assert.equal('calm' in n.sources[0].events.live, false);
});
