// Atualização pelo GitHub: o version.json diz a versão mais nova e o .exe (com SHA-256) nos Releases.
// O .exe só roda se o SHA-256 bater e o link for do GitHub do dono.
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const MANIFEST = 'https://raw.githubusercontent.com/nekokokutan/ae-plugins/main/version.json';
const OWNER = 'https://github.com/nekokokutan/';

function cmpVer(a, b) {
  const x = String(a).split('.'), y = String(b).split('.');
  for (let i = 0; i < 4; i++) { const d = (parseInt(x[i], 10) || 0) - (parseInt(y[i], 10) || 0); if (d) return d < 0 ? -1 : 1; }
  return 0;
}

function get(url, { timeout = 15000, hops = 0 } = {}) {
  return new Promise((resolve, reject) => {
    if (hops > 5) return reject(new Error('muitos redirecionamentos'));
    const req = (testUrl() && LOCAL.test(url) ? require('http') : https).get(url, { headers: { 'user-agent': 'Vigia' }, timeout }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve(get(new URL(res.headers.location, url).toString(), { timeout, hops: hops + 1 }));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`HTTP ${res.statusCode}`)); }
      resolve(res);
    });
    req.on('timeout', () => req.destroy(new Error('tempo esgotado')));
    req.on('error', reject);
  });
}

// { version, exe, sha256, notes } se tiver versão mais nova e válida; senão null
function pick(manifest, product, current) {
  const t = manifest && manifest[product];
  if (!t || !t.version || cmpVer(current, t.version) >= 0) return null;
  const exe = String(t.url || ''), sha256 = String(t.sha256 || '').toLowerCase();
  if (!(exe.startsWith(OWNER) || (testUrl() && LOCAL.test(exe))) || !/\.exe$/i.test(exe) || !/^[0-9a-f]{64}$/.test(sha256)) return null;
  return { version: String(t.version), exe, sha256, notes: String(t.notes || '').slice(0, 300) };
}

// Só para os testes: servidor local no lugar do GitHub. Fora de 127.0.0.1 não vale.
const LOCAL = /^http:\/\/127\.0\.0\.1:\d+\//;
const testUrl = () => (process.env.AVISANTE_TEST_UPDATE && LOCAL.test(process.env.AVISANTE_TEST_UPDATE) ? process.env.AVISANTE_TEST_UPDATE : '');

async function check(product, current, url = testUrl() || MANIFEST) {
  const res = await get(url, { timeout: 10000 });
  let body = '';
  for await (const c of res) { body += c; if (body.length > 256 * 1024) throw new Error('version.json grande demais'); }
  return pick(JSON.parse(body), product, current);
}

async function download(info, onProgress = () => {}, dir = path.join(os.tmpdir(), 'Vigia-update')) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, info.exe.split('/').pop().replace(/[^\w.-]/g, '_') || 'Vigia-Setup.exe');
  const res = await get(info.exe, { timeout: 30000 });
  const total = +res.headers['content-length'] || 0;
  const hash = crypto.createHash('sha256');
  const out = fs.createWriteStream(file);
  let got = 0, last = -1;
  try {
    for await (const c of res) {
      hash.update(c); got += c.length;
      if (!out.write(c)) await new Promise((r) => out.once('drain', r));
      const p = total ? Math.floor((got * 100) / total) : -1;
      if (p !== last) { last = p; onProgress(p); }
    }
    await new Promise((r, j) => out.end((e) => (e ? j(e) : r())));
  } catch (e) { out.destroy(); try { fs.unlinkSync(file); } catch {} throw e; }
  if (hash.digest('hex') !== info.sha256) { try { fs.unlinkSync(file); } catch {} throw new Error('o arquivo baixado não confere (SHA-256); nada foi aberto'); }
  return file;
}

// Instala calado por cima e abre de novo sozinho (--force-run). Os dados ficam fora da pasta do programa.
const SILENT = ['--updated', '/S', '--force-run'];

module.exports = { SILENT, testUrl, MANIFEST, cmpVer, pick, check, download };
