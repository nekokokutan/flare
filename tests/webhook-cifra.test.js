// Webhook links on disk: encrypted, migrated from plain text without losing anything.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { createStore } = require('../src/core/store');

const URL = 'https://discord.com/api/webhooks/123456789012345678/token-de-teste';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'flare-cifra-'));
const crypt = { encrypt: (s) => 'enc:' + Buffer.from(s).toString('base64'), decrypt: (s) => { if (!s.startsWith('enc:')) throw new Error('bad'); return Buffer.from(s.slice(4), 'base64').toString(); } };
const disk = (d) => JSON.parse(fs.readFileSync(path.join(d, 'avisante.json'), 'utf8'));
const old = (d) => fs.writeFileSync(path.join(d, 'avisante.json'), JSON.stringify({ channels: [{ id: 'c1', name: 'geral', webhookUrl: URL }], sources: [] }));

test('plain link from an older version is encrypted on disk and still works', () => {
  const d = tmp(); old(d);
  const s = createStore(d, crypt);
  assert.equal(s.channel('c1').webhookUrl, URL, 'works in memory');
  const c = disk(d).channels[0];
  assert.equal(c.webhookUrl, undefined, 'no plain link on disk');
  assert.ok(c.webhookEnc && !JSON.stringify(disk(d)).includes('token-de-teste'), 'only the encrypted link is saved');
  assert.equal(createStore(d, crypt).channel('c1').webhookUrl, URL, 'opens again next start');
});

test('if encryption fails, the plain link stays (nothing is lost)', () => {
  const d = tmp(); old(d);
  createStore(d, { encrypt: () => { throw new Error('no key'); }, decrypt: crypt.decrypt });
  assert.equal(disk(d).channels[0].webhookUrl, URL);
});

test('a link that cannot be decrypted (other Windows) asks to paste again, other channels keep working', () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, 'avisante.json'), JSON.stringify({ channels: [{ id: 'c1', name: 'a', webhookEnc: 'lixo' }, { id: 'c2', name: 'b', webhookEnc: crypt.encrypt(URL) }], sources: [] }));
  const s = createStore(d, crypt);
  assert.equal(s.channel('c1').webhookUrl, '');
  assert.match(s.channel('c1').error, /Cole o link de novo/);
  assert.equal(s.channel('c2').webhookUrl, URL);
});
