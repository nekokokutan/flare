// VGen has no public API: reads the account's own notifications, through the window where the user signed in.
// The functions here are pure (no Electron); the window is in src/vgen-window.js.
const { SourceError } = require('../core/http');

function findKey(obj, re, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 4) return null;
  for (const [k, v] of Object.entries(obj)) if (re.test(k) && (typeof v === 'string' || typeof v === 'number') && String(v).trim()) return String(v).trim();
  for (const v of Object.values(obj)) if (v && typeof v === 'object') { const r = findKey(v, re, depth + 1); if (r) return r; }
  return null;
}
const COMMISSION_RE = /commission|order|request|quote|payment|paid|invoice|deliver|tip/i;

function describe(n) {
  const cat = String(n.notificationCategory || n.category || '').toUpperCase();
  const user = (Array.isArray(n.users) && n.users[0]) || null;
  const who = user?.displayName || user?.username || findKey(n, /^(sender|from|actor|client|buyer)?_?(display_?name|username)$/i);
  const commission = (Array.isArray(n.commissions) && n.commissions[0]) || null;
  const cid = findKey(commission, /^commission_?id$/i) || findKey(n, /^(related_?)?commission_?id$/i);
  const service = findKey(commission, /^(service_?name|title|name)$/i) || findKey(n, /^(service|product)_?name$/i);
  const ready = ['title', 'text', 'message', 'body', 'content', 'description'].map((k) => n[k]).find((v) => typeof v === 'string' && v.trim());
  const isCommission = cat === 'ARTIST' || cat === 'MY_REQUESTS' || !!commission || (!cat && COMMISSION_RE.test(String(n.type || '')));
  const event = isCommission ? 'commission' : cat === 'SHOP' || cat === 'MY_ORDERS' ? 'shop' : 'other';
  const q = cid ? '?commission=' + encodeURIComponent(cid) : '';
  const url = cat === 'MY_REQUESTS' ? 'https://vgen.co/my-requests' + q
    : isCommission ? 'https://vgen.co/creator/commissions' + q
    : cat === 'SHOP' ? 'https://vgen.co/creator/orders'
    : cat === 'MY_ORDERS' ? 'https://vgen.co/my-orders'
    : user?.username ? `https://vgen.co/${encodeURIComponent(user.username)}` : 'https://vgen.co/';
  const w = who || '';
  const title = cat === 'MY_REQUESTS' ? (w ? `Novidade no seu pedido com ${w}` : 'Novidade no seu pedido')
    : isCommission ? (w ? `Comissão: novidade de ${w}` : 'Comissão nova ou atualizada')
    : cat === 'SHOP' ? (w ? `${w}: pedido na sua loja` : 'Pedido na sua loja')
    : cat === 'MY_ORDERS' ? 'Novidade na sua compra'
    : w ? `Novidade de ${w}` : 'Nova notificação';
  return { event, title, text: [ready, service && `Serviço: **${service}**`].filter(Boolean).join('\n'), url, author: w || undefined, avatar: user?.avatarURL };
}

// The notification list, even if it is ever nested in another field.
const listOf = (b) => (Array.isArray(b) ? b : ['notifications', 'data', 'items', 'results', 'latest'].map((k) => b?.[k]).find(Array.isArray) || null);

// A chat frame -> alert (or null). st keeps what was already seen.
function readChatFrame(ev, st) {
  if (!ev || typeof ev.type !== 'string') return null;
  const total = ev.me?.total_unread_count ?? ev.total_unread_count;
  if (ev.type === 'health.check' && ev.me) {
    st.myId = ev.me.id || st.myId;
    const prev = st.lastChatUnread;
    if (typeof total !== 'number') return null;
    st.lastChatUnread = total;
    if (typeof prev !== 'number' || total <= prev) return null;
    const d = total - prev;
    return { event: 'message', id: 'lote-' + Date.now(), title: d === 1 ? 'Você recebeu 1 mensagem' : `Você recebeu ${d} mensagens`, text: 'Chegaram enquanto o app estava fechado.', url: 'https://vgen.co/?chat=', when: Date.now() };
  }
  if (ev.type === 'message.new' || ev.type === 'notification.message_new') {
    const msg = ev.message || {};
    const from = msg.user || ev.user || {};
    if (typeof total === 'number') st.lastChatUnread = total;
    if (st.myId && from.id === st.myId) return null;
    // System frame, without sender or content: the real message comes in another one. Alerting would repeat it as "Someone".
    if (!from.id && !from.name && !from.username && !msg.text && !msg.attachments?.length) return null;
    st.seenMessageIds ??= [];
    if (msg.id) {
      if (st.seenMessageIds.includes(msg.id)) return null;
      st.seenMessageIds = [...st.seenMessageIds, msg.id].slice(-500);
    }
    const name = from.name || from.username || 'Alguém';
    return { event: 'message', id: msg.id, title: `${name} mandou uma mensagem`, text: msg.text || (msg.attachments?.length ? `${msg.attachments.length} anexo(s)` : ''), url: from.id ? `https://vgen.co/?chat=${encodeURIComponent(from.id)}` : 'https://vgen.co/', author: name, avatar: from.image, when: msg.created_at || Date.now() };
  }
  if (ev.type === 'notification.mark_read' && typeof total === 'number') st.lastChatUnread = total;
  return null;
}

// Conversation list the site downloads when opening: tells who sent what while the page was closed.
function readChannels(body, st, now = Date.now()) {
  const list = body && Array.isArray(body.channels) ? body.channels : [], out = [];
  if (!list.length) return out;
  const first = !st.chatAt, since = st.chatAt || now;
  let top = since;
  st.seenMessageIds ??= [];
  for (const c of list) {
    const read = (c.read || []).find((r) => r.user?.id === st.myId);
    for (const m of c.messages || []) {
      const at = +new Date(m.created_at || 0), from = m.user || {};
      if (!m.id || !at || m.type === 'system' || m.type === 'deleted') continue;
      if (at > top) top = at;
      if (first || !st.myId || from.id === st.myId || at <= since || st.seenMessageIds.includes(m.id)) continue;
      st.seenMessageIds.push(m.id);
      if (read && at <= +new Date(read.last_read || 0)) continue; // already read elsewhere
      const name = from.name || from.username || 'Alguém';
      out.push({ event: 'message', id: m.id, title: `${name} mandou uma mensagem`, text: m.text || (m.attachments?.length ? `${m.attachments.length} anexo(s)` : ''), url: from.id ? `https://vgen.co/?chat=${encodeURIComponent(from.id)}` : 'https://vgen.co/', author: name, avatar: from.image, when: m.created_at });
    }
  }
  st.seenMessageIds = st.seenMessageIds.slice(-500);
  st.chatAt = top;
  return out;
}

module.exports = {
  id: 'vgen', name: 'VGen', color: 0xb8ff26, icon: 'vgen', describe, readChatFrame, readChannels, listOf,
  requiresAccount: 'vgen', ownOnly: true,
  events: [
    { key: 'commission', label: 'Comissões e pedidos', sample: 'Exemplo de comissão', def: true, through: true },
    { key: 'message', label: 'Mensagens do chat', sample: 'Exemplo de mensagem', def: true },
    { key: 'due', label: 'Prazo de entrega', sample: 'A comissão de Ana vence em 2 dias', def: true, desk: true },
    { key: 'waiting', label: 'Cliente sem resposta', sample: 'João mandou mensagem há 5 h e você não abriu', def: true, desk: true },
    { key: 'open', label: 'Vagas de artistas', sample: 'Ana abriu vagas para comissão', def: true, desk: true },
    { key: 'shop', label: 'Loja e compras', sample: 'Exemplo de pedido na loja', def: true },
    { key: 'other', label: 'Outras notificações', sample: 'Exemplo de notificação' },
  ],
  async resolve() { return { id: 'me', name: 'Minha conta', url: 'https://vgen.co/' }; },
  async poll(_source, ctx) {
    if (!ctx.vgen) throw new SourceError('api', 'O VGen não está disponível.');
    const list = await ctx.vgen.notifications();
    return list.filter((n) => n.isUnread !== false).map((n) => {
      const id = n.notificationID || n.id || n._id || JSON.stringify(n).slice(0, 200);
      return { ...describe(n), id, key: 'n:' + id, when: n.created };
    });
  },
};
