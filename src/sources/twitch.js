// Twitch without a Client ID.
// Live status of any channel: the public channel page tells it in its search engine data (schema.org).
// Followers, subscriptions, bits and raids of your channel: the dashboard activity feed, opened with your login.
const { SourceError, request, decode } = require('../core/http');
const { pickNew, classify } = require('./scan');

const RULES = [
  ['raid', /(raid|reide|invadiu|incursão)/i],
  ['bits', /(bits|cheer|torcid)/i],
  ['sub', /(inscre|inscri|assin|\bsub|presente|gift|\bprime\b|^(?!.*hype).*\b(tier|nível)\s?\d)/is],
  ['follow', /(seguiu|seguindo|começou a seguir|siguió|te sigue|seguidora?\b|follow)/i],
];
const meta = (html, k) => decode((html.match(new RegExp(`property="og:${k}" content="([^"]*)"`)) || [])[1] || '');
function parseLive(html) {
  for (const m of html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) {
    let d; try { d = JSON.parse(m[1]); } catch { continue; }
    const all = [].concat(d['@graph'] || d);
    const v = all.find((x) => x && x.publication && x.publication.isLiveBroadcast);
    if (v) return { start: v.publication.startDate, title: v.description || v.name, image: [].concat(v.thumbnailUrl || []).pop() };
  }
  return null;
}
const loginOf = (input) => (input.match(/twitch\.tv\/(\w+)/i) || input.trim().match(/^@?(\w{2,25})$/) || [])[1];

module.exports = {
  id: 'twitch', name: 'Twitch', color: 0x9146ff, icon: 'twitch', parseLive, RULES,
  placeholder: 'nome do canal ou link', optionalAccount: 'twitch',
  site: {
    domain: 'twitch.tv', cookie: 'auth-token', userCookie: 'login', login: 'https://www.twitch.tv/login', staleMinutes: 45,
    home: (s) => (s.user ? `https://dashboard.twitch.tv/popout/u/${s.user}/stream-manager/activity-feed` : null),
  },
  events: [
    { key: 'live', label: 'Entrou ao vivo', sample: 'Exemplo de live', def: true },
    { key: 'follow', label: 'Novo seguidor', sample: 'Exemplo de seguidor', own: true, needs: 'twitch' },
    { key: 'sub', label: 'Inscrição', sample: 'Exemplo de inscrição', own: true, needs: 'twitch' },
    { key: 'bits', label: 'Bits', sample: 'Exemplo de bits', own: true, needs: 'twitch' },
    { key: 'raid', label: 'Raid', sample: 'Exemplo de raid', own: true, needs: 'twitch' },
  ],
  async resolve(input, ctx) {
    const login = loginOf(input);
    if (!login) throw new SourceError('input', 'Digite o nome do canal ou cole o link.');
    // A channel that doesn't exist also returns 200, just without og:title. Twitch sometimes sends an incomplete page: try 3 times.
    let r, name = '';
    for (let i = 0; i < 3 && !name; i++) {
      if (i) await new Promise((ok) => setTimeout(ok, 1200));
      r = await request(ctx, `https://www.twitch.tv/${login.toLowerCase()}`, { headers: { 'Accept-Language': 'pt-BR' } });
      if (!r.ok) throw new SourceError('api', `A Twitch respondeu com erro ${r.status}.`);
      name = meta(r.text, 'title').replace(/\s+-\s+[^-]*Twitch$/i, '').trim();
    }
    if (!name) throw new SourceError('input', 'Não achei esse canal na Twitch. Confira o nome ou tente de novo.');
    const handle = login.toLowerCase();
    return { id: handle, handle, name, avatar: meta(r.text, 'image') || undefined, url: `https://www.twitch.tv/${handle}` };
  },
  async poll(source, ctx) {
    const out = [];
    const handle = source.target.handle || source.target.id;
    if (ctx.events.includes('live')) {
      const r = await request(ctx, `https://www.twitch.tv/${handle}`, { headers: { 'Accept-Language': 'pt-BR' } });
      if (!r.ok) throw new SourceError('api', `A Twitch respondeu com erro ${r.status}.`);
      const live = parseLive(r.text);
      if (live) out.push({ event: 'live', live: true, id: live.start, title: live.title || `${source.target.name} está ao vivo`, text: 'Está ao vivo agora.', url: source.target.url, image: live.image && `${live.image}?t=${Date.parse(live.start)}`, when: live.start });
    }
    const own = ['follow', 'sub', 'bits', 'raid'].filter((k) => ctx.events.includes(k));
    if (own.length) try {
      const site = ctx.sites?.twitch;
      if (!site || !(await site.status())) throw new SourceError('auth', 'Entre na Twitch em Contas para ver seguidores, inscrições, bits e raids.');
      if (site.user && site.user !== handle) throw new SourceError('input', `Você entrou na Twitch como ${site.user}; estes avisos só valem para o seu canal.`);
      const r = await site.read(undefined, { list: true });
      let odd = 0;
      for (const n of pickNew(r.items, (k) => ctx.seen('tw:' + k))) {
        const event = classify(`${n.title} ${n.text}`, RULES);
        if (event === 'other') odd++;
        out.push({ event, id: n.key, key: 'tw:' + n.key, title: n.title, text: n.text, avatar: n.avatar, url: n.url || source.target.url, quiet: n.quiet });
      }
      if (odd) ctx.log?.(`Twitch: ${odd} atividade(s) com texto que não reconheci.`); // only the count, no names or texts
    } catch (e) { ctx.fail(own, e); }
    return out;
  },
};
