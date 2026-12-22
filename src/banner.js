// Aviso na tela: entra pela borda do monitor escolhido, some sozinho e não rouba o teclado.
// Janela própria: funciona mesmo com as notificações do Windows desligadas.
const { BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');
const { pickDisplay, box } = require('./core/place');
const { FLARE } = require('./core/colors'), HEX = /^#[0-9a-f]{6}$/i;

function createBanner({ icon, log, onOpen, onLater, sound, cfg, hidden = false, gaming = () => false }) {
  let win = null, ready = null, seq = 0, bye = null, moved = false;
  const urls = new Map(), shown = new Map();
  const base = { show: false, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, focusable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true, icon, title: 'Flare' };
  let secret = false; // durante a live: a pessoa vê, a gravação e a live não
  const lock = (w) => {
    w.setContentProtection(secret);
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
    const w = win = new BrowserWindow({ ...base, ...place(), webPreferences: { preload: path.join(__dirname, 'ui', 'banner-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } });
    lock(w);
    w.on('closed', () => { if (win === w) win = null; urls.clear(); shown.clear(); });
    return ready = w.loadFile(path.join(__dirname, 'ui', 'banner.html'));
  }
  const from = (e) => win && !win.isDestroyed() && e.sender === win.webContents;
  // Com jogo na frente o aviso é intangível: mouse e clique passam direto, sem pausar nem mostrar botões.
  // Confere enquanto há aviso na tela, para valer também quando o jogo abre com o aviso já aparecendo.
  let game = false, watch = null;
  const setGame = (on) => {
    if (!win || win.isDestroyed()) return;
    if (on !== game) { game = on; win.webContents.send('banner-game', on); }
    if (on) win.setIgnoreMouseEvents(true);
  };
  const look = () => { clearInterval(watch); watch = setInterval(() => { if (!win || win.isDestroyed() || !win.isVisible()) return clearInterval(watch); try { setGame(!!gaming()); } catch { /* sem como saber: fica como está */ } if (!game) win.setIgnoreMouseEvents(!over, { forward: true }); }, 700); };
  let over = false;
  ipcMain.on('banner-over', (e, on) => { if (!from(e)) return; over = !!on; if (game) return win.setIgnoreMouseEvents(true); win.setIgnoreMouseEvents(!on, { forward: true }); });
  ipcMain.on('banner-later', (e, id) => { if (from(e) && shown.has(id)) { onLater(shown.get(id)); shown.delete(id); urls.delete(id); } });
  ipcMain.on('banner-open', (e, id) => { if (from(e) && urls.has(id)) { const u = urls.get(id); urls.delete(id); onOpen(u); } });
  // Sem nada na tela, a janela some; um tempo depois, devolve a memória.
  ipcMain.on('banner-empty', (e) => { if (!from(e)) return; win.hide(); clearTimeout(bye); bye = setTimeout(() => { if (win && !win.isDestroyed()) win.destroy(); }, 60000); });

  // Borda e brilho: a cor própria da rede, se a pessoa escolheu; senão a geral; vazia = a da rede.
  const fxColor = (k, network) => { const o = cfg().nets?.[network]?.[k]; return HEX.test(o || '') ? o : cfg()[k].color; };
  async function show({ title, text = '', label = '', network = '', avatar = '', url = '', color = '', example = false, go = '', sound: own }, { quiet = false, only = false } = {}) {
    try {
      if (quiet !== secret) { secret = quiet; if (win && !win.isDestroyed()) win.setContentProtection(quiet); }
      await ensure();
      if (!win || win.isDestroyed()) return;
      const noise = quiet ? null : sound(own); // na live o som também iria junto
      if (noise) win.webContents.send('banner-sound', noise);
      if (only) { clearTimeout(bye); if (!win.isVisible()) bye = setTimeout(() => { if (win && !win.isDestroyed() && !win.isVisible()) win.destroy(); }, 60000); return; } // só o som
      const id = ++seq;
      urls.set(id, go || url); shown.set(id, { title, text, label, network, avatar, url, color, example, go, sound: own });
      for (const k of [...shown.keys()].slice(0, -60)) { shown.delete(k); urls.delete(k); }
      setGame(!!gaming()); look();
      if (!hidden && !win.isVisible()) win.showInactive();
      win.webContents.send('banner', { id, example, pos: cfg().pos, scale: cfg().scale, stay: cfg().stay, border: { ...cfg().border, color: fxColor('border', network) }, title: String(title || '').slice(0, 200), text: String(text || '').slice(0, 300), label, network, color: HEX.test(color) ? color : FLARE, link: /^https?:/.test(url || ''), avatar: /^https:/.test(avatar || '') ? avatar : '' });
    } catch (e) { log('Aviso na tela não abriu:', e.message); }
  }
  // Brilho nas bordas do monitor: dois pulsos suaves, bem abaixo do ritmo que faz mal a quem é sensível a luz.
  let glow = null;
  function flash(color, { quiet = false, network = '' } = {}) {
    secret = quiet;
    if (glow && !glow.isDestroyed()) return;
    const w = glow = new BrowserWindow({ ...base, ...display().bounds, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } });
    lock(w);
    const g = cfg().glow, own = fxColor('glow', network), c = HEX.test(own || '') ? own : HEX.test(color) ? color : FLARE;
    w.loadFile(path.join(__dirname, 'ui', 'flash.html'), { query: { ...g, color: c } }).then(() => { if (!w.isDestroyed() && !hidden) w.showInactive(); }).catch(() => {});
    setTimeout(() => { if (!w.isDestroyed()) w.destroy(); }, g.fx === 'simples' ? 2700 : 4300);
  }
  return { show, flash, display, moved: () => { moved = true; }, window: () => win, game: () => game };
}
module.exports = { createBanner };
