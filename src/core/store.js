// Settings, keys (encrypted by Windows) and state, each in its own file.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DEFAULT_TIMES } = require('./hush');
const { cleanTheme } = require('./theme');
const { cleanLive } = require('./live');
const newId = () => crypto.randomBytes(6).toString('hex');

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}
// Another program (antivirus, backup) may be reading the file at that instant: Windows refuses the swap for a moment. Tries for up to 0.3 s.
const nap = new Int32Array(new SharedArrayBuffer(4));
function swap(from, to) {
  for (let i = 0; ; i++) {
    try { return fs.renameSync(from, to); } catch (e) { if (i >= 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; Atomics.wait(nap, 0, 0, 15); }
  }
}
// Writes to a temporary file and swaps: if the PC shuts down midway, the old file stays intact.
function writeJson(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2));
  swap(tmp, file);
}

const DEFAULT_CONFIG = { version: 2, paused: false, intervalMinutes: 2, vgenMinutes: 5, autoStart: true, autoUpdate: true, channels: [], sources: [], colors: {},
  // Disconnected account: an empty channel means "the same channel as that network's alerts".
  loginAlert: { on: true, channelId: '', mention: '' },
  screen: { on: false, flash: false, windows: false, monitor: '', pos: 'top', scale: 100, stay: 6, // alerts on the PC itself, besides Discord
    border: { fx: 'simples', color: '', level: 100, size: 100, opacity: 100 }, glow: { fx: 'simples', color: '', level: 100, size: 100, opacity: 100 }, // empty color: the network default
    sound: 'sino', volume: 50, soundName: '', theme: '' }, // theme: '' is the default look
  // Do not disturb: only silences the PC, never Discord. obs: 'hide' (no alert), 'me' (the user sees it, the stream doesn't) or 'show'.
  // away: what arrives while nobody is at the PC waits and becomes a single summary.
  quiet: { now: false, away: true, game: true, obs: 'hide', hours: false, times: DEFAULT_TIMES, apps: [] },
  live: { on: false, moved: 0, token: '', port: 0, art: '' }, // alert inside the stream (OBS browser source): off until turned on; token and port belong to this PC
  desk: { on: false, hours: 5, lead: 2, artists: [] }, // VGen commissions page: off until turned on, hours without an answer, days before a deadline, artists to catch open: { id, name, handle, avatar }
  marks: [], // users and roles already used in mentions: { key: 'u:<id>' or '<id>', name }
  discord: { name: '', photo: '' }, // how alerts appear on Discord; each channel can have its own (channel.discord)
};
const DEFAULT_STATE = { sources: {}, queue: [], activity: [], vgen: {}, login: {} };

// crypt: { encrypt(str) -> base64, decrypt(base64) -> str }
function createStore(dir, crypt) {
  const files = { config: path.join(dir, 'avisante.json'), state: path.join(dir, 'avisante-estado.json'), secrets: path.join(dir, 'avisante-chaves.json') };
  let config = readJson(files.config);
  let state = readJson(files.state);
  let migrated = false; const old = !!config;
  if (!config) {
    if (fs.existsSync(files.config)) fs.copyFileSync(files.config, files.config + '.corrompido');
    const v1 = migrateV1(readJson(path.join(dir, 'config.json')), readJson(path.join(dir, 'state.json')));
    config = v1 ? v1.config : {};
    if (v1 && !state) state = v1.state;
    migrated = !!v1;
  }
  if (old && config.screen && !('sound' in config.screen)) config.screen.sound = ''; // existing users stay without sound until they pick one
  if (old && !config.quiet) config.quiet = { game: config.screen?.game !== false }; // 2.14: game mode became part of Do not disturb
  config = { ...structuredClone(DEFAULT_CONFIG), ...config, desk: { ...structuredClone(DEFAULT_CONFIG.desk), ...(config.desk || {}) }, live: cleanLive(config.live), quiet: { ...structuredClone(DEFAULT_CONFIG.quiet), ...(config.quiet || {}) }, loginAlert: { ...DEFAULT_CONFIG.loginAlert, ...(config.loginAlert || {}) }, discord: { ...DEFAULT_CONFIG.discord, ...(config.discord || {}) }, screen: { ...DEFAULT_CONFIG.screen, ...(config.screen || {}), border: { ...DEFAULT_CONFIG.screen.border, ...(config.screen?.border || {}) }, glow: { ...DEFAULT_CONFIG.screen.glow, ...(config.screen?.glow || {}) } } };
  { const { borders, ...rest } = config.screen; config.screen = { ...rest, ...cleanTheme(config.screen) }; }
  state = { ...DEFAULT_STATE, ...structuredClone(DEFAULT_STATE), ...(state || {}) };

  // Webhook links are stored encrypted (webhookEnc). A plain link is kept until encryption works, so nothing is lost.
  for (const c of config.channels || []) {
    if (!c.webhookEnc) continue;
    try { c.webhookUrl = crypt.decrypt(c.webhookEnc); } catch { if (!c.webhookUrl) { c.webhookUrl = ''; c.error = 'O link deste canal não abriu neste PC. Cole o link de novo.'; } }
    delete c.webhookEnc;
  }
  const onDisk = () => ({ ...config, channels: (config.channels || []).map((c) => {
    if (!c.webhookUrl) return c;
    try { const { webhookUrl, ...rest } = c; return { ...rest, webhookEnc: crypt.encrypt(webhookUrl) }; } catch { return c; }
  }) });

  let secrets = {};
  const raw = readJson(files.secrets);
  if (raw && raw.data) {
    // Keys encrypted on another Windows can't be opened here: the user reconnects, everything else goes on.
    try { secrets = JSON.parse(crypt.decrypt(raw.data)); } catch { secrets = {}; }
  }
  // 2.6.1: X likes are now on by default. Existing users get it too, only once.
  if (!config.xLikes) {
    for (const s of config.sources) if (s.network === 'x' && !s.events?.like?.on) {
      const base = Object.values(s.events || {}).find((e) => e.on && e.channelId);
      if (base) s.events.like = { on: true, channelId: base.channelId, mention: '' };
    }
    config.xLikes = true;
  }
  // 2.12: each alert now says whether it appears on the PC screen. Existing users keep what they had.
  for (const s of config.sources) s.pc ??= !!(config.screen.on || config.screen.flash || config.screen.windows);
  // 2.19: grouping similar alerts is on for new alerts. Existing ones keep arriving one by one until the user turns it on.
  if (!config.grouping) { for (const s of config.sources) s.group ??= false; config.grouping = true; }
  // 2.14: new VGen commissions get through Do not disturb. The user can turn it off.
  for (const s of config.sources) if (s.network === 'vgen' && s.events?.commission) s.events.commission.through ??= true;
  // VGen deadlines, clients waiting and artists open: same place as the commission alerts. Only once.
  if (!config.vgenDesk) {
    for (const s of config.sources) if (s.network === 'vgen' && s.events?.commission?.on) for (const k of ['due', 'waiting', 'open']) s.events[k] ??= { on: true, channelId: s.events.commission.channelId || '', mention: '', through: false };
    config.vgenDesk = true;
  }
  // IDs mentioned before the name list existed are added to it without a name.
  for (const m of [config.loginAlert.mention, ...config.sources.flatMap((s) => Object.values(s.events || {}).map((e) => e.mention))].flatMap((x) => String(x || '').split(','))) {
    if (/^(u:)?\d{15,22}$/.test(m) && !config.marks.some((k) => k.key === m)) config.marks.push({ key: m, name: '' });
  }
  // What Flare already saw and the history. A failed write never stops an alert: it stays in memory and is written again shortly.
  let again = null, failing = false;
  function saveState() {
    clearTimeout(again); again = null;
    try { writeJson(files.state, state); failing = false; } catch (e) {
      if (!failing) store.onFail?.(e);
      failing = true; again = setTimeout(saveState, 2000); again.unref?.();
    }
  }
  const store = {
    dir, config, state, secrets, migrated,
    saveConfig: () => writeJson(files.config, onDisk()),
    saveState,
    saveSecrets: () => writeJson(files.secrets, { data: crypt.encrypt(JSON.stringify(secrets)) }),
    channel: (id) => config.channels.find((c) => c.id === id) || null,
  };
  store.saveConfig();
  return store;
}

// Imports the webhook, login and history from VGen Notifier 1.x. The old files stay as they are.
function migrateV1(c, s) {
  if (!c || !c.webhookUrl) return null;
  const channelId = newId();
  const id = newId();
  const ev = (on) => ({ on, channelId, mention: '' });
  const all = c.notifyAllNotifications !== false;
  return {
    config: {
      vgenMinutes: c.intervalMinutes || 5,
      autoStart: c.autoStart !== false,
      channels: [{ id: channelId, name: 'Avisos do VGen', webhookUrl: c.webhookUrl }],
      sources: [{ id, network: 'vgen', enabled: true, target: { id: 'me', name: 'Minha conta' }, events: { commission: ev(true), message: ev(c.notifyMessages !== false), shop: ev(all), other: ev(all) } }],
    },
    state: {
      ...structuredClone(DEFAULT_STATE),
      vgen: { initialized: !!(s && s.initialized), seenMessageIds: (s && s.seenMessageIds) || [], lastChatUnread: s ? s.lastChatUnread : null },
      sources: s && s.initialized
        ? { [id]: { ready: { commission: 1, shop: 1, other: 1, message: 1 }, seen: (s.seenNotificationIds || []).map((x) => 'n:' + x), data: {} } }
        : {},
    },
  };
}
module.exports = { createStore, newId, writeJson, swap, readJson };
