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
    // Sem nenhuma conversa: conta nova é assim mesmo. Só é problema se a tela não é a de conversas, ou se já havia várias.
    if (!box.items.length && (box.pane === false || Object.keys(ctx.data.chats || {}).length >= 3)) throw new SourceError('api', 'Não achei as conversas do Telegram. O site pode ter mudado.');
    // Conversa silenciada no Telegram também fica quieta aqui. Se o visual mudar e a marca sumir, vale a última vez que ela foi vista.
    const mute = (ctx.data.muted ??= {});
    for (const i of box.items) if (i.marks || i.muted) { if (i.muted) mute[i.url] = 1; else delete mute[i.url]; }
    return chats(box.items.filter((i) => i.dm && !mute[i.url]), (ctx.data.chats ??= {})).map((d) => {
      const group = /#-/.test(d.url);
      return { ...d, event: group ? 'group' : 'dm', title: group ? d.title.replace(/ mandou uma mensagem$/, '') : d.title };
    });
  },
};
