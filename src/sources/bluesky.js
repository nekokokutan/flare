const { SourceError, getJson } = require('../core/http');
const API = 'https://public.api.bsky.app/xrpc/';
module.exports = {
  id: 'bluesky', name: 'Bluesky', color: 0x1185fe, icon: 'bluesky',
  placeholder: 'pessoa.bsky.social',
  events: [{ key: 'post', label: 'Nova publicação', sample: 'Exemplo de publicação nova', def: true }],
  async resolve(input, ctx) {
    let h = (input.match(/bsky\.app\/profile\/([^/?#\s]+)/) || [, input.trim().replace(/^@/, '')])[1];
    if (!h.includes('.') && !h.startsWith('did:')) h += '.bsky.social';
    const r = await getJson(ctx, `${API}app.bsky.actor.getProfile?actor=${encodeURIComponent(h)}`);
    if (r.status === 400 || r.status === 404) throw new SourceError('input', 'Não achei esse perfil no Bluesky.');
    if (!r.ok) throw new SourceError('api', `O Bluesky respondeu com erro ${r.status}.`);
    return { id: r.body.did, name: r.body.displayName || r.body.handle, handle: '@' + r.body.handle, avatar: r.body.avatar, url: `https://bsky.app/profile/${r.body.handle}` };
  },
  async poll(source, ctx) {
    const r = await getJson(ctx, `${API}app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(source.target.id)}&filter=posts_no_replies&limit=20`);
    if (!r.ok) throw new SourceError(r.status === 400 ? 'input' : 'api', r.status === 400 ? 'Este perfil do Bluesky não está mais disponível.' : `O Bluesky respondeu com erro ${r.status}.`);
    return (r.body.feed || []).filter((f) => !f.reason && f.post.author.did === source.target.id).map(({ post: p }) => ({
      event: 'post', id: p.uri, title: `${source.target.name} publicou`, text: p.record?.text || '', when: p.indexedAt,
      url: `https://bsky.app/profile/${p.author.handle}/post/${p.uri.split('/').pop()}`,
      image: p.embed?.images?.[0]?.fullsize || p.embed?.external?.thumb || p.embed?.thumbnail || p.embed?.media?.images?.[0]?.fullsize,
    }));
  },
};
