// Swaps alerts, channels and settings for others (7ZONE account or a .flare file) without losing what the engine is doing.
const networks = require('../sources');
function replaceConfig(next, { store, engine, sites, save, changed, applyPhotos }) {
  const { config, state } = store, on = new Set(config.sources.filter((s) => s.enabled).map((s) => s.id)), had = new Set(config.sources.map((s) => s.id));
  const gone = config.sources.filter((s) => !next.sources.some((n) => n.id === s.id)), lostChannels = config.channels.filter((c) => !next.channels.some((n) => n.id === c.id));
  if (next.sources.length) next.started = true;
  Object.assign(config, next); // the engine keeps this same object
  for (const s of gone) { delete state.sources[s.id]; delete engine.status[s.id]; engine.loginOk(s.network, s.id); sites[s.network]?.close?.(); }
  for (const s of config.sources) if (s.enabled && !on.has(s.id)) engine.srcState(s.id).ready = {}; // starts from now
  // Network logins do not travel: an account not signed in on this PC yet does not become a "disconnected" alert.
  for (const n of new Set(config.sources.filter((s) => !had.has(s.id)).map((s) => s.network))) if (networks[n].requiresAccount && !store.secrets[n] && !sites[n]?.loggedIn) engine.loginQuiet(n);
  save(); store.saveState(); for (const c of lostChannels) engine.queue.drain(c.id);
  engine.schedule(); changed(); applyPhotos(); if (!config.paused) engine.tick({ force: true });
}
module.exports = { replaceConfig };
