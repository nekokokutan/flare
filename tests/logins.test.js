const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const logins = require('../src/core/logins');
const { pack, unpack, plan } = require('../src/core/away');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'flare-logins-'));
const safeStorage = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s).map((b) => b ^ 90), decryptString: (b) => Buffer.from(b).map((x) => x ^ 90).toString() };
const later = Date.now() / 1000 + 9e5;
function fake(jars) {
  return { fromPartition: (p) => ({ cookies: {
    get: async () => jars[p] || [], flushStore: async () => {},
    set: async (c) => { (jars[p] = (jars[p] || []).filter((o) => o.name !== c.name)).push({ name: c.name, value: c.value, domain: c.domain || new URL(c.url).hostname, hostOnly: !c.domain, path: c.path, secure: c.secure, httpOnly: c.httpOnly, expirationDate: c.expirationDate }); },
  } }) };
}
const cookie = (name, value = 'made-up-' + name) => ({ name, value, httpOnly: name !== 'visitor', domain: '.x.example', path: '/', secure: true, expirationDate: later });

test('an older version ran last: only then', () => {
  const f = path.join(tmp(), 'a.log'), w = (...v) => fs.writeFileSync(f, v.map((x) => `[22/12/2026, 10:00:00] Flare iniciado ${x} \n`).join(''));
  assert.equal(logins.oldRan(f), false);
  w('2.18.3', '2.19.0'); assert.equal(logins.oldRan(f), false);
  w('2.19.0', '2.18.3'); assert.equal(logins.oldRan(f), true);
  fs.renameSync(f, f + '.old'); assert.equal(logins.oldRan(f), true); fs.rmSync(f + '.old');
  w('2.18.3', '3.1.0'); assert.equal(logins.oldRan(f), false);
});
test('spare copy: locked, comes back whole, a new sign-in stays, signing out clears it', async () => {
  const dir = tmp(); for (const p of ['x', 'vgen']) fs.mkdirSync(path.join(dir, 'Partitions', p), { recursive: true });
  const jars = { 'persist:x': [cookie('a'), cookie('b'), cookie('visitor')], 'persist:vgen': [cookie('c')] }, session = fake(jars), o = { dir, session, safeStorage };
  await logins.keep(o); assert.ok(!fs.readFileSync(path.join(dir, logins.KEPT)).includes('made-up'));
  jars['persist:x'] = [cookie('visitor', 'other')]; jars['persist:vgen'] = [cookie('c', 'signed in again')];
  assert.deepEqual(await logins.restore(o), ['x']);
  assert.deepEqual(jars['persist:x'].map((c) => c.value), ['made-up-a', 'made-up-b', 'made-up-visitor']); assert.deepEqual(jars['persist:vgen'].map((c) => c.value), ['signed in again']);
  jars['persist:x'] = []; await logins.keep(o); assert.deepEqual(await logins.restore(o), []);
});
test('held alerts keep their history id, and a summary never repeats more than 2 urgent ones', () => {
  const h = [1, 2, 3, 4, 5].map((i) => ({ at: i, away: false, x: { id: 'h' + i, title: 't' + i, through: i > 1 } }));
  assert.equal(unpack(pack(h))[0].x.id, 'h1');
  const p = plan(h); assert.equal(p.away, false); assert.deepEqual(p.show.map((x) => x.x.id), ['h4', 'h5']); assert.equal(p.sum.length, 5);
});
