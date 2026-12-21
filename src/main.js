// Flare: avisos de várias redes, cada um no seu canal do Discord. Fica na bandeja do Windows.
const { app, BrowserWindow, dialog, Notification, Tray, Menu, nativeImage, nativeTheme, shell, ipcMain, safeStorage, powerMonitor, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const { createStore, newId } = require('./core/store');
const { createEngine } = require('./core/engine');
const { inspect, WEBHOOK_RE, buildPayload, parseMention, checkName, setAvatar } = require('./core/discord');
const crypto = require('crypto');
const networks = require('./sources');
const { createVgen } = require('./vgen-window');
const { createSite } = require('./site-window');
const updater = require('./core/updater');
const { createBanner } = require('./banner');

// Mesma pasta do VGen Notifier 1.x: o login e o histórico continuam valendo depois de atualizar.
app.setPath('userData', process.env.VGEN_NOTIFIER_DATA || path.join(app.getPath('appData'), 'VGen Notifier'));
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
// O Windows põe no aviso o nome do atalho que tem este id. Rodando do código ou em teste o id é outro: senão nasce um atalho "Electron" com o id do app, e o aviso sai com esse nome.
app.setAppUserModelId(app.isPackaged && !process.env.VGEN_NOTIFIER_DATA ? 'com.vgen.notifier' : 'com.vgen.notifier.dev');
// Sem placa de vídeo: as páginas escondidas recarregam o dia inteiro e cada recarga deixava memória presa no processo de vídeo (chegou a 12 GB).
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('in-process-gpu'); // sem placa de vídeo, o processo dela só ocuparia memória

const dir = app.getPath('userData');
const { POS, isScale, STAYS } = require('./core/place');
const { colorOf, defaultColor, isColor } = require('./core/colors');
const ICON = path.join(__dirname, '..', 'build', 'icon.png');
const INTERVALS = [1, 2, 5, 10, 15, 30];
const justUpdated = process.argv.includes('--updated'); // o instalador abriu depois de atualizar
const startHidden = justUpdated || process.argv.includes('--hidden');
const sites = {}; // redes lidas pela página aberta com o login da pessoa
let store, engine, vgen, banner, win = null, tray = null, quitting = false;

const logFile = path.join(dir, 'avisante.log');
function log(...a) {
  const line = `[${new Date().toLocaleString('pt-BR')}] ${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}\n`;
  try {
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > 1024 * 1024) fs.renameSync(logFile, logFile + '.old');
    fs.appendFileSync(logFile, line);
  } catch {}
}
process.on('uncaughtException', (e) => log('Erro:', e.stack || String(e)));
process.on('unhandledRejection', (e) => log('Erro:', (e && e.stack) || String(e)));

// ---------------------------------------------------------------- o que a tela enxerga (nunca chaves nem webhooks)
const netInfo = Object.values(networks).map((n) => ({
  id: n.id, name: n.name, icon: n.icon, placeholder: n.placeholder, requiresAccount: n.requiresAccount, optionalAccount: n.optionalAccount, ownOnly: !!n.ownOnly,
  events: n.events.map(({ key, label, def, needs, own }) => ({ key, label, def: !!def, needs, own: !!own })),
  login: !!n.site || n.id === 'vgen', fields: n.account ? n.account.fields : null,
}));
// O link do webhook dá acesso ao canal: a tela mostra que ele está salvo, sem a parte secreta.
const maskHook = (u) => `https://discord.com/api/webhooks/${(/\/webhooks\/(\d+)\//.exec(u || '') || [])[1] || ''}/••••••••`.replace('webhooks//', 'webhooks/');
function snapshot() {
  const { config, state, secrets } = store;
  const accounts = Object.fromEntries(Object.entries(secrets).filter(([k]) => networks[k]?.account).map(([k, v]) => [k, { label: v.label }]));
  for (const [k, s] of Object.entries(sites)) if (s.loggedIn) accounts[k] = { label: s.user || 'Minha conta' };
  const nets = netInfo.map((n) => ({ ...n, color: colorOf(config, n.id), ownColor: colorOf(config, n.id) !== defaultColor(n.id) }));
  return {
    version: app.getVersion(), update: update.file ? { version: update.info.version, busy: update.busy, skipped: config.skipVersion === update.info.version } : null, networks: nets, accounts,
    channels: config.channels.map(({ id, name, error, discord, webhookUrl }) => ({ id, name, error, hook: maskHook(webhookUrl), discord: { name: discord?.name || '', photo: preview(discord?.photo) } })),
    marks: config.marks,
    look: { name: config.discord.name, photo: preview(config.discord.photo) },
    sources: config.sources.map((s) => {
      const mine = s.network === 'twitch' && !!sites.twitch?.user && (s.target.handle || s.target.id) === sites.twitch.user;
      const sick = sites[s.network]?.health?.ok === false ? { ok: false, kind: 'api', error: `A página ${s.network === 'twitch' ? 'da' : 'do'} ${networks[s.network].name.split(' ')[0]} parou de responder. O Flare está tentando de novo sozinho.` } : null;
      const on = Object.values(s.events).filter((e) => e.on), pc = engine.pcOn(s);
      const lostWay = !pc && on.some((e) => !e.channelId) ? { ok: false, kind: 'where', error: 'Escolha onde avisar.' } : null;
      return { ...s, pc, target: { ...s.target, own: mine }, status: lostWay || engine.status[s.id] || sick || null };
    }),
    activity: state.activity.slice(0, 100),
    settings: { intervalMinutes: config.intervalMinutes, vgenMinutes: config.vgenMinutes, autoStart: app.isPackaged && config.autoStart, canAutoStart: app.isPackaged, intervals: INTERVALS, autoUpdate: config.autoUpdate !== false, loginAlert: config.loginAlert, screen: config.screen, displays: screen.getAllDisplays().map((d) => ({ id: String(d.id), main: d.id === screen.getPrimaryDisplay().id, ...d.bounds })) },
    paused: config.paused, checking: engine.checking, lastCheck: engine.lastCheck,
  };
}
let pushTimer = null;
function changed() {
  if (pushTimer) return;
  pushTimer = setTimeout(() => {
    pushTimer = null;
    if (win && !win.isDestroyed()) win.webContents.send('state', snapshot());
    updateTray();
  }, 40);
}

// ---------------------------------------------------------------- ações da tela
const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const fail = (m) => { throw Object.assign(new Error(m), { kind: 'input' }); };
const findSource = (id) => store.config.sources.find((s) => s.id === id) || fail('Este aviso não existe mais.');
let resolved = null; // último perfil encontrado pela busca

const anyStyle = () => { const c = store.config.screen; return !!(c.on || c.flash || c.windows); };
const cleanMention = (m) => parseMention(m).join(',');
function cleanEvents(net, events) {
  const out = {};
  for (const e of net.events) {
    const x = (events && events[e.key]) || {};
    const channelId = store.channel(x.channelId) ? x.channelId : '';
    out[e.key] = { on: !!x.on, channelId, mention: cleanMention(x.mention) };
  }
  return out;
}
// ---------------------------------------------------------------- nome e foto no Discord
// A foto fica guardada na pasta de dados com o resumo dela no nome; o canal lembra qual foto já mandou (photoSet).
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
    if (r.ok) ch.photoSet = want || undefined; else { errors.push(`${ch.name}: ${r.error}`); log('Foto não aplicada em', ch.name, '-', r.error); }
  }
  store.saveConfig(); changed();
  return errors;
}
function keepPhoto(src) {
  // A tela já manda o recorte escolhido; aqui só garante quadrado de 256 px.
  let img = src.startsWith('data:') ? nativeImage.createFromDataURL(src) : nativeImage.createFromPath(src);
  if (img.isEmpty()) fail('Essa imagem não abriu. Use PNG, JPG ou WEBP.');
  const { width: w, height: h } = img.getSize(), side = Math.min(w, h);
  img = img.crop({ x: Math.floor((w - side) / 2), y: Math.floor((h - side) / 2), width: side, height: side }).resize({ width: 256, height: 256, quality: 'best' });
  const png = img.toPNG(), file = `foto-${crypto.createHash('sha1').update(png).digest('hex').slice(0, 12)}.png`;
  fs.writeFileSync(path.join(dir, file), png);
  return file;
}
function dropPhoto(file) {
  // Apaga a foto que ninguém usa mais.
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
    if (!net.ownOnly && !str(input)) fail('Preencha o perfil.');
    const target = await net.resolve(str(input), engine.ctx);
    if (network === 'twitch') target.own = !!sites.twitch?.user && target.handle === sites.twitch.user;
    const dup = store.config.sources.find((s) => s.network === network && s.target.id === target.id);
    resolved = { network, target };
    return { target, existing: dup ? dup.id : null };
  },
  async sourceSave({ id, network, events, pc }) {
    let s;
    if (id) { s = findSource(id); s.events = cleanEvents(networks[s.network], events); if (typeof pc === 'boolean') s.pc = pc; }
    else {
      if (!resolved || resolved.network !== network) fail('Busque o perfil de novo.');
      s = { id: newId(), network, enabled: true, pc: !!pc, target: resolved.target, events: cleanEvents(networks[network], events) };
      store.config.sources.unshift(s);
      resolved = null;
    }
    if (pc && !anyStyle()) store.config.screen.on = true;
    store.saveConfig(); changed();
    if (s.enabled && !store.config.paused) engine.checkSource(s); // marca o que já existe
    return { id: s.id };
  },
  sourceToggle({ id, on }) {
    const s = findSource(id);
    s.enabled = !!on;
    if (!on) { sites[s.network]?.close(); engine.loginOk(s.network, id); }
    if (on) engine.srcState(id).ready = {}; // não despeja o que aconteceu enquanto estava desligado
    store.saveConfig(); store.saveState(); changed();
    if (on && !store.config.paused) engine.checkSource(s);
  },
  sourceRemove({ id }) {
    const s = findSource(id);
    store.config.sources.splice(store.config.sources.indexOf(s), 1);
    delete store.state.sources[id]; delete engine.status[id]; engine.loginOk(s.network, id);
    sites[s.network]?.close(); // sem aviso, a página não fica gastando memória
    store.saveConfig(); store.saveState(); changed();
  },
  // Testa o aviso como está na tela, mesmo antes de salvar: um exemplo por canal, e um só no PC.
  async draftTest({ id, network, events, pc }) {
    const base = id ? findSource(id) : resolved && resolved.network === network ? resolved : fail('Busque o perfil de novo.');
    const net = id ? base.network : network, s = { network: net, target: base.target, enabled: true, pc: !!pc, events: cleanEvents(networks[net], events) };
    const on = Object.keys(s.events).filter((k) => s.events[k].on), done = new Set(), jobs = [];
    for (const k of on) {
      const ch = s.events[k].channelId;
      if ((!ch && !s.pc) || done.has(ch)) continue;
      done.add(ch); jobs.push(engine.sendTest(s, k)); s.pc = false;
    }
    if (!jobs.length) fail('Escolha onde avisar.');
    await Promise.all(jobs);
    const bad = store.state.activity.slice(0, jobs.length).find((a) => a.status !== 'entregue');
    return { status: bad ? bad.status : 'entregue', error: bad?.error, discord: [...done].some(Boolean) };
  },
  async channelSave({ id, name, url }) {
    name = str(name, 60); url = str(url);
    const ch = id ? store.channel(id) || fail('Este canal não existe mais.') : null;
    if (ch && url === maskHook(ch.webhookUrl)) url = ''; // não mexeu no link
    if (url.includes('•')) fail('Para trocar o link, apague tudo e cole o novo.');
    if (!ch || url) {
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
    applyPhotos([out]); // canal novo já recebe a foto escolhida
    return { id: out.id };
  },
  channelRemove({ id }) {
    store.config.channels = store.config.channels.filter((c) => c.id !== id);
    for (const s of store.config.sources) for (const e of Object.values(s.events)) if (e.channelId === id) { e.channelId = ''; }
    if (store.config.loginAlert.channelId === id) store.config.loginAlert.channelId = ''; // volta a usar o canal dos avisos
    store.saveConfig(); engine.queue.drain(id); changed();
  },
  async channelTest({ id }) {
    const c = store.channel(id) || fail('Este canal não existe mais.');
    await engine.queue.push({ id: newId(), at: Date.now(), channelId: id, network: null, title: 'Teste do canal', label: 'Teste', test: true,
      payload: buildPayload({ name: 'Flare', color: 0xf7941d }, { title: 'Este canal está pronto', text: `Os avisos que você mandar para “${c.name}” chegam aqui.`, label: 'Teste', when: Date.now() }, '') });
    return lastResult();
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
      const r = await dialog.showOpenDialog(win, { title: 'Foto que aparece no Discord', properties: ['openFile'], filters: [{ name: 'Imagens', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] });
      if (r.canceled || !r.filePaths[0]) return { canceled: true };
      file = r.filePaths[0];
    }
    // Só abre a imagem: quem escolhe o recorte é a pessoa, na tela.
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
    if (['monitor', 'pos', 'scale', 'stay'].some((k) => k in (p.screen || {}))) c.screen.on = true; // mexeu no lugar ou no tamanho: quer o aviso na tela
    for (const k of ['on', 'flash', 'windows', 'game']) if (typeof p.screen?.[k] === 'boolean') c.screen[k] = p.screen[k];
    if (!had && anyStyle() && !c.sources.some((s) => s.pc)) for (const s of c.sources) s.pc = true; // ligou os avisos no PC: valem para todos
    // Lugar, tamanho e duração: mudou, um exemplo aparece na hora.
    const v = p.screen || {}, was = JSON.stringify(c.screen);
    if (v.monitor === '' || v.monitor === 'cursor' || screen.getAllDisplays().some((d) => String(d.id) === v.monitor)) c.screen.monitor = v.monitor;
    if (POS.includes(v.pos)) c.screen.pos = v.pos;
    if (isScale(v.scale)) c.screen.scale = v.scale;
    if (STAYS.includes(v.stay)) c.screen.stay = v.stay;
    if (['monitor', 'pos', 'scale', 'stay'].some((k) => k in v) && JSON.stringify(c.screen) !== was) { banner.moved(); if (c.screen.on) banner.show(EXAMPLE()); if (c.screen.flash && 'monitor' in v) banner.flash(EXAMPLE().color); }
    store.saveConfig(); engine.schedule(); changed();
  },
  screenTest() { showOnPc(EXAMPLE(), true); },
  async updateCheck() { await checkUpdate({ manual: true }); return { found: !!update.file }; },
  updateInstall() { return installUpdate(); },
  // Pessoas e cargos guardados pelo nome: o ID só é pedido uma vez.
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
    if (p.on && !store.config.paused) engine.tick({ force: true }); // conta que já estava fora avisa agora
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
};
// ---------------------------------------------------------------- avisos no próprio PC
const toasts = new Set(); // guardadas: soltas, o clique se perde
const openAlert = (url) => (/^https?:\/\//.test(url || '') ? shell.openExternal(url) : showWindow());
// Modo de jogo: com algo em tela cheia, nada aparece no PC. O que chegou espera e desce quando a tela cheia acaba. O Discord recebe na hora.
const { fullscreen } = require('./fullscreen');
const inGame = () => store.config.screen.game !== false && (process.env.AVISANTE_TEST ? !!global.__flareGame : fullscreen(log, screen.dipToScreenRect(null, banner.display().bounds)));
const held = []; let heldTimer = null;
function release() {
  if (inGame()) return;
  clearInterval(heldTimer); heldTimer = null;
  const list = held.splice(0);
  if (list.length <= 3) list.forEach((x) => showNow(x));
  else showNow({ title: `${list.length} avisos novos`, text: [...new Set(list.map((x) => x.title))].slice(-3).reverse().join(' · ') });
}
function showOnPc(x, test) {
  const c = store.config.screen;
  if (test) return anyStyle() ? showNow(x) : banner.show(x); // teste aparece na hora, mesmo antes de salvar
  if (!c.on && !c.flash && !c.windows) return;
  if (!held.length && !inGame()) return showNow(x);
  held.push(x); if (held.length > 200) held.shift();
  heldTimer ??= setInterval(release, process.env.AVISANTE_TEST ? 200 : 3000);
}
function showNow(x) {
  const c = store.config.screen;
  if (c.on) banner.show(x);
  if (c.flash) banner.flash(x.color);
  if (c.windows && Notification.isSupported() && !process.env.AVISANTE_TEST) {
    const n = new Notification({ title: x.title, body: x.text || x.label || '', icon: ICON });
    toasts.add(n); if (toasts.size > 30) toasts.delete(toasts.values().next().value);
    n.on('click', () => { toasts.delete(n); openAlert(x.url); });
    n.on('failed', (_e, m) => log('A notificação do Windows não apareceu:', m));
    n.show();
  }
}
const EXAMPLE = () => ({ example: true, title: 'Ana mandou uma mensagem', text: 'Oi! Vi seu trabalho e adorei. Ainda tem vaga?', network: 'x', color: colorOf(store.config, 'x') });
const lastResult = () => { const a = store.state.activity[0]; return { status: a.status, error: a.error, channelName: a.channelName }; };
const recheck = (network) => Promise.all(store.config.sources.filter((s) => s.network === network && s.enabled).map((s) => engine.checkSource(s)));
const authStuck = (network) => store.config.sources.some((s) => s.network === network && engine.status[s.id]?.kind === 'auth' && engine.status[s.id].ok === false);
// Entrou pela janela do site: tira o erro velho na hora e confere de novo, sem esperar a próxima rodada.
// O chat pediu o código: avisa que as DMs estão paradas, e depois que voltaram.
let pinBalloon = null;
function pinNotice(id, done) {
  if (!Notification.isSupported() || process.env.AVISANTE_TEST) return;
  pinBalloon = new Notification(done ? { title: 'Chat do X liberado', body: 'Os avisos de DM voltaram.', icon: ICON, silent: true } : { title: 'Avisos de DM parados', body: 'Digite o código do chat do X para eles voltarem.', icon: ICON, silent: true });
  if (!done) pinBalloon.on('click', () => sites[id].askPin('https://x.com/messages'));
  pinBalloon.show();
}
const loginWas = {};
function siteLogin(id) {
  const now = sites[id].loggedIn, before = loginWas[id];
  loginWas[id] = now;
  const entered = now && before === false && sites[id].visible?.();
  if (now && (before === false || authStuck(id))) {
    for (const s of store.config.sources) if (s.network === id && engine.status[s.id]?.kind === 'auth') delete engine.status[s.id];
    // Entrou: a janela do site fecha sozinha, o Flare volta para a frente e já confere, sem ninguém precisar fechar nada.
    if (entered) { setTimeout(() => { sites[id].finish(); if (!process.env.AVISANTE_TEST) showWindow(); recheck(id); }, process.env.AVISANTE_TEST ? 300 : 2500); return changed(); }
    recheck(id);
  }
  changed();
}
const siteClosed = (id) => { if (sites[id].loggedIn) recheck(id); }; // com a janela aberta não dá para ler: fechou, confere já
function afterConnect(network) {
  for (const s of store.config.sources) if (s.network === network) delete engine.status[s.id]; // some o erro antigo já
  store.saveSecrets(); changed(); recheck(network);
}

ipcMain.handle('call', async (e, name, args) => {
  if (!win || e.sender !== win.webContents || !Object.hasOwn(actions, name)) return { ok: false, error: 'Ação desconhecida.' };
  try { return { ok: true, data: await actions[name](args || {}) }; } catch (err) {
    if (!err.kind) log('Erro em', name, err.stack || String(err));
    return { ok: false, error: err.kind ? err.message : 'Algo deu errado. Tente de novo.', kind: err.kind };
  }
});

// ---------------------------------------------------------------- janela
function showWindow() {
  if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); return; }
  win = new BrowserWindow({
    width: 940, height: 680, minWidth: 560, minHeight: 480, show: false, title: 'Flare', icon: ICON,
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#ffffff', height: 51 }, backgroundColor: '#1e1e1e',
    webPreferences: { preload: path.join(__dirname, 'ui', 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.once('ready-to-show', () => { if (!process.env.AVISANTE_TEST) win.show(); });
  win.on('closed', () => { win = null; }); // fechada, a tela não gasta memória; os avisos continuam
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
}

// ---------------------------------------------------------------- bandeja
function trayText() {
  const bad = store.config.sources.filter((s) => s.enabled && engine.status[s.id]?.ok === false).length;
  if (store.config.paused) return 'Avisos pausados';
  if (!store.config.sources.length) return 'Nenhum aviso ainda';
  return bad ? `${bad} ${bad === 1 ? 'aviso precisa' : 'avisos precisam'} de atenção` : 'Tudo certo';
}
let trayKey = '';
function updateTray() {
  if (!tray) return;
  const key = trayText() + store.config.paused + (update.info ? update.info.version + update.busy : '');
  if (key === trayKey) return;
  trayKey = key;
  tray.setToolTip(`Flare: ${trayText()}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: trayText(), enabled: false },
    { type: 'separator' },
    { label: 'Abrir o Flare', click: showWindow },
    { label: 'Conferir agora', enabled: !store.config.paused, click: () => actions.checkNow() },
    { label: store.config.paused ? 'Retomar avisos' : 'Pausar avisos', click: () => actions.pause({ on: !store.config.paused }) },
    ...(update.info ? [{ type: 'separator' }, { label: update.busy ? `Atualizando para a versão ${update.info.version}…` : `Atualizar para a versão ${update.info.version}`, enabled: !update.busy, click: installUpdate }] : []),
    { type: 'separator' },
    { label: 'Sair', click: () => { quitting = true; app.quit(); } },
  ]));
}
// ---------------------------------------------------------------- atualização (GitHub)
// Baixa quieto, confere o SHA-256 e mostra um pop-up próprio (as notificações do Windows podem estar desligadas).
// Sem resposta, instala quando a pessoa estiver longe do PC. Instala calado e o Flare volta sozinho.
const update = { info: null, file: '', busy: false, askAt: 0, balloon: null, pop: null };
const LATER = 24 * 3600000; // "Depois" pergunta de novo no dia seguinte ou ao abrir o Flare
async function checkUpdate({ manual = false } = {}) {
  if (((!app.isPackaged || process.env.VGEN_NOTIFIER_DATA) && !updater.testUrl()) || update.busy) return; // rodando do código ou em teste: não atualiza
  update.busy = true;
  try {
    const info = await updater.check('vigia', app.getVersion());
    if (!info) { update.info = null; update.file = ''; } else if (update.info?.version !== info.version || !update.file || !fs.existsSync(update.file)) {
      update.file = await updater.download(info);
      update.info = info;
      log('Atualização baixada e conferida:', info.version);
    }
  } catch (e) { log('Não consegui conferir atualização:', e.message); if (manual) fail('Não consegui procurar agora. Tente de novo.'); return; } finally { update.busy = false; trayKey = ''; changed(); updateTray(); }
  if (!manual && update.file && store.config.skipVersion !== update.info.version && Date.now() >= update.askAt) { if (autoOk()) installQuiet(); else popup(); }
}
// Sozinho: uma vez por versão. Se não der certo, da próxima vez pergunta, para nunca virar um vai e volta.
const autoOk = () => store.config.autoUpdate !== false && store.state.autoTried !== update.info?.version;
function popup() {
  if (inGame()) { update.wait = true; return; } // volta a tentar no próximo minuto
  update.wait = false;
  if (update.pop && !update.pop.isDestroyed()) return;
  const { workArea: a } = screen.getPrimaryDisplay(), width = 380, height = 128;
  const p = update.pop = new BrowserWindow({ width, height, x: a.x + a.width - width - 16, y: a.y + a.height - height - 16, show: false, frame: false, resizable: false, maximizable: false, minimizable: false, fullscreenable: false,
    alwaysOnTop: true, title: 'Flare', icon: ICON, backgroundColor: '#2c2c2c', webPreferences: { preload: path.join(__dirname, 'ui', 'update-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  p.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  p.webContents.on('will-navigate', (e) => e.preventDefault());
  // Aparece sem roubar o teclado de quem está digitando ou jogando.
  p.once('ready-to-show', () => { if (!process.env.AVISANTE_TEST) p.showInactive(); log('Pop-up da versão', update.info.version); });
  p.on('close', () => { if (!quitting && !update.busy) update.askAt = Math.max(update.askAt, Date.now() + LATER); }); // fechar vale como "Depois"
  p.on('closed', () => { update.pop = null; });
  p.loadFile(path.join(__dirname, 'ui', 'update.html'), { query: { de: app.getVersion(), para: update.info.version } });
}
ipcMain.handle('update-choice', (e, v) => {
  if (!update.pop || e.sender !== update.pop.webContents) return;
  if (v === 'install') return installUpdate();
  if (v === 'skip') { store.config.skipVersion = update.info.version; store.saveConfig(); changed(); }
  update.pop.close();
});
function balloon(title, body, onClick) {
  if (!Notification.isSupported() || process.env.AVISANTE_TEST) return;
  update.balloon = new Notification({ title, body, icon: ICON, silent: true }); // guardado: solto, o clique se perde
  if (onClick) update.balloon.on('click', onClick);
  update.balloon.on('failed', (_e, m) => log('O balão não apareceu:', m));
  update.balloon.on('show', () => log('Balão:', title));
  update.balloon.show();
}
if (process.env.AVISANTE_TEST) global.__flareShow = showOnPc;
if (process.env.AVISANTE_TEST) global.__vigiaCheck = (again) => { if (again) update.askAt = 0; return checkUpdate(); };
function installQuiet() {
  if (update.file && inGame()) return;
  if (update.wait && update.file) return popup();
  if (update.file && autoOk() && store.config.skipVersion !== update.info.version && Date.now() >= update.askAt && !(win && !win.isDestroyed() && win.isVisible()) && !Object.values(sites).some((s) => s.visible?.())) { store.state.autoTried = update.info.version; store.saveState(); installUpdate(); }
}
async function installUpdate() {
  if (!update.file || update.busy) return;
  update.busy = true; trayKey = ''; changed(); updateTray();
  // Confere de novo na hora de abrir: o arquivo ficou um tempo no disco.
  if (!fs.existsSync(update.file) || crypto.createHash('sha256').update(fs.readFileSync(update.file)).digest('hex') !== update.info.sha256) {
    log('O arquivo da atualização mudou no disco. Baixando de novo.');
    Object.assign(update, { file: '', busy: false, askAt: 0 }); update.pop?.destroy(); return checkUpdate();
  }
  // Uma tentativa por versão a cada abertura do app: se o instalador falhar, não vira loop.
  const broke = (e) => { log('Atualização falhou:', e.message); Object.assign(update, { file: '', busy: false }); update.pop?.destroy(); trayKey = ''; changed(); updateTray(); };
  let child; try { child = require('child_process').spawn(update.file, updater.SILENT, { detached: true, stdio: 'ignore' }); } catch (e) { return broke(e); }
  child.on('error', broke);
  child.on('spawn', () => { log('Instalando a versão', update.info.version); child.unref(); quitting = true; app.quit(); });
}

function applyAutoStart() {
  // Pasta de teste nunca mexe na inicialização do Windows.
  if (app.isPackaged && !process.env.VGEN_NOTIFIER_DATA) app.setLoginItemSettings({ openAtLogin: store.config.autoStart, path: process.execPath, args: ['--hidden'] });
}

app.on('second-instance', showWindow);
app.on('window-all-closed', () => {}); // continua na bandeja
app.on('before-quit', () => { quitting = true; Object.values(sites).forEach((s) => s.quit()); });

app.whenReady().then(() => {
  nativeTheme.themeSource = 'dark'; // só existe a aparência escura
  Menu.setApplicationMenu(null);
  store = createStore(dir, {
    encrypt: (s) => safeStorage.encryptString(s).toString('base64'),
    decrypt: (s) => safeStorage.decryptString(Buffer.from(s, 'base64')),
  });
  vgen = createVgen({ store, icon: ICON, log, onChange: () => siteLogin('vgen'), onClosed: () => siteClosed('vgen'), onMessage: (item) => store.config.sources.filter((s) => s.network === 'vgen').forEach((s) => engine.emit(s, item)) });
  sites.vgen = vgen; loginWas.vgen = vgen.loggedIn;
  for (const n of Object.values(networks)) {
    if (!n.site) continue;
    sites[n.id] = createSite({ id: n.id, name: n.name.split(' ')[0], site: n.site, icon: ICON, log, onHint: () => recheck(n.id), ghost: !!process.env.AVISANTE_TEST, onPin: (done) => pinNotice(n.id, done),
      onChange: () => siteLogin(n.id), onClosed: () => siteClosed(n.id) });
    sites[n.id].status();
  }
  banner = createBanner({ icon: ICON, log, onOpen: openAlert, cfg: () => store.config.screen, hidden: !!process.env.AVISANTE_TEST });
  engine = createEngine({ store, fetch, onChange: changed, log, vgen, sites, onShow: showOnPc, busy: inGame });
  applyAutoStart();
  for (const k of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(k, changed);
  tray = new Tray(nativeImage.createFromPath(ICON.replace(/png$/, 'ico')));
  tray.on('click', showWindow);
  updateTray();
  if (!startHidden) showWindow();
  engine.schedule();
  setTimeout(() => applyPhotos(), 20000); // foto que não chegou antes (sem internet, por exemplo)
 
  setTimeout(() => { engine.queue.drainAll(); engine.tick({ force: true }); }, startHidden ? 15000 : 1500); // no boot, espera a internet subir
  powerMonitor.on('resume', () => setTimeout(() => { engine.queue.drainAll(); engine.tick(); }, 10000));
  if (app.isPackaged) setTimeout(checkUpdate, updater.testUrl() ? 4000 : 60000);
  setInterval(checkUpdate, 3600000);
  setInterval(installQuiet, 60000);
  if (justUpdated) balloon(`Flare ${app.getVersion()}`, 'Atualizado.', showWindow);
  log('Flare iniciado', app.getVersion(), store.migrated ? '(dados do VGen Notifier importados)' : '');
});
