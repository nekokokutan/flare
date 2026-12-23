// Discord delivery queue. Each alert goes to the webhook of its chosen channel.
const WEBHOOK_RE = /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api(?:\/v\d+)?\/webhooks\/\d+\/[\w-]+\/?$/;
const clip = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
const isHttp = (u) => /^https?:\/\/\S+$/.test(u || '');
const { T } = require('../ui/i18n');

const parseMention = (m) => [...new Set(String(m || '').split(',').map((x) => x.trim()).filter((x) => x === 'everyone' || x === 'here' || /^(u:)?\d{15,22}$/.test(x)))].slice(0, 20);
// Signature at the end of the message (the embed footer doesn't accept links). The caller sets the text; empty = no signature.
let credit = () => '';
const setCredit = (fn) => { credit = fn; };
const CREDIT_URL = 'https://github.com/nekokokutan/flare';
function buildPayload(net, item, mention) {
  const sign = credit();
  const embed = {
    color: item.color ?? net.color,
    title: clip(item.title, 256) || T('Novidade'),
    url: isHttp(item.url) ? item.url : undefined,
    description: (clip(item.text, 1500) + (sign ? `${item.text ? '\n\n' : ''}[${sign}](${CREDIT_URL})` : '')) || undefined,
    author: item.author ? { name: clip(item.author, 256), icon_url: isHttp(item.avatar) ? item.avatar : undefined, url: isHttp(item.authorUrl) ? item.authorUrl : undefined } : undefined,
    image: isHttp(item.image) ? { url: item.image } : undefined,
    fields: (item.fields || []).filter((f) => f && f.value).slice(0, 10).map((f) => ({ name: clip(f.name, 256), value: clip(f.value, 1024), inline: true })),
    footer: { text: clip(`${net.name} · ${item.label}`, 200) },
    timestamp: new Date(Number.isFinite(+new Date(item.when)) && item.when ? item.when : Date.now()).toISOString(),
  };
  const payload = { username: net.name, embeds: [embed], allowed_mentions: { parse: [] } };
  // "See more": opens the exact place (comment, DM, live). A link button, which regular webhooks can send.
  if (isHttp(item.url) && item.url.length <= 512) payload.components = [{ type: 1, components: [{ type: 2, style: 5, label: item.more || T('Ver mais'), url: item.url }] }];
  // One or more, comma separated: everyone, here, "u:<id>" (user) and "<id>" (role).
  const marks = parseMention(mention);
  if (marks.length) {
    const users = marks.filter((m) => m.startsWith('u:')).map((m) => m.slice(2)), roles = marks.filter((m) => /^\d/.test(m));
    payload.content = marks.map((m) => (m.startsWith('u:') ? `<@${m.slice(2)}>` : /^\d/.test(m) ? `<@&${m}>` : '@' + m)).join(' ');
    payload.allowed_mentions = { parse: marks.some((m) => m === 'everyone' || m === 'here') ? ['everyone'] : [], ...(users.length ? { users } : {}), ...(roles.length ? { roles } : {}) };
  }
  return payload;
}

// Result: 'ok' | 'retry' | 'gone' | 'bad'
async function post(fetchFn, url, payload) {
  let res;
  try {
    const withButton = payload.components ? (url.includes('?') ? '&' : '?') + 'with_components=true' : '';
    res = await fetchFn(url + withButton, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(20000) });
  } catch { return { r: 'retry', wait: 30000, error: 'Sem conexão com o Discord.' }; }
  if (res.ok) return { r: 'ok' };
  const body = await res.json().catch(() => ({}));
  // If Discord ever rejects the button, send without it: the alert title is still the link.
  if (res.status === 400 && payload.components) { const { components, ...rest } = payload; return post(fetchFn, url, rest); }
  if (res.status === 429) return { r: 'retry', wait: Math.ceil((Number(body.retry_after) || 2) * 1000), error: 'O Discord pediu para esperar.' };
  if (res.status === 404 || res.status === 401) return { r: 'gone', error: 'Este webhook foi apagado no Discord.' };
  if (res.status >= 500) return { r: 'retry', wait: 30000, error: 'O Discord está fora do ar.' };
  return { r: 'bad', error: `O Discord recusou o aviso (erro ${res.status}).` };
}

function createQueue({ store, fetch: fetchFn, onChange, log }) {
  const { state } = store;
  const busy = new Map(); // one delivery at a time per channel; a stalled channel doesn't block the others
  const timers = new Map();

  function activity(entry) {
    state.activity.unshift(entry);
    state.activity.length = Math.min(state.activity.length, 1000); // History search covers everything
  }
  function setStatus(id, status, error) {
    const a = state.activity.find((x) => x.id === id);
    if (a) { a.status = status; a.error = error || undefined; }
  }
  function push(job) {
    // job: { id, channelId, payload, network, title, label, at }
    state.queue.push({ id: job.id, channelId: job.channelId, payload: job.payload, at: job.at });
    const ch = store.channel(job.channelId);
    activity({ id: job.id, network: job.network, title: job.title, label: job.label, url: job.url, channelId: job.channelId, channelName: ch ? ch.name : '', at: job.at, status: 'fila', test: job.test, ...(job.items ? { items: job.items } : {}) });
    store.saveState();
    onChange();
    return drain(job.channelId);
  }
  // On-screen only alert: skips the queue but is kept in the history.
  async function note(x) { activity({ ...x, channelId: '', channelName: '', status: 'entregue' }); store.saveState(); onChange(); }
  function drain(channelId) {
    if (busy.has(channelId)) return busy.get(channelId);
    const p = send(channelId);
    busy.set(channelId, p);
    return p;
  }
  async function send(channelId) {
    await null; // let drain register this promise before it starts
    clearTimeout(timers.get(channelId));
    try {
      for (;;) {
        const job = state.queue.find((j) => j.channelId === channelId);
        if (!job) break;
        const ch = store.channel(channelId);
        const done = (status, error) => {
          const i = state.queue.indexOf(job);
          if (i >= 0) state.queue.splice(i, 1);
          setStatus(job.id, status, error);
        };
        if (!ch) { done('falhou', 'O canal foi removido do app.'); store.saveState(); continue; }
        const out = await post(fetchFn, ch.webhookUrl, { ...job.payload, username: nameFor(store.config, ch) || job.payload.username });
        if (out.r === 'ok') { done('entregue'); ch.error = undefined; }
        else if (out.r === 'retry') {
          setStatus(job.id, 'fila', out.error);
          const t = setTimeout(() => drain(channelId), out.wait);
          if (t.unref) t.unref();
          timers.set(channelId, t);
          store.saveState();
          break;
        } else {
          done('falhou', out.error);
          if (out.r === 'gone') { ch.error = out.error; store.saveConfig(); }
          log('Aviso não entregue em', ch.name, '-', out.error);
        }
        store.saveState();
        onChange();
      }
    } finally { busy.delete(channelId); onChange(); }
  }
  const drainAll = () => Promise.all([...new Set(state.queue.map((j) => j.channelId))].map(drain));
  return { push, note, drain, drainAll };
}

// Name shown on Discord: the channel's, else the general one, else the network's (comes with the alert).
const nameFor = (config, ch) => (ch && ch.discord && ch.discord.name) || (config.discord && config.discord.name) || '';
// Discord rejects names containing "discord" or "clyde", or longer than 80 characters.
function checkName(n) {
  n = String(n || '').trim();
  if (n.length > 80) throw new Error('O nome pode ter até 80 letras.');
  if (/discord|clyde/i.test(n)) throw new Error('O Discord não aceita nomes com “Discord” ou “Clyde”.');
  return n;
}
// Avatar: Discord only accepts image links per message, so the chosen picture becomes the webhook's own avatar.
async function setAvatar(fetchFn, url, dataUri) {
  let res;
  try { res = await fetchFn(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ avatar: dataUri || null }), signal: AbortSignal.timeout(20000) }); } catch { return { ok: false, error: 'Sem conexão com o Discord.' }; }
  if (res.ok) return { ok: true };
  if (res.status === 404 || res.status === 401) return { ok: false, error: 'Este webhook foi apagado no Discord.' };
  if (res.status === 429) return { ok: false, error: 'O Discord pediu para esperar um pouco. Tente de novo em instantes.' };
  return { ok: false, error: `O Discord não aceitou a foto (erro ${res.status}).` };
}

// Reads the webhook without posting: confirms it exists and returns its name.
async function inspect(fetchFn, url) {
  let res;
  try { res = await fetchFn(url, { signal: AbortSignal.timeout(15000) }); } catch { return { ok: false, error: 'Sem conexão com o Discord.' }; }
  if (res.status === 404 || res.status === 401) return { ok: false, error: 'O Discord não achou esse webhook. Copie o link de novo.' };
  if (!res.ok) return { ok: false, error: `O Discord respondeu com erro ${res.status}. Tente de novo.` };
  const b = await res.json().catch(() => ({}));
  return { ok: true, name: b.name || '' };
}
module.exports = { setCredit, CREDIT_URL, parseMention, createQueue, buildPayload, inspect, WEBHOOK_RE, clip, nameFor, checkName, setAvatar };
