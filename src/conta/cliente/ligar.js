// Adds the account to an Electron app: corner with name and picture, sign-in window and a single offer on the first run.
// Use, once the app's window is ready: const conta = ligarConta({ client, win: () => win, lang: () => 'pt', onChange }); conta.start().
// In the app's preload: the "contaCanto" bridge (see canto-preload.js). In the page: cartao.js, canto.js and a <div id="conta">.
const { ipcMain, app } = require('electron');
const { abrirConta } = require('./janela');

function ligarConta({ client, win, lang, letras, onChange = () => {}, show = true, abrir = abrirConta }) {
  let stop = null;
  const state = () => { const s = client.status(); return { email: s.email || '', name: s.name || '', pic: s.pic || '', expired: s.state === 'expired' || s.state === 'locked', state: s.state, lang: lang() }; };
  const push = (hello) => { const w = win(); if (w && !w.isDestroyed()) w.webContents.send('conta-canto', { ...state(), hello: !!hello }); };
  async function open() { await abrir({ client, lang: lang(), parent: win(), show }); push(); onChange(client.status()); return {}; }
  const calls = { get: () => { shown(); return { ...state(), letras }; }, open, name: (t) => client.setName(String(t).slice(0, 400)), pic: (p) => client.setPic(p),
    feedback: (f) => (f ? client.feedback({ version: app.getVersion(), lang: lang(), kind: String(f.kind), text: String(f.text).slice(0, 4000) }) : { app: app.getName(), version: app.getVersion(), lang: lang() }) }; // empty: what goes along, shown in the box
  ipcMain.handle('conta-canto', async (e, fn, arg) => { const w = win(); if (!w || e.sender !== w.webContents || !Object.hasOwn(calls, fn)) return { error: 'net' }; try { return await calls[fn](arg); } catch { return { error: 'net' }; } });
  // Only with the app's window open: whoever starts with Windows is not interrupted.
  let met = false, offering = null;
  function shown() { if (met || !stop) return; met = true; setTimeout(() => { if (client.welcome()) push(true); if (client.offer()) offering = open(); }, 300); } // another app already signed in on this PC
  return {
    open, push, stop() { if (stop) stop(); stop = null; ipcMain.removeHandler('conta-canto'); },
    async start() {
      stop = client.watch(() => { push(); onChange(client.status()); });
      const w = win(); if (w && !w.isDestroyed() && !w.webContents.isLoading()) shown();
      client.refresh().then(() => push(), () => {});
    },
  };
}
module.exports = { ligarConta };
