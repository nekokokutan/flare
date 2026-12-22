// Installer and uninstaller screens (Flare.exe --setup --setup-dir=<folder>).
// NSIS extracts the app to a temporary folder, writes <folder>\estado.txt and opens this mode before changing anything.
// The choice returns in <folder>\escolha.txt; then NSIS works silently and keeps updating estado.txt (phase, step, error).
// Nothing here touches Flare's data: userData stays inside the temporary folder.
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');

const arg = process.argv.find((a) => a.startsWith('--setup-dir='));
const dir = arg ? arg.slice('--setup-dir='.length).replace(/^"|"$/g, '') : '';
app.setPath('userData', path.join(dir || path.join(os.tmpdir(), `flare-setup-${process.pid}`), 'dados'));
app.setPath('crashDumps', path.join(app.getPath('userData'), 'Crashpad'));
app.setAppUserModelId('com.vgen.notifier.setup');
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('in-process-gpu');

const ESTADO = path.join(dir, 'estado.txt');
// Never an Electron error box: log and quit (before the choice, NSIS returns to the old screens).
process.on('uncaughtException', (e) => { try { fs.appendFileSync(path.join(dir || os.tmpdir(), 'tela-erro.log'), String((e && e.stack) || e) + '\n'); } catch {} app.exit(4); });
process.on('unhandledRejection', (e) => { try { fs.appendFileSync(path.join(dir || os.tmpdir(), 'tela-erro.log'), String((e && e.stack) || e) + '\n'); } catch {} });
const GAP = 24;

// estado.txt: one "key=value" per line, UTF-16 (with BOM), written by NSIS.
function ler() {
  try {
    const b = fs.readFileSync(ESTADO);
    const s = b[0] === 0xff && b[1] === 0xfe ? b.toString('utf16le', 2) : b.toString('utf8');
    const o = {};
    for (const l of s.split(/\r?\n/)) { const i = l.indexOf('='); if (i > 0) o[l.slice(0, i)] = l.slice(i + 1); }
    return o.tela ? o : null;
  } catch { return null; }
}

// Is the installed app open? A running .exe can't be opened for writing (the same test NSIS uses).
function aberto(e) {
  if (!e || !e.pasta || !e.exe) return false;
  const f = path.join(e.pasta, e.exe);
  if (!fs.existsSync(f)) return false;
  try { fs.closeSync(fs.openSync(f, 'r+')); return false; } catch (x) { return ['EBUSY', 'EPERM', 'EACCES'].includes(x.code); }
}

// Language of the installed app (avisante.json: "lang" = pt | en | "" automatic).
function appLang(e) {
  try { const l = JSON.parse(fs.readFileSync(path.join(e.dadosPasta, 'avisante.json'), 'utf8')).lang; return l === 'pt' || l === 'en' ? l : ''; } catch { return ''; }
}

function lang() {
  const forced = process.env.FLARE_SETUP_LANG;
  if (forced) return forced === 'en' ? 'en' : 'pt';
  let l = '';
  try { l = (app.getPreferredSystemLanguages()[0] || app.getSystemLocale() || app.getLocale() || ''); } catch {}
  return /^pt/i.test(l) ? 'pt' : 'en';
}

let win = null, estado = ler(), escolheu = false;
const pai = process.ppid; // the installer that opened the screen
const paiVivo = () => { try { process.kill(pai, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const acabou = () => estado && (estado.fase === 'feito' || estado.fase === 'falhou');

if (!dir || !estado) {
  app.exit(3); // no folder or no state: NSIS uses the old screens
} else {
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    const icon = path.join(app.getAppPath(), 'build', 'icon.png'); // window and taskbar (with the beta badge)
    const uiIcon = ['icon-ui.png', 'icon.png'].map((f) => path.join(app.getAppPath(), 'build', f)).find((f) => fs.existsSync(f)); // drawn on the page, without the badge
    win = new BrowserWindow({
      width: 560 + 2 * GAP, height: 420 + 2 * GAP, useContentSize: true, show: false, center: true,
      frame: false, transparent: true, backgroundColor: '#00000000', resizable: false, maximizable: false, fullscreenable: false,
      title: estado.produto || 'Flare', icon: fs.existsSync(icon) ? icon : undefined,
      webPreferences: { preload: path.join(__dirname, 'setup-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
    });
    win.setMenuBarVisibility(false);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    // While installing or removing, the window doesn't close (NSIS is in the middle of its work).
    win.on('close', (e) => { if (escolheu && !acabou()) e.preventDefault(); });
    win.once('ready-to-show', () => {
      win.show();
      win.focus();
      try { fs.writeFileSync(path.join(dir, 'pronto'), String(process.pid)); } catch {}
    });
    win.loadFile(path.join(__dirname, 'setup.html'));

    ipcMain.handle('setup:info', () => ({ estado, lang: lang(), appLang: estado.dadosPasta ? appLang(estado) : '', icon: uiIcon ? pathToFileURL(uiIcon).href : '' }));
    ipcMain.handle('setup:aberto', () => aberto(estado));
    ipcMain.handle('setup:escolher', (_e, modo, dados, idioma) => {
      if (escolheu || !['install', 'repair', 'clean', 'uninstall'].includes(modo)) return false;
      const f = path.join(dir, 'escolha.txt');
      fs.writeFileSync(f + '.tmp', `${modo}\n${dados ? 1 : 0}\n${idioma === 'pt' || idioma === 'en' ? idioma : ''}\n`);
      fs.renameSync(f + '.tmp', f);
      escolheu = true;
      return true;
    });
    ipcMain.handle('setup:fechar', () => { if (!escolheu || acabou()) win.close(); });
    ipcMain.handle('setup:min', () => win.minimize());

    // NSIS rewrites estado.txt (replacing the whole file); the screen gets every change.
    let last = JSON.stringify(estado);
    setInterval(() => {
      // The installer vanished midway: the screen shows the failure and allows closing.
      if (escolheu && !acabou() && pai > 0 && !paiVivo()) {
        estado = { ...estado, fase: 'falhou', erro: estado.erro || 'outro' };
        if (win && !win.isDestroyed()) win.webContents.send('setup:estado', estado);
        return;
      }
      const e = ler();
      if (!e) return;
      if (e.fase === 'sair') { app.exit(0); return; } // the installer gave up on the screen (uses the old ones)
      const s = JSON.stringify(e);
      if (s === last) return;
      last = s; estado = e;
      if (win && !win.isDestroyed()) win.webContents.send('setup:estado', e);
    }, 200);
  });
}
