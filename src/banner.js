// Aviso na tela: entra pela borda do monitor escolhido, some sozinho e não rouba o teclado.
// Janela própria: funciona mesmo com as notificações do Windows desligadas.
const { BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');
const { pickDisplay, box } = require('./core/place');
const { FLARE } = require('./core/colors'), HEX = /^#[0-9a-f]{6}$/i;

function createBanner({ icon, log, onOpen, cfg, hidden = false }) {
  let win = null, ready = null, seq = 0, bye = null, moved = false;
  const urls = new Map();
  const base = { show: false, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, focusable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true, icon, title: 'Flare' };
  const lock = (w) => {
    w.setAlwaysOnTop(true, 'screen-saver');
    w.setIgnoreMouseEvents(true, { forward: true }); // o clique passa para o que está embaixo
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', (e) => e.preventDefault());
  };
  const display = () => pickDisplay(cfg(), { all: screen.getAllDisplays(), primary: screen.getPrimaryDisplay(), cursor: screen.getDisplayNearestPoint(screen.getCursorScreenPoint()) });
  const place = () => box(display().workArea, cfg().pos, cfg().scale);

  function ensure() {
    clearTimeout(bye);
    if (win && !win.isDestroyed()) {
      // Seguindo o monitor em uso, o que já está na tela não pula de um para o outro.
      if (!(win.isVisible() && cfg().monitor === 'cursor' && !moved)) { const b = place(); win.setBounds(b); win.setBounds(b); } // duas vezes: ao trocar para um monitor com outra escala, o Windows refaz o tamanho
      moved = false;
      return ready;
    }
    const w = win = new BrowserWindow({ ...base, ...place(), webPreferences: { preload: path.join(__dirname, 'ui', 'banner-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false } });
    lock(w);
    w.on('closed', () => { if (win === w) win = null; urls.clear(); });
    return ready = w.loadFile(path.join(__dirname, 'ui', 'banner.html'));
  }
  const from = (e) => win && !win.isDestroyed() && e.sender === win.webContents;
  ipcMain.on('banner-over', (e, on) => { if (from(e)) win.setIgnoreMouseEvents(!on, { forward: true }); });
  ipcMain.on('banner-open', (e, id) => { if (from(e) && urls.has(id)) { const u = urls.get(id); urls.delete(id); onOpen(u); } });
  // Sem nada na tela, a janela some; um tempo depois, devolve a memória.
  ipcMain.on('banner-empty', (e) => { if (!from(e)) return; win.hide(); clearTimeout(bye); bye = setTimeout(() => { if (win && !win.isDestroyed()) win.destroy(); }, 60000); });

  async function show({ title, text = '', label = '', network = '', avatar = '', url = '', color = '', example = false }) {
    try {
      await ensure();
      if (!win || win.isDestroyed()) return;
      const id = ++seq;
      urls.set(id, url);
      if (!hidden && !win.isVisible()) win.showInactive();
      win.webContents.send('banner', { id, example, pos: cfg().pos, scale: cfg().scale, stay: cfg().stay, title: String(title || '').slice(0, 200), text: String(text || '').slice(0, 300), label, network, color: HEX.test(color) ? color : FLARE, link: /^https?:/.test(url || ''), avatar: /^https:/.test(avatar || '') ? avatar : '' });
    } catch (e) { log('Aviso na tela não abriu:', e.message); }
  }
  // Brilho nas bordas do monitor: dois pulsos suaves, bem abaixo do ritmo que faz mal a quem é sensível a luz.
  let glow = null;
  function flash(color) {
    if (glow && !glow.isDestroyed()) return;
    const w = glow = new BrowserWindow({ ...base, ...display().bounds, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } });
    lock(w);
    w.loadFile(path.join(__dirname, 'ui', 'flash.html')).then(() => w.webContents.insertCSS(`:root{--c:${HEX.test(color) ? color : FLARE}}`)).then(() => { if (!w.isDestroyed() && !hidden) w.showInactive(); }).catch(() => {});
    setTimeout(() => { if (!w.isDestroyed()) w.destroy(); }, 2600);
  }
  return { show, flash, display, moved: () => { moved = true; }, window: () => win };
}
module.exports = { createBanner };
