// Telegram pelo site oficial (web.telegram.org): a pessoa entra com o QR code numa janela do app, que lê a lista de conversas.
const { SourceError } = require('../core/http');
const { chats } = require('./scan');
module.exports = {
  id: 'telegram', name: 'Telegram', color: 0x2aabee, icon: 'telegram',
  requiresAccount: 'telegram', ownOnly: true,
  // O Telegram guarda o login fora dos cookies: "vigia_dentro" é uma marca nossa, posta quando a lista de conversas aparece.
  site: { home: 'https://web.telegram.org/a/', login: 'https://web.telegram.org/a/', domain: 'web.telegram.org', cookie: 'vigia_dentro', probe: "!!document.querySelector('#LeftColumn,[data-testid^=\"chat-item-\"]')", staleMinutes: 45 },
  events: [
    { key: 'dm', label: 'Mensagens privadas', sample: 'Exemplo de mensagem', def: true },
    { key: 'group', label: 'Grupos e canais', sample: 'Exemplo de grupo', def: false },
  ],
  async resolve() { return { id: 'me', name: 'Minha conta', url: 'https://web.telegram.org/a/' }; },
  async poll(_source, ctx) {
    if (!ctx.sites?.telegram) throw new SourceError('api', 'O Telegram não está disponível.');
    const box = await ctx.sites.telegram.read(undefined, { list: true });
    // Conversa silenciada no Telegram também fica quieta aqui.
    return chats(box.items.filter((i) => i.dm && !i.muted), (ctx.data.chats ??= {})).map((d) => {
      const group = /#-/.test(d.url);
      return { ...d, event: group ? 'group' : 'dm', title: group ? d.title.replace(/ mandou uma mensagem$/, '') : d.title };
    });
  },
};
