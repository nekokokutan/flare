// Sign-in window for Electron apps. Use: abrirConta({ client, lang, parent }) returns a promise with the final state.
// session: optional, for apps where file:// can't read inside app.asar (fuse grantFileProtocolExtraPrivileges off).
const { BrowserWindow, ipcMain, clipboard, dialog } = require('electron');
const path = require('path'), fs = require('fs'), { clickOutside } = require('./fora');
const GAP = 24;
let win = null, done = null;

function when(ms, lang) {
  if (Date.now() - ms < 15 * 60e3) return lang === 'en' ? 'now' : 'agora';
  return new Date(ms).toLocaleString(lang === 'en' ? 'en-US' : 'pt-BR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}

function abrirConta({ client, lang = 'pt', parent, apps = ['flare', 'nowbar', 'tikko', 'whisk', 'rittomi', 'rittomistudio'], names = { flare: 'Flare', nowbar: 'Nowbar', tikko: 'Tikko', whisk: 'Whisk', nexus: 'Nexus', rittomi: 'Rittomi', rittomistudio: 'Rittomi Studio' }, show = true, session }) {
  if (win) { win.focus(); return done; }
  const w = win = new BrowserWindow({ width: 420 + 2 * GAP, height: 510 + 2 * GAP, title: '7ZONE', parent, show: false, center: true, frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, resizable: false, maximizable: false, fullscreenable: false,
    webPreferences: { preload: path.join(__dirname, 'janela-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, ...(session ? { session } : {}) } });
  clickOutside(w); w.setLang = (l) => { lang = l === 'en' ? 'en' : 'pt'; };
  // Signed in from another app while this window waited: it closes by itself.
  let mine = ['in', 'locked'].includes(client.status().state); const unwatch = client.watch((s) => { if (s.state === 'in' && !mine && !w.isDestroyed()) w.close(); });
  const left = async (p) => { const r = await p; mine = client.status().state === 'in'; return r; };
  const calls = {
    info: async () => {
      const s = client.status(), base = { app: client.app, lang, apps, email: s.email || '', name: s.name || '' };
      if (s.state === 'in') return { ...base, screen: 'pcs' };
      if (s.state === 'locked') { const n = await client.next(); if (n.next) return { ...base, screen: n.next, recovery: n.recovery }; } // closed halfway: goes on from there
      return { ...base, screen: 'mail' };
    },
    send: (email, l) => client.sendCode(String(email), l), verify: async (email, code) => { mine = true; const r = await client.verify(String(code)); if (r.error) mine = false; return r; },
    copy: () => { const k = client.pendingRecovery(); if (!k) return { error: 'net' }; clipboard.writeText(k); return {}; },
    file: async () => {
      const k = client.pendingRecovery(); if (!k) return { error: 'net' };
      const r = await dialog.showSaveDialog(w, { defaultPath: lang === 'en' ? '7ZONE recovery code.txt' : 'Código de recuperação 7ZONE.txt', filters: [{ name: 'TXT', extensions: ['txt'] }] });
      if (r.canceled) return {};
      await fs.promises.writeFile(r.filePath, (lang === 'en' ? 'Recovery code for your 7ZONE account:' : 'Código de recuperação da sua conta 7ZONE:') + `\r\n\r\n${k}\r\n\r\n` + (lang === 'en' ? 'Without it, or another signed-in PC, the copy of your settings can’t be recovered, not even by us.' : 'Sem ele e sem outro PC conectado, a cópia dos seus ajustes não pode ser recuperada, nem por nós.') + '\r\n', 'utf8'); return {};
    },
    kept: () => client.kept(), open: (t) => client.open(String(t)), reset: () => client.reset(), renew: () => client.renewRecovery(),
    name: (t) => client.setName(String(t).slice(0, 400)),
    devices: async () => { const r = await client.devices(); return r.error ? r : { devices: r.devices.map((d) => ({ id: d.id, name: d.name, here: d.here, detail: [d.system, names[d.app] || '', when(d.last, lang)].filter(Boolean).join(' · ') })) }; },
    signOut: (id) => left(client.signOut(String(id))), remove: () => left(client.deleteAccount()), signOutAll: () => left(client.signOutAll()), close: () => { w.close(); return {}; },
  };
  // Only this window talks to the account, and only through the calls in the list. The sign-in and the key never reach the page.
  ipcMain.handle('conta', async (e, fn, ...a) => { if (w.isDestroyed() || e.sender !== w.webContents || !Object.hasOwn(calls, fn)) return { error: 'net' }; try { return await calls[fn](...a); } catch { return { error: 'net' }; } });
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); w.webContents.on('will-navigate', (e) => e.preventDefault());
  w.removeMenu(); w.loadFile(path.join(__dirname, '..', 'tela', 'entrar.html')); if (show) w.once('ready-to-show', () => w.show());
  done = new Promise((ok) => w.once('closed', () => { ipcMain.removeHandler('conta'); unwatch(); win = null; client.skip(); client.welcome(); ok(client.status()); })); // already greeted in this window
  return done;
}
// The app's language changed with the window open.
function idioma(l) { if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) { win.setLang(l); win.webContents.executeJavaScript(`setLang(${JSON.stringify(l === 'en' ? 'en' : 'pt')})`).catch(() => {}); } }
module.exports = { abrirConta, idioma, janela: () => win };
