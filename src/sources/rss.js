// Any site with RSS or Atom: blogs, Mastodon, podcasts, GitHub releases...
const { XMLParser } = require('fast-xml-parser');
const { SourceError, request, decode, stripHtml } = require('../core/http');
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', processEntities: false, parseTagValue: false, cdataPropName: undefined });
const arr = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
const txt = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v['#text'] || '' : Array.isArray(v) ? txt(v[0]) : v || '');
const abs = (u, base) => { try { return new URL(decode(u), base).href; } catch { return undefined; } };

function parseFeed(xml, base) {
  let d;
  try { d = parser.parse(xml); } catch { return null; }
  const rss = d.rss?.channel || (d['rdf:RDF'] && { ...d['rdf:RDF'].channel, item: d['rdf:RDF'].item });
  const atom = d.feed;
  if (!rss && !atom) return null;
  const pickLink = (l) => (arr(l).find((x) => typeof x === 'string' || !x['@rel'] || x['@rel'] === 'alternate') ?? arr(l)[0]);
  const href = (l) => { const x = pickLink(l); return abs(typeof x === 'string' ? x : x?.['@href'] || x?.['#text'], base); };
  const items = arr(rss ? rss.item : atom.entry).slice(0, 50).map((e) => {
    const body = txt(e['content:encoded']) || txt(e.content) || txt(e.description) || txt(e.summary);
    const media = arr(e['media:content'])[0] || arr(e['media:group'])[0]?.['media:content'] || {};
    const enc = arr(e.enclosure).find((x) => /^image\//.test(x['@type'] || ''));
    const img = /^image/.test(media['@type'] || media['@medium'] || '') ? media['@url'] : enc?.['@url'] || arr(e['media:thumbnail'])[0]?.['@url'] || (decode(body).match(/<img[^>]+src=["']([^"']+)/i) || [])[1];
    const url = href(e.link);
    const text = stripHtml(body);
    return { event: 'post', id: txt(e.guid) || txt(e.id) || url || txt(e.title), title: stripHtml(txt(e.title)) || text.split('\n')[0].slice(0, 120) || 'Nova publicação', text: text.slice(0, 400), url, image: img && abs(img, base), when: txt(e.pubDate) || txt(e.published) || txt(e.updated) || txt(e['dc:date']) || undefined };
  });
  const c = rss || atom;
  const pic = txt(c.image?.url) || txt(c.logo) || txt(c.icon);
  return { title: stripHtml(txt(c.title)), link: href(c.link), image: pic ? abs(pic, base) : '', items };
}

module.exports = {
  id: 'rss', name: 'Site ou blog', color: 0xff9500, icon: 'rss', parseFeed,
  placeholder: 'https://site.com ou link do RSS',
  events: [{ key: 'post', label: 'Nova publicação', sample: 'Exemplo de publicação nova', def: true }],
  async resolve(input, ctx) {
    let s = input.trim();
    const masto = s.match(/^@?([\w.]+)@([\w.-]+\.\w+)$/); // Mastodon's @user@server
    if (masto) s = `https://${masto[2]}/@${masto[1]}.rss`;
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    try { new URL(s); } catch { throw new SourceError('input', 'Esse endereço não é válido.'); }
    let r = await request(ctx, s);
    let f = r.ok && parseFeed(r.text, r.url);
    // A shop's product page (WooCommerce, Shopify) also links the store's feed, but the person wants the price:
    // with a price in the page's own data, answer as a site without RSS, so the page itself is watched.
    if (!f && r.ok && require('./page').priceOf(r.text, [])?.from === 'data') throw new SourceError('input', 'Esse site não oferece RSS.');
    if (!f && r.ok) {
      const tag = (r.text.match(/<link[^>]+>/gi) || []).find((t) => /application\/(rss|atom)\+xml/i.test(t));
      const u = tag && abs((tag.match(/href=["']([^"']+)/i) || [])[1], r.url);
      if (u) { r = await request(ctx, u); s = u; f = r.ok && parseFeed(r.text, r.url); }
    }
    if (!f) throw new SourceError('input', 'Esse site não oferece RSS.');
    return { id: s, name: f.title || new URL(s).hostname, avatar: f.image, url: f.link || s };
  },
  async poll(source, ctx) {
    const r = await request(ctx, source.target.id);
    if (!r.ok) throw new SourceError('api', `O site respondeu com erro ${r.status}.`);
    const f = parseFeed(r.text, r.url);
    if (!f) throw new SourceError('api', 'O site parou de devolver um RSS válido.');
    return f.items;
  },
};
