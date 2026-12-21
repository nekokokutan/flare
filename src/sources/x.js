// X sem token: a pessoa entra na própria conta numa janela do app e a página de notificações fica aberta.
// Para acompanhar outro perfil, basta ligar o sininho dele no X: as publicações viram notificação.
const { SourceError } = require('../core/http');
const { pickNew, classify, directs, unread } = require('./scan');

const INBOX = 'https://x.com/messages';
const RULES = [
  ['follow', /(seguiu|seguiram|começou a seguir|começaram a seguir|followed)/i],
  ['like', /(curtiu|curtiram|gostou|gostaram|repostou|repostaram|republicou|republicaram|liked|reposted|retweeted)/i],
  ['mention', /(respondeu|mencionou|citou|replied|mentioned|quoted|em resposta|replying)/i],
];
function toItem(n) {
  let event = classify(`${n.title} ${n.text}`, RULES);
  if (event === 'other' && /\/status\/\d+/.test(n.url || '')) event = 'mention'; // publicação de alguém falando com você
  return { event, title: n.title || 'Nova notificação', text: n.text, url: n.url || 'https://x.com/notifications', avatar: n.avatar, id: n.key, key: 'x:' + n.key, when: n.when, quiet: n.quiet };
}
module.exports = {
  id: 'x', name: 'X (Twitter)', color: 0x000000, icon: 'x', toItem,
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
    let box = null, boxError = null;
    if (ctx.events.includes('dm')) try { box = await ctx.sites.x.read(INBOX, { list: true }); } catch (e) { if (e.kind === 'auth') throw e; boxError = e; }
    // As notificações ficam por último: a guia descansa nelas, e o número de mensagens do menu avisa na hora quando chega DM.
    const page = await ctx.sites.x.read(undefined, { list: rest.length > 0, maxAge: 45000 });
    if (rest.length) out.push(...pickNew(page.items, (k) => ctx.seen('x:' + k)).map(toItem));
    if (ctx.events.includes('dm')) {
      const n = unread({ badges: page.badges || [], title: 0 }).message, last = ctx.data.dms;
      ctx.data.dms = n;
      if (box && box.items.length) out.push(...directs(box.items, ctx.seen, 'xdm:').map((d) => ({ ...d, url: d.url || INBOX })));
      // Chat trancado pelo código, ou lista que não abriu: pelo menos o número de não lidas avisa.
      else if (typeof last === 'number' && n > last) out.push({ event: 'dm', id: String(Date.now()), title: n - last === 1 ? 'Nova mensagem no X' : `${n - last} mensagens novas no X`, url: INBOX, when: Date.now() });
      if (box?.locked) ctx.note?.({ text: 'O X pede o código do chat para mostrar quem mandou.', page: INBOX });
      if (boxError && !rest.length) throw boxError;
    }
    return out;
  },
};
