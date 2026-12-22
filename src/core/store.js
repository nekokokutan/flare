// Configuração, chaves (cifradas pelo Windows) e estado, cada um no seu arquivo.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DEFAULT_TIMES } = require('./hush');
const newId = () => crypto.randomBytes(6).toString('hex');

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}
// Grava num temporário e troca: se o PC desligar no meio, o arquivo antigo continua inteiro.
function writeJson(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2));
  fs.renameSync(tmp, file);
}

const DEFAULT_CONFIG = { version: 2, paused: false, intervalMinutes: 2, vgenMinutes: 5, autoStart: true, autoUpdate: true, channels: [], sources: [], colors: {},
  // Conta que caiu: canal vazio quer dizer "o mesmo canal dos avisos daquela rede".
  loginAlert: { on: true, channelId: '', mention: '' },
  screen: { on: false, flash: false, windows: false, monitor: '', pos: 'top', scale: 100, stay: 6, // avisos no próprio PC, além do Discord
    border: { fx: 'simples', color: '', level: 100, size: 100, opacity: 100 }, glow: { fx: 'simples', color: '', level: 100, size: 100, opacity: 100 }, // cor vazia: a da rede
    sound: 'sino', volume: 50, soundName: '' },
  // Não perturbe: só cala o PC, nunca o Discord. obs: 'hide' (não avisa), 'me' (a pessoa vê, a live não) ou 'show'.
  quiet: { now: false, game: true, obs: 'hide', hours: false, times: DEFAULT_TIMES, apps: [] },
  marks: [], // pessoas e cargos já usados nas marcações: { key: 'u:<id>' ou '<id>', name }
  discord: { name: '', photo: '' }, // como os avisos aparecem no Discord; cada canal pode ter o seu (channel.discord)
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
  if (old && config.screen && !('sound' in config.screen)) config.screen.sound = ''; // quem já usava continua sem som até escolher um
  if (old && !config.quiet) config.quiet = { game: config.screen?.game !== false }; // 2.14: o modo de jogo virou parte do Não perturbe
  config = { ...structuredClone(DEFAULT_CONFIG), ...config, quiet: { ...structuredClone(DEFAULT_CONFIG.quiet), ...(config.quiet || {}) }, loginAlert: { ...DEFAULT_CONFIG.loginAlert, ...(config.loginAlert || {}) }, discord: { ...DEFAULT_CONFIG.discord, ...(config.discord || {}) }, screen: { ...DEFAULT_CONFIG.screen, ...(config.screen || {}), border: { ...DEFAULT_CONFIG.screen.border, ...(config.screen?.border || {}) }, glow: { ...DEFAULT_CONFIG.screen.glow, ...(config.screen?.glow || {}) } } };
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
    // Chaves cifradas em outro Windows não abrem aqui: a pessoa reconecta, o resto continua.
    try { secrets = JSON.parse(crypt.decrypt(raw.data)); } catch { secrets = {}; }
  }
  // 2.6.1: curtidas do X passaram a vir ligadas. Quem já usava ganha também, uma vez só.
  if (!config.xLikes) {
    for (const s of config.sources) if (s.network === 'x' && !s.events?.like?.on) {
      const base = Object.values(s.events || {}).find((e) => e.on && e.channelId);
      if (base) s.events.like = { on: true, channelId: base.channelId, mention: '' };
    }
    config.xLikes = true;
  }
  // 2.12: cada aviso passou a dizer se aparece na tela do PC. Quem já usava continua como estava.
  for (const s of config.sources) s.pc ??= !!(config.screen.on || config.screen.flash || config.screen.windows);
  // 2.14: comissão nova do VGen passa mesmo com o Não perturbe ligado. A pessoa pode desligar.
  for (const s of config.sources) if (s.network === 'vgen' && s.events?.commission) s.events.commission.through ??= true;
  // IDs marcados antes de existir a lista de nomes entram nela sem nome.
  for (const m of [config.loginAlert.mention, ...config.sources.flatMap((s) => Object.values(s.events || {}).map((e) => e.mention))].flatMap((x) => String(x || '').split(','))) {
    if (/^(u:)?\d{15,22}$/.test(m) && !config.marks.some((k) => k.key === m)) config.marks.push({ key: m, name: '' });
  }
  const store = {
    dir, config, state, secrets, migrated,
    saveConfig: () => writeJson(files.config, onDisk()),
    saveState: () => writeJson(files.state, state),
    saveSecrets: () => writeJson(files.secrets, { data: crypt.encrypt(JSON.stringify(secrets)) }),
    channel: (id) => config.channels.find((c) => c.id === id) || null,
  };
  store.saveConfig();
  return store;
}

// Traz o webhook, o login e o histórico do VGen Notifier 1.x. Os arquivos antigos ficam como estão.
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
module.exports = { createStore, newId, writeJson, readJson };
