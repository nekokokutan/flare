// Telegram through the official site (web.telegram.org): the user signs in with the QR code in an app window, which reads the conversation list.
const { SourceError } = require('../core/http');
const { chats } = require('./scan');
module.exports = {
  id: 'telegram', name: 'Telegram', color: 0x2aabee, icon: 'telegram',
  requiresAccount: 'telegram', ownOnly: true,
  // Telegram keeps the login outside cookies: "vigia_dentro" is our own mark, set when the conversation list appears.
  site: { home: 'https://web.telegram.org/a/', login: 'https://web.telegram.org/a/', domain: 'web.telegram.org', cookie: 'vigia_dentro', probe: "!!document.querySelector('#LeftColumn,[data-testid^=\"chat-item-\"]')", staleMinutes: 45 },
  events: [
    { key: 'dm', label: 'Mensagens privadas', sample: 'Exemplo de mensagem', def: true },
    { key: 'group', label: 'Grupos e canais', sample: 'Exemplo de grupo', def: false },
  ],
  async resolve() { return { id: 'me', name: 'Minha conta', url: 'https://web.telegram.org/a/' }; },
  async poll(_source, ctx) {
    if (!ctx.sites?.telegram) throw new SourceError('api', 'O Telegram não está disponível.');
    const box = await ctx.sites.telegram.read(undefined, { list: true });
    // No conversations: normal for a new account. It's only a problem if the page isn't the conversation list, or if there were several before.
    if (!box.items.length && (box.pane === false || Object.keys(ctx.data.chats || {}).length >= 3)) throw new SourceError('api', 'Não achei as conversas do Telegram. O site pode ter mudado.');
    // Conversations muted on Telegram stay quiet here too. If the layout changes and the mark is gone, the last known state applies.
    const mute = (ctx.data.muted ??= {});
    for (const i of box.items) if (i.marks || i.muted) { if (i.muted) mute[i.url] = 1; else delete mute[i.url]; }
    return chats(box.items.filter((i) => i.dm && !mute[i.url]), (ctx.data.chats ??= {})).map((d) => {
      const group = /#-/.test(d.url);
      return { ...d, event: group ? 'group' : 'dm', title: group ? d.title.replace(/ mandou uma mensagem$/, '') : d.title };
    });
  },
};
