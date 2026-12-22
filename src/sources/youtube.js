// YouTube without a key. Videos and Shorts: the channel's public RSS. Live: the channel's /live page.
// Comments on your channel: YouTube Studio opened with your login, read by the generic reader.
const { XMLParser } = require('fast-xml-parser');
const { SourceError, request, decode } = require('../core/http');
const { pickNew } = require('./scan');
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', processEntities: false, parseTagValue: false });
const arr = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);

function parseInput(input) {
  const s = input.trim();
  const id = s.match(/(?:channel\/|^)(UC[\w-]{22})(?:[/?#]|$)/);
  if (id) return { id: id[1] };
  const h = s.match(/youtube\.com\/(@[^/?#\s]+|c\/[^/?#\s]+|user\/[^/?#\s]+)/i);
  if (h) return { path: h[1] };
  if (/^@?[^\s/@]+$/.test(s)) return { path: '@' + s.replace(/^@/, '') };
  throw new SourceError('input', 'Cole o link do canal ou o @ dele.');
}

// The channel's /live page points to the live video when there is one. Only "isLive":true counts (scheduled doesn't).
function parseLivePage(html) {
  const id = (html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/) || [])[1];
  if (!id || !/"isLive":true/.test(html)) return null;
  const og = (k) => decode((html.match(new RegExp(`<meta property="og:${k}" content="([^"]*)"`)) || [])[1]);
  return { id, title: og('title'), image: og('image') };
}
const UA = { 'Accept-Language': 'pt-BR' };
module.exports = {
  id: 'youtube', name: 'YouTube', color: 0xff0000, icon: 'youtube', parseLivePage,
  placeholder: '@canal ou link do canal', optionalAccount: 'youtube',
  site: { domain: 'youtube.com', cookie: 'LOGIN_INFO', login: 'https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fstudio.youtube.com%2F', home: 'https://studio.youtube.com/', staleMinutes: 45 },
  events: [
    { key: 'video', label: 'Novo vídeo', sample: 'Exemplo de vídeo novo', def: true },
    { key: 'short', label: 'Novo Short', sample: 'Exemplo de Short novo', def: true },
    { key: 'live', label: 'Entrou ao vivo', sample: 'Exemplo de live', def: true },
    { key: 'comment', label: 'Novo comentário (canal seu)', sample: 'Exemplo de comentário', needs: 'youtube' },
  ],
  async resolve(input, ctx) {
    const p = parseInput(input);
    const r = await request(ctx, `https://www.youtube.com/${p.id ? 'channel/' + p.id : encodeURI(decodeURI(p.path))}`, { headers: UA });
    if (r.status === 404) throw new SourceError('input', 'Não achei esse canal no YouTube.');
    if (!r.ok) throw new SourceError('api', `O YouTube respondeu com erro ${r.status}.`);
    const id = (r.text.match(/feeds\/videos\.xml\?channel_id=(UC[\w-]{22})/) || r.text.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/) || [])[1];
    if (!id) throw new SourceError('input', 'Esse link não parece ser de um canal.');
    const og = (k) => decode((r.text.match(new RegExp(`<meta property="og:${k}" content="([^"]*)"`)) || [])[1]);
    return { id, name: og('title') || input, avatar: og('image') || undefined, url: `https://www.youtube.com/channel/${id}` };
  },
  async poll(source, ctx) {
    const out = [];
    const want = (k) => ctx.events.includes(k);
    const kinds = (ctx.data.kinds ??= {}); // id -> 'video' | 'live' (a live or premiere doesn't become a "new video")
    if (want('live')) try {
      const r = await request(ctx, `https://www.youtube.com/channel/${source.target.id}/live`, { headers: UA });
      if (!r.ok) throw new SourceError('api', `O YouTube respondeu com erro ${r.status}.`);
      const live = parseLivePage(r.text);
      if (live) { kinds[live.id] = 'live'; out.push({ event: 'live', live: true, id: live.id, title: live.title || `${source.target.name} está ao vivo`, text: 'Está ao vivo agora.', url: `https://www.youtube.com/watch?v=${live.id}`, image: live.image }); }
    } catch (e) { ctx.fail(['live'], e); }
    if (want('video') || want('short')) {
      const r = await request(ctx, `https://www.youtube.com/feeds/videos.xml?channel_id=${source.target.id}`);
      if (!r.ok) throw new SourceError('api', r.status === 404 ? 'O YouTube não devolveu a lista de vídeos deste canal.' : `O YouTube respondeu com erro ${r.status}.`);
      const entries = arr(parser.parse(r.text).feed?.entry).map((e) => {
        const g = e['media:group'] || {};
        return {
          id: e['yt:videoId'], title: decode(e.title), when: e.published,
          url: decode(arr(e.link)[0]?.['@href']), text: decode(typeof g['media:description'] === 'string' ? g['media:description'] : '').slice(0, 280),
          image: g['media:thumbnail']?.['@url'],
        };
      });
      for (const e of entries) {
        if (e.url.includes('/shorts/')) { out.push({ ...e, event: 'short' }); continue; }
        // Video not seen yet: its page tells whether it is a live or premiere. One request per new video, only once.
        if (!kinds[e.id] && !ctx.seen(`video:${e.id}`) && ctx.isReady('video')) {
          const w = await request(ctx, `https://www.youtube.com/watch?v=${e.id}`, { headers: UA }).catch(() => null);
          if (w && w.ok) kinds[e.id] = /"isLiveContent":true/.test(w.text) ? 'live' : 'video';
        }
        if (kinds[e.id] !== 'live') out.push({ ...e, event: 'video' });
      }
      const keep = new Set(entries.map((e) => e.id));
      for (const id of Object.keys(kinds)) if (!keep.has(id) && kinds[id] !== 'live') delete kinds[id];
    }
    if (want('comment')) try {
      const site = ctx.sites?.youtube;
      if (!site) throw new SourceError('api', 'O YouTube Studio não está disponível.');
      const r = await site.read(`https://studio.youtube.com/channel/${source.target.id}/comments/inbox`, { list: true });
      if (!r.url.includes(source.target.id)) throw new SourceError('input', 'Esse canal não é da conta em que você entrou no YouTube.');
      for (const n of pickNew(r.items, (k) => ctx.seen('yc:' + k))) out.push({ event: 'comment', id: n.key, key: 'yc:' + n.key, title: n.title ? `${n.title} comentou` : 'Novo comentário', text: n.text, avatar: n.avatar, url: n.url || `https://studio.youtube.com/channel/${source.target.id}/comments/inbox`, quiet: n.quiet });
    } catch (e) { ctx.fail(['comment'], e); }
    return out;
  },
};
