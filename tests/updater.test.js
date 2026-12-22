const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pick, cmpVer, download } = require('../src/core/updater');

const SHA = 'a'.repeat(64);
const ok = { version: '2.6.0', url: 'https://github.com/nekokokutan/vigia/releases/download/v2.6.0/Vigia-Setup-2.6.0.exe', sha256: SHA };

test('compara versões', () => {
  assert.equal(cmpVer('2.5.0', '2.6.0'), -1);
  assert.equal(cmpVer('2.10.0', '2.9.9'), 1);
  assert.equal(cmpVer('2.5', '2.5.0'), 0);
});

test('só oferece versão mais nova, do GitHub do dono, .exe e com SHA-256', () => {
  assert.equal(pick({ vigia: ok }, 'vigia', '2.5.0').version, '2.6.0');
  assert.equal(pick({ vigia: ok }, 'vigia', '2.6.0'), null);
  assert.equal(pick({ vigia: ok }, 'nexus', '1.0.0'), null);
  assert.equal(pick({ vigia: { ...ok, url: 'https://github.com/outro/x/releases/download/v1/a.exe' } }, 'vigia', '1.0.0'), null);
  assert.equal(pick({ vigia: { ...ok, url: ok.url.replace('.exe', '.zip') } }, 'vigia', '1.0.0'), null);
  assert.equal(pick({ vigia: { ...ok, sha256: 'xyz' } }, 'vigia', '1.0.0'), null);
});

test('download confere o SHA-256 e apaga o arquivo se não bater', async () => {
  const body = Buffer.from('instalador de mentira');
  const good = crypto.createHash('sha256').update(body).digest('hex');
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-length': body.length }); r.end(body); }).listen(0);
  const https = require('https'); const orig = https.get;
  https.get = (u, o, cb) => http.get(`http://127.0.0.1:${srv.address().port}/x.exe`, o, cb); // replaces the network with a local server
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vg-'));
  try {
    const f = await download({ exe: ok.url, sha256: good }, () => {}, dir);
    assert.deepEqual(fs.readFileSync(f), body);
    await assert.rejects(download({ exe: ok.url, sha256: SHA }, () => {}, dir), /SHA-256/);
    assert.equal(fs.readdirSync(dir).length, 0); // what didn't match was deleted
  } finally { https.get = orig; srv.close(); }
});

test('download stopped midway: no uncaught error and no file left', async (t) => {
  const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), up = require('../src/core/updater');
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-length': 100000 }); let i = 0; const go = () => { if (r.destroyed || i++ > 100) return; r.write(Buffer.alloc(1000)); setTimeout(go, 5); }; go(); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flare-t-')); process.env.AVISANTE_TEST_UPDATE = base + '/v.json';
  t.after(() => { delete process.env.AVISANTE_TEST_UPDATE; srv.closeAllConnections(); srv.close(); });
  let n = 0; await assert.rejects(up.download({ exe: base + '/a.exe', sha256: '0' }, () => { if (++n > 5) throw new Error('cancelled'); }, dir), /cancelled/);
  await new Promise((r) => setTimeout(r, 300)); assert.deepEqual(fs.readdirSync(dir), []);
});
