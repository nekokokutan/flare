// Move to another PC: a .flare file with alerts, channels (with their links), colors and settings.
// Logins, pictures, custom sound, history and state stay. The file may have been tampered with: nothing is used unchecked.
const networks = require('../sources');
const { WEBHOOK_RE, parseMention, checkName } = require('./discord');
const { newId } = require('./store');
const { isColor, defaultColor } = require('./colors');
const { cleanTimes, DEFAULT_TIMES } = require('./hush');
const { POS, STAYS, isScale } = require('./place');
const { cleanFilter } = require('./filter');
const { cleanTheme } = require('./theme');
const { handleOf } = require('./vgen-open');
const { HOURS, LEADS, MAX_ARTISTS } = require('../vgen-desk');

const MINUTES = [1, 2, 5, 10, 15, 30], SOUNDS = ['sino', 'gota', 'pop', 'moeda', 'harpa', 'none'], FXS = ['simples', 'fade', 'aura', 'raio', 'neve', 'fogo'];
const MAX = { size: 4 * 1024 * 1024, channels: 200, sources: 500, marks: 500, apps: 100, icon: 40000 };
const bad = (m) => { throw Object.assign(new Error(m), { kind: 'input' }); };
const NOT_OURS = 'Este arquivo não é do Flare.';

// ---- untrusted reading: own fields only, right type only
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const get = (o, k) => (isObj(o) && Object.hasOwn(o, k) ? o[k] : undefined);
const arr = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
const str = (v, n) => (typeof v === 'string' ? [...v.slice(0, n * 4).replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' ')].slice(0, n).join('').trim() : '');
const bool = (v, or) => (typeof v === 'boolean' ? v : or);
const one = (v, list, or) => (list.includes(v) ? v : or);
const int = (v, a, b, or) => (Number.isInteger(v) && v >= a && v <= b ? v : or);
function web(v, start = '') {
  if (typeof v !== 'string' || v.length > 2000) return '';
  try { const u = new URL(v); return /^https?:$/.test(u.protocol) && !u.username && !u.password && u.href.startsWith(start) ? u.href.replace(/['"<>`\\]/g, encodeURIComponent) : ''; } catch { return ''; }
}

// ---- profile: each network only accepts ids in its own format, and the link is built from the id
const OWN = { instagram: 'https://www.instagram.com/', x: 'https://x.com/notifications', telegram: 'https://web.telegram.org/a/', vgen: 'https://vgen.co/' };
const TARGET = {
  youtube: (t) => /^UC[\w-]{22}$/.test(t.id) && { url: `https://www.youtube.com/channel/${t.id}` },
  twitch: (t) => /^[a-z0-9_]{2,25}$/.test(t.id) && { handle: t.id, url: `https://www.twitch.tv/${t.id}` },
  kick: (t) => /^[\w-]{1,60}$/.test(t.id) && { url: `https://kick.com/${t.id}` },
  bluesky: (t) => /^did:[a-z]+:[\w.:%-]{1,200}$/.test(t.id) && { ...(/^@[\w.-]{1,253}$/.test(t.handle) ? { handle: t.handle } : {}), url: web(t.url, 'https://bsky.app/profile/') || `https://bsky.app/profile/${t.id}` },
  pinterest: (t) => web(t.id, 'https://www.pinterest.com/') === t.id && /\.rss$/.test(t.id) && { url: web(t.url, 'https://www.pinterest.com/') || 'https://www.pinterest.com/' },
  rss: (t) => !!web(t.id) && { url: web(t.url) || web(t.id) },
  page: (t) => web(t.id) === t.id && { url: web(t.id) },
};
function cleanTarget(network, raw) {
  if (Object.hasOwn(OWN, network)) return { id: 'me', name: 'Minha conta', url: OWN[network] };
  const id = get(raw, 'id'), handle = get(raw, 'handle');
  if (typeof id !== 'string' || !id || id.length > 2000 || !Object.hasOwn(TARGET, network)) return null;
  const more = TARGET[network]({ id, handle: typeof handle === 'string' ? handle : '', url: get(raw, 'url') });
  if (!more) return null;
  const avatar = web(get(raw, 'avatar'));
  return { id, name: str(get(raw, 'name'), 200) || more.handle || id.slice(0, 200), ...(avatar ? { avatar } : {}), ...more };
}
// VGen desk: times and artists to catch open. A missing or broken part keeps what this PC has.
function cleanDesk(raw, was) {
  if (!isObj(raw)) return structuredClone(was);
  const artists = [];
  for (const a of arr(get(raw, 'artists'), MAX_ARTISTS)) {
    const id = get(a, 'id'), handle = get(a, 'handle');
    let ok = false; try { ok = typeof handle === 'string' && handleOf(handle) === handle; } catch {}
    if (!ok || typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id) || artists.some((x) => x.id === id)) continue;
    artists.push({ id, name: str(get(a, 'name'), 80) || handle, handle, avatar: web(get(a, 'avatar'), 'https://') });
  }
  return { ...structuredClone(was), on: typeof get(raw, 'on') === 'boolean' ? raw.on : was.on === true, hours: one(get(raw, 'hours'), HOURS, was.hours), lead: one(get(raw, 'lead'), LEADS, was.lead), artists: Array.isArray(get(raw, 'artists')) ? artists : structuredClone(was.artists) };
}
const cleanMention = (m) => (typeof m === 'string' ? parseMention(m.slice(0, 2000)).join(',') : '');
const cleanName = (n) => { try { return checkName(str(n, 80)); } catch { return ''; } };
const cleanFx = (raw, was, none) => ({
  fx: one(get(raw, 'fx'), none ? [...FXS, 'nenhuma'] : FXS, was.fx), color: get(raw, 'color') === '' ? '' : typeof get(raw, 'color') === 'string' && isColor(raw.color) ? raw.color.toLowerCase() : was.color,
  level: int(get(raw, 'level'), 25, 200, was.level), size: int(get(raw, 'size'), 50, 200, was.size), opacity: int(get(raw, 'opacity'), 10, 100, was.opacity),
});

// ---- export
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o?.[k] !== undefined).map((k) => [k, structuredClone(o[k])]));
function pack(config, version) {
  const c = config, { soundName, ...screen } = c.screen;
  return {
    app: 'flare', version,
    channels: c.channels.map((x) => ({ ...pick(x, ['id', 'name', 'webhookUrl']), ...(x.discord?.name ? { discord: { name: x.discord.name } } : {}) })),
    sources: c.sources.map((s) => ({ ...pick(s, ['id', 'network', 'enabled', 'pc', 'filter', 'group']), ...(s.sound && s.sound !== 'own' ? { sound: s.sound } : {}),
      target: pick(s.target, ['id', 'name', 'handle', 'avatar', 'url']),
      events: Object.fromEntries(Object.entries(s.events).map(([k, e]) => [k, pick(e, ['on', 'channelId', 'mention', 'through', 'calm'])])) })),
    colors: { ...c.colors }, screen: { ...structuredClone(screen), sound: screen.sound === 'own' ? 'sino' : screen.sound }, // the custom sound is a file on this PC
    quiet: pick(c.quiet, ['away', 'game', 'obs', 'hours', 'times', 'apps']), marks: c.marks.map((m) => pick(m, ['key', 'name'])),
    loginAlert: pick(c.loginAlert, ['on', 'channelId', 'mention']), discord: { name: c.discord?.name || '', ...(c.discord?.credit === false ? { credit: false } : {}) },
    intervalMinutes: c.intervalMinutes, vgenMinutes: c.vgenMinutes,
    desk: { on: c.desk?.on === true, hours: c.desk?.hours, lead: c.desk?.lead, artists: (c.desk?.artists || []).map((a) => pick(a, ['id', 'name', 'handle', 'avatar'])) },
  };
}
function parse(text) {
  if (typeof text !== 'string' || text.length > MAX.size) bad(NOT_OURS);
  try { return JSON.parse(text.replace(/^\ufeff/, '')); } catch { bad(NOT_OURS); }
}

// ---- import: { config, skipped }. Replaces everything except what belongs to this PC. `monitors`: ids of the local displays.
function unpack(obj, current, version, monitors = []) {
  const ver = (v) => (typeof v === 'string' ? /^(\d{1,4})\.(\d{1,4})\.\d{1,4}$/.exec(v) : null);
  const from = ver(get(obj, 'version')), here = ver(version);
  if (get(obj, 'app') !== 'flare' || !from) bad(NOT_OURS);
  if (!here || +from[1] > +here[1] || (from[1] === here[1] && +from[2] > +here[2])) bad('Atualize o Flare primeiro.');
  if (!Array.isArray(get(obj, 'channels')) || !Array.isArray(get(obj, 'sources'))) bad(NOT_OURS);
  let skipped = Math.max(0, obj.channels.length - MAX.channels) + Math.max(0, obj.sources.length - MAX.sources);

  // Ids are always local: the same channel or profile keeps the id it had, the others get a new one.
  const channels = [], ids = new Map();
  for (const x of arr(obj.channels, MAX.channels)) {
    const url = get(x, 'webhookUrl'), id = get(x, 'id');
    if (typeof url !== 'string' || url.length > 300 || !WEBHOOK_RE.test(url) || typeof id !== 'string' || ids.has(id)) { skipped++; continue; }
    const twin = channels.find((c) => c.webhookUrl === url);
    if (twin) { ids.set(id, twin.id); continue; }
    const old = current.channels.find((c) => c.webhookUrl === url), look = cleanName(get(get(x, 'discord'), 'name')), photo = old?.discord?.photo || '';
    const ch = { id: old?.id || newId(), name: str(get(x, 'name'), 60) || 'Canal', webhookUrl: url, ...(look || photo ? { discord: { name: look, photo } } : {}), ...(old?.photoSet ? { photoSet: old.photoSet } : {}) };
    channels.push(ch); ids.set(id, ch.id);
  }
  const channelOf = (id) => (typeof id === 'string' && ids.get(id)) || '';

  const sources = [];
  for (const x of arr(obj.sources, MAX.sources)) {
    const network = get(x, 'network'), net = typeof network === 'string' && Object.hasOwn(networks, network) ? networks[network] : null;
    const target = net && cleanTarget(network, get(x, 'target'));
    if (!target || sources.some((s) => s.network === network && s.target.id === target.id)) { skipped++; continue; }
    const old = current.sources.find((s) => s.network === network && s.target.id === target.id), sound = one(get(x, 'sound'), SOUNDS), filter = cleanFilter({ only: get(get(x, 'filter'), 'only'), never: get(get(x, 'filter'), 'never') });
    const events = Object.fromEntries(net.events.map(({ key }) => {
      const e = get(get(x, 'events'), key);
      return [key, { on: get(e, 'on') === true, channelId: channelOf(get(e, 'channelId')), mention: cleanMention(get(e, 'mention')), through: get(e, 'calm') !== true && bool(get(e, 'through'), key === 'commission'), ...(get(e, 'calm') === true ? { calm: true } : {}) }];
    }));
    sources.push({ id: old?.id || newId(), network, enabled: get(x, 'enabled') !== false, pc: get(x, 'pc') === true, target, events, ...(sound ? { sound } : {}), ...(filter.only.length || filter.never.length ? { filter } : {}), group: get(x, 'group') === true });
  }

  const colors = {}, rawColors = get(obj, 'colors');
  for (const id of ['', ...Object.keys(networks)]) { const c = get(rawColors, id); if (typeof c === 'string' && isColor(c) && c.toLowerCase() !== defaultColor(id)) colors[id] = c.toLowerCase(); }

  const s = get(obj, 'screen'), was = current.screen, mon = get(s, 'monitor'), snd = get(s, 'sound');
  const nets = {}; // border and glow of a single network
  for (const id of Object.keys(networks)) for (const k of ['border', 'glow']) { const c = get(get(get(s, 'nets'), id), k); if (typeof c === 'string' && isColor(c)) (nets[id] ??= {})[k] = c.toLowerCase(); }
  const { nets: _, borders: _b, ...rest } = structuredClone(was), screen = { ...rest, ...(Object.keys(nets).length ? { nets } : {}), ...cleanTheme(s),
    on: bool(get(s, 'on'), was.on), flash: bool(get(s, 'flash'), was.flash), windows: bool(get(s, 'windows'), was.windows),
    monitor: mon === 'cursor' || (typeof mon === 'string' && monitors.map(String).includes(mon)) ? mon : '', // display that doesn't exist here: the primary one
    pos: one(get(s, 'pos'), POS, was.pos), scale: isScale(get(s, 'scale')) ? s.scale : was.scale, stay: one(get(s, 'stay'), STAYS, was.stay),
    border: cleanFx(get(s, 'border'), was.border, true), glow: cleanFx(get(s, 'glow'), was.glow, false),
    sound: snd === '' || snd === 'none' ? '' : one(snd, SOUNDS, was.sound), volume: int(get(s, 'volume'), 5, 100, was.volume) };

  const q = get(obj, 'quiet'), wasQ = current.quiet, apps = new Map();
  for (const a of arr(get(q, 'apps'), MAX.apps)) {
    const exe = str(get(a, 'exe'), 120).toLowerCase(), icon = get(a, 'icon');
    if (!/^[^\\/:*?"<>|]+\.exe$/.test(exe)) continue;
    apps.set(exe, { exe, name: str(get(a, 'name'), 80) || exe.replace(/\.exe$/, ''), icon: typeof icon === 'string' && icon.length <= MAX.icon && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(icon) ? icon : '' });
  }
  const times = cleanTimes(arr(get(q, 'times'), 14).filter(isObj).map((t) => ({ days: arr(get(t, 'days'), 7), from: str(get(t, 'from'), 5), to: str(get(t, 'to'), 5) }))).filter((t) => t.days.length);
  const quiet = { ...structuredClone(wasQ), away: bool(get(q, 'away'), wasQ.away !== false), game: bool(get(q, 'game'), wasQ.game), obs: one(get(q, 'obs'), ['hide', 'me', 'show'], wasQ.obs), hours: get(q, 'hours') === true && times.length > 0, times: times.length ? times : structuredClone(DEFAULT_TIMES), apps: [...apps.values()] };

  const marks = new Map();
  for (const m of arr(get(obj, 'marks'), MAX.marks)) { const key = get(m, 'key'); if (typeof key === 'string' && /^(u:)?\d{15,22}$/.test(key)) marks.set(key, { key, name: str(get(m, 'name'), 40).replace(/^@+/, '').replace(/,/g, ' ') }); }

  const l = get(obj, 'loginAlert');
  return { skipped, config: { ...structuredClone(current), channels, sources, colors, screen, quiet, marks: [...marks.values()],
    loginAlert: { on: bool(get(l, 'on'), true), channelId: channelOf(get(l, 'channelId')), mention: cleanMention(get(l, 'mention')) },
    discord: { name: cleanName(get(get(obj, 'discord'), 'name')), photo: current.discord?.photo || '', credit: get(get(obj, 'discord'), 'credit') === false ? false : current.discord?.credit !== false }, // keep "Sent with Flare" off if it was off
    intervalMinutes: one(get(obj, 'intervalMinutes'), MINUTES, current.intervalMinutes), vgenMinutes: one(get(obj, 'vgenMinutes'), MINUTES, current.vgenMinutes),
    desk: cleanDesk(get(obj, 'desk'), current.desk || { on: false, hours: 5, lead: 2, artists: [] }) } };
}
module.exports = { pack, parse, unpack, MAX };
