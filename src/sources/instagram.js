// Instagram without a token: the user signs in to their own account in an app window, which watches the unread counts.
const { SourceError } = require('../core/http');
const { unread, directs } = require('./scan');
const TEXT = {
  message: { url: 'https://www.instagram.com/direct/inbox/', one: 'Conversa nova no Instagram', many: (n) => `${n} conversas não lidas no Instagram` },
  activity: { url: 'https://www.instagram.com/', one: 'Novidade no Instagram', many: (n) => `${n} novidades no Instagram` },
};
module.exports = {
  id: 'instagram', name: 'Instagram', color: 0xff0069, icon: 'instagram',
  requiresAccount: 'instagram', ownOnly: true,
  site: { home: 'https://www.instagram.com/', login: 'https://www.instagram.com/accounts/login/', domain: 'instagram.com', cookie: 'sessionid', staleMinutes: 45 },
  events: [
    { key: 'message', label: 'Mensagens diretas (DM)', sample: 'Exemplo de DM', def: true },
    { key: 'activity', label: 'Curtidas, comentários e seguidores', sample: 'Exemplo de notificação', def: true },
  ],
  async resolve() { return { id: 'me', name: 'Minha conta', url: 'https://www.instagram.com/' }; },
  async poll(_source, ctx) {
    if (!ctx.sites?.instagram) throw new SourceError('api', 'O Instagram não está disponível.');
    const out = [];
    let counts = ['message', 'activity'];
    if (ctx.events.includes('message')) {
      // Inbox: tells who sent it and what. If the list doesn't appear, falls back to the unread count.
      const box = await ctx.sites.instagram.read('https://www.instagram.com/direct/inbox/', { list: true }).catch((e) => { if (e.kind === 'auth') throw e; return null; });
      if (box && box.items.length) {
        counts = ['activity'];
        out.push(...directs(box.items, ctx.seen, 'igdm:').map((d) => ({ ...d, event: 'message', url: d.url || TEXT.message.url })));
      }
    }
    const u = ctx.events.includes('activity') || counts.includes('message') ? unread(await ctx.sites.instagram.read()) : { message: 0, other: 0 };
    const now = { message: u.message, activity: u.other };
    const last = (ctx.data.unread ??= {});
    for (const k of counts) {
      // Only alerts when the count goes up; reading on the phone lowers it, and then there is nothing to report.
      if (typeof last[k] === 'number' && now[k] > last[k]) out.push({ event: k, id: String(Date.now()), title: now[k] === 1 ? TEXT[k].one : TEXT[k].many(now[k]), url: TEXT[k].url, when: Date.now() });
      last[k] = now[k];
    }
    return out;
  },
};
