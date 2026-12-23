// Groups similar alerts from the same read: 12 likes become one alert.
const { people } = require('./filter');
const { hideCodes } = require('./privacy');
const MIN = 3, INSIDE = 50;
// These always arrive one by one. A deadline, a client waiting or an artist opening is about one person: never "3 alerts".
const NEVER = new Set(['commission', 'message', 'dm', 'group', 'live', 'video', 'short', 'due', 'waiting', 'open', 'price', 'change']); // a watched page's changes always come one by one, with the page name
// Every alert type of each network. null: never grouped.
const PLURAL = {
  youtube: { video: null, short: null, live: null, comment: 'comentários novos' },
  twitch: { live: null, follow: 'seguidores novos', sub: 'inscrições novas', bits: 'envios de bits', raid: 'raids novas' },
  instagram: { message: null, activity: 'novidades' },
  x: { dm: null, mention: 'respostas e menções novas', follow: 'seguidores novos', like: 'curtidas novas', other: 'notificações novas' },
  telegram: { dm: null, group: null },
  pinterest: { post: 'pins novos' },
  kick: { live: null },
  bluesky: { post: 'publicações novas' },
  vgen: { commission: null, message: null, due: null, waiting: null, open: null, shop: 'novidades da loja', other: 'notificações novas' },
  rss: { post: 'publicações novas' },
  page: { price: null, change: null },
};
const LIST = { x: 'https://x.com/notifications' }; // where to see them all when each has its own link
const REPOST = /repost|republic|retweet/i;
function pluralOf(network, event, items = []) {
  if (network === 'x' && event === 'like') { const n = items.filter((i) => REPOST.test(i.title || '')).length; if (n) return n === items.length ? 'reposts novos' : 'curtidas e reposts'; }
  return PLURAL[network]?.[event] || 'avisos novos';
}
const cut = (s, n) => { const c = [...String(s || '').replace(/\s+/g, ' ').trim()]; return c.length > n ? c.slice(0, n - 1).join('').trimEnd() + '…' : c.join(''); };
// "Ana", "Ana and Bia", "Ana, Bia and Caio", "Ana, Bia and 10 more"
function join(names, rest = 0) {
  if (!rest && names.length <= 3) return names.length < 2 ? names[0] || '' : `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`;
  const top = names.slice(0, 2);
  return `${top.join(', ')} e mais ${names.length - top.length + rest}`;
}
const CHANNEL = /^(post|price|change)$/; // the author is always the same: show the titles
function summary(list, event) {
  if (!CHANNEL.test(event)) {
    const found = list.map((i) => people(i).names), names = [...new Set(found.flat())];
    if (names.length) return join(names.map((n) => cut(n, 40)), found.filter((f) => !f.length).length);
  }
  const heads = [...new Set(list.map((i) => cut(/( publicou|: novo pin)$/.test(i.title || '') && i.text ? i.text : i.title, 80)).filter(Boolean))];
  return heads.slice(0, 3).join('\n') + (heads.length > 3 ? `\ne mais ${heads.length - 3}` : '');
}
// labelOf(event, items) overrides the group name; without an answer, the network table applies.
function group(items, { labelOf, network = '', min = MIN } = {}) {
  const sets = new Map(), keyOf = (i) => `${i.sourceId || ''}|${i.event}`;
  for (const i of items) if (!NEVER.has(i.event) && !i.live) sets.set(keyOf(i), [...(sets.get(keyOf(i)) || []), i]);
  const out = [];
  for (const i of items) {
    const list = sets.get(keyOf(i));
    if (!list || i.live || list.length < min) { out.push(i); continue; }
    if (i !== list.at(-1)) continue; // the group takes the place of the newest one
    const safe = i.event === 'other' ? list.map((x) => ({ ...x, title: hideCodes(x.title, x.text), text: hideCodes(x.text, x.title) })) : list; // verification codes are removed here too
    const urls = new Set(list.map((x) => x.url).filter(Boolean)), whens = list.map((x) => +new Date(x.when || NaN)).filter(Number.isFinite);
    out.push({
      event: i.event, id: `junto:${i.id}`, count: list.length, ...(i.sourceId ? { sourceId: i.sourceId } : {}),
      title: `${list.length} ${labelOf?.(i.event, list) || pluralOf(network, i.event, list)}`, text: summary(safe, i.event),
      url: urls.size > 1 && LIST[network] ? LIST[network] : [...urls].at(-1), when: whens.length ? Math.max(...whens) : undefined,
      items: safe.slice(-INSIDE).map((x) => ({ title: cut(x.title, 200), text: cut(x.text, 200), url: x.url })),
    });
  }
  return out;
}
module.exports = { group, pluralOf, PLURAL, NEVER };
