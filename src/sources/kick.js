const { SourceError, getJson } = require('../core/http');
async function login(ctx, id, secret) {
  const r = await getJson(ctx, 'https://id.kick.com/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }).toString() });
  if (!r.ok || !r.body?.access_token) throw new SourceError(r.status >= 500 ? 'api' : 'auth', r.status >= 500 ? 'O Kick está fora do ar.' : 'O Kick não aceitou o Client ID e o Client Secret.');
  return { token: r.body.access_token, until: Date.now() + (Number(r.body.expires_in) || 3600) * 1000 - 60000 };
}
async function channel(ctx, slug, retry = true) {
  const s = ctx.secrets.kick;
  if (!s) throw new SourceError('auth', 'Falta conectar o Kick em Contas.');
  if (!s.token || Date.now() > s.until) { Object.assign(s, await login(ctx, s.id, s.secret)); ctx.saveSecrets(); }
  const r = await getJson(ctx, `https://api.kick.com/public/v1/channels?slug=${encodeURIComponent(slug)}`, { headers: { Authorization: `Bearer ${s.token}` } });
  if (r.status === 401 && retry) { s.token = null; return channel(ctx, slug, false); }
  if (r.status === 429) throw new SourceError('limit', 'O Kick pediu para esperar um pouco.');
  if (!r.ok) throw new SourceError(r.status === 401 || r.status === 403 ? 'auth' : 'api', `O Kick respondeu com erro ${r.status}.`);
  return r.body?.data?.[0] || null;
}
module.exports = {
  id: 'kick', name: 'Kick', color: 0x53fc19, icon: 'kick',
  placeholder: 'nome do canal', requiresAccount: 'kick',
  events: [{ key: 'live', label: 'Entrou ao vivo', sample: 'Exemplo de live', def: true }],
  async resolve(input, ctx) {
    const slug = (input.match(/kick\.com\/([\w-]+)/i) || input.trim().match(/^@?([\w-]+)$/) || [])[1]?.toLowerCase();
    if (!slug) throw new SourceError('input', 'Digite o nome do canal.');
    const c = await channel(ctx, slug);
    if (!c) throw new SourceError('input', 'Não achei esse canal no Kick.');
    return { id: c.slug, name: c.slug, url: `https://kick.com/${c.slug}` };
  },
  async poll(source, ctx) {
    const c = await channel(ctx, source.target.id);
    if (!c) throw new SourceError('input', 'Este canal do Kick não existe mais.');
    if (!c.stream?.is_live) return [];
    return [{ event: 'live', live: true, id: c.stream.start_time, title: c.stream_title || `${source.target.name} está ao vivo`, text: 'Está ao vivo agora.', url: source.target.url, image: c.stream.thumbnail, when: c.stream.start_time, fields: [{ name: 'Categoria', value: c.category?.name }] }];
  },
  account: {
    fields: [{ key: 'id', label: 'Client ID' }, { key: 'secret', label: 'Client Secret', secret: true }],
    async connect(v, ctx) { return { ...v, ...(await login(ctx, v.id, v.secret)), label: 'App conectado' }; },
  },
};
