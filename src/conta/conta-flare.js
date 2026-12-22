// Flare with the 7ZONE account. With no service address nothing turns on.
const { ipcMain, screen } = require('electron');
const { toAccount, fromAccount, newer, FORMAT } = require('./copia');
const { replaceConfig } = require('../core/replace');
const { createClient } = require('./cliente/conta'), { ligarConta } = require('./cliente/ligar'), { createSettings } = require('./cliente/ajustes');
const URL_CONTA = 'https://play.7zone.com.br/conta';

function ligar({ app, store, engine, sites, win, lang, changed, applyPhotos, log, test = false, show = true }) {
  if (test && !(process.env.CONTA_DIR && process.env.CONTA_URL)) return null; // a test never reaches the real account
  const url = (test && process.env.CONTA_URL) || URL_CONTA; if (!url) return null;
  const { config, state } = store, client = createClient({ app: 'flare', url, koffi: require('koffi'), ...(test && process.env.CONTA_DIR ? { dir: process.env.CONTA_DIR } : {}), ...(test && process.env.CONTA_PC ? { pc: process.env.CONTA_PC } : {}) });
  const empty = () => !config.sources.length && !config.channels.length;
  function apply(data, { second }) {
    const next = fromAccount(data, config, app.getVersion()).config;
    if (typeof second === 'boolean') next.discordHere = !second;
    replaceConfig(next, { store, engine, sites, save, changed, applyPhotos });
  }
  const settings = createSettings({ client, empty, hurt: () => config.channels.some((c) => !c.webhookUrl), apply, log, read: () => toAccount(config), check: (d) => (newer(d?.version, app.getVersion()) || newer(d?.version, FORMAT) ? 'update' : ''), onChange: () => tell() });
  const save = store.saveConfig; store.saveConfig = () => { save(); settings.changed(); };
  const view = () => ({ ...settings.state(), here: config.discordHere !== false, several: 'discordHere' in config, lang: lang() });
  const tell = () => { const w = win(); if (w && !w.isDestroyed() && w.webContents && !w.webContents.isDestroyed()) w.webContents.send('conta-flare', view()); };
  const calls = {
    get: view, retry: () => { settings.run(); return view(); },
    async answer({ keep, second }) {
      const hadStart = empty();
      await settings.answer(keep, { second, pushed: () => { if (typeof second === 'boolean') { config.discordHere = !second; save(); changed(); } } });
      if (hadStart && !empty()) win()?.webContents.reload(); // the first-run page no longer makes sense
      return view();
    },
    here(on) { config.discordHere = !!on; save(); changed(); tell(); if (on) engine.tick({ force: true }); return view(); },
  };
  ipcMain.handle('conta-flare', async (e, fn, arg) => { const w = win(); if (!w || e.sender !== w.webContents || !Object.hasOwn(calls, fn)) return null; return calls[fn](arg); });
  let state0 = '';
  const conta = ligarConta({ client, win, lang, letras: require('./letras.json'), show, later: () => !config.started && !config.sources.length, onChange: (s) => { if (s.state !== state0) { state0 = s.state; settings.run(); } } });
  return { client, conta, settings, start() { state0 = client.status().state; conta.start(); settings.start(); } };
}
module.exports = { ligar };
