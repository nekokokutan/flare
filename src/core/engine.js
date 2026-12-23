// Checks each source, finds what is new and sends it to the right channel.
const { hideCodes } = require('./privacy');
const { colorOf, toNumber } = require('./colors');
const { createQueue, buildPayload } = require('./discord');
const { newId } = require('./store');
const networks = require('../sources');
const i18n = require('../ui/i18n');
const { T, TR } = i18n;
const { passes, people } = require('./filter');
const { group } = require('./group');
const { liveOf } = require('./live');

const SEEN_MAX = 600;
const BURST_MAX = 10; // after a long time off, don't flood the channel
const DAY = 86400000;
// Summary of a grouped alert ("Ana, Bia e mais 10"): only the joining words are translated, never the names.
// Posts list titles instead of names, so only "e mais N" is touched there.
function joined(s, event) {
  if (i18n.lang !== 'en') return s;
  const out = String(s || '').replace(/(^|\n| )e mais (\d+)$/, (m, a, n) => `${a}and ${n} more`);
  return event === 'post' ? out : out.replace(/^([^\n]+) e ([^\n,]+)$/, '$1 and $2');
}
// "12 curtidas novas": the number stays, the rest is translated.
function counted(title, n) {
  const t = TR(title), rest = String(title).slice(String(n).length + 1);
  return t !== title || !String(title).startsWith(n + ' ') ? t : `${n} ${T(rest)}`;
}

// A comment or a mention on stream: only who did it, never what was said. The @ from the link, or the name before the verb ("Bia comentou"); otherwise no name at all.
function liveName(item) {
  const h = people(item).handles[0];
  if (h) return '@' + String(h).slice(0, 40);
  const t = String(item.title || ''), m = /\s(comentou|respondeu|mencionou|citou|commented|replied|mentioned|quoted)(?![\p{L}\p{N}])/iu.exec(t);
  return m && m.index > 0 && m.index <= 40 ? t.slice(0, m.index).trim() : '';
}
function liveTitle(item, said) {
  if (item.count || !/^(comment|mention)$/.test(item.event)) return said.title; // a group says only how many
  const who = liveName(item);
  if (item.event === 'comment') return who ? T('{a} comentou', { a: who }) : T('Novo comentário');
  return who ? T('{a} respondeu ou mencionou você', { a: who }) : T('Nova resposta ou menção');
}

function createEngine({ store, fetch: fetchFn, onChange = () => {}, log = () => {}, vgen = null, sites = {}, onShow = () => {}, onLive = () => {}, busy = () => false, render = null }) {
  const { config, state } = store;
  const status = {}; // per source: { ok, error, kind, at, fails }
  const queue = createQueue({ store, fetch: fetchFn, onChange, log });
  const ctx = { fetch: fetchFn, secrets: store.secrets, saveSecrets: store.saveSecrets, vgen, sites, log, busy, paused: () => !!config.paused, ...(render ? { render } : {}) }; // render: reads a watched page in a hidden window
  let running = null;
  let lastVgen = 0, lastNet = 0;
  let timer = null;

  // Each alert says where it appears: on the PC screen (source.pc), in a Discord channel (event.channelId) or both.
  const pcOn = (s) => !!s.pc && !!(config.screen.on || config.screen.flash || config.screen.windows);
  const dc = (id, test) => (config.discordHere === false && !test ? '' : id); // this PC does not send to Discord
  // Inside the stream (OBS): its own choice, so it works with the screen and Discord off. Never "only in the history".
  const toLive = (s, k) => config.live?.on === true && !s.events[k]?.calm && liveOf(k, s.events[k]);
  const enabledEvents = (s) => Object.keys(s.events).filter((k) => s.events[k].on && (s.events[k].calm || dc(s.events[k].channelId) || pcOn(s) || toLive(s, k)));
  const srcState = (id) => (state.sources[id] ??= { ready: {}, seen: [], data: {} });

  // passed: the read already filtered it (a grouped alert has no text of its own to filter).
  function emit(source, item, { test = false, passed = false } = {}) {
    if (!test && !passed && !passes(source.filter, item, source)) return null;
    const net = networks[source.network];
    const def = net.events.find((e) => e.key === item.event);
    const ev = source.events[item.event];
    const pc = pcOn(source) || (test && !!source.pc);
    const to = dc(ev?.channelId, test);
    const calm = !!ev?.calm && !test; // calm: kept in the history only
    const lv = !test && !!ev && toLive(source, item.event);
    if (!def || !ev || !(to || pc || calm || lv) || (!test && (!ev.on || !source.enabled || config.paused))) return null;
    const full = { label: def.label, author: source.target.name, avatar: source.target.avatar, authorUrl: source.target.url, ...item };
    full.url ||= source.target.url || (typeof net.site?.home === 'string' ? net.site.home : ''); // every alert opens somewhere
    if (/^(dm|message|group|other)$/.test(item.event)) { full.text = hideCodes(full.text, full.title); full.title = hideCodes(full.title, full.text); }
    const head = full.sub ? `${full.title} — ${full.sub}` : full.title; // the history line: a watched page says its name and what changed
    const inside = full.items ? { items: full.items } : {}; // grouped: the history can still find each one
    const id = newId(); let waits = false; // on screen, but kept for later
    if (calm) return queue.note({ id, at: Date.now(), network: source.network, title: head, label: def.label, url: full.url, calm: true, ...inside });
    // On screen and on Discord, in the chosen language; the history keeps the original and translates when showing.
    const said = { ...full, title: full.count ? counted(full.title, full.count) : TR(full.title), text: full.count ? joined(full.text, full.event) : TR(full.text), label: TR(full.label), fields: full.fields && full.fields.map((f) => f && { ...f, name: T(f.name) }) };
    // Inside the stream (OBS): after filter, grouping and priority, never a test; the live page itself keeps only public kinds.
    if (lv) onLive({ title: liveTitle(item, said), named: true, text: said.text, label: `${T(net.name)} · ${T(def.label)}`, network: source.network, color: colorOf(config, source.network) }, item.event);
    if (pc) waits = onShow({ id, title: said.title, text: full.count ? String(said.text || '').replace(/\n/g, ' · ') : said.text, label: `${T(net.name)} · ${T(def.label)}`, network: source.network, color: colorOf(config, source.network), avatar: full.avatar, url: full.url, through: !!ev.through, sound: source.sound }, test) === true;
    if (!test) srcState(source.id).face = { title: full.title, label: def.label, ...(full.avatar ? { avatar: full.avatar } : {}) }; // the sample alert shows it
    if (!to) return queue.note({ id, at: Date.now(), network: source.network, title: head, label: def.label, url: full.url, test, ...(waits ? { waits } : {}), ...inside });
    return queue.push({
      id, at: Date.now(), channelId: to, network: source.network, title: head, label: def.label, url: full.url, test, ...inside,
      payload: buildPayload({ ...net, name: T(net.name), color: toNumber(colorOf(config, source.network)) }, said, test ? '' : ev.mention),
    });
  }

  // Account that stopped working: one alert per network until it recovers.
  // `key` is what noticed the failure (the source id, or "tempo-real" on Twitch).
  const firstChannel = (network) => config.sources.filter((s) => s.enabled && s.network === network).flatMap((s) => enabledEvents(s).map((k) => (s.events[k].calm ? '' : s.events[k].channelId))).filter(Boolean)[0];
  const alertChannel = (network) => (store.channel(config.loginAlert.channelId) ? config.loginAlert.channelId : firstChannel(network));
  function loginAlert(network, reason, { test = false } = {}) {
    const net = networks[network], channelId = dc(alertChannel(network), test), pc = config.sources.some((s) => s.enabled && (test || s.network === network) && pcOn(s));
    if (!channelId && !pc) return null;
    const title = test ? 'Teste do aviso de login' : `${net.name}: conta desconectada`;
    const text = test ? 'É aqui que o Flare vai avisar quando uma conta desconectar.' : `${reason}\nOs avisos que dependem desta conta estão parados até você reconectar no Flare.`;
    const said = { title: TR(title), text: TR(text) };
    if (pc) onShow({ title: said.title, text: said.text.split('\n')[0], network: test ? '' : network, color: colorOf(config, test ? '' : network), go: 'flare:contas' }, test);
    if (!channelId) return queue.note({ id: newId(), at: Date.now(), network: test ? null : network, title, label: 'Login', test });
    return queue.push({ id: newId(), at: Date.now(), channelId, network: test ? null : network, title, label: 'Login', test,
      payload: buildPayload(test ? { name: 'Flare', color: 0xf7941d } : { ...net, name: T(net.name), color: toNumber(colorOf(config, network)) }, { ...said, label: 'Login', when: Date.now() }, test ? '' : config.loginAlert.mention) });
  }
  function loginLost(network, key, reason) {
    const id = `${network}:${key}`, known = Object.keys(state.login);
    if (known.includes(id) || config.paused || !config.loginAlert.on) return;
    // Another source of the same network already warned: just record it.
    if (!known.some((k) => k.startsWith(network + ':')) && !loginAlert(network, reason)) return;
    state.login[id] = Date.now();
    store.saveState();
  }
  function loginOk(network, key) {
    if (!state.login[`${network}:${key}`]) return;
    delete state.login[`${network}:${key}`];
    store.saveState();
  }
  // The user disconnected it: not a failure, so no alert.
  function loginQuiet(network) {
    for (const s of config.sources) if (s.network === network) state.login[`${network}:${s.id}`] = Date.now();
    store.saveState();
  }

  // One read per source at a time, otherwise the same alert would go out twice.
  const locks = new Map();
  // Networks read through a page: one at a time, and the page closes right after. This keeps Flare light.
  let door = Promise.resolve();
  function onePage(network, job) {
    const site = sites[network];
    if (!site) return job();
    const turn = door.then(job).finally(() => site.rest?.());
    door = turn.catch(() => {});
    return turn;
  }
  function checkSource(source) {
    const next = (locks.get(source.id) || Promise.resolve()).then(() => onePage(source.network, () => readSource(source)));
    locks.set(source.id, next);
    return next;
  }
  async function readSource(source) {
    if (!config.sources.includes(source)) return;
    const net = networks[source.network];
    const st = srcState(source.id);
    const on = enabledEvents(source);
    for (const k of Object.keys(st.ready)) if (!on.includes(k)) delete st.ready[k];
    if (!on.length) return loginOk(source.network, source.id);
    const seen = new Set(st.seen);
    // Works on a copy: if the read fails midway, nothing is marked as seen.
    const data = structuredClone(st.data);
    let note = null; // notice that isn't an error (e.g. the X chat is locked)
    const failed = new Map(); // event -> error, when only part of it fails
    try {
      const items = await net.poll(source, { ...ctx, note: (n) => { note = n; }, fail: (keys, e) => { if (!e.kind) throw e; keys.forEach((k) => failed.set(k, e)); }, events: on, data, isReady: (k) => !!st.ready[k], seen: (k) => seen.has(k) });
      const fresh = [];
      st.data = data;
      for (const it of items) {
        const key = it.key || `${it.event}:${it.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        st.seen.push(key);
        if (it.quiet) continue; // the site changed its layout: mark only, no alert
        if (!on.includes(it.event) || !st.ready[it.event]) continue; // first read: only marks what already existed
        // Old item that reappeared (e.g. a video was deleted and an older one returned to the list)
        if (it.when && !it.live && +new Date(it.when) < st.ready[it.event] - DAY) continue;
        fresh.push(it);
      }
      for (const k of on) if (!failed.has(k)) st.ready[k] ??= Date.now();
      st.seen = st.seen.slice(-SEEN_MAX);
      store.saveState();
      fresh.sort((a, b) => +new Date(a.when || 0) - +new Date(b.when || 0));
      // Filtered ones are already marked as seen above, so they never come back. Filter first, then group.
      const kept = fresh.filter((it) => passes(source.filter, it, source));
      const out = source.group === false ? kept : group(kept, { network: source.network });
      for (const it of out.slice(-BURST_MAX)) emit(source, it, { passed: true });
      const part = [...failed.entries()].find(([k]) => on.includes(k));
      if (part) throw part[1];
      loginOk(source.network, source.id);
      status[source.id] = { ok: true, at: Date.now(), fails: 0, ...(note ? { note } : {}) };
    } catch (e) {
      const prev = status[source.id] || {};
      const fails = (prev.fails || 0) + 1;
      const kind = e.kind || 'bug';
      if (kind === 'bug') log('Erro inesperado em', source.network, e.stack || String(e));
      // A brief outage isn't an alarm: shown only after 3 failures in a row.
      const soft = (kind === 'network' || kind === 'api' || kind === 'limit') && fails < 3;
      status[source.id] = { ok: soft ? prev.ok ?? null : false, error: soft ? undefined : e.kind ? e.message : 'Algo deu errado ao conferir.', kind, at: prev.at, fails };
      if (kind === 'auth') loginLost(source.network, source.id, e.message);
      if (!soft && fails <= 3) log('Falha em', source.network, source.target.name, '-', e.message);
    }
    onChange();
  }

  async function tick({ force = false } = {}) {
    if (running) return running;
    if (config.paused && !force) return;
    running = (async () => {
      const due = (t, m) => force || Date.now() - t >= m * 60000 - 5000, vgenDue = due(lastVgen, config.vgenMinutes), netDue = due(lastNet, config.intervalMinutes);
      const list = config.sources.filter((s) => s.enabled && (s.network === 'vgen' ? vgenDue : netDue));
      if (list.some((s) => s.network === 'vgen')) lastVgen = Date.now();
      if (list.some((s) => s.network !== 'vgen')) lastNet = Date.now();
      // Three at a time: fast without hammering any site.
      const pending = [...list];
      await Promise.all([0, 1, 2].map(async () => { while (pending.length) await checkSource(pending.shift()); }));
      engine.lastCheck = Date.now();
    })().finally(() => { running = null; onChange(); });
    onChange();
    return running;
  }
  function schedule() {
    clearInterval(timer);
    const min = Math.min(config.intervalMinutes, config.vgenMinutes);
    timer = setInterval(() => { queue.drainAll(); tick(); }, min * 60000);
  }
  function setPaused(v) {
    config.paused = v;
    // On resume, start from now instead of sending everything that happened during the pause.
    if (!v) for (const s of Object.values(state.sources)) { s.ready = {}; }
    store.saveConfig(); store.saveState(); onChange();
    if (!v) tick({ force: true });
  }
  function sendTest(source, eventKey) {
    const net = networks[source.network];
    const def = net.events.find((e) => e.key === eventKey);
    return emit(source, { event: eventKey, id: 'teste', title: def.sample, text: 'Este é um aviso de teste.', url: source.target.url, when: Date.now() }, { test: true });
  }
  const engine = { ctx, onePage, pcOn, toLive, status, queue, emit, tick, schedule, setPaused, sendTest, loginAlert, loginLost, loginOk, loginQuiet, checkSource, srcState, lastCheck: 0, get checking() { return !!running; }, stop: () => clearInterval(timer) };
  return engine;
}
module.exports = { createEngine };
