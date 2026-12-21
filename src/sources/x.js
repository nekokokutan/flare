// X sem token: a pessoa entra na própria conta numa janela do app e a página de notificações fica aberta.
// Para acompanhar outro perfil, basta ligar o sininho dele no X: as publicações viram notificação.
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
    const dm = ctx.events.includes('dm'), count = (r) => unread({ badges: r?.badges || [], title: 0 }).message;
    let before = 0, box = null, boxError = null;
    if (dm) {
      // Olha o número de não lidas ANTES de abrir as mensagens: abrir a caixa pode zerar esse número.
      before = count(await ctx.sites.x.read());
      try { box = await ctx.sites.x.read(INBOX, { list: true }); } catch (e) { if (e.kind === 'auth') throw e; boxError = e; }
    }
    // As notificações ficam por último: a guia descansa nelas, e o número de mensagens do menu avisa na hora quando chega DM.
    const page = await ctx.sites.x.read(undefined, { list: rest.length > 0, maxAge: 45000 });
    if (rest.length) out.push(...pickNew(page.items, (k) => ctx.seen('x:' + k)).map(toItem));
    if (dm) {
      const after = count(page), last = ctx.data.dms;
      const more = typeof last === 'number' ? Math.max(0, before - last) + Math.max(0, after - before) : 0;
      ctx.data.dms = after;
      const names = (b) => (b?.items[0]?.dm ? chats(b.items, (ctx.data.chats ??= {})) : b ? directs(b.items, ctx.seen, 'xdm:', (ctx.data.talks ??= {})) : []).map((d) => ({ ...d, url: d.url || INBOX }));
      let named = names(box);
      // Chegou entre uma leitura e outra: olha a lista mais uma vez, para dizer quem foi.
      if (more && box?.items[0]?.dm && !named.length) named = names(await ctx.sites.x.read(INBOX, { list: true, maxAge: 1 }).catch(() => null));
      out.push(...named);
      // A lista não contou a novidade (chat trancado, pedido de mensagem, visual novo): o número de não lidas avisa assim mesmo.
      if (more && !named.some((d) => !d.quiet)) out.push({ event: 'dm', id: String(Date.now()), title: more === 1 ? 'Nova mensagem no X' : `${more} mensagens novas no X`, url: INBOX, when: Date.now() });
      if (box?.locked) {
        ctx.note?.({ text: 'Avisos de DM parados: falta o código do chat.', page: INBOX });
        // Abre a tela do código sozinho, no máximo uma vez por dia. Depois disso, o botão "Abrir…" continua no app.
        if (!(Date.now() - ctx.data.pinAt < 864e5)) { ctx.data.pinAt = Date.now(); ctx.sites.x.askPin?.(INBOX); }
      } else if (box?.items.length) delete ctx.data.pinAt;
      const trace = JSON.stringify({ trancado: !!box?.locked, conversas: box?.items.length ?? -1, naoLidas: [before, after], ...box?.shape });
      if (trace !== lastTrace) { lastTrace = trace; ctx.log?.('X mensagens:', trace); }
      if (boxError && !rest.length) throw boxError;
    }
    return out;
  },
};
