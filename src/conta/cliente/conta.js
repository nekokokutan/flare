// 7ZONE account inside the apps (Electron and Node). One sign-in, shared by every app of this Windows user.
// Lives in %LOCALAPPDATA%\7ZONE\conta, outside any app's folder: updating, repairing or reinstalling never touches it.
// Golden rule: only signs out when the person asks or when the server answers "ended" for this same sign-in.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');

const FORMAT = 1, ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // no I, L, O or U: easy to confuse
const napping = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// ---------- recovery code and encryption ----------
function newRecovery() { let n = BigInt('0x' + crypto.randomBytes(15).toString('hex')), s = ''; for (let i = 0; i < 24; i++) { s = ALPHABET[Number(n & 31n)] + s; n >>= 5n; } return s.match(/.{4}/g).join('-'); }
function readRecovery(text) {
  const s = String(text).toUpperCase().replace(/[\s\-–—]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (s.length !== 24 || [...s].some((c) => !ALPHABET.includes(c))) return null;
  let n = 0n; for (const c of s) n = (n << 5n) | BigInt(ALPHABET.indexOf(c)); return Buffer.from(n.toString(16).padStart(30, '0'), 'hex');
}
const derive = (key, keyId, use) => Buffer.from(crypto.hkdfSync('sha256', key, Buffer.from(keyId, 'hex'), '7zone-conta/v1/' + use, 32));
function seal(key, aad, plain) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); c.setAAD(Buffer.from(aad)); return Buffer.concat([iv, c.update(plain), c.final(), c.getAuthTag()]).toString('base64'); }
function unseal(key, aad, text) { const b = Buffer.from(text, 'base64'); if (b.length < 28) throw new Error('curto'); const d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12), { authTagLength: 16 }); d.setAAD(Buffer.from(aad)); d.setAuthTag(b.subarray(-16)); return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]); }
const wrapKey = (recovery, key, keyId) => seal(derive(readRecovery(recovery), keyId, 'recuperacao'), 'recuperacao|' + keyId, key);
const unwrapKey = (recovery, wrapped, keyId) => unseal(derive(readRecovery(recovery), keyId, 'recuperacao'), 'recuperacao|' + keyId, wrapped);
// Fixed key order: the same settings always give the same mark.
const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((y) => [y, x[y]])) : x));

// Name: accents and emoji are fine; line breaks and invisible characters are removed; up to 40 letters.
function cleanName(text) {
  const s = String(text ?? '').normalize('NFC').replace(/[\p{Cc}\p{Cs}\p{Co}\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!/[\p{L}\p{N}\p{S}\p{P}]/u.test(s)) return '';
  let out = '', n = 0; for (const { segment } of new Intl.Segmenter().segment(s)) { if (n++ >= 40 || out.length + segment.length > 160) break; out += segment; } return out.trim();
}

const cleanPic = (p) => (typeof p === 'string' && /^[A-Z@]$/.test(p) ? p : '');

// ---------- Windows protection (only this user, on this PC, opens it) ----------
function dpapi(koffi) {
  const c = koffi.load('crypt32.dll'), k = koffi.load('kernel32.dll');
  const Blob = koffi.struct({ size: 'uint32', data: 'void *' }), P = koffi.pointer(Blob);
  const args = (first) => [P, first, P, 'void *', 'void *', 'uint32', koffi.out(P)];
  const enc = c.func('__stdcall', 'CryptProtectData', 'bool', args('str16')), dec = c.func('__stdcall', 'CryptUnprotectData', 'bool', args('void *')), free = k.func('__stdcall', 'LocalFree', 'void *', ['void *']);
  const extra = Buffer.from('7ZONE.conta.v1'), blob = (b) => ({ size: b.length, data: b });
  const run = (fn, b) => { const o = {}; if (!fn(blob(b), null, blob(extra), null, null, 1, o)) throw new Error('dpapi'); try { return Buffer.from(koffi.decode(o.data, 'uint8', o.size)); } finally { free(o.data); } };
  return { protect: (b) => run(enc, b), unprotect: (b) => run(dec, b) };
}

// ---------- login file ----------
function store(dir, box) {
  const file = path.join(dir, 'conta.dat'), bak = file + '.bak', lock = path.join(dir, 'conta.lock');
  const swap = (from, to) => { for (let i = 0; ; i++) { try { return fs.renameSync(from, to); } catch (e) { if (i > 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; napping(25); } } }; // an antivirus may hold the file for an instant
  const put = (to, data) => { const tmp = `${to}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`; try { const h = fs.openSync(tmp, 'wx'); try { fs.writeFileSync(h, data); fs.fsyncSync(h); } finally { fs.closeSync(h); } swap(tmp, to); } catch (e) { try { fs.unlinkSync(tmp); } catch { /* never existed */ } throw e; } };
  const one = (f) => { let raw; for (let i = 0; ; i++) { try { raw = fs.readFileSync(f); break; } catch (e) { if (e.code === 'ENOENT') return { none: true }; if (i > 20) return { bad: true }; napping(25); } } try { const j = JSON.parse(box.unprotect(raw).toString('utf8')); return j && typeof j === 'object' && Number.isInteger(j.v) ? { data: migrate(j) } : { bad: true }; } catch { return { bad: true }; } };
  // Could not open is not the same as signed out: returns "unreadable" and leaves the file as it is.
  function read() { const a = one(file); if (a.data) return a.data; const b = one(bak); if (b.data) return b.data; return a.none && b.none ? null : { unreadable: true }; }
  function write(j) { fs.mkdirSync(dir, { recursive: true }); const d = box.protect(Buffer.from(JSON.stringify(j))); put(file, d); try { put(bak, d); } catch { /* the copy is only a safety net */ } }
  function clear() { for (const f of [bak, file]) for (let i = 0; ; i++) { try { fs.unlinkSync(f); break; } catch (e) { if (e.code === 'ENOENT') break; if (i > 20) throw e; napping(25); } } }
  // One app at a time changes the file. A lock left by a crash expires in 10 s.
  function locked(fn) {
    fs.mkdirSync(dir, { recursive: true }); const until = Date.now() + 15e3;
    for (;;) { try { fs.mkdirSync(lock); break; } catch (e) { if (!['EEXIST', 'EPERM', 'EACCES'].includes(e.code)) throw e; try { if (Date.now() - fs.statSync(lock).mtimeMs > 10e3) { fs.rmdirSync(lock); continue; } } catch { /* another app has just released it */ } if (Date.now() > until) throw new Error('trava'); napping(15); } }
    try { return fn(); } finally { try { fs.rmdirSync(lock); } catch { /* already gone */ } }
  }
  return { file, bak, read, write, clear, locked };
}
// A format newer than this app: uses what it knows and never rewrites it (see "change"). An old format is upgraded here.
function migrate(j) { return j.v < FORMAT ? { ...j, v: FORMAT } : j; }

// ---------- account ----------
// Code run from source and test copies never touch the real sign-in: they need their own folder, or the account stays off.
const REAL = path.join(process.env.LOCALAPPDATA || os.homedir(), '7ZONE', 'conta');
const testing = (exe = process.execPath, env = process.env) => /^(node|electron)(\.exe)?$/i.test(path.basename(exe)) || !!env.ELECTRON_RUN_AS_NODE || ['AVISANTE_TEST', 'VGEN_NOTIFIER_DATA', 'NPW_DATA_DIR', 'WHISK_DATA', 'TIKKO_DATA', 'SEVENLIVE_UD', 'SEVENLIVE_TEST', 'CONTA_DIR', 'CONTA_URL', 'CONTA_TESTE'].some((k) => env[k]);
const sameDir = (a, b) => { const real = (p) => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } }; return real(a).toLowerCase() === real(b).toLowerCase(); };

function createClient({ app, url, koffi, box = dpapi(koffi), dir = REAL, pc = os.hostname(), system = `Windows ${+os.release().split('.')[2] >= 22000 ? 11 : 10}`, fetch: get = fetch, timeout = 12e3 }) {
  const off = testing() && sameDir(dir, REAL); if (off) { dir = path.join(os.tmpdir(), '7zone-conta-desligada-' + process.pid); url = 'http://127.0.0.1:9'; }
  const S = store(dir, box), syncFile = path.join(dir, `ajustes-${app}.json`);
  let ask = null, pending = null; // open code request; recovery code not kept yet
  const change = (fn) => S.locked(() => { const j = S.read(); if (j && j.unreadable) throw Object.assign(new Error('unreadable'), { code: 'unreadable' }); if (j && j.v > FORMAT) return j; const n = fn(j); if (n) S.write(n); return n || j; });

  // busy: the front door is full for everyone, not for this person. Tries again by itself for a few seconds.
  async function http(...a) { for (let i = 1; ; i++) { const r = await http1(...a); if (!r.busy || i > 4) return r; await new Promise((ok) => setTimeout(ok, 500 * i + Math.random() * 500)); } }
  async function http1(method, p, body, token, wait = timeout) {
    let r, j; try { r = await get(url + p, { method, redirect: 'error', signal: AbortSignal.timeout(wait), headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body && JSON.stringify(body) }); j = await r.json(); } catch { return { error: 'net' }; }
    if (r.ok && j && typeof j === 'object') return j;
    return r.status < 500 && j && typeof j.error === 'string' ? j : { error: 'net' };
  }
  // Signed-in request. "ended" only counts for the sign-in that is in the file now: another app may have just signed in again.
  async function api(method, p, body) {
    const a = S.read(); if (!a) return { error: 'signed-out' }; if (a.unreadable) return { error: 'unreadable' }; if (!a.token) return { error: 'signed-out' };
    const r = await http(method, p, body, a.token);
    if (r.error === 'ended') {
      if (r.sid !== a.sid) return { error: 'net' };
      S.locked(() => { const n = S.read(); if (!n || n.unreadable || n.sid !== r.sid) return; if (['expired', 'replaced'].includes(r.reason)) S.write({ ...n, token: '' }); else S.clear(); }); // expired: keeps the key, so the email code alone is enough
      return { error: 'signed-out', reason: r.reason };
    }
    if (r.error === 'token') { // unknown to the server but not ended: stays signed in until its own date
      if (Date.now() > a.expires) change((n) => (n && n.sid === a.sid ? { ...n, token: '' } : null));
      return { error: 'net' };
    }
    return r;
  }

  const status = () => { const a = S.read(); if (!a) return { state: 'out' }; if (a.unreadable) return { state: 'unreadable' }; return { state: !a.token ? 'expired' : a.key ? 'in' : 'locked', email: a.email, name: a.name || '', pic: a.pic || '', expires: a.expires }; };
  async function refresh() { const r = await api('GET', '/api/v1/me'); if (r.error) return { ...status(), offline: r.error === 'net' }; const a = S.read(); if (a && a.key && r.keyId !== a.keyId) change((n) => (n && n.sid === r.sid && n.keyId !== r.keyId ? { ...n, key: '', keyId: '' } : null)); else if (a && a.key && (r.revs.perfil || 0) !== (a.nameRev || 0)) await syncName(); return { ...status(), offline: false }; }

  // Under a flood the service asks for a little computing before it accepts (about a second, off the main path). No one notices; thousands of requests do.
  async function prove({ salt, bits }, seed) {
    if (typeof salt !== 'string' || !(bits >= 0 && bits <= 24)) return null; const h = crypto.createHash('sha256').update(seed).digest('hex');
    for (let n = 0; n < 2 ** 28; n++) { const d = crypto.createHash('sha256').update(`${salt}:${h}:${n}`).digest(); if (d.readUInt32BE(0) >>> (32 - bits) === 0 || !bits) return { salt, n }; if (n % 2000 === 1999) await new Promise((r) => setImmediate(r)); }
    return null;
  }
  async function guarded(p, body, seed, token, wait) {
    const go = (b) => http('POST', p, b, token, wait);
    const r = await go(body); if (r.error !== 'wait' || !r.work) return r; const work = await prove(r.work, seed); return work ? go({ ...body, work }) : r;
  }
  async function sendCode(email, lang) { const r = await guarded('/api/v1/code', { email, lang, app }, email, '', Math.max(timeout, 28e3)); if (r.error) return { error: ['email', 'wait', 'closed'].includes(r.error) ? r.error : 'net', ...(r.s > 0 ? { s: r.s } : {}) }; ask = r.id; misses = 0; return {}; }
  // Goes to the public suggestions channel, with or without an account. Only what the person sees in the box is sent; the sign-in goes along just to count toward the account's own limit.
  async function feedback({ as = app, version, lang, kind, text }) { const a = S.read(), r = await guarded('/api/v1/feedback', { app: as, version, lang, kind, text }, text, (a && !a.unreadable && a.token) || '', Math.max(timeout, 20e3)); return r.error ? { error: ['short', 'long', 'link', 'wait', 'full', 'off'].includes(r.error) ? r.error : 'net' } : r.held ? { held: true } : {}; }
  // "locked" = too many tries: with s, wait; without it, this code no longer counts (the 5th wrong one ends it, and the service just says "expired").
  let misses = 0;
  async function verify(code) {
    if (!ask) return { error: 'expired' };
    const old = S.read(), r = await http('POST', '/api/v1/verify', { id: ask, code, pc, system, ...(old && old.token ? { token: old.token } : {}) });
    if (r.error === 'wrong') misses++;
    if (r.error) return { error: ['wait', 'locked'].includes(r.error) || (r.error === 'expired' && misses >= 4) ? 'locked' : ['wrong', 'expired'].includes(r.error) ? r.error : 'net', ...(r.s > 0 ? { s: r.s } : {}) };
    ask = null; const same = old && !old.unreadable && old.email === r.email && old.key && old.keyId === r.keyId;
    S.locked(() => { const n = { v: FORMAT, email: r.email, sid: r.sid, token: r.token, expires: r.expires, key: same ? old.key : '', keyId: same ? old.keyId : '', ...(same ? { name: old.name || '', nameAt: old.nameAt || 0, pic: old.pic || '', picAt: old.picAt || 0, nameRev: old.nameRev || 0 } : {}) }; S.write(n); });
    if (same) await syncName(); return { ...await next(r), name: status().name };
  }
  // What the settings still need: nothing, a new recovery code, or the one that already exists.
  async function next(k) { if (status().state === 'in') return { next: 'done' }; k = k || await api('GET', '/api/v1/key'); if (k.error) return { error: 'net' }; return k.wrapped ? { next: 'open' } : { next: 'save', recovery: start(null) }; }
  function start(from) { const keyId = crypto.randomBytes(16).toString('hex'); pending = { recovery: newRecovery(), key: crypto.randomBytes(32), keyId, from }; return pending.recovery; }
  // The key only starts to count after the person confirms the recovery code was kept.
  async function kept() {
    if (!pending) return { error: 'net' }; const p = pending, a = S.read(), r = await api('PUT', '/api/v1/key', { from: p.from, keyId: p.keyId, wrapped: wrapKey(p.recovery, p.key, p.keyId) });
    if (r.error === 'key-changed') { if (r.keyId !== p.keyId) { pending = null; return { error: 'recovery', next: 'open' }; } } else if (r.error) return { error: 'net' };
    change((n) => (n && n.sid === a.sid ? { ...n, key: p.key.toString('base64'), keyId: p.keyId, ...(p.from !== p.keyId ? { nameRev: 0 } : {}) } : null)); pending = null; await syncName(); return {};
  }
  async function open(text) {
    if (!readRecovery(text)) return { error: 'recovery' }; const a = S.read(), k = await api('GET', '/api/v1/key'); if (k.error || !k.wrapped) return { error: 'net' };
    let key; try { key = unwrapKey(text, k.wrapped, k.keyId); } catch { return { error: 'recovery' }; }
    change((n) => (n && n.sid === a.sid ? { ...n, key: key.toString('base64'), keyId: k.keyId } : null)); await syncName(); return { name: status().name };
  }
  async function reset() { const k = await api('GET', '/api/v1/key'); return k.error ? { error: 'net' } : { recovery: start(k.keyId) }; } // the old copy only goes away in "kept"
  function renewRecovery() { const a = S.read(); if (!a || !a.key || !a.token) return { error: 'signed-out' }; pending = { recovery: newRecovery(), key: Buffer.from(a.key, 'base64'), keyId: a.keyId, from: a.keyId }; return { recovery: pending.recovery }; }

  // Signing out of this PC works offline; the server is told when possible.
  async function signOut(id) { const a = S.read(); if (id && !(a && a.sid === id)) return api('POST', '/api/v1/sign-out', { id }); skip(); S.locked(() => S.clear()); if (a && a.token) await http('POST', '/api/v1/sign-out', {}, a.token); return {}; }
  async function signOutAll() { const r = await api('POST', '/api/v1/sign-out', { all: true }); if (!r.error) S.locked(() => S.clear()); return r; }
  async function deleteAccount() { const r = await api('DELETE', '/api/v1/me'); if (!r.error) S.locked(() => S.clear()); return r; }
  const devices = () => api('GET', '/api/v1/devices');

  // ---------- name and picture ----------
  // Encrypted with the account key, like the settings. Each has its own time and the newest wins; offline changes go up later.
  const nameKey = (a) => derive(Buffer.from(a.key, 'base64'), a.keyId, 'ajustes/perfil'), nameAad = (a, rev) => ['ajustes', a.keyId, 'perfil', rev].join('|');
  const newest = (a, t) => { const n = (a.nameAt || 0) > t.at, p = (a.picAt || 0) > t.picAt; return { name: n ? a.name : t.name, nameAt: n ? a.nameAt : t.at, pic: p ? a.pic : t.pic, picAt: p ? a.picAt : t.picAt, up: n || p }; };
  async function syncName() {
    for (let i = 0; i < 5; i++) {
      const a = S.read(); if (!a || a.unreadable || !a.token || !a.key) return { error: 'off' };
      const r = await api('GET', '/api/v1/vault/perfil'); if (r.error) return r; if (r.rev && r.keyId !== a.keyId) return { error: 'key-changed' };
      let t = {}; if (r.rev) { try { t = JSON.parse(unseal(nameKey(a), nameAad(a, r.rev), r.blob)); } catch { return { error: 'damaged' }; } }
      t = { name: cleanName(t.name), at: Number(t.at) || 0, pic: cleanPic(t.pic), picAt: Number(t.picAt) || 0 }; const { up, ...m } = newest(a, t); let rev = r.rev;
      if (up) {
        const x = await api('PUT', '/api/v1/vault/perfil', { base: r.rev, keyId: a.keyId, blob: seal(nameKey(a), nameAad(a, r.rev + 1), Buffer.from(JSON.stringify({ name: m.name, at: m.nameAt, pic: m.pic, picAt: m.picAt }))) });
        if (x.error === 'newer') continue; if (x.error) return x; rev = x.rev; // "newer": another PC saved just now, look again
      }
      change((n) => { if (!n || n.sid !== a.sid) return null; const { up: more, ...z } = newest(n, { name: m.name, at: m.nameAt, pic: m.pic, picAt: m.picAt }); return { ...n, ...z, nameRev: more ? -1 : rev }; }); return {};
    }
    return { error: 'net' };
  }
  async function setProfile(field, at, value) { const a = S.read(); if (!a || a.unreadable) return { error: 'signed-out' }; if (value !== (a[field] || '')) change((n) => (n ? { ...n, [field]: value, [at]: Math.max(Date.now(), (n[at] || 0) + 1), nameRev: -1 } : null)); const r = await syncName(); return { [field]: value, later: !!r.error }; }
  const setName = (text) => setProfile('name', 'nameAt', cleanName(text)), setPic = (letter) => setProfile('pic', 'picAt', cleanPic(letter)); // empty picture = first letter of the email
  // The other open apps learn about it through the login file. Returns the function that stops watching.
  function watch(fn) { let last = JSON.stringify(status()); const f = () => { const s = status(), j = JSON.stringify(s); if (s.state !== 'unreadable' && j !== last) { last = j; fn(s); } }; fs.watchFile(S.file, { interval: 1500, persistent: false }, f); return () => fs.unwatchFile(S.file, f); }
  // "Welcome back" once per app in each sign-in.
  function welcome() { const a = S.read(), f = path.join(dir, `visto-${app}`); if (!a || a.unreadable || !a.token || !a.key) return null; try { if (fs.readFileSync(f, 'utf8') === a.sid) return null; } catch { /* first time in this app */ } fs.writeFileSync(f, a.sid); return { name: a.name || '' }; }

  // The account is optional: the window shows by itself once per PC. Closing it, going on without an account or signing out all mean "not now".
  const asked = path.join(dir, 'sem-login'), skip = () => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(asked, ''); }, offer = () => !off && status().state === 'out' && !fs.existsSync(asked);
  // Weekly reminder (lembrete.js), one for the whole PC, whatever the app. Never for who has or already had an account here ("visto-" files).
  // Returns which line to show and marks this week as done, or null. The first one comes a week after the person said "not now".
  const WEEK = 7 * 864e5, noted = path.join(dir, 'lembrete.json');
  function remind() {
    try {
      if (off || status().state !== 'out' || fs.readdirSync(dir).some((f) => f.startsWith('visto-'))) return null;
      let last = { at: 0, n: -1 }; try { const j = JSON.parse(fs.readFileSync(noted, 'utf8')); if (Number.isFinite(j.at) && Number.isInteger(j.n)) last = j; } catch { /* first one */ }
      const t = Date.now(), from = Math.max(last.at, fs.statSync(asked).mtimeMs); if (t - from < WEEK && from - t < WEEK) return null; // a clock that was wrong for a while does not silence it forever
      const n = (last.n + 1) % 40, tmp = `${noted}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify({ at: t, n })); fs.renameSync(tmp, noted); return { n };
    } catch { return null; }
  }

  // Loose parts, encrypted like the settings. The name of each one is scrambled with the key.
  // Each app that keeps parts has its own letter and its own keys, and only sees its own: t = Tikko's times, w = Whisk's history.
  const partKey = (a, space, use) => derive(Buffer.from(a.key, 'base64'), a.keyId, space + '/' + use), ready = () => { const a = S.read(); return a && !a.unreadable && a.token && a.key ? a : null; }, partAad = (a, space, n, rev) => [space, a.keyId, n, rev].join('|');
  const SPACES = { t: 'tempos', w: 'historico' };
  const docsOf = (letter) => { const space = SPACES[letter], mine = new RegExp(`^${letter}[0-9a-f]{24}$`); if (!space) throw new Error('letter'); return {
    name: (label) => { const a = ready(); if (!a) throw new Error('off'); return letter + crypto.createHmac('sha256', partKey(a, space, 'nome')).update(label).digest('hex').slice(0, 24); },
    async list() { const a = ready(); if (!a) return { error: 'signed-out' }; const r = await api('GET', '/api/v1/me'); if (r.error) return r; if (r.keyId !== a.keyId) { await refresh(); return { error: 'key-changed' }; } return { now: r.now, owner: crypto.createHash('sha256').update('dono|' + a.email).digest('hex').slice(0, 24), tags: Object.fromEntries(Object.entries(r.tags).filter(([k]) => mine.test(k))) }; },
    async get(n) { const a = ready(); if (!a) return { error: 'signed-out' }; const r = await api('GET', '/api/v1/vault/' + n); if (r.error || !r.rev) return r; if (r.keyId !== a.keyId) return { error: 'key-changed' }; try { return { rev: r.rev, tag: `${r.rev}.${r.at}`, data: unseal(partKey(a, space, 'dados'), partAad(a, space, n, r.rev), r.blob) }; } catch { return { error: 'damaged' }; } },
    async put(n, base, data) { const a = ready(); if (!a) return { error: 'signed-out' }; const r = await api('PUT', '/api/v1/vault/' + n, { base, keyId: a.keyId, blob: seal(partKey(a, space, 'dados'), partAad(a, space, n, base + 1), data) }); return r.error ? r : { rev: r.rev, tag: `${r.rev}.${r.at}` }; },
    remove: (n) => api('DELETE', '/api/v1/vault/' + n),
  }; };
  const docs = docsOf('t');

  // ---------- settings ----------
  const mark = (a, text) => crypto.createHmac('sha256', derive(Buffer.from(a.key, 'base64'), a.keyId, 'marca')).update(app + '|' + text).digest('hex');
  const known = (a) => { try { const j = JSON.parse(fs.readFileSync(syncFile, 'utf8')); if (j.keyId === a.keyId && Number.isInteger(j.rev)) return j; } catch { /* first time */ } return null; };
  const note = (a, rev, m, bare) => { const tmp = `${syncFile}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify({ keyId: a.keyId, rev, mark: m, ...(bare ? { bare: true } : {}) })); fs.renameSync(tmp, syncFile); };
  const aad = (a, rev) => ['ajustes', a.keyId, app, rev].join('|');
  async function push(a, text, base, bare) { const blob = seal(derive(Buffer.from(a.key, 'base64'), a.keyId, 'ajustes/' + app), aad(a, base + 1), Buffer.from(text)); const r = await api('PUT', '/api/v1/vault/' + app, { base, keyId: a.keyId, blob }); if (!r.error) note(a, r.rev, mark(a, text), bare); return r; }
  // same: nothing to do; pushed: sent; pulled: apply "data" and then call applied(); conflict: ask and call again with keep.
  // applied(settings as they ended up here): small differences in what the app stores do not count as a change, so PCs do not keep correcting each other.
  // "first" = this PC had not agreed on anything with the account yet. "careful" = the settings here are gone: asks before replacing the copy.
  // "bare" = nothing set up here yet: kept with the mark, so an empty copy is not taken for lost settings later.
  // "fresh" = new installation with default settings: brings the copy without asking.
  async function sync(settings, { fresh = false, keep = '', careful = false, bare = false } = {}) {
    const a = S.read(); if (!a || a.unreadable || !a.token || !a.key) return { action: 'off', state: status().state };
    const text = stable(settings), mine = mark(a, text), k = known(a), r = await api('GET', '/api/v1/vault/' + app);
    if (r.error) return { action: 'later', error: r.error };
    if (!r.rev) { const x = await push(a, text, 0, bare); return x.error ? { action: 'later', error: x.error } : { action: 'pushed' }; }
    if (r.keyId !== a.keyId) { await refresh(); return { action: 'later', error: 'key-changed' }; }
    const changedHere = !k || k.mark !== mine, changedThere = !k || k.rev !== r.rev;
    if (!changedThere && k.bare) careful = false; // the copy was already empty when both agreed: nothing there to protect
    if (!changedThere && !changedHere) { if (bare && !k.bare) note(a, r.rev, mine, bare); return { action: 'same' }; }
    let theirs; if (changedThere) { try { theirs = unseal(derive(Buffer.from(a.key, 'base64'), a.keyId, 'ajustes/' + app), aad(a, r.rev), r.blob).toString('utf8'); } catch { return { action: 'later', error: 'damaged' }; } if (theirs === text) { note(a, r.rev, mine, bare); return { action: 'same' }; } }
    if ((!changedThere && !careful) || keep === 'here') { const x = await push(a, text, r.rev, bare); return x.error ? { action: 'later', error: x.error } : { action: 'pushed' }; }
    const older = k && r.rev < k.rev; // the server went back in time (backup restored): asks instead of applying
    if (!changedThere) theirs = unseal(derive(Buffer.from(a.key, 'base64'), a.keyId, 'ajustes/' + app), aad(a, r.rev), r.blob).toString('utf8');
    if (keep === 'there' || (!older && !careful && ((!changedHere && k) || (fresh && !k)))) return { action: 'pulled', data: JSON.parse(theirs), at: r.at, first: !k, applied: (now, bare) => note(a, r.rev, mark(a, now ? stable(now) : theirs), bare) };
    return { action: 'conflict', data: JSON.parse(theirs), at: r.at, first: !k };
  }
  return { app, status, refresh, next, sendCode, feedback, verify, kept, open, reset, renewRecovery, signOut, signOutAll, deleteAccount, devices, setName, setPic, syncName, watch, welcome, offer, remind, skip, docs, docsOf, sync, removeCopy: () => api('DELETE', '/api/v1/vault/' + app), pendingRecovery: () => (pending ? pending.recovery : ''), store: S };
}
module.exports = { createClient, store, testing, stable, dpapi, newRecovery, readRecovery, wrapKey, unwrapKey, cleanName, FORMAT };
