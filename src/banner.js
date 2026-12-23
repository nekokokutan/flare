// On-screen alert: slides in from the edge of the chosen monitor, leaves by itself and never takes keyboard focus.
// Its own window: works even with Windows notifications turned off.
const { BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');
const { pickDisplay, box } = require('./core/place');
const { FLARE } = require('./core/colors'), HEX = /^#[0-9a-f]{6}$/i;

function createBanner({ icon, log, onOpen, onLater, sound, cfg, hidden = false, gaming = () => false }) {
  let win = null, ready = null, seq = 0, bye = null, moved = false;
  const urls = new Map(), shown = new Map();
  const HOVER = 40; // ms between looks at the mouse, only while an alert is on screen
  const base = { show: false, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, focusable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true, icon, title: 'Flare' };
  let secret = false; // while live: the user sees it, the recording and the stream don't
  const lock = (w) => {
    w.setContentProtection(secret);
    w.setAlwaysOnTop(true, 'screen-saver');
    w.setIgnoreMouseEvents(true); // clicks go through to what is underneath
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', (e) => e.preventDefault());
  };
  const display = () => pickDisplay(cfg(), { all: screen.getAllDisplays(), primary: screen.getPrimaryDisplay(), cursor: screen.getDisplayNearestPoint(screen.getCursorScreenPoint()) });
  const place = () => box(display().workArea, cfg().pos, cfg().scale);

  function ensure() {
    clearTimeout(bye);
    if (win && !win.isDestroyed()) {
      // When following the monitor in use, what is already on screen doesn't jump between monitors.
      if (!(win.isVisible() && cfg().monitor === 'cursor' && !moved)) { const b = place(); win.setBounds(b); win.setBounds(b); } // twice: when moving to a monitor with another scale, Windows recalculates the size
      moved = false;
      return ready;
    }
    const w = win = new BrowserWindow({ ...base, ...place(), webPreferences: { preload: path.join(__dirname, 'ui', 'banner-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } });
    lock(w);
    w.on('closed', () => { if (win === w) win = null; urls.clear(); shown.clear(); });
    return ready = w.loadFile(path.join(__dirname, 'ui', 'banner.html'));
  }
  const from = (e) => win && !win.isDestroyed() && e.sender === win.webContents;
  // With a game in front the alert is intangible: mouse and clicks go straight through, no pausing and no buttons.
  // Checked while an alert is on screen, so it also applies when the game opens after the alert.
  let game = false, watch = null;
  const setGame = (on) => {
    if (!win || win.isDestroyed()) return;
    if (on !== game) { game = on; win.webContents.send('banner-game', on); }
    if (on) win.setIgnoreMouseEvents(true);
  };
  const look = () => { clearInterval(watch); watch = setInterval(() => { if (!win || win.isDestroyed() || !win.isVisible()) return clearInterval(watch); try { setGame(!!gaming()); } catch { /* unknown: leave as is */ } }, 700);
    clearInterval(eye); eye = setInterval(aim, HOVER); aim();
  };
  // Is the mouse over an alert? Asked to Windows, not to the page: a click-through window gets no mouse at all,
  // and the system hook that forwards it can stop without warning, which left alerts that couldn't be clicked.
  let over = false, eye = null, last = '';
  function aim() {
    if (!win || win.isDestroyed() || !win.isVisible()) { clearInterval(eye); last = ''; return; }
    if (game) return;
    const c = screen.getCursorScreenPoint(), b = win.getBounds(), at = c.x >= b.x && c.y >= b.y && c.x < b.x + b.width && c.y < b.y + b.height ? { x: c.x - b.x, y: c.y - b.y } : null;
    if (!at && !last) return; // far away, and the page already knows
    last = at ? 'in' : ''; win.webContents.send('banner-aim', at);
  }
  ipcMain.on('banner-over', (e, on) => { if (!from(e)) return; over = !!on; win.setIgnoreMouseEvents(game || !over); });
  ipcMain.on('banner-later', (e, id) => { if (from(e) && shown.has(id)) { onLater(shown.get(id)); shown.delete(id); urls.delete(id); } });
  ipcMain.on('banner-open', (e, id) => { if (from(e) && urls.has(id)) { const u = urls.get(id); urls.delete(id); onOpen(u); } });
  // With nothing to show, the window hides; a while later it releases the memory.
  ipcMain.on('banner-empty', (e) => { if (!from(e)) return; win.hide(); clearTimeout(bye); bye = setTimeout(() => { if (win && !win.isDestroyed()) win.destroy(); }, 60000); });

  // Border and glow: the network's own color if the user picked one, else the general one; empty = the network default.
  const fxColor = (k, network) => { const o = cfg().nets?.[network]?.[k]; return HEX.test(o || '') ? o : cfg()[k].color; };
  async function show({ title, text = '', label = '', network = '', avatar = '', url = '', color = '', example = false, go = '', long = false, sound: own }, { quiet = false, only = false } = {}) {
    try {
      if (quiet !== secret) { secret = quiet; if (win && !win.isDestroyed()) win.setContentProtection(quiet); }
      await ensure();
      if (!win || win.isDestroyed()) return;
      const noise = quiet ? null : sound(own); // while live, the sound would be streamed too
      if (noise) win.webContents.send('banner-sound', noise);
      if (only) { clearTimeout(bye); if (!win.isVisible()) bye = setTimeout(() => { if (win && !win.isDestroyed() && !win.isVisible()) win.destroy(); }, 60000); return; } // sound only
      const id = ++seq;
      urls.set(id, go || url); shown.set(id, { title, text, label, network, avatar, url, color, example, go, long, sound: own });
      for (const k of [...shown.keys()].slice(0, -60)) { shown.delete(k); urls.delete(k); }
      setGame(!!gaming()); look();
      if (!hidden && !win.isVisible()) win.showInactive();
      win.webContents.send('banner', { id, example, pos: cfg().pos, scale: cfg().scale, stay: cfg().stay, theme: cfg().theme || '', border: { ...cfg().border, color: fxColor('border', network) }, title: String(title || '').slice(0, 200), text: String(text || '').slice(0, 300), label, network, color: HEX.test(color) ? color : FLARE, link: !example || !!go || /^https?:/.test(url || ''), long, avatar: /^https:/.test(avatar || '') ? avatar : '' });
    } catch (e) { log('Aviso na tela não abriu:', e.message); }
  }
  // Glow on the monitor edges: two soft pulses, well below the rate that affects photosensitive people.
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
