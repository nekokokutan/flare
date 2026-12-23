// Flare: alerts from several networks, each one in its own Discord channel. Lives in the Windows tray.
// Installer screens (--setup): before everything else, without the single instance lock and without touching the app data.
if (process.argv.includes('--setup')) { require('./setup/setup-main'); return; }
const { app, BrowserWindow, dialog, Notification, Tray, Menu, nativeImage, nativeTheme, shell, ipcMain, safeStorage, powerMonitor, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const { createStore, newId } = require('./core/store');
const { createEngine } = require('./core/engine');
const { inspect, WEBHOOK_RE, buildPayload, parseMention, checkName, setAvatar, setCredit } = require('./core/discord');
const crypto = require('crypto');
const networks = require('./sources');
const { createVgen } = require('./vgen-window');
const { createSite } = require('./site-window');
const { createDesk } = require('./vgen-desk');
const { createLive, liveOf, PUBLIC, LIVE_DEF } = require('./core/live');
const updater = require('./core/updater');
const history = require('./core/history');
const backup = require('./core/backup');
const logins = require('./core/logins');
const gone = require('./core/away');
const { pack, parse, unpack, MAX } = require('./core/transfer');
const { replaceConfig } = require('./core/replace');
const { samples, HOME } = require('./core/preview');
const { cleanFilter, parseTerms } = require('./core/filter');
const { NEVER } = require('./core/group');
setCredit(() => (store.config.discord.credit !== false ? T('Enviado com Flare {v}', { v: app.getVersion() }) : ''));
const actView = (a) => ({ ...a, login: a.label === 'Login', title: TR(a.title), label: TR(a.label), error: TR(a.error) });
const { createBanner } = require('./banner');
const { setTheme } = require('./core/theme');
const i18n = require('./ui/i18n'), { T, TR } = i18n;

// Same folder as VGen Notifier 1.x: login and history stay valid after updating.
app.setPath('userData', process.env.VGEN_NOTIFIER_DATA || path.join(app.getPath('appData'), 'VGen Notifier'));
if (!app.requestSingleInstanceLock() || process.argv.includes('--sair')) { app.quit(); process.exit(0); } // --sair without Flare running: don't open
// Windows shows the name of the shortcut that owns this id. Running from source or in tests the id differs: otherwise an "Electron" shortcut would take the app id and name the alerts.
app.setAppUserModelId(app.isPackaged && !process.env.VGEN_NOTIFIER_DATA ? 'com.vgen.notifier' : 'com.vgen.notifier.dev');
// No GPU: the hidden pages reload all day, and each reload left memory stuck in the GPU process (it reached 12 GB).
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('in-process-gpu'); // without a GPU, its process would only take memory
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion'); // Chromium assumed the window was covered and stopped drawing: the screen looked frozen

const dir = app.getPath('userData');
const { POS, isScale, STAYS } = require('./core/place');
const { colorOf, defaultColor, isColor } = require('./core/colors');
const ICON = path.join(__dirname, '..', 'build', 'icon.png');
const INTERVALS = [1, 2, 5, 10, 15, 30];
// Test copy (another data folder): TEST name and banner, so it is never mistaken for the real Flare.
const TESTE = !!process.env.VGEN_NOTIFIER_DATA, NAME = TESTE ? 'Flare TESTE' : 'Flare';
const justUpdated = process.argv.includes('--updated'); // opened by the installer after an update
const startHidden = justUpdated || process.argv.includes('--hidden');
const sites = {}; // networks read through a page opened with the user's login
let store, engine, vgen, desk, banner, live, liveArt = '', win = null, tray = null, quitting = false;

const logFile = path.join(dir, 'avisante.log');
function log(...a) {
  const line = `[${new Date().toLocaleString('pt-BR')}] ${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}\n`;
  try {
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > 1024 * 1024) fs.renameSync(logFile, logFile + '.old');
    fs.appendFileSync(logFile, line);
  } catch {}
}
const oldRan = logins.oldRan(logFile); // a version without encryption ran last: it can't read the logins and drops them
logins.keyGuard(dir, log); // before the app is ready: right after it, Chromium reads the key of the logins
process.on('uncaughtException', (e) => log('Erro:', e.stack || String(e)));
process.on('unhandledRejection', (e) => log('Erro:', (e && e.stack) || String(e)));

// ---------------------------------------------------------------- what the screen sees (never keys or webhooks)
const netInfo = Object.values(networks).map((n) => ({
  id: n.id, name: n.name, icon: n.icon, placeholder: n.placeholder, requiresAccount: n.requiresAccount, optionalAccount: n.optionalAccount, ownOnly: !!n.ownOnly,
  events: n.events.map(({ key, label, def, needs, own, through, desk: page }) => ({ key, label, desk: !!page, def: !!def, needs, own: !!own, through: !!through, joins: !NEVER.has(key), pub: PUBLIC.has(key), liveDef: LIVE_DEF.has(key) })),
  login: !!n.site || n.id === 'vgen', fields: n.account ? n.account.fields : null,
}));
// A webhook link gives access to the channel: the screen shows it is saved, without the secret part.
const maskHook = (u) => `https://discord.com/api/webhooks/${(/\/webhooks\/(\d+)\//.exec(u || '') || [])[1] || ''}/••••••••`.replace('webhooks//', 'webhooks/');
function statusOf(s) {
  if (engine.status[s.id]?.kind !== 'where' && !engine.pcOn(s) && Object.keys(s.events).some((k) => s.events[k].on && !s.events[k].calm && !s.events[k].channelId && !engine.toLive(s, k))) return { ok: false, kind: 'where', error: 'Escolha onde avisar.' };
  if (engine.status[s.id]) return engine.status[s.id];
  return sites[s.network]?.health?.ok === false ? { ok: false, kind: 'api', error: `A página ${s.network === 'twitch' ? 'da' : 'do'} ${networks[s.network].name.split(' ')[0]} parou de responder. O Flare está tentando de novo sozinho.` } : null;
}
// Errors and notices of each alert in the chosen language (what comes from the networks arrives in Portuguese).
const tStatus = (st) => st && { ...st, error: TR(st.error), ...(st.note ? { note: { ...st.note, text: TR(st.note.text) } } : {}) };
function snapshot() {
  const { config, state, secrets } = store;
  const accounts = Object.fromEntries(Object.entries(secrets).filter(([k]) => networks[k]?.account).map(([k, v]) => [k, { label: v.label }]));
  for (const [k, s] of Object.entries(sites)) if (s.loggedIn) accounts[k] = { label: s.user || 'Minha conta' };
  const nets = netInfo.map((n) => ({ ...n, name: T(n.name), placeholder: n.placeholder && T(n.placeholder), events: n.events.map((e) => ({ ...e, label: T(e.label) })), fields: n.fields && n.fields.map((f) => ({ ...f, label: T(f.label) })), color: colorOf(config, n.id), stdColor: defaultColor(n.id), ownColor: colorOf(config, n.id) !== defaultColor(n.id) }));
  return {
    version: app.getVersion(), test: TESTE, lang: i18n.lang, start: !store.config.started && !store.config.sources.length && (!process.env.AVISANTE_TEST || !!global.__flareStart), max: !!winBefore, tell: telling, update: update.info ? { version: update.info.version, busy: update.busy, pct: update.pct, skipped: config.skipVersion === update.info.version, changes: upChanges(), ask: !update.busy && !update.pop && inFront() && (update.asked || (config.skipVersion !== update.info.version && Date.now() >= update.askAt && !quietNow())) } : null, news: state.news || null, away: state.away?.length ? { items: state.away, show: awayShow } : null, goPage, networks: nets, accounts,
    channels: config.channels.map(({ id, name, error, discord, webhookUrl }) => ({ id, name, error: TR(error), hook: maskHook(webhookUrl), discord: { name: discord?.name || '', photo: preview(discord?.photo) } })),
    marks: config.marks, desk: desk?.view() || null,
    look: { name: config.discord.name, photo: preview(config.discord.photo), credit: config.discord.credit !== false },
    sources: config.sources.map((s) => {
      const mine = s.network === 'twitch' && !!sites.twitch?.user && (s.target.handle || s.target.id) === sites.twitch.user;
      return { ...s, events: Object.fromEntries(Object.entries(s.events).map(([k, e]) => [k, { ...e, live: liveOf(k, e) }])), pcOn: engine.pcOn(s), target: { ...s.target, own: mine }, status: tStatus(statusOf(s)) };
    }),
    activity: state.activity.slice(0, 100).map(actView), activityNets: [...new Set(state.activity.map((a) => a.network || ''))],
    settings: { live: { on: config.live.on === true, link: config.live.on ? live?.link() || '' : '', art: liveArt, hasArt: !!config.live.art, moved: config.live.on ? config.live.moved || 0 : 0, viewers: live?.viewers || 0 }, desk: config.desk.on === true, lang: config.lang || '', intervalMinutes: config.intervalMinutes, vgenMinutes: config.vgenMinutes, autoStart: app.isPackaged && config.autoStart, canAutoStart: app.isPackaged, intervals: INTERVALS, autoUpdate: config.autoUpdate !== false, loginAlert: config.loginAlert, screen: config.screen, quiet: config.quiet, displays: screen.getAllDisplays().map((d) => ({ id: String(d.id), main: d.id === screen.getPrimaryDisplay().id, ...d.bounds })) },
    preview: demo(), paused: config.paused, checking: engine.checking, lastCheck: engine.lastCheck,
  };
}
function demo() { const p = samples(store.config.sources, store.state.sources, networks); for (const x of Object.values(p.by)) Object.assign(x, { title: TR(x.title), label: T(x.label) }); return p; }
let pushTimer = null;
function changed() {
  if (pushTimer) return;
  pushTimer = setTimeout(() => {
    pushTimer = null;
    if (win && !win.isDestroyed()) win.webContents.send('state', snapshot());
    updateTray();
  }, 40);
}

// ---------------------------------------------------------------- screen actions
const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);
let incoming = null; // .flare file waiting for the user's yes
const unpackHere = (o) => unpack(o, store.config, app.getVersion(), screen.getAllDisplays().map((d) => String(d.id)));
const fail = (m) => { throw Object.assign(new Error(m), { kind: 'input' }); };
const findSource = (id) => store.config.sources.find((s) => s.id === id) || fail('Este aviso não existe mais.');
let resolved = null; // last profile found by the search

const anyStyle = () => { const c = store.config.screen; return !!(c.on || c.flash || c.windows); };
const cleanMention = (m) => parseMention(m).join(',');
function cleanEvents(net, events) {
  const out = {};
  for (const e of net.events) {
    const x = (events && events[e.key]) || {};
    const channelId = store.channel(x.channelId) ? x.channelId : '';
    out[e.key] = { on: !!x.on, channelId, mention: cleanMention(x.mention), through: !!x.through && !x.calm, ...(x.calm ? { calm: true } : {}), ...(PUBLIC.has(e.key) ? { live: x.live === true } : {}) }; // calm: only in the history; live: inside the stream
  }
  return out;
}
// ---------------------------------------------------------------- name and picture on Discord
// The picture is kept in the data folder, named after its hash; the channel remembers which one it already sent (photoSet).
const photoOf = (ch) => (ch.discord && ch.discord.photo) || store.config.discord.photo || '';
const previews = new Map();
function preview(file) {
  if (!file) return '';
  if (!previews.has(file)) previews.set(file, nativeImage.createFromPath(path.join(dir, file)).resize({ width: 96, height: 96, quality: 'best' }).toDataURL());
  return previews.get(file);
}
async function applyPhotos(list = store.config.channels) {
  const errors = [];
  for (const ch of list) {
    const want = photoOf(ch);
    if ((ch.photoSet || '') === want) continue;
    let data = '';
    if (want) try { data = 'data:image/png;base64,' + fs.readFileSync(path.join(dir, want)).toString('base64'); } catch { continue; }
    const r = await setAvatar(fetch, ch.webhookUrl, data);
    if (r.ok) ch.photoSet = want || undefined; else { errors.push(`${ch.name}: ${TR(r.error)}`); log('Foto não aplicada em', ch.name, '-', r.error); }
  }
  store.saveConfig(); changed();
  return errors;
}
function keepPhoto(src) {
  // The screen already sends the chosen crop; this only ensures a 256 px square.
  let img = src.startsWith('data:') ? nativeImage.createFromDataURL(src) : nativeImage.createFromPath(src);
  if (img.isEmpty()) fail('Essa imagem não abriu. Use PNG, JPG ou WEBP.');
  const { width: w, height: h } = img.getSize(), side = Math.min(w, h);
  img = img.crop({ x: Math.floor((w - side) / 2), y: Math.floor((h - side) / 2), width: side, height: side }).resize({ width: 256, height: 256, quality: 'best' });
  const png = img.toPNG(), file = `foto-${crypto.createHash('sha1').update(png).digest('hex').slice(0, 12)}.png`;
  fs.writeFileSync(path.join(dir, file), png);
  return file;
}
function dropPhoto(file) {
  // Deletes pictures no longer in use.
  if (!file || store.config.discord.photo === file || store.config.channels.some((c) => c.discord?.photo === file)) return;
  try { fs.unlinkSync(path.join(dir, file)); } catch {}
}
const lookOf = (channelId) => {
  if (!channelId) return store.config.discord;
  const ch = store.channel(channelId) || fail('Este canal não existe mais.');
  return (ch.discord ??= { name: '', photo: '' });
};
const touched = (channelId) => (channelId ? [store.channel(channelId)] : store.config.channels);

const isTestHook = (u) => !app.isPackaged && process.env.AVISANTE_TEST && /^http:\/\/127\.0\.0\.1:\d+\//.test(u);

const actions = {
  snapshot,
  async resolve({ network, input }) {
    const net = networks[network] || fail('Rede desconhecida.');
    if (!net.ownOnly && !str(input)) fail(network === 'rss' || network === 'page' ? 'Cole o link do site.' : 'Preencha o perfil.');
    let target, hint;
    try { target = await net.resolve(str(input), engine.ctx); } catch (e) {
      // A site without RSS (a shop, a product): watch the page itself.
      if (network !== 'rss' || e.kind !== 'input' || e.message !== 'Esse site não oferece RSS.') throw e;
      network = 'page'; target = await networks.page.resolve(str(input), engine.ctx);
    }
    if (target.hint) ({ hint, ...target } = target); // shown on the sheet, never saved
    if (network === 'twitch') target.own = !!sites.twitch?.user && target.handle === sites.twitch.user;
    const dup = store.config.sources.find((s) => s.network === network && s.target.id === target.id);
    resolved = { network, target };
    return { network, target, existing: dup ? dup.id : null, ...(hint ? { hint } : {}) };
  },
  async sourceSave({ id, network, events, pc, sound, only, never, group }) {
    let s; const fresh = !!pc;
    if (id) { s = findSource(id); s.events = cleanEvents(networks[s.network], events); if (typeof pc === 'boolean' && (pc || anyStyle())) s.pc = pc; } // with on-screen alerts off, the sheet shows it off without losing the choice
    else {
      if (!resolved || resolved.network !== network) fail('Busque o perfil de novo.');
      s = { id: newId(), network, enabled: true, pc: !!pc, target: resolved.target, events: cleanEvents(networks[network], events) };
      store.config.sources.unshift(s);
      resolved = null;
    }
    if (cleanSound(sound) !== undefined || sound === '') s.sound = cleanSound(sound);
    // Words or @people, separated by commas. Empty: no filter.
    if (typeof only === 'string' || typeof never === 'string') { const f = cleanFilter({ only: parseTerms(only), never: parseTerms(never) }); if (f.only.length || f.never.length) s.filter = f; else delete s.filter; }
    if (typeof group === 'boolean') s.group = group;
    else if (!id) s.group = true; // new alerts group similar ones by default
    if (fresh && !anyStyle()) store.config.screen.on = true;
    store.saveConfig(); changed();
    if (s.enabled && !store.config.paused) engine.checkSource(s); // marks what already exists
    return { id: s.id };
  },
  sourceToggle({ id, on }) {
    const s = findSource(id);
    s.enabled = !!on;
    if (!on) { sites[s.network]?.close(); engine.loginOk(s.network, id); }
    if (on) engine.srcState(id).ready = {}; // don't send everything that happened while it was off
    store.saveConfig(); store.saveState(); changed();
    if (on && !store.config.paused) engine.checkSource(s);
  },
  sourceRemove({ id }) {
    const s = findSource(id);
    store.config.sources.splice(store.config.sources.indexOf(s), 1);
    delete store.state.sources[id]; delete engine.status[id]; engine.loginOk(s.network, id);
    sites[s.network]?.close(); // without alerts, the page doesn't keep using memory
    store.saveConfig(); store.saveState(); changed();
  },
  // Tests the alert as shown on the screen, even before saving: one sample per channel, and a single one on the PC.
  async draftTest({ id, network, events, pc, sound }) {
    const base = id ? findSource(id) : resolved && resolved.network === network ? resolved : fail('Busque o perfil de novo.');
    const net = id ? base.network : network, s = { network: net, target: base.target, enabled: true, pc: !!pc, sound: cleanSound(sound), events: cleanEvents(networks[net], events) };
    const all = Object.keys(s.events).filter((k) => s.events[k].on), on = all.filter((k) => !s.events[k].calm), done = new Set(), jobs = [];
    for (const k of on) {
      const ch = s.events[k].channelId;
      if ((!ch && !s.pc) || done.has(ch)) continue;
      done.add(ch); jobs.push(engine.sendTest(s, k)); s.pc = false;
    }
    if (!jobs.length && all.length && !on.length) return { status: 'entregue', calm: true }; // only in the history: nothing to show
    // Inside the stream: one sample of the first type that goes there.
    const lk = on.find((k) => engine.toLive(s, k)), def = lk && networks[net].events.find((e) => e.key === lk);
    const viewers = def ? live.send({ title: T(def.sample), label: `${T(networks[net].name)} · ${T(def.label)}`, network: net, color: colorOf(store.config, net) }, lk, { test: true }) : 0;
    if (!jobs.length && def) return { status: 'entregue', live: true, viewers };
    if (!jobs.length) fail('Escolha onde avisar.');
    await Promise.all(jobs);
    const bad = store.state.activity.slice(0, jobs.length).find((a) => a.status !== 'entregue');
    return { status: bad ? bad.status : 'entregue', error: bad?.error, discord: [...done].some(Boolean), ...(def ? { live: true, viewers } : {}) };
  },
  async channelSave({ id, name, url }) {
    name = str(name, 60); url = str(url);
    const ch = id ? store.channel(id) || fail('Este canal não existe mais.') : null;
    if (ch && url === maskHook(ch.webhookUrl)) url = ''; // link unchanged
    if (url.includes('•')) fail('Para trocar o link, apague tudo e cole o novo.');
    if (!ch || url) {
      if (!url) fail('Cole o link do webhook.');
      if (!WEBHOOK_RE.test(url) && !isTestHook(url)) fail('Esse link não é de um webhook do Discord.');
      if (store.config.channels.some((c) => c !== ch && c.webhookUrl === url)) fail('Esse webhook já está em outro canal da lista.');
      const r = await inspect(fetch, url);
      if (!r.ok) fail(r.error);
      name ||= r.name;
    }
    if (!name) fail('Dê um nome ao canal.');
    if (ch) { ch.name = name; if (url && url !== ch.webhookUrl) { ch.webhookUrl = url; delete ch.error; delete ch.photoSet; } }
    const out = ch || { id: newId(), name, webhookUrl: url };
    if (!ch) store.config.channels.push(out);
    store.saveConfig(); changed();
    if (ch && url) engine.queue.drain(ch.id);
    applyPhotos([out]); // a new channel gets the chosen picture right away
    return { id: out.id };
  },
  channelRemove({ id, to = '' }) {
    store.config.channels = store.config.channels.filter((c) => c.id !== id);
    if (!store.channel(to)) to = '';
    for (const s of store.config.sources) for (const e of Object.values(s.events)) if (e.channelId === id) { e.channelId = to; }
    if (store.config.loginAlert.channelId === id) store.config.loginAlert.channelId = to; // the chosen one, or back to the alerts channel
    store.saveConfig(); engine.queue.drain(id); changed();
  },
  async channelTest({ id }) {
    const c = store.channel(id) || fail('Este canal não existe mais.');
    const jobId = newId();
    await engine.queue.push({ id: jobId, at: Date.now(), channelId: id, network: null, title: 'Teste do canal', label: 'Teste', test: true,
      payload: buildPayload({ name: 'Flare', color: 0xf7941d }, { title: T('Este canal está pronto'), text: T('Os avisos que você mandar para “{a}” chegam aqui.', { a: c.name }), label: T('Teste'), when: Date.now() }, '') });
    return lastResult(jobId);
  },
  async accountConnect({ network, values }) {
    const net = networks[network];
    if (!net || !net.account) fail('Esta rede não precisa de conta.');
    const v = Object.fromEntries(net.account.fields.map((f) => [f.key, str(values && values[f.key], 2000) || fail(`Preencha: ${f.label}.`)]));
    store.secrets[network] = await net.account.connect(v, engine.ctx);
    afterConnect(network);
  },
  async accountDisconnect({ network }) {
    engine.loginQuiet(network);
    if (sites[network]) await sites[network].logout();
    else { delete store.secrets[network]; store.saveSecrets(); }
    changed();
    recheck(network);
  },
  // Broken login: deletes only this network's session and opens a clean login. Alerts, channels and settings stay.
  async accountReset({ network }) {
    if (!sites[network]) fail('Esta rede não precisa de conta.');
    engine.loginQuiet(network);
    await sites[network].logout();
    changed(); recheck(network);
    if (!process.env.AVISANTE_TEST) sites[network].open();
  },
  siteOpen({ network, chat }) { return chat && network === 'x' ? sites.x.askPin('https://x.com/messages') : sites[network].open(); },
  async siteStatus({ network }) {
    const loggedIn = await sites[network].status();
    if (loggedIn && authStuck(network)) { siteLogin(network); await recheck(network); }
    return { loggedIn };
  },
  discordName({ channelId, name }) {
    try { lookOf(channelId).name = checkName(str(name, 200)); } catch (e) { fail(e.message); }
    store.saveConfig(); changed();
  },
  async discordPhoto({ channelId, file }) {
    if (!(process.env.AVISANTE_TEST && file)) {
      const r = await dialog.showOpenDialog(win, { title: T('Foto que aparece no Discord'), properties: ['openFile'], filters: [{ name: T('Imagens'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] });
      if (r.canceled || !r.filePaths[0]) return { canceled: true };
      file = r.filePaths[0];
    }
    // Only opens the image: the user picks the crop on the screen.
    let img = nativeImage.createFromPath(file);
    if (img.isEmpty()) fail('Essa imagem não abriu. Use PNG, JPG ou WEBP.');
    const { width: w, height: h } = img.getSize();
    if (Math.max(w, h) > 1600) img = img.resize(w > h ? { width: 1600, quality: 'best' } : { height: 1600, quality: 'best' });
    return { pick: img.toDataURL() };
  },
  async discordPhotoSave({ channelId, data }) {
    if (!/^data:image\/png;base64,/.test(data || '')) fail('Essa imagem não abriu.');
    const look = lookOf(channelId), old = look.photo;
    look.photo = keepPhoto(data);
    dropPhoto(old);
    return { errors: await applyPhotos(touched(channelId)) };
  },
  async discordPhotoClear({ channelId }) {
    const look = lookOf(channelId), old = look.photo;
    look.photo = '';
    dropPhoto(old);
    return { errors: await applyPhotos(touched(channelId)) };
  },
  settings(p) {
    const c = store.config, had = anyStyle();
    if (INTERVALS.includes(p.intervalMinutes)) c.intervalMinutes = p.intervalMinutes;
    if (INTERVALS.includes(p.vgenMinutes)) c.vgenMinutes = p.vgenMinutes;
    if (typeof p.autoStart === 'boolean') { c.autoStart = p.autoStart; applyAutoStart(); }
    if (p.color && networks[p.color.id]) { if (isColor(p.color.value) && p.color.value.toLowerCase() !== defaultColor(p.color.id)) c.colors[p.color.id] = p.color.value.toLowerCase(); else delete c.colors[p.color.id]; }
    if (typeof p.autoUpdate === 'boolean') { c.autoUpdate = p.autoUpdate; installQuiet(); }
    if (typeof p.credit === 'boolean') c.discord.credit = p.credit;
    if (p.started === true) c.started = true; // guided first use: shown only once
    if (['monitor', 'pos', 'scale', 'stay'].some((k) => k in (p.screen || {}))) c.screen.on = true; // changed the position or size: wants the alert on screen
    for (const k of ['on', 'flash', 'windows']) if (typeof p.screen?.[k] === 'boolean') c.screen[k] = p.screen[k];
    if (!had && anyStyle() && !c.sources.some((s) => s.pc)) for (const s of c.sources) s.pc = true; // turned on PC alerts: applies to all of them
    if (p.screen && 'theme' in p.screen) setTheme(c.screen, p.screen.theme);
    for (const k of ['border', 'glow']) if (p.screen?.[k]) cleanFx(c.screen[k], p.screen[k], k === 'border');
    // Border or glow of a single network ('' follows the general one again).
    const nf = p.screen?.net;
    if (nf && networks[nf.id] && ['border', 'glow', 'all'].includes(nf.k) && (nf.value === '' || isColor(nf.value))) {
      const all = (c.screen.nets ||= {}), mine = (all[nf.id] ||= {});
      if (nf.k === 'all') delete all[nf.id]; else if (nf.value) mine[nf.k] = nf.value.toLowerCase(); else delete mine[nf.k];
      if (all[nf.id] && !Object.keys(all[nf.id]).length) delete all[nf.id];
    }
    if (p.screen?.sound === '' || cleanSound(p.screen?.sound)) c.screen.sound = p.screen.sound === 'none' ? '' : p.screen.sound;
    if (Number.isInteger(p.screen?.volume) && p.screen.volume >= 5 && p.screen.volume <= 100) c.screen.volume = p.screen.volume;
    // Position, size and duration: a sample appears as soon as one changes.
    const v = p.screen || {}, was = JSON.stringify(c.screen);
    if (v.monitor === '' || v.monitor === 'cursor' || screen.getAllDisplays().some((d) => String(d.id) === v.monitor)) c.screen.monitor = v.monitor;
    if (POS.includes(v.pos)) c.screen.pos = v.pos;
    if (isScale(v.scale)) c.screen.scale = v.scale;
    if (STAYS.includes(v.stay)) c.screen.stay = v.stay;
    if (['monitor', 'pos', 'scale', 'stay'].some((k) => k in v) && JSON.stringify(c.screen) !== was) { banner.moved(); if (c.screen.on) banner.show({ ...EXAMPLE(), sound: 'none' }); if (c.screen.flash && 'monitor' in v) banner.flash(EXAMPLE().color); }
    if (['', 'pt', 'en'].includes(p.lang)) { c.lang = p.lang; applyLang(); }
    store.saveConfig(); engine.schedule(); changed();
  },
  // ---- do not disturb
  quietSet(p) {
    const q = store.config.quiet;
    for (const k of ['now', 'away', 'game', 'hours']) if (typeof p[k] === 'boolean') q[k] = p[k];
    if (['hide', 'me', 'show'].includes(p.obs)) q.obs = p.obs;
    if (p.times) { q.times = cleanTimes(p.times); if (!q.times.length) { q.hours = false; q.times = structuredClone(DEFAULT_TIMES); } }
    store.saveConfig(); trayKey = ''; changed(); release();
  },
  quietWhy: () => ({ why: quietNow() }),
  through({ id, event, on }) { const e = findSource(id).events[event]; if (e) { e.through = !!on; if (on) delete e.calm; } store.saveConfig(); changed(); },
  async appsOpen() {
    const has = new Set(store.config.quiet.apps.map((a) => a.exe));
    appList = process.env.AVISANTE_TEST ? [{ exe: 'photoshop.exe', path: process.execPath }, { exe: 'blender.exe', path: process.execPath }] : withWindow();
    return Promise.all(appList.filter((a) => !has.has(a.exe)).map(async (a) => ({ exe: a.exe, name: appName(a.exe), icon: await appIcon(a.path) })));
  },
  async appAdd({ exe }) {
    let a = appList.find((x) => x.exe === exe);
    if (!exe) {
      const r = await dialog.showOpenDialog(win, { title: T('Escolher app'), defaultPath: process.env.ProgramFiles, properties: ['openFile'], filters: [{ name: 'Apps', extensions: ['exe'] }] });
      if (r.canceled || !r.filePaths[0]) return {};
      a = { exe: path.basename(r.filePaths[0]).toLowerCase(), path: r.filePaths[0] };
    }
    if (!a) fail('Este app já fechou.');
    const list = store.config.quiet.apps;
    if (!list.some((x) => x.exe === a.exe)) list.push({ exe: a.exe, name: appName(a.exe), icon: await appIcon(a.path) });
    store.saveConfig(); changed();
    return { added: true };
  },
  appRemove({ exe }) { store.config.quiet.apps = store.config.quiet.apps.filter((a) => a.exe !== exe); store.saveConfig(); changed(); release(); },
  // ---- sound
  async soundPick() {
    const r = await dialog.showOpenDialog(win, { title: T('Som do aviso'), properties: ['openFile'], filters: [{ name: T('Sons'), extensions: ['wav', 'mp3', 'ogg', 'm4a', 'flac'] }] });
    if (r.canceled || !r.filePaths[0]) return {};
    const f = r.filePaths[0]; if (fs.statSync(f).size > 3 * 1024 * 1024) fail('Esse som é grande demais. Use um de até 3 MB.');
    fs.copyFileSync(f, path.join(dir, 'som-do-aviso')); Object.assign(store.config.screen, { sound: 'own', soundName: path.basename(f).replace(/\.\w+$/, '').slice(0, 40) });
    store.saveConfig(); changed();
    return { picked: true };
  },
  soundData: () => ({ data: ownSound() }),
  updateChoice({ v }) { return updateChoice(v); },
  awaySeen() { delete store.state.away; awayShow = false; store.saveState(); changed(); },
  pageSeen() { goPage = ''; changed(); },
  newsSeen() { delete store.state.news; store.saveState(); changed(); },
  screenTest({ network }) { showOnPc(EXAMPLE(network), true); },
  // ---- alert inside the stream (OBS)
  async liveSet({ on }) {
    store.config.live.on = !!on;
    if (on) await live.start(); else live.stop();
    store.saveConfig(); changed();
  },
  liveRenew() { live.renew(); store.saveConfig(); changed(); },
  liveMovedOk() { live.ack(); changed(); },
  async liveArt({ file }) {
    if (!(process.env.AVISANTE_TEST && file)) {
      const r = await dialog.showOpenDialog(win, { title: T('Arte do aviso na live'), properties: ['openFile'], filters: [{ name: T('Imagens'), extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }] });
      if (r.canceled || !r.filePaths[0]) return { canceled: true };
      file = r.filePaths[0];
    }
    live.setArt(file); await artPreview(); changed();
    return {};
  },
  async liveArtClear() { live.clearArt(); await artPreview(); changed(); }, // deletes the file too
  liveTest() { return { viewers: live.send({ title: T('Ana começou a seguir você'), label: `Flare · ${T('Teste')}`, network: '', color: '#f7941d' }, '', { test: true }) }; },
  // ---- move to another PC
  async exportFile({ file }) {
    if (!(process.env.AVISANTE_TEST && file)) {
      const r = await dialog.showSaveDialog(win, { title: T('Exportar'), defaultPath: path.join(app.getPath('documents'), `Flare ${new Date().toLocaleDateString('sv')}.flare`), filters: [{ name: 'Flare', extensions: ['flare'] }] });
      if (r.canceled || !r.filePath) return { canceled: true };
      file = r.filePath;
    }
    try { fs.writeFileSync(file, JSON.stringify(pack(store.config, app.getVersion()), null, 2)); } catch (e) { log('Exportar falhou:', e.message); fail('Não consegui salvar aí. Escolha outra pasta.'); }
    return {};
  },
  // Reads and checks the file; nothing changes until importApply.
  async importFile({ file }) {
    incoming = null;
    if (!(process.env.AVISANTE_TEST && file)) {
      const r = await dialog.showOpenDialog(win, { title: T('Importar'), properties: ['openFile'], filters: [{ name: 'Flare', extensions: ['flare'] }] });
      if (r.canceled || !r.filePaths[0]) return { canceled: true };
      file = r.filePaths[0];
    }
    let text; try { if (fs.statSync(file).size > MAX.size) fail('Este arquivo não é do Flare.'); text = fs.readFileSync(file, 'utf8'); } catch (e) { fail(e.kind ? e.message : 'Não consegui abrir esse arquivo.'); }
    incoming = parse(text);
    const { config, skipped } = unpackHere(incoming);
    return { alerts: config.sources.length, channels: config.channels.length, skipped };
  },
  importApply() {
    if (!incoming) fail('Escolha o arquivo de novo.');
    const { config } = unpackHere(incoming); incoming = null;
    replaceConfig(config, { store, engine, sites, save: () => store.saveConfig(), changed, applyPhotos });
  },
  win: ({ v }) => { if (win && !win.isDestroyed()) v === 'min' ? win.minimize() : v === 'max' ? toggleMax() : win.close(); },
  // The window has no Windows frame: the corners of the page resize it.
  size({ w, h }) { if (win && !win.isDestroyed() && !winBefore) { const b = win.getBounds(); win.setBounds({ x: b.x, y: b.y, width: Math.max(MIN_W, Math.round(+w) || b.width), height: Math.max(MIN_H, Math.round(+h) || b.height) }); } return win?.getBounds(); },
  told: () => { telling = false; win?.close(); }, // closing keeps it in the tray: alerts continue
  quit: () => { quitting = true; app.quit(); },
  // History search: text (ignoring accents and case), network and period, combined.
  historyFind({ q = '', net = '', days = 0, from = '', to = '' }) {
    let list = history.search(store.state.activity, str(q, 200));
    if (typeof net === 'string' && net !== '*') list = list.filter((a) => (a.network || '') === net || (!net && false));
    const day = /^\d{4}-\d{2}-\d{2}$/;
    let a0 = 0, a1 = Infinity;
    if (days === 1) { const d = new Date(); d.setHours(0, 0, 0, 0); a0 = +d; } else if (Number.isInteger(days) && days > 1) a0 = Date.now() - days * 864e5;
    if (day.test(from)) a0 = new Date(from + 'T00:00:00').getTime();
    if (day.test(to)) a1 = new Date(to + 'T23:59:59.999').getTime();
    list = list.filter((a) => a.at >= a0 && a.at <= a1);
    return { total: list.length, list: list.slice(0, 300).map(actView) };
  },
  whatsNew: () => ({ version: app.getVersion(), changes: changesOf(app.getVersion()) }),
  async updateCheck() { await checkUpdate({ manual: true }); return { found: !!update.info }; },
  updateInstall() { return installUpdate(); },
  // Users and roles are saved by name: the ID is asked only once.
  marksAdd({ list }) {
    for (const m of (Array.isArray(list) ? list : []).slice(0, 50)) {
      const key = parseMention(m.key)[0], name = str(m.name, 40).replace(/^@+/, '').replace(/,/g, ' ');
      if (!key || /^[a-z]+$/.test(key)) fail('O ID tem de 15 a 22 números.');
      const old = store.config.marks.find((x) => x.key === key);
      if (old) old.name = name || old.name; else store.config.marks.push({ key, name });
    }
    store.saveConfig(); changed();
  },
  markRemove({ key }) {
    const drop = (v) => parseMention(v).filter((x) => x !== key).join(',');
    store.config.marks = store.config.marks.filter((m) => m.key !== key);
    store.config.loginAlert.mention = drop(store.config.loginAlert.mention);
    for (const s of store.config.sources) for (const e of Object.values(s.events)) e.mention = drop(e.mention);
    store.saveConfig(); changed();
  },
  loginAlertSave(p) {
    const a = store.config.loginAlert;
    if (typeof p.on === 'boolean') a.on = p.on;
    if (p.channelId === '' || store.channel(p.channelId)) a.channelId = p.channelId;
    if (p.mention !== undefined) a.mention = cleanMention(p.mention);
    store.saveConfig(); changed();
    if (p.on && !store.config.paused) engine.tick({ force: true }); // an account that was already down alerts now
  },
  async loginAlertTest() {
    const first = store.config.sources.find((s) => networks[s.network].requiresAccount && s.enabled) || store.config.sources.find((s) => s.enabled);
    const job = engine.loginAlert(first ? first.network : 'vgen', '', { test: true });
    if (!job) fail('Escolha um canal primeiro.');
    await job;
    return lastResult();
  },
  pause({ on }) { engine.setPaused(!!on); },
  checkNow() { engine.tick({ force: true }); },
  openUrl({ url }) { if (/^https?:\/\//.test(url)) shell.openExternal(url); },
  openData() { shell.openPath(dir); },
  // A click reached a page Chromium stopped drawing: reopen the window in the same place.
  stuck({ page }) { if (!win || win.isDestroyed()) return; log('Tela parada em', str(page, 20), '- abrindo de novo.'); const b = win.getBounds(), max = winBefore, old = win; setImmediate(() => { if (!old.isDestroyed()) old.destroy(); if (win === old) win = null; showWindow(); winBefore = max; win.setBounds(b); changed(); }); },
};
// The art as seen in the app: a small copy, read again only when it changes.
// PNG and JPG open directly; a small GIF or WEBP goes as it is (and moves); a big one gets the Windows thumbnail. With no picture at all, the screen still shows that there is art.
async function artPreview() {
  const f = store.config.live.art, file = f && path.join(dir, f);
  liveArt = '';
  if (!file || !fs.existsSync(file)) return;
  let img = nativeImage.createFromPath(file);
  if (!img.isEmpty()) { liveArt = img.resize({ width: 96, height: 96, quality: 'best' }).toDataURL(); return; }
  try { if (fs.statSync(file).size <= 150 * 1024) { liveArt = `data:image/${path.extname(f).slice(1)};base64,${fs.readFileSync(file).toString('base64')}`; return; } } catch {}
  try { img = await nativeImage.createThumbnailFromPath(file, { width: 96, height: 96 }); if (!img.isEmpty()) liveArt = img.toDataURL(); } catch (e) { log('Miniatura da arte da live não abriu:', e.message); }
}
// ---------------------------------------------------------------- alerts on the PC
const toasts = new Set(); // kept in a variable: otherwise the click is lost
const openAlert = (url) => { if (url === 'flare:resumo') { awayShow = !!store.state.away?.length; return showWindow(); } const to = /^flare:(contas|atividade)$/.exec(url || ''); if (to) { goPage = to[1]; return showWindow(); }
  if (!/^https?:\/\//.test(url || '')) return showWindow();
  return shell.openExternal(url).catch((e) => log('O navegador não abriu:', e.message)); };
const SOUND_IDS = ['sino', 'gota', 'pop', 'moeda', 'harpa', 'own', 'none'];
const cleanSound = (v) => (SOUND_IDS.includes(v) ? v : undefined); // empty: the general sound
const ownSound = () => { try { return 'data:audio;base64,' + fs.readFileSync(path.join(dir, 'som-do-aviso')).toString('base64'); } catch { return ''; } };
function soundFor(own) {
  const c = store.config.screen, id = own || c.sound;
  if (!id || id === 'none') return null;
  return { id, volume: c.volume, data: id === 'own' ? ownSound() : '' };
}
const FXS = ['simples', 'fade', 'aura', 'raio', 'neve', 'fogo'], num = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
function cleanFx(cur, v, none) {
  if (FXS.includes(v.fx) || (none && v.fx === 'nenhuma')) cur.fx = v.fx;
  if (v.color === '' || isColor(v.color)) cur.color = v.color.toLowerCase();
  if (num(v.level, 25, 200)) cur.level = v.level;
  if (num(v.size, 50, 200)) cur.size = v.size;
  if (num(v.opacity, 10, 100)) cur.opacity = v.opacity;
}
let appList = [];
const appName = (exe) => { const n = exe.replace(/\.exe$/i, ''); return n[0].toUpperCase() + n.slice(1); };
const appIcon = async (file) => { try { return (await app.getFileIcon(file, { size: 'normal' })).resize({ width: 32, height: 32, quality: 'best' }).toDataURL(); } catch { return ''; } };
// ---------------------------------------------------------------- do not disturb
// Only silences the PC: what arrives waits and shows when it ends. Discord gets it right away.
const { inTimes, cleanTimes, DEFAULT_TIMES } = require('./core/hush');
const { running, withWindow, obs, watching } = require('./running');
let apps = { at: 0, set: new Set() };
function openApps() {
  if (process.env.AVISANTE_TEST) return new Set(global.__flareApps || []);
  if (Date.now() - apps.at > 2500) try { apps = { at: Date.now(), set: new Set(running().values()) }; } catch (e) { log('Não consegui ver os apps abertos:', e.message); apps = { at: Date.now(), set: new Set() }; }
  return apps.set;
}
function onAir() {
  if (process.env.AVISANTE_TEST) return !!global.__flareObs;
  if (!['obs64.exe', 'obs32.exe'].some((e) => openApps().has(e))) return false; // closed midway: the log has no end entry
  try { return !!obs(); } catch { return false; }
}
// Why stay silent now ('' = can alert). New commissions and anything else the user allows get through, except while live, where everyone would see it.
function hush(x) {
  const q = store.config.quiet;
  if (q.obs === 'hide' && onAir()) return 'obs';
  if (x?.through) return '';
  if (q.now) return 'now';
  if (q.hours && inTimes(q.times)) return 'hours';
  if (inGame()) return 'game';
  return q.apps.some((a) => openApps().has(a.exe)) ? 'apps' : '';
}
const quietNow = () => hush() || (store.config.quiet.obs === 'me' && onAir() ? 'me' : '');
const { fullscreen } = require('./fullscreen');
const gameOnTop = () => (process.env.AVISANTE_TEST ? !!global.__flareGame : fullscreen(log, screen.dipToScreenRect(null, banner.display().bounds)));
const inGame = () => store.config.quiet.game !== false && (process.env.AVISANTE_TEST ? !!global.__flareGame : fullscreen(log, screen.dipToScreenRect(null, banner.display().bounds)));
// Nobody at the PC: locked, asleep, or 5 minutes without mouse and keyboard. A full-screen game (a gamepad doesn't count as input for Windows) or a program that keeps the monitor on (video, call) means someone is there.
// Asked on the spot, never remembered: a lost Windows event can't leave the alerts stuck.
let gathering = false, wasAway = false, awayShow = false, goPage = ''; // goPage: the page a clicked alert asks for; gathering: just started or woke up, still finding what happened meanwhile; wasAway: the PC was off or asleep before it
function away() {
  if (process.env.AVISANTE_TEST) return !!global.__flareAway && store.config.quiet.away !== false;
  if (store.config.quiet.away === false) return false;
  try {
    if (powerMonitor.getSystemIdleState(300) === 'locked') return true;
    const idle = powerMonitor.getSystemIdleTime();
    return idle >= 300 && !watching() && !gameOnTop();
  } catch (e) { log('Não consegui ver se há alguém no PC:', e.message); return false; }
}
// First check after opening or waking up: everything it finds comes together. Never waits more than 3 minutes.
let gatherEnd = null;
function gather(on, slept = false) { gathering = on; wasAway = on && slept; clearTimeout(gatherEnd); if (on) gatherEnd = setTimeout(() => gather(false), 180000); else release(); }
const held = []; let heldTimer = null;
function hold(x, isAway) {
  held.push({ x, at: Date.now(), away: isAway });
  if (held.length > gone.MAX) { const { id } = held.shift().x, a = id && store.state.activity.find((y) => y.id === id); if (a) delete a.waits; }
  store.state.held = gone.pack(held); store.saveState(); wait();
}
const wait = () => { heldTimer ??= setInterval(release, process.env.AVISANTE_TEST ? 200 : 3000); };
function release() {
  if (!held.length || gathering || away()) return;
  const list = held.filter((h) => !hush(h.x));
  if (!list.length) return;
  for (const h of list) held.splice(held.indexOf(h), 1);
  if (!held.length) { clearInterval(heldTimer); heldTimer = null; }
  const p = gone.plan(list);
  if (p.away) store.state.away = gone.merge(store.state.away, list);
  const ids = new Set(list.map((h) => h.x.id).filter(Boolean)); // the history stops saying they wait
  for (const a of store.state.activity) if (ids.has(a.id)) delete a.waits;
  store.state.held = gone.pack(held); store.saveState(); changed();
  p.show.forEach((h) => showNow(h.x));
  if (p.away) { showNow({ title: T('Enquanto você esteve fora'), text: `${T('{n} avisos', { n: list.length })}: ${gone.count(list.map((h) => h.x)).map(([id, n]) => `${id ? T(networks[id]?.name || id).replace(/ \(.*/, '') : 'Flare'} ${n}`).join(', ')}`, go: 'flare:resumo', long: true }); changed(); }
  else if (p.sum) showNow({ title: T('{n} avisos novos', { n: list.length }), text: [...new Set(list.map((h) => h.x.title))].slice(-3).reverse().join(' · '), go: 'flare:atividade' });
}
// Returns true when the alert is kept for later.
function showOnPc(x, test) {
  const c = store.config.screen;
  if (test) return void (anyStyle() ? showNow(x) : banner.show(x)); // a test appears right away, even before saving
  if (!c.on && !c.flash && !c.windows) return;
  const nobody = away(), quiet = !!hush(x);
  if (nobody) { if (x.through && !quiet) showNow(x); hold(x, true); return true; } // urgent: now, and again when the user is back
  if (gathering) { hold(x, wasAway && store.config.quiet.away !== false); return true; } // the first check shows everything together, once
  if ((x.through || !held.length) && !quiet) return showNow(x);
  hold(x, false); return true;
}
function showNow(x) {
  const c = store.config.screen, quiet = store.config.quiet.obs === 'me' && onAir(); // while live: only the user sees it, and without sound
  if (c.on) banner.show(x, { quiet }); else if (soundFor(x.sound)) banner.show(x, { quiet, only: true });
  if (c.flash) banner.flash(x.color, { quiet, network: x.network });
  if (c.windows && !quiet && Notification.isSupported() && !process.env.AVISANTE_TEST) {
    const n = new Notification({ title: x.title, body: x.text || x.label || '', icon: ICON, silent: true });
    toasts.add(n); if (toasts.size > 30) toasts.delete(toasts.values().next().value);
    n.on('click', () => { toasts.delete(n); openAlert(x.go || x.url); });
    n.on('failed', (_e, m) => log('A notificação do Windows não apareceu:', m));
    n.show();
  }
}
// "Remind me in 10 min": kept on disk, returns even if the PC restarts.
const LATER_ALERT = process.env.AVISANTE_TEST ? 800 : 10 * 60000;
function snooze(x) { (store.state.later ??= []).push({ at: Date.now() + LATER_ALERT, x }); store.state.later = store.state.later.slice(-50); store.saveState(); wakeLater(); }
let laterTimer = null;
function wakeLater() {
  clearTimeout(laterTimer);
  const list = store.state.later || [], due = list.filter((l) => l.at <= Date.now() + 500);
  if (due.length) { store.state.later = list.filter((l) => !due.includes(l)); store.saveState(); due.forEach((l) => showOnPc(l.x)); }
  const next = Math.min(...(store.state.later || []).map((l) => l.at));
  if (Number.isFinite(next)) laterTimer = setTimeout(wakeLater, Math.max(200, next - Date.now()));
}
// Sample alert: a profile the user added; with none yet, an invented one.
function EXAMPLE(id) {
  const { by, first } = samples(store.config.sources, store.state.sources, networks), network = networks[id] ? id : first, p = by[network];
  return { example: true, network, url: p?.url || HOME[network] || '', color: colorOf(store.config, network), ...(p ? { title: TR(p.title), text: T(p.label), avatar: p.avatar } : { title: T('Ana mandou uma mensagem'), text: T('Oi! Vi seu trabalho e adorei. Ainda tem vaga?') }) };
}
const lastResult = (id) => { const a = (id && store.state.activity.find((x) => x.id === id)) || store.state.activity[0]; return { status: a.status, error: a.error, channelName: a.channelName }; };
const recheck = (network) => Promise.all(store.config.sources.filter((s) => s.network === network && s.enabled).map((s) => engine.checkSource(s)));
const authStuck = (network) => store.config.sources.some((s) => s.network === network && engine.status[s.id]?.kind === 'auth' && engine.status[s.id].ok === false);
// Signed in through the site window: clear the old error at once and check again, without waiting for the next round.
// The chat asked for the code: warns that DMs are paused, and again when they are back.
let pinBalloon = null;
function pinNotice(id, done) {
  if (!Notification.isSupported() || process.env.AVISANTE_TEST) return;
  pinBalloon = new Notification(done ? { title: T('Chat do X liberado'), body: T('Os avisos de DM voltaram.'), icon: ICON, silent: true } : { title: T('Avisos de DM parados'), body: T('Digite o código do chat do X para eles voltarem.'), icon: ICON, silent: true });
  if (!done) pinBalloon.on('click', () => sites[id].askPin('https://x.com/messages'));
  pinBalloon.show();
}
const loginWas = {};
let keepTimer = null; const keepLogins = () => logins.keep({ dir, session: require('electron').session, safeStorage }).catch((e) => log('Reserva dos logins falhou:', e.message));
function siteLogin(id) {
  if (app.isPackaged) { clearTimeout(keepTimer); keepTimer = setTimeout(keepLogins, 5000); } // signed in or out: the spare follows
  const now = sites[id].loggedIn, before = loginWas[id];
  loginWas[id] = now;
  const entered = now && before === false && sites[id].visible?.();
  if (now && (before === false || authStuck(id))) {
    for (const s of store.config.sources) if (s.network === id && engine.status[s.id]?.kind === 'auth') delete engine.status[s.id];
    // Signed in: the site window closes by itself, Flare returns to the front and checks right away.
    if (entered) { setTimeout(() => { sites[id].finish(); if (!process.env.AVISANTE_TEST) showWindow(); recheck(id); }, process.env.AVISANTE_TEST ? 300 : 2500); return changed(); }
    recheck(id);
  }
  changed();
}
const siteClosed = (id) => { if (sites[id].loggedIn) recheck(id); }; // it can't be read while the window is open: closed, check now
function afterConnect(network) {
  for (const s of store.config.sources) if (s.network === network) delete engine.status[s.id]; // clear the old error now
  store.saveSecrets(); changed(); recheck(network);
}

ipcMain.handle('call', async (e, name, args) => {
  if (!win || e.sender !== win.webContents || !Object.hasOwn(actions, name)) return { ok: false, error: T('Ação desconhecida.') };
  try { return { ok: true, data: await actions[name](args || {}) }; } catch (err) {
    if (!err.kind) log('Erro em', name, err.stack || String(err));
    return { ok: false, error: err.kind ? TR(err.message) : T('Algo deu errado. Tente de novo.'), kind: err.kind };
  }
});

// ---------------------------------------------------------------- window
// Window drawn by the page itself (large corners, thin line and shadow) over a transparent background with room for the shadow.
const GAP = 24, MIN_W = 640 + 2 * GAP, MIN_H = 520 + 2 * GAP;
let winBefore = null; // position and size before maximizing
function toggleMax() {
  if (!win || win.isDestroyed()) return;
  if (winBefore) { win.setBounds(winBefore); winBefore = null; } else { winBefore = win.getBounds(); win.setBounds(screen.getDisplayMatching(winBefore).workArea); }
  changed();
}
let telling = false; // the first time it closes, the screen explains that Flare keeps running
function showWindow() {
  if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); changed(); return; }
  win = new BrowserWindow({
    width: 960 + 2 * GAP, height: 760 + 2 * GAP, minWidth: MIN_W, minHeight: MIN_H, show: false, title: NAME, icon: ICON,
    ...(TESTE && process.env.AVISANTE_TEST_LONGE ? { x: -30000, y: -30000, skipTaskbar: true, focusable: false } : {}), // packaged test: window outside the screen, never in front of the user
    frame: false, transparent: true, backgroundColor: '#00000000', maximizable: false,
    webPreferences: { preload: path.join(__dirname, 'ui', 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('unresponsive', () => log('A tela do Flare não responde.'));
  win.webContents.on('render-process-gone', (_e, d) => log('A tela do Flare caiu:', d.reason));
  win.once('ready-to-show', () => { if (!process.env.AVISANTE_TEST) win.show(); });
  win.on('close', (e) => { if (quitting || store.state.trayTold) return; store.state.trayTold = true; store.saveState(); e.preventDefault(); telling = true; changed(); });
  const me = win; win.on('closed', () => { if (win !== me) return; win = null; telling = false; winBefore = null; }); // while closed, the screen uses no memory; alerts continue
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
}

// ---------------------------------------------------------------- tray
function trayText() {
  const bad = store.config.sources.filter((s) => s.enabled && statusOf(s)?.ok === false).length;
  if (store.config.paused) return T('Avisos pausados');
  if (!store.config.sources.length) return T('Nenhum aviso ainda');
  return bad ? T(bad === 1 ? '{n} aviso precisa de atenção' : '{n} avisos precisam de atenção', { n: bad }) : T('Tudo certo');
}
let trayKey = '';
function updateTray() {
  if (!tray) return;
  const key = i18n.lang + trayText() + store.config.paused + (update.info ? update.info.version : '') + update.busy + update.asked + store.config.quiet.now;
  if (key === trayKey) return;
  trayKey = key;
  tray.setToolTip(`${NAME}: ${trayText()}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: trayText(), enabled: false },
    { type: 'separator' },
    { label: T('Abrir o Flare'), click: showWindow },
    { label: T('Não perturbe'), type: 'checkbox', checked: store.config.quiet.now, click: () => actions.quietSet({ now: !store.config.quiet.now }) },
    { label: T('Conferir agora'), enabled: !store.config.paused, click: () => actions.checkNow() },
    { label: store.config.paused ? T('Retomar avisos') : T('Pausar avisos'), click: () => actions.pause({ on: !store.config.paused }) },
    { type: 'separator' },
    update.busy ? { label: update.info ? T('Atualizando para a versão {v}…', { v: update.info.version }) : T('Buscando atualizações…'), enabled: false } : update.info ? { label: T('Atualizar para a versão {v}…', { v: update.info.version }), click: () => popup(true) } : { label: T('Buscar atualizações'), click: lookForUpdate },
    { type: 'separator' },
    { label: T('Sair do Flare'), click: () => { quitting = true; app.quit(); } },
  ]));
}
// ---------------------------------------------------------------- updates (GitHub)
// Downloads quietly, checks the SHA-256 and shows its own pop-up (Windows notifications may be off).
// Without an answer, installs when the user is away from the PC. Installs silently and Flare returns by itself.
const update = { info: null, file: '', pct: null, busy: false, askAt: 0, balloon: null, pop: null, asked: false };
// From the tray: always answers, with the new version or saying it is up to date.
async function lookForUpdate() {
  let bad = '';
  try { await checkUpdate({ manual: true }); } catch (e) { bad = e.message; }
  if (update.info) return popup(true);
  banner.show({ title: bad ? TR(bad) : T('Você já tem a versão mais nova'), text: `Flare ${app.getVersion()}`, sound: 'none' });
}
// What changed in this version: ships with the app, so it works offline.
function changesOf(v) {
  // In English, CHANGELOG.md; if it isn't bundled, the Portuguese one.
  const file = ['CHANGELOG.md', 'CHANGELOG.pt-BR.md'].map((f) => path.join(__dirname, '..', f)).filter((f, i) => i || i18n.lang === 'en').find((f) => fs.existsSync(f));
  try { const t = fs.readFileSync(file, 'utf8').split(/^## /m).find((x) => x.startsWith(v + ' ')) || ''; return [...t.matchAll(/^- (.+)$/gm)].map((m) => m[1]); } catch { return []; }
}
const LATER = 24 * 3600000; // "Later" asks again the next day or when Flare opens
async function checkUpdate({ manual = false } = {}) {
  if (((!app.isPackaged || process.env.VGEN_NOTIFIER_DATA) && !updater.testUrl()) || update.busy) return; // running from source or in tests: no updates
  update.busy = true;
  try {
    const info = await updater.check('vigia', app.getVersion(), undefined, log);
    if (!info) { update.info = null; update.file = ''; } else {
      if (update.info?.version !== info.version) update.file = '';
      update.info = info; // without "Update automatically", only downloads when the user asks, with visible progress
      // Downloads in advance, silently, while the file is still missing (a network failure doesn't block the next attempt). Not on a manual check: that one shows its progress.
      if (!manual && store.config.autoUpdate !== false && store.config.skipVersion !== info.version && (!update.file || !fs.existsSync(update.file))) { update.file = ''; update.file = await updater.download(info); log('Atualização baixada e conferida:', info.version); }
    }
  } catch (e) { log('Não consegui conferir atualização:', e.message); if (manual) fail('Não consegui procurar agora. Tente de novo.'); return; } finally { update.busy = false; trayKey = ''; changed(); updateTray(); }
  if (!manual && update.info && store.config.skipVersion !== update.info.version && Date.now() >= update.askAt) { if (autoOk()) installQuiet(); else popup(); }
}
// Automatic: once per version. If it fails, ask next time, so it never becomes a loop.
const autoOk = () => store.config.autoUpdate !== false && store.state.autoTried !== update.info?.version;
const inFront = () => win && !win.isDestroyed() && (process.env.AVISANTE_TEST ? !!global.__flareFront : win.isVisible() && !win.isMinimized());
function popup(asked = false) {
  if (asked) update.asked = true;
  // With Flare open, its own window blurs and shows the new version.
  if (inFront()) { if (asked) showWindow(); return changed(); }
  if (!asked && quietNow()) { update.wait = true; return; } // tries again in the next minute
  update.wait = false;
  if (update.pop && !update.pop.isDestroyed()) return;
  const { workArea: a } = screen.getPrimaryDisplay(), changes = upChanges(), width = 460, height = Math.min(a.height - 40, 214 + (changes.length ? 44 : 0) + changes.reduce((h, c) => h + 8 + 19 * Math.ceil(c.length / 56), 0));
  const p = update.pop = new BrowserWindow({ width, height, x: Math.round(a.x + (a.width - width) / 2), y: Math.round(a.y + (a.height - height) / 2), show: false, frame: false, resizable: false, maximizable: false, minimizable: false, fullscreenable: false,
    alwaysOnTop: true, title: 'Flare', icon: ICON, backgroundColor: '#2c2c2c', webPreferences: { preload: path.join(__dirname, 'ui', 'update-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  p.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  p.webContents.on('will-navigate', (e) => e.preventDefault());
  // Appears without taking the keyboard from someone typing or playing.
  p.once('ready-to-show', () => { if (!process.env.AVISANTE_TEST) p.showInactive(); log('Pop-up da versão', update.info.version); });
  p.on('close', () => { if (!quitting && !update.busy) update.askAt = Math.max(update.askAt, Date.now() + LATER); }); // closing counts as "Later"
  p.on('closed', () => { update.pop = null; update.asked = false; changed(); });
  p.loadFile(path.join(__dirname, 'ui', 'update.html'), { query: { de: app.getVersion(), para: update.info.version, changes: JSON.stringify(changes), lang: i18n.lang } });
}
ipcMain.handle('update-choice', (e, v) => {
  if (!update.pop || e.sender !== update.pop.webContents) return;
  if (v === 'hide') return update.pop.hide();
  if (v === 'install') return installUpdate().catch(() => {});
  updateChoice(v);
  if (v !== 'install') update.pop.close();
});
function updateChoice(v) {
  if (v === 'install') return installUpdate();
  update.asked = false; update.askAt = Date.now() + LATER;
  if (v === 'skip' && update.info) { store.config.skipVersion = update.info.version; store.saveConfig(); }
  changed();
}
function balloon(title, body, onClick) {
  if (!Notification.isSupported() || process.env.AVISANTE_TEST) return;
  update.balloon = new Notification({ title, body, icon: ICON, silent: true }); // kept in a variable: otherwise the click is lost
  if (onClick) update.balloon.on('click', onClick);
  update.balloon.on('failed', (_e, m) => log('O balão não apareceu:', m));
  update.balloon.on('show', () => log('Balão:', title));
  update.balloon.show();
}
if (process.env.AVISANTE_TEST) global.__flareShow = showOnPc;
if (process.env.AVISANTE_TEST) global.__vigiaCheck = (again) => { if (again) update.askAt = 0; return checkUpdate(); };
function installQuiet() {
  if (update.info && quietNow()) return;
  if (update.wait && update.info) return popup();
  if (update.file && autoOk() && store.config.skipVersion !== update.info.version && Date.now() >= update.askAt && !(win && !win.isDestroyed() && win.isVisible()) && !Object.values(sites).some((s) => s.visible?.())) { store.state.autoTried = update.info.version; store.saveState(); installUpdate().catch(() => {}); }
}
const upChanges = () => (i18n.lang === 'en' && update.info.changesEn?.length ? update.info.changesEn : update.info.changes);
async function installUpdate(again = false) {
  if (!update.info || update.busy) return;
  update.busy = true; trayKey = ''; changed(); updateTray();
  // Downloads with visible progress: the window and the pop-up show the percentage.
  if (!update.file || !fs.existsSync(update.file)) {
    let at = 0;
    const tell = (p) => { update.pct = p; if (Date.now() - at < 150 && p < 100) return; at = Date.now(); changed(); if (update.pop && !update.pop.isDestroyed()) update.pop.webContents.send('update-pct', p); };
    tell(0);
    try { update.file = await updater.download(update.info, tell); log('Atualização baixada e conferida:', update.info.version); } catch (e) { log('Atualização falhou:', e.message); Object.assign(update, { busy: false, pct: null }); update.pop?.destroy(); trayKey = ''; changed(); updateTray(); throw new Error('Não consegui baixar agora. Tente de novo.'); }
    tell(100);
  }
  // Checks again right before opening: the file has been on disk for a while.
  if (!fs.existsSync(update.file) || crypto.createHash('sha256').update(fs.readFileSync(update.file)).digest('hex') !== update.info.sha256) {
    log('O arquivo da atualização mudou no disco. Baixando de novo.');
    Object.assign(update, { file: '', busy: false, pct: null });
    if (again) { changed(); throw Object.assign(new Error(T('Não consegui baixar agora. Tente de novo.')), { kind: 'user' }); } // the antivirus may be deleting it: don't download forever
    return installUpdate(true);
  }
  // One attempt per version each time the app opens: if the installer fails, it doesn't loop.
  // Before replacing the files: back up settings and logins, to restore them if something goes wrong.
  await backup.save({ dir, version: app.getVersion(), session: require('electron').session, safeStorage, log }).catch((e) => log('Cópia de segurança falhou:', e.message));
  const broke = (e) => { log('Atualização falhou:', e.message); Object.assign(update, { file: '', busy: false, pct: null }); update.pop?.destroy(); trayKey = ''; changed(); updateTray(); };
  let child; try { child = require('child_process').spawn(update.file, updater.SILENT, { detached: true, stdio: 'ignore' }); } catch (e) { return broke(e); }
  child.on('error', broke);
  child.on('spawn', () => { log('Instalando a versão', update.info.version); child.unref(); quitting = true; app.quit(); });
}

// Language: the one chosen in Settings or, on automatic, the Windows one (pt* = Portuguese; anything else, English). In tests, Portuguese.
const sysLang = () => (process.env.AVISANTE_TEST ? 'pt' : i18n.pick([...(app.getPreferredSystemLanguages?.() || []), app.getLocale()]));
const bannerLang = (wc) => { if (/\/ui\/banner\.html/.test(wc.getURL())) wc.executeJavaScript(`i18n.set(${JSON.stringify(i18n.lang)})`).catch(() => {}); };
let langTaken = false, account = null;
function applyLang() {
  // Language chosen in the installer: used once, on the first start after installing.
  const argLang = !langTaken && (process.argv.find((a) => /^--lang=(pt|en)$/.test(a)) || '').slice(7); langTaken = true;
  if (argLang && store.config.lang !== argLang) { store.config.lang = argLang; store.saveConfig(); }
  i18n.set(store.config.lang || sysLang()); trayKey = ''; // the tray and the on-screen alert switch along
  require('electron').webContents.getAllWebContents().forEach(bannerLang);
  account?.conta.push(); // the account texts switch right away
}
app.on('web-contents-created', (_e, wc) => wc.on('did-finish-load', () => bannerLang(wc)));

function applyAutoStart() {
  // A test folder never changes the Windows startup.
  if (app.isPackaged && !process.env.VGEN_NOTIFIER_DATA) app.setLoginItemSettings({ openAtLogin: store.config.autoStart, path: process.execPath, args: ['--hidden'] });
}

app.on('second-instance', (_e, argv) => { if (argv.includes('--sair')) { quitting = true; return app.quit(); } showWindow(); }); // the installer closes Flare with --sair
app.on('window-all-closed', () => {}); // stays in the tray
app.on('before-quit', () => { quitting = true; live?.stop(); logins.keyGuard(dir, log); Object.values(sites).forEach((s) => s.quit()); });

app.whenReady().then(async () => {
  if (justUpdated) backup.restoreFiles({ dir, log }); // did the update damage the settings? restore the backup made before it
  nativeTheme.themeSource = 'dark'; // dark appearance only
  Menu.setApplicationMenu(null);
  store = createStore(dir, {
    encrypt: (s) => safeStorage.encryptString(s).toString('base64'),
    decrypt: (s) => safeStorage.decryptString(Buffer.from(s, 'base64')),
  });
  store.onFail = (e) => log('O histórico não pôde ser gravado agora, tentando de novo:', e.code || e.message);
  applyLang();
  if (justUpdated) await backup.restoreLogins({ dir, session: require('electron').session, safeStorage, log }).catch((e) => log('Volta dos logins falhou:', e.message));
  // Logins of older versions become encrypted here, once, with a safety copy first. Installed app only: that is where encryption is on.
  if (app.isPackaged) await logins.seal({ dir, version: app.getVersion(), session: require('electron').session, safeStorage, force: justUpdated || oldRan, log }).catch((e) => log('A troca dos logins não terminou:', e.message));
  if (app.isPackaged) { if (oldRan) await logins.restore({ dir, session: require('electron').session, safeStorage, log }).catch((e) => log('Volta dos logins falhou:', e.message)); setTimeout(keepLogins, 30000); }
  setTimeout(() => logins.keyGuard(dir, log), 30000); // a new installation creates its key only now
  held.push(...gone.unpack(store.state.held)); if (held.length) wait(); // what was waiting when Flare closed
  vgen = createVgen({ store, icon: ICON, log, onChange: () => { if (vgen.loggedIn === false) desk?.forget(); siteLogin('vgen'); }, onClosed: () => siteClosed('vgen'), onChats: () => desk?.checkWaits(), onMessage: (item) => store.config.sources.filter((s) => s.network === 'vgen').forEach((s) => engine.emit(s, item)) });
  sites.vgen = vgen; loginWas.vgen = vgen.loggedIn;
  for (const n of Object.values(networks)) {
    if (!n.site) continue;
    sites[n.id] = createSite({ id: n.id, name: n.name.split(' ')[0], site: n.site, icon: ICON, log, onHint: () => recheck(n.id), ghost: !!process.env.AVISANTE_TEST, onPin: (done) => pinNotice(n.id, done),
      onChange: () => siteLogin(n.id), onClosed: () => siteClosed(n.id) });
    sites[n.id].status();
  }
  banner = createBanner({ icon: ICON, log, onOpen: openAlert, onLater: snooze, sound: soundFor, cfg: () => store.config.screen, hidden: !!process.env.AVISANTE_TEST, gaming: gameOnTop });
  live = createLive({ dir, cfg: () => store.config.live, save: () => store.saveConfig(), pagePath: path.join(__dirname, 'ui', 'live.html'), log, onViewers: () => changed(),
    onMoved: (from) => { showOnPc({ title: T('O link do aviso na live mudou'), text: T('A porta {a} estava ocupada. Cole o link novo no OBS.', { a: from }), network: '', color: '#f7941d' }); changed(); } }); // the screen says when OBS has it open
  artPreview().then(changed);
  if (store.config.live.on) live.start().then(changed).catch((e) => log('Aviso na live não abriu:', e.message));
  engine = createEngine({ store, fetch, onChange: changed, log, vgen, sites, onShow: showOnPc, onLive: (x, event) => live.send(x, event), busy: inGame, render: (url) => require('./page-window').render(url, log) });
  desk = createDesk({ store, engine, vgen, fetch, changed, log }); Object.assign(actions, desk.actions); desk.start();
  applyAutoStart();
  for (const k of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(k, changed);
  tray = new Tray(nativeImage.createFromPath(ICON.replace(/png$/, 'ico')));
  tray.on('click', showWindow);
  updateTray();
  account = require('./conta/conta-flare').ligar({ app, store, engine, sites, win: () => win, lang: () => i18n.lang, changed, applyPhotos, log, test: TESTE, show: !process.env.AVISANTE_TEST });
  if (!startHidden) showWindow();
  account?.start();
  engine.schedule();
  setTimeout(() => applyPhotos(), 20000); // picture that wasn't sent before (offline, for example)
 
  if (!process.env.AVISANTE_TEST) gather(true, startHidden && !justUpdated); // opened with Windows: the PC was off
  setTimeout(() => { engine.queue.drainAll(); engine.tick({ force: true }).finally(() => gather(false)); }, startHidden ? 15000 : 1500); // at boot, wait for the network
  powerMonitor.on('resume', () => { gather(true, true); setTimeout(() => { engine.queue.drainAll(); engine.tick().finally(() => gather(false)); }, 10000); });
  if (app.isPackaged) setTimeout(checkUpdate, updater.testUrl() ? 4000 : 60000);
  setInterval(checkUpdate, 3600000);
  setInterval(installQuiet, 60000);
  wakeLater();
  // Just updated: tell what changed, in the alert and the next time the window opens.
  if (justUpdated) updater.news('vigia', app.getVersion(), i18n.lang).catch(() => []).then((changes) => {
    if (changes.length) { store.state.news = { version: app.getVersion(), changes }; store.saveState(); changed(); }
    if (anyStyle()) showOnPc({ title: T('Flare {v} instalado', { v: app.getVersion() }), text: changes[0] || '', sound: 'none' }); else balloon(`Flare ${app.getVersion()}`, T('Atualizado.'), showWindow);
  });
  log('Flare iniciado', app.getVersion(), store.migrated ? '(dados do VGen Notifier importados)' : '');
});
