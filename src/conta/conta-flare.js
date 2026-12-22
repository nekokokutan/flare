// Flare with the 7ZONE account. With no service address nothing turns on.
const { ipcMain, screen } = require('electron');
const { toAccount, fromAccount, newer, FORMAT } = require('./copia');
const networks = require('../sources');
const { createClient } = require('./cliente/conta'), { ligarConta } = require('./cliente/ligar'), { createSettings } = require('./cliente/ajustes');
const URL_CONTA = 'https://play.7zone.com.br/conta';

function ligar({ app, store, engine, sites, win, lang, changed, applyPhotos, log, test = false, show = true }) {
  const url = (test && process.env.CONTA_URL) || URL_CONTA; if (!url) return null;
  const { config, state } = store, client = createClient({ app: 'flare', url, koffi: require('koffi'), ...(test && process.env.CONTA_DIR ? { dir: process.env.CONTA_DIR } : {}), ...(test && process.env.CONTA_PC ? { pc: process.env.CONTA_PC } : {}) });
  const empty = () => !config.sources.length && !config.channels.length;
  function apply(data, { second }) {
    const next = fromAccount(data, config, app.getVersion()).config, on = new Set(config.sources.filter((s) => s.enabled).map((s) => s.id)), had = new Set(config.sources.map((s) => s.id));
    const gone = config.sources.filter((s) => !next.sources.some((n) => n.id === s.id)), lostChannels = config.channels.filter((c) => !next.channels.some((n) => n.id === c.id));
    if (typeof second === 'boolean') next.discordHere = !second;
    if (next.sources.length) next.started = true;
    Object.assign(config, next); // the engine keeps this same object
    for (const s of gone) { delete state.sources[s.id]; delete engine.status[s.id]; engine.loginOk(s.network, s.id); sites[s.network]?.close?.(); }
    for (const s of config.sources) if (s.enabled && !on.has(s.id)) engine.srcState(s.id).ready = {}; // starts from now
    // Network logins do not travel: an account not signed in on this PC yet does not become a "disconnected" alert.
    for (const n of new Set(config.sources.filter((s) => !had.has(s.id)).map((s) => s.network))) if (networks[n].requiresAccount && !store.secrets[n] && !sites[n]?.loggedIn) engine.loginQuiet(n);
    save(); store.saveState(); for (const c of lostChannels) engine.queue.drain(c.id);
    engine.schedule(); changed(); applyPhotos(); if (!config.paused) engine.tick({ force: true });
  }
  const settings = createSettings({ client, empty, hurt: () => config.channels.some((c) => !c.webhookUrl), apply, log, read: () => toAccount(config), check: (d) => (newer(d?.version, app.getVersion()) || newer(d?.version, FORMAT) ? 'update' : ''), onChange: () => tell() });
  const save = store.saveConfig; store.saveConfig = () => { save(); settings.changed(); };
  const view = () => ({ ...settings.state(), here: config.discordHere !== false, several: 'discordHere' in config, lang: lang() });
  const tell = () => { const w = win(); if (w && !w.isDestroyed()) w.webContents.send('conta-flare', view()); };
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
  const conta = ligarConta({ client, win, lang, letras: require('./letras.json'), show, onChange: (s) => { if (s.state !== state0) { state0 = s.state; settings.run(); } } });
  return { client, conta, settings, start() { state0 = client.status().state; conta.start(); settings.start(); } };
}
module.exports = { ligar };
