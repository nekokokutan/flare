// Pinterest without login: the site itself publishes an RSS feed per profile and per board.
const { SourceError, request, stripHtml } = require('../core/http');
const { parseFeed } = require('./rss');
const clean = (s) => encodeURIComponent(decodeURIComponent(s));
module.exports = {
  id: 'pinterest', name: 'Pinterest', color: 0xe60023, icon: 'pinterest',
  placeholder: 'perfil ou link do perfil ou pasta',
  events: [{ key: 'post', label: 'Novo pin', sample: 'Exemplo de pin novo', def: true }],
  async resolve(input, ctx) {
    const m = input.trim().match(/pinterest\.[a-z.]+\/([^/?#\s]+)(?:\/([^/?#\s]+))?/i) || input.trim().match(/^@?([\w.-]{3,40})$/);
    if (!m || m[1] === 'pin') throw new SourceError('input', 'Cole o link do perfil ou de uma pasta.');
    const folder = m[2] && !/^(_.*|pins)$/.test(m[2]) ? m[2] : '';
    const url = `https://www.pinterest.com/${clean(m[1])}/${folder ? clean(folder) + '/' : ''}`;
    const id = folder ? url.replace(/\/$/, '.rss') : url + 'feed.rss';
    const r = await request(ctx, id);
    if (r.status === 404) throw new SourceError('input', folder ? 'Não achei essa pasta no Pinterest.' : 'Não achei esse perfil no Pinterest.');
    const f = r.ok && parseFeed(r.text, r.url);
    if (!f) throw new SourceError('api', `O Pinterest respondeu com erro ${r.status}.`);
    return { id, name: f.title || m[1], url };
  },
  async poll(source, ctx) {
    const r = await request(ctx, source.target.id), f = r.ok && parseFeed(r.text, r.url);
    if (!f) throw new SourceError('api', `O Pinterest respondeu com erro ${r.status}.`);
    return f.items.map((i) => {
      const text = stripHtml(i.text).trim(), pin = (i.image || '').match(/([0-9a-f]{20,})\.\w+$/) || (i.url || '').match(/\/pin\/(\d+)/); // the pin link sometimes comes scrambled; the picture is always the same
      return { ...i, id: pin ? pin[1] : i.id, title: `${source.target.name}: novo pin`, text, image: i.image && i.image.replace('/236x/', '/736x/') };
    });
  },
};
