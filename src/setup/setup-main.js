// Installer and uninstaller screens (Flare.exe --setup --setup-dir=<folder>).
// NSIS extracts the app to a temporary folder, writes <folder>\estado.txt and opens this mode before changing anything.
// The choice returns in <folder>\escolha.txt; then NSIS works silently and keeps updating estado.txt (phase, step, error).
// Nothing here touches Flare's data: userData stays inside the temporary folder.
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('original-fs'); // Electron's fs opens app.asar and keeps it locked, and the installer has to replace it
const os = require('os');
const { spawn } = require('child_process');
const updater = require('../core/updater');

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

let win = null, estado = ler(), escolheu = false, novo = null;
const pai = process.ppid; // the installer that opened the screen
const paiVivo = () => { try { process.kill(pai, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const acabou = () => estado && (estado.fase === 'feito' || estado.fase === 'falhou');
const send = (...a) => { if (win && !win.isDestroyed()) win.webContents.send(...a); };
const registro = (e) => { try { fs.appendFileSync(path.join(dir, 'tela-erro.log'), String((e && e.stack) || e) + '\n'); } catch {} };

// ---- progress: how much was already copied. The installer extracts to 7z-out and then copies to the program folder.
function tamanho(p) {
  let n = 0; let l; try { l = fs.readdirSync(p, { withFileTypes: true }); } catch { return 0; }
  for (const d of l) { const f = path.join(p, d.name); if (d.isDirectory()) n += tamanho(f); else { try { n += fs.statSync(f).size; } catch {} } }
  return n;
}
let total = 0, pct = 0;
function andamento() {
  const step = { fechar: 'Close', copiar: 'Copy', apagar: 'Erase', remover: 'Remove' }[estado.passo] || '';
  if (step !== 'Copy') return { step };
  total ||= tamanho(path.join(dir, 'app'));
  if (total) pct = Math.max(pct, Math.min(99, ((tamanho(path.join(dir, '..', '7z-out')) + tamanho(estado.pasta)) / (2 * total)) * 100));
  return { step, pct: Math.round(pct) };
}

// Error code for the screen. "Other" says nothing changed on the PC, so it is only used when the previous version is back.
function erro(e) {
  if (e.erro === 'fechar') return 'Open';
  if (e.erro === 'sobrou') return 'Busy';
  try { const d = fs.statfsSync(path.dirname(e.pasta)); if (e.erro === 'arquivo' && d.bavail * d.bsize < tamanho(path.join(dir, 'app'))) return 'Disk'; } catch {}
  return e.modo === 'repair' && e.depois === 'voltou' ? 'Other' : 'Part';
}

// Opens an installer. With "--after" it waits for this one to be gone: two can't be open at the same time.
function depois(exe) {
  if (!exe || !fs.existsSync(exe)) return false;
  spawn(exe, ['--after=' + pai], { detached: true, stdio: 'ignore', cwd: path.dirname(exe) }).unref();
  return true;
}

// Newer version online? Up to 6 s; offline or with a bad signature, nothing is said.
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const busca = dir && estado && estado.tela !== 'desinstalar'
  ? Promise.race([updater.check('vigia', estado.versao, undefined, registro).catch(() => null), espera(6000)]).then((v) => { novo = v || null; if (novo) send('setup:newer', novo.version); })
  : Promise.resolve();

if (!dir || !estado) {
  app.exit(3); // no folder or no state: NSIS uses the old screens
} else {
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    const icon = path.join(app.getAppPath(), 'build', 'icon.png'); // window and taskbar (with the beta badge)
    win = new BrowserWindow({
      width: 560 + 2 * GAP, height: 460 + 2 * GAP, useContentSize: true, show: false, center: true,
      frame: false, transparent: true, backgroundColor: '#00000000', resizable: false, maximizable: false, fullscreenable: false,
      title: estado.produto || 'Flare', icon: require('fs').existsSync(icon) ? icon : undefined,
      webPreferences: { preload: path.join(__dirname, 'setup-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
    });
    win.setMenuBarVisibility(false);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.on('page-title-updated', (e) => e.preventDefault());
    // While installing or removing, the window doesn't close (NSIS is in the middle of its work).
    win.on('close', (e) => { if (escolheu && !acabou()) e.preventDefault(); });
    win.once('ready-to-show', () => {
      win.show();
      win.focus();
      try { fs.writeFileSync(path.join(dir, 'pronto'), String(process.pid)); } catch {}
    });
    win.loadFile(path.join(__dirname, 'setup.html'));

    // Cancelling makes the progress callback throw: the download stops and deletes its file.
    let ultimo = Promise.resolve(), vez = 0;
    ipcMain.handle('setup:info', async () => {
      const screen = { gerenciar: 'manage', desinstalar: 'uninstall' }[estado.tela] || 'install';
      if (screen === 'manage') await Promise.race([busca, espera(1500)]); // the first installation starts on the language: no need to wait
      return { screen, version: estado.versao, installed: (estado.instalada || '').trim(), lang: (estado.dadosPasta && screen !== 'install' && appLang(estado)) || lang(), newer: novo ? novo.version : '' };
    });
    ipcMain.handle('setup:open', () => aberto(estado));
    ipcMain.handle('setup:run', (_e, modo, dados, idioma) => {
      if (escolheu || !['install', 'repair', 'clean', 'uninstall'].includes(modo)) return false;
      const f = path.join(dir, 'escolha.txt');
      fs.writeFileSync(f + '.tmp', `${modo}\n${dados ? 1 : 0}\n${idioma === 'pt' || idioma === 'en' ? idioma : ''}\n`);
      fs.renameSync(f + '.tmp', f);
      escolheu = true; vez++; // a download still open (stalled connection) is dropped
      return true;
    });
    async function baixa(eu) {
      if (eu !== vez || escolheu || !novo) return;
      try {
        const file = await updater.download(novo, (p) => { if (eu !== vez) throw new Error('cancelled'); if (p >= 0) send('setup:state', p < 100 ? { step: 'Down', pct: p } : { step: 'Check' }); });
        if (eu !== vez) return fs.rmSync(file, { force: true });
        if (!depois(file)) throw new Error('installer not found');
        win.close(); // closed without a choice: this installer leaves and the new one opens
      } catch (e) { if (eu === vez) { registro(e); send('setup:end', /SHA-256/.test(e.message) ? 'Sign' : e.code === 'ENOSPC' ? 'Disk' : 'Net', false); } }
    }
    ipcMain.handle('setup:download', () => { const eu = ++vez; send('setup:state', { step: 'Down', pct: 0 }); ultimo = ultimo.then(() => baixa(eu)); });
    ipcMain.handle('setup:cancel', () => { vez++; });
    ipcMain.handle('setup:reopen', () => {
      if (!acabou()) return;
      const un = path.join(estado.pasta || '', estado.desinstalador || '');
      if (!depois(estado.tela === 'desinstalar' ? un : estado.instalador)) return send('setup:end', 'Part', true);
      win.close();
    });
    ipcMain.handle('setup:close', () => { if (!escolheu || acabou()) win.close(); });
    ipcMain.handle('setup:min', () => win.minimize());

    // NSIS rewrites estado.txt (replacing the whole file); the screen gets every change.
    let last = '', fim = false;
    const acaba = (error) => { if (fim) return; fim = true; send('setup:end', error, true); };
    setInterval(() => {
      if (!escolheu || fim) return;
      const e = ler();
      if (e) estado = e;
      if (acabou()) return acaba(estado.fase === 'feito' ? '' : erro(estado));
      // The installer vanished midway: the screen shows the failure and allows closing.
      if (pai > 0 && !paiVivo()) { estado = { ...estado, fase: 'falhou' }; return acaba('Part'); }
      const p = andamento(), s = JSON.stringify(p);
      if (s !== last) { last = s; send('setup:state', p); }
    }, 200);
    setInterval(() => { const e = ler(); if (e && e.fase === 'sair') app.exit(0); }, 200); // the installer gave up on the screen (uses the old ones)
  });
}
