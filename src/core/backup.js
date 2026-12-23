// Backup before updating: settings, state and network logins (encrypted with the Windows key).
// On the first start after an update, anything missing is restored from it. Otherwise it changes nothing.
const fs = require('fs');
const path = require('path');

const KEEP = 2, FRESH = 24 * 3600 * 1000;
const FILES = ['avisante.json', 'avisante-estado.json'];

function partitions(dir) {
  try { return fs.readdirSync(path.join(dir, 'Partitions'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => 'persist:' + d.name); } catch { return []; }
}

async function save({ dir, version, session, safeStorage, log = () => {} }) {
  const root = path.join(dir, 'backup'), to = path.join(root, `antes-${version}-${Date.now()}`);
  fs.mkdirSync(to, { recursive: true });
  for (const f of FILES) { try { fs.copyFileSync(path.join(dir, f), path.join(to, f)); } catch { /* doesn't exist yet */ } }
  const logins = {};
  for (const p of partitions(dir)) {
    const ses = session.fromPartition(p);
    await ses.cookies.flushStore().catch(() => {});
    logins[p] = (await ses.cookies.get({})).filter((c) => !c.session && c.expirationDate);
  }
  const raw = JSON.stringify(logins);
  fs.writeFileSync(path.join(to, 'logins.bin'), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(raw) : Buffer.from('')); // without encryption available, logins are never saved in plain text
  // Only the two newest.
  const all = fs.readdirSync(root).filter((n) => n.startsWith('antes-')).sort((a, b) => +b.split('-').pop() - +a.split('-').pop());
  for (const old of all.slice(KEEP)) fs.rmSync(path.join(root, old), { recursive: true, force: true });
  log('Cópia de segurança antes de atualizar:', path.basename(to), Object.entries(logins).map(([p, l]) => `${p.slice(8)} ${l.length}`).join(', '));
  return to;
}

const latest = (dir) => {
  const root = path.join(dir, 'backup');
  try {
    const n = fs.readdirSync(root).filter((x) => x.startsWith('antes-') && !fs.existsSync(path.join(root, x, 'usada'))).sort((a, b) => +b.split('-').pop() - +a.split('-').pop())[0];
    if (!n || Date.now() - +n.split('-').pop() > FRESH) return null;
    return path.join(root, n);
  } catch { return null; }
};
const parses = (f) => { try { JSON.parse(fs.readFileSync(f, 'utf8')); return true; } catch { return false; } };

// Before reading the settings: did a file vanish or break after the update? Restore it from the backup.
function restoreFiles({ dir, log = () => {} }) {
  const b = latest(dir); if (!b) return [];
  const back = [];
  for (const f of FILES) {
    const cur = path.join(dir, f), old = path.join(b, f);
    if (fs.existsSync(old) && parses(old) && !parses(cur)) { fs.copyFileSync(old, cur); back.push(f); }
  }
  if (back.length) log('Voltei da cópia de segurança:', back.join(', '));
  return back;
}

// After opening: a network that had a login and now has no cookies gets them back from the backup. Only once.
async function restoreLogins({ dir, session, safeStorage, log = () => {} }) {
  const b = latest(dir); if (!b) return [];
  let logins = {};
  try { const buf = fs.readFileSync(path.join(b, 'logins.bin')); if (buf.length) logins = JSON.parse(safeStorage.decryptString(buf)); } catch (e) { log('Cópia dos logins não abriu:', e.message); }
  const back = [], now = Date.now() / 1000;
  for (const [p, list] of Object.entries(logins)) {
    const ses = session.fromPartition(p);
    if (!list.length || (await ses.cookies.get({})).length) continue;
    for (const c of list) {
      if (c.expirationDate < now) continue;
      const host = c.domain.replace(/^\./, '');
      await ses.cookies.set({ url: `http${c.secure ? 's' : ''}://${host}${c.path || '/'}`, name: c.name, value: c.value, domain: c.hostOnly ? undefined : c.domain, path: c.path, secure: c.secure, httpOnly: c.httpOnly, expirationDate: c.expirationDate, sameSite: c.sameSite }).catch(() => {});
    }
    await ses.cookies.flushStore().catch(() => {});
    back.push(p.slice(8));
  }
  fs.writeFileSync(path.join(b, 'usada'), new Date().toISOString());
  if (back.length) log('Logins voltaram da cópia de segurança:', back.join(', '));
  return back;
}

module.exports = { partitions, save, restoreFiles, restoreLogins, latest };
