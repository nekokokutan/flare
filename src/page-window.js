// Reads a watched page that only shows itself with JavaScript: a hidden window of Flare's own.
// Its own partition kept in memory (no login, nothing stays), muted, no permissions, no downloads, no pop-ups,
// no pictures, videos, fonts, styles or frames. One at a time, closed right after. It doesn't pretend to be another browser and never solves a verification.
// Memory: the window's page process is waited on until it is gone, and the partition's cache, storage and connections are cleared after each read.
const { BrowserWindow, session } = require('electron');
const PARTITION = 'flare-pagina';
const WAIT = 2500, LIMIT = 25000, GONE = 5000;
const SKIP = new Set(['image', 'media', 'font', 'object', 'ping', 'stylesheet', 'subFrame', 'cspReport', 'webSocket']);
let door = Promise.resolve(), ready = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function prepare() {
  const ses = session.fromPartition(PARTITION);
  if (ready) return ses;
  ready = true;
  ses.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
  ses.on('will-download', (e, item) => { e.preventDefault(); item.cancel(); });
  ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: SKIP.has(d.resourceType) || !/^(https?|data|blob):/.test(d.url) }));
  return ses;
}
// Closes the window and waits until its page process has really ended, then empties the partition.
async function close(win, ses) {
  if (!win.isDestroyed()) {
    const wc = win.webContents, pid = wc.getOSProcessId();
    const gone = new Promise((r) => { wc.once('destroyed', r); setTimeout(r, GONE); });
    win.destroy();
    await gone;
    // The page process may outlive the window for a moment; wait for it (never other processes).
    for (let t = 0; t < 20 && pid && alive(pid); t++) await sleep(100);
  }
  await Promise.allSettled([ses.clearCache(), ses.clearStorageData(), ses.closeAllConnections?.(), ses.clearHostResolverCache()]);
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

async function once(url, log) {
  const ses = prepare();
  const win = new BrowserWindow({ show: false, width: 1280, height: 900, skipTaskbar: true, focusable: false, paintWhenInitiallyHidden: false,
    webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, images: false, webgl: false, spellcheck: false, backgroundThrottling: false, v8CacheOptions: 'none', autoplayPolicy: 'document-user-activation-required' } });
  const wc = win.webContents;
  wc.setAudioMuted(true);
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (e, u) => { if (!/^https?:/.test(u)) e.preventDefault(); });
  let status = 0;
  wc.on('did-navigate', (_e, _u, code) => { status = code || status; });
  let timer;
  try {
    // One time limit for the whole read: opening, the page's own scripts, and taking the text.
    return await Promise.race([(async () => {
      await wc.loadURL(url).catch((e) => { if (!status) throw e; });
      await sleep(WAIT); // the page's own scripts fill it in
      const html = await wc.executeJavaScript('document.documentElement.outerHTML', true);
      return { status, html: status >= 400 ? '' : String(html || ''), url: wc.getURL() };
    })(), new Promise((_r, no) => { timer = setTimeout(() => no(new Error('timeout')), LIMIT); })]);
  } finally { clearTimeout(timer); await close(win, ses).catch((e) => log('Fechar a janela da página falhou:', e.message)); }
}
// One page at a time: the next waits for the previous window to close.
function render(url, log = () => {}) {
  const turn = door.then(() => once(url, log));
  door = turn.catch((e) => log('Leitura da página em janela falhou:', e.message));
  return turn;
}
module.exports = { render, PARTITION };
