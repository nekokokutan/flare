// Network logins encrypted on disk. The packaged app has Electron's cookie encryption on: Windows locks the key to this user.
// Cookies saved by older versions stay readable but are only encrypted when written again: seal() does that once, after a safety copy.
// The key lives in Chromium's "Local State". Losing that file would lose every login, so keyGuard() keeps a spare (already locked by Windows).
const fs = require('fs');
const path = require('path');
const backup = require('./backup');
const { readJson, writeJson } = require('./store');

const SPARE = 'chave-dos-logins.json', DONE = 'logins-cifrados.json', KEPT = 'logins-reserva.bin';
const keyIn = (ls) => { const k = ls?.os_crypt?.encrypted_key; return typeof k === 'string' && k.length > 40 ? k : ''; };

// Must run before the app is ready: Chromium reads the key right after. Returns what it did.
function keyGuard(dir, log = () => {}) {
  try {
    const file = path.join(dir, 'Local State'), ls = readJson(file), now = keyIn(ls), spare = readJson(path.join(dir, SPARE));
    if (!now && spare?.key) {
      writeJson(file, JSON.stringify({ ...(ls && typeof ls === 'object' ? ls : {}), os_crypt: { ...(ls?.os_crypt || {}), encrypted_key: spare.key } }));
      log('A chave dos logins tinha sumido e voltou da reserva.');
      return 'restored';
    }
    if (now && now !== spare?.key) { writeJson(path.join(dir, SPARE), { key: now, ...(spare?.key ? { before: spare.key } : {}) }); return 'saved'; }
    return now ? 'same' : 'none';
  } catch (e) { log('Não consegui conferir a chave dos logins:', e.message); return 'error'; }
}

const idOf = (c) => [c.domain, c.path, c.name].join('|');
const again = (c) => ({ url: `http${c.secure ? 's' : ''}://${c.domain.replace(/^\./, '')}${c.path || '/'}`, name: c.name, value: c.value, ...(c.hostOnly ? {} : { domain: c.domain }), path: c.path, secure: c.secure, httpOnly: c.httpOnly, expirationDate: c.expirationDate, sameSite: c.sameSite });

// Writes every saved cookie again, now encrypted. A cookie that refuses to be written stays as it was.
async function seal({ dir, version, session, safeStorage, force = false, log = () => {} }) {
  const mark = path.join(dir, DONE);
  if (!force && fs.existsSync(mark)) return null;
  const parts = backup.partitions(dir), out = {};
  if (parts.length) await backup.save({ dir, version, session, safeStorage, log }); // no copy, no change
  for (const p of parts) {
    const jar = session.fromPartition(p).cookies, list = (await jar.get({})).filter((c) => !c.session && c.expirationDate);
    let bad = 0;
    for (const c of list) await jar.set(again(c)).catch(() => { bad++; });
    await jar.flushStore();
    const left = new Set((await jar.get({})).map(idOf)), lost = list.filter((c) => !left.has(idOf(c)) && c.expirationDate > Date.now() / 1000);
    for (const c of lost) await jar.set(again(c)).catch(() => {});
    if (lost.length) await jar.flushStore();
    out[p.slice(8)] = { total: list.length, bad, lost: lost.length };
  }
  writeJson(mark, { v: 1 });
  log('Logins criptografados:', Object.entries(out).map(([k, r]) => `${k} ${r.total - r.bad}/${r.total}`).join(', ') || 'nenhum ainda');
  return out;
}
// Versions before 2.19 can't read encrypted cookies and delete them. When one of them ran last, the logins come back from the spare copy.
function oldRan(logFile) {
  try {
    const last = (f) => { try { return [...fs.readFileSync(f, 'utf8').matchAll(/\] Flare iniciado (\d+)\.(\d+)/g)].at(-1); } catch { return null; } };
    const v = last(logFile) || last(logFile + '.old'); // the log starts over when it gets big
    return !!v && (+v[1] < 2 || (+v[1] === 2 && +v[2] < 19));
  } catch { return false; }
}
// The spare copy, locked by Windows for this user. A network without a login is not in it, so signing out clears it too.
async function keep({ dir, session, safeStorage }) {
  if (!safeStorage.isEncryptionAvailable()) return;
  const all = {};
  for (const p of backup.partitions(dir)) { const list = (await session.fromPartition(p).cookies.get({})).filter((c) => !c.session && c.expirationDate); if (list.length) all[p] = list; }
  const file = path.join(dir, KEPT); fs.writeFileSync(file + '.tmp', safeStorage.encryptString(JSON.stringify(all))); fs.renameSync(file + '.tmp', file);
}
async function restore({ dir, session, safeStorage, log = () => {} }) {
  const file = path.join(dir, KEPT); if (!fs.existsSync(file)) return [];
  const all = JSON.parse(safeStorage.decryptString(fs.readFileSync(file))), back = [];
  for (const [p, list] of Object.entries(all)) {
    const jar = session.fromPartition(p).cookies, have = new Set((await jar.get({})).map(idOf)), good = list.filter((c) => c.expirationDate > Date.now() / 1000);
    const proof = good.some((c) => c.httpOnly) ? good.filter((c) => c.httpOnly) : good; // pages also leave visitor cookies: the login ones are httpOnly
    if (!good.length || proof.filter((c) => have.has(idOf(c))).length * 2 > proof.length) continue; // still signed in, or signed in again: that login stays
    for (const c of good) await jar.set(again(c)).catch(() => {});
    await jar.flushStore(); back.push(p.slice(8));
  }
  if (back.length) log('Logins voltaram da reserva:', back.join(', '));
  return back;
}
module.exports = { keyGuard, seal, oldRan, keep, restore, SPARE, DONE, KEPT };
