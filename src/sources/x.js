// X without a token: the user signs in to their own account in an app window and the notifications page stays open.
// To follow another profile, turn on its bell on X: its posts become notifications.
const { SourceError } = require('../core/http');
const { pickNew, classify, directs, chats, unread } = require('./scan');

let lastTrace = '';
const INBOX = 'https://x.com/messages';
const RULES = [
  ['follow', /(seguiu|seguiram|começou a seguir|começaram a seguir|followed)/i],
  ['like', /(curtiu|curtiram|gostou|gostaram|repostou|repostaram|republicou|republicaram|liked|reposted|retweeted)/i],
  ['mention', /(respondeu|mencionou|citou|replied|mentioned|quoted|em resposta|replying)/i],
];
function toItem(n) {
  let event = classify(`${n.title} ${n.text}`, RULES);
  if (event === 'other' && /\/status\/\d+/.test(n.url || '')) event = 'mention'; // a post from someone talking to you
  return { event, title: n.title || 'Nova notificação', text: n.text, url: n.url || 'https://x.com/notifications', avatar: n.avatar, id: n.key, key: 'x:' + n.key, when: n.when, quiet: n.quiet };
}
module.exports = {
  id: 'x', name: 'X (Twitter)', color: 0xe7e9ea, icon: 'x', toItem,
  requiresAccount: 'x', ownOnly: true,
  site: { home: 'https://x.com/notifications', login: 'https://x.com/login', domain: 'x.com', cookie: 'auth_token', staleMinutes: 30 },
  events: [
    { key: 'dm', label: 'Mensagens diretas (DM)', sample: 'Exemplo de DM', def: true },
    { key: 'mention', label: 'Respostas e menções', sample: 'Exemplo de resposta', def: true },
    { key: 'follow', label: 'Novo seguidor', sample: 'Exemplo de seguidor', def: true },
    { key: 'like', label: 'Curtidas e reposts', sample: 'Exemplo de curtida', def: true },
    { key: 'other', label: 'Outras notificações', sample: 'Exemplo de notificação', def: true },
  ],
  async resolve() { return { id: 'me', name: 'Minha conta', url: 'https://x.com/notifications' }; },
  async poll(_source, ctx) {
    if (!ctx.sites?.x) throw new SourceError('api', 'O X não está disponível.');
    const out = [];
    const rest = ['mention', 'follow', 'like', 'other'].filter((k) => ctx.events.includes(k));
    const dm = ctx.events.includes('dm'), count = (r) => unread({ badges: r?.badges || [], title: 0 }).message;
    let box = null, boxError = null, page = null, pageError = null;
    // One visit to the notifications (which also show the message count) and one to the messages. Opening the inbox may reset the count, so it goes last.
    // One part failing doesn't silence the other.
    try { page = await ctx.sites.x.read(undefined, { list: rest.length > 0 }); } catch (e) { if (e.kind === 'auth' || !dm) throw e; pageError = e; }
    if (dm) {
      try { box = await ctx.sites.x.read(INBOX, { list: true }); } catch (e) { if (e.kind === 'auth') throw e; boxError = e; }
    }
    if (pageError && !box) throw pageError;
    if (rest.length && pageError) ctx.fail?.(rest, pageError);
    if (rest.length && page) out.push(...pickNew(page.items, (k) => ctx.seen('x:' + k)).map(toItem));
    if (dm) {
      const last = ctx.data.dms, unreadNow = page ? count(page) : last;
      // With the chat list on screen, each conversation's badge decides. The count is used when none has a badge (or X changed the mark).
      const dots = !!box?.items.some((i) => i.dm && i.unread);
      const more = typeof last === 'number' && !dots ? Math.max(0, unreadNow - last) : 0;
      ctx.data.dms = unreadNow;
      // The chat marks are gone and the read fell back to the generic one: what was already known doesn't become new.
      const one = (s) => (s || '').replace(/\s+/g, ' ').trim();
      if (box?.items.length && !box.items[0].dm && !Object.keys(ctx.data.talks ??= {}).length) for (const i of box.items) if (one(ctx.data.chats?.[i.url]?.t) && one(i.text).includes(one(ctx.data.chats[i.url].t))) ctx.data.talks[i.url] = i.key;
      const names = (b) => (b?.items[0]?.dm ? chats(b.items, (ctx.data.chats ??= {})) : b ? directs(b.items, ctx.seen, 'xdm:', (ctx.data.talks ??= {})) : []).map((d) => ({ ...d, url: d.url || INBOX }));
      const named = names(box);
      out.push(...named);
      // The list missed the news (locked chat, message request, new layout): the unread count alerts anyway.
      if (more && !named.some((d) => !d.quiet)) out.push({ event: 'dm', id: String(Date.now()), title: more === 1 ? 'Nova mensagem no X' : `${more} mensagens novas no X`, url: INBOX, when: Date.now() });
      if (box?.locked) {
        ctx.note?.({ text: 'Avisos de DM parados: falta o código do chat.', page: INBOX });
        // Opens the code screen by itself, at most once a day. After that, the "Open…" button stays in the app.
        if (!(Date.now() - ctx.data.pinAt < 864e5) && !ctx.busy?.()) { ctx.data.pinAt = Date.now(); ctx.sites.x.askPin?.(INBOX); }
      } else if (box?.items.length) delete ctx.data.pinAt;
      const trace = JSON.stringify({ trancado: !!box?.locked, conversas: box?.items.length ?? -1, naoLidas: unreadNow, ...box?.shape });
      if (trace !== lastTrace) { lastTrace = trace; ctx.log?.('X mensagens:', trace); }
      if (boxError) { if (ctx.fail) ctx.fail(['dm'], boxError); else throw boxError; }
    }
    return out;
  },
};
