// Atualização pelo GitHub: o version.json diz a versão mais nova e o .exe (com SHA-256) nos Releases.
// O .exe só roda se a entrada tiver assinatura Ed25519 válida, o SHA-256 bater e o link for do GitHub do dono.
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
    const req = (testUrl() && LOCAL.test(url) ? require('http') : https).get(url, { headers: { 'user-agent': 'Flare' }, timeout }, (res) => {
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

// O que mudou: até 8 frases curtas. Só texto puro (nunca HTML).
const text = (x, max) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '');
const list = (a) => (Array.isArray(a) ? a : []).map((x) => text(x, 160)).filter(Boolean).slice(0, 8);
// Só confere os campos (versão mais nova, link do dono, .exe, SHA-256). A assinatura fica em accept().
// { version, exe, sha256, notes, changes } se tiver versão mais nova e válida; senão null
function pick(manifest, product, current) {
  const t = manifest && manifest[product];
  if (!t || typeof t.version !== 'string' || cmpVer(current, t.version) >= 0) return null;
  const exe = typeof t.url === 'string' ? t.url : '', sha256 = typeof t.sha256 === 'string' ? t.sha256.toLowerCase() : '';
  if (!(exe.startsWith(OWNER) || (testUrl() && LOCAL.test(exe))) || !/\.exe$/i.test(exe) || !/^[0-9a-f]{64}$/.test(sha256)) return null;
  return { version: t.version, exe, sha256, notes: text(t.notes, 300), changes: list(t.changes?.pt).length ? list(t.changes.pt) : list([t.notes]), changesEn: list(t.changes?.en) };
}

// Assinatura 7zone-update-v1 (Ed25519). Chaves públicas: k1 ativa, k2 reserva.
const SIG_PREFIX = '7zone-update-v1';
const SPKI = Buffer.from('302a300506032b6570032100', 'hex'); // cabeçalho DER de chave Ed25519
const pubKey = (b64) => {
  const raw = Buffer.from(String(b64), 'base64');
  return crypto.createPublicKey({ key: raw.length === 32 ? Buffer.concat([SPKI, raw]) : raw, format: 'der', type: 'spki' });
};
const KEYS = { k1: pubKey('inTpGmg9rQP+2O+AoIX9WtU2bKcjnwO3d91axZ9A6YA='), k2: pubKey('6D69UcqIODrF/dZGx6svUwrwQWH7P3/gP+YPQqWX/qI=') };
const sigMessage = (product, e) => Buffer.from([SIG_PREFIX, product, e.version, e.url, String(e.sha256).toLowerCase()].join('\n'), 'utf8');

// Só nos testes (AVISANTE_TEST_UPDATE ativo) e só para link 127.0.0.1: chave gerada pelo próprio teste.
function testKeys() {
  const k = testUrl() && process.env.AVISANTE_TEST_SIGKEY;
  if (!k) return {};
  try { return { teste: pubKey(k) }; } catch { return {}; }
}

// null se a entrada está assinada certo; senão o motivo
function verifyEntry(product, e, keys) {
  if (!e || typeof e !== 'object') return 'sem entrada';
  for (const f of ['version', 'url', 'sha256']) if (typeof e[f] !== 'string' || !e[f] || /[\r\n]/.test(e[f])) return `campo ${f} inválido`;
  const local = !!testUrl() && LOCAL.test(e.url);
  if (!e.url.startsWith(OWNER) && !local) return 'link fora do GitHub do dono';
  if (!/^[0-9a-f]{64}$/i.test(e.sha256)) return 'sha256 inválido';
  if (typeof e.sig !== 'string' || typeof e.sig_key !== 'string' || !e.sig || !e.sig_key) return 'sem assinatura';
  const pool = keys || (local ? testKeys() : KEYS);
  const key = Object.hasOwn(pool, e.sig_key) ? pool[e.sig_key] : null;
  if (!key) return `chave desconhecida (${e.sig_key.slice(0, 16)})`;
  const sig = Buffer.from(e.sig, 'base64');
  if (sig.length !== 64 || sig.toString('base64') !== e.sig) return 'assinatura mal formada';
  try { if (crypto.verify(null, sigMessage(product, e), key, sig)) return null; } catch {}
  return 'assinatura inválida';
}

// pick() + assinatura. É o que o app usa. O produto vem do código, nunca do version.json.
function accept(manifest, product, current, log = () => {}) {
  const info = pick(manifest, product, current);
  if (!info) return null;
  const why = verifyEntry(product, manifest[product]);
  if (why) { log('Atualização recusada:', info.version, '-', why); return null; }
  return info;
}

// Só para os testes: servidor local no lugar do GitHub. Fora de 127.0.0.1 não vale.
const LOCAL = /^http:\/\/127\.0\.0\.1:\d+\//;
const testUrl = () => (process.env.AVISANTE_TEST_UPDATE && LOCAL.test(process.env.AVISANTE_TEST_UPDATE) ? process.env.AVISANTE_TEST_UPDATE : '');

async function manifest(url = testUrl() || MANIFEST) {
  const res = await get(url, { timeout: 10000 });
  let body = '';
  for await (const c of res) { body += c; if (body.length > 256 * 1024) throw new Error('version.json grande demais'); }
  return JSON.parse(body);
}
const check = async (product, current, url, log) => accept(await manifest(url), product, current, log);
// Depois de atualizar: o que mudou na versão que está rodando.
async function news(product, current, lang = 'pt') { const t = (await manifest())[product]; return t && t.version === current ? (lang === 'en' && list(t.changes?.en).length ? list(t.changes.en) : list(t.changes?.pt)) : []; }

async function download(info, onProgress = () => {}, dir = path.join(os.tmpdir(), 'Flare-update')) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, info.exe.split('/').pop().replace(/[^\w.-]/g, '_') || 'Flare-Setup.exe');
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

module.exports = { news, SILENT, testUrl, MANIFEST, cmpVer, pick, accept, verifyEntry, sigMessage, pubKey, KEYS, check, download };
