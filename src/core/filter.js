// Filter for each alert, by word and by person. "Never" beats "only". Applies to the PC and to Discord.
const TERMS = 30, SIZE = 60;
const i18n = require('../ui/i18n');
// No case, accents or decorated letters (𝓐𝓷𝓪 = ana). Spaces and line breaks become a single space.
const fold = (s) => String(s ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const compact = (s) => fold(s).replace(/[^\p{L}\p{N}_.-]/gu, '') || fold(s); // "Bia ✨ Souza" = "biasouza"
const clip = (s, n) => [...s].slice(0, n).join('').trim(); // by whole character: never splits an emoji

function cleanTerms(list) {
  const out = new Map();
  for (const raw of Array.isArray(list) ? list : []) {
    if (typeof raw !== 'string') continue;
    let t = raw.slice(0, 1000).replace(/\s+/g, ' ').trim();
    t = /^@/.test(t) ? '@' + clip(t.replace(/^[@\s]+/, ''), SIZE) : clip(t, SIZE);
    const k = fold(t);
    if (k && k !== '@' && !out.has(k)) out.set(k, t);
    if (out.size >= TERMS) break;
  }
  return [...out.values()];
}
const parseTerms = (s) => cleanTerms(String(s ?? '').split(/[,;\n]+/));
const cleanFilter = (raw) => ({ only: cleanTerms(raw?.only), never: cleanTerms(raw?.never) });

// ---- who sent it
const CHANNEL = new Set(['live', 'video', 'short', 'post', 'price', 'change']); // the author is the followed profile itself
const VERB = /\s+(e mais|e outr[ao]s?|and \d+ others?|mandou|enviou|comentou|come[cç]ou|come[cç]aram|seguiu|seguiram|est[aá] seguindo|curtiu|curtiram|gostou|gostaram|repostou|repostaram|republicou|republicaram|respondeu|mencionou|citou|publicou|invadiu|assinou|se inscreveu|presenteou|torceu|liked|reposted|retweeted|followed|replied|mentioned|quoted|sent|posted|subscribed|cheered|gifted|raided|is now)(?![\p{L}\p{N}])/iu;
const GENERIC = /^(nov[ao]s?|voc[eê]|\d+)(?![\p{L}\p{N}])/iu; // "New message on X", "3 updates": they don't say who it was
const RESERVED = /^(notifications|messages|home|explore|i|settings|search)$/i;

// { names, handles } of the sender. `item` is what the source returned, before the engine puts the account name in author.
function people(item, source) {
  const names = [], handles = [], t = source?.target || {}, title = String(item.title || '').trim(), text = String(item.text || '');
  if (item.handle) handles.push(item.handle);
  if (CHANNEL.has(item.event)) { names.push(t.name || item.author); handles.push(t.handle, /^(twitch|kick)$/.test(source?.network) ? t.id : ''); }
  else {
    const m = VERB.exec(title);
    if (item.author) names.push(item.author);
    else if (m && m.index) {
      const who = title.slice(0, m.index);
      // "curtiu" (liked, singular) is one person, even with a comma in the name; "curtiram" (plural) and "e mais 3" may be several.
      names.push(...(/u$/i.test(m[1]) ? [who] : who.split(/,\s*|\s+(?:e|and)\s+/)));
    } else if (title && !GENERIC.test(title) && !/^(other|activity|commission|shop)$/.test(item.event)) names.push(title); // only the name on the first line
    if (item.event === 'group') names.push((/^([^:\n]{1,60}):/.exec(text) || [])[1]); // "Bia: hi" inside a group
    // On X the @ stands alone on the first line. An @ in the middle of the message belongs to someone else.
    const at = /^(mention|other)$/.test(item.event) && (/^@([\w.]+)[ \t]*(?:\n|$)/.exec(text) || [])[1];
    const link = item.event === 'mention' ? /^https:\/\/(?:x|twitter)\.com\/(\w+)\/status\// : item.event === 'follow' ? /^https:\/\/(?:x|twitter)\.com\/(\w+)\/?$/ : null;
    const h = at || (link && (link.exec(item.url || '') || [])[1]);
    if (h && !RESERVED.test(h)) handles.push(h);
  }
  const clean = (l) => [...new Set(l.filter(Boolean).map((x) => String(x).trim()).filter(Boolean))];
  for (const n of names) if (/^@\S+$/.test(n || '')) handles.push(n);
  return { names: clean(names), handles: clean(handles.map((h) => String(h || '').replace(/^@/, ''))) };
}

// ---- what was said
const NO_TEXT = new Set(['live', 'follow', 'raid', 'sub', 'bits']);
const FIXED = /^(\d+ anexo\(s\)|Chegaram enquanto o app estava fechado\.|Está ao vivo agora\.)$/; // sentences written by Flare, not by a person
// Only what someone wrote counts: "sent a message" and the sender's name are left out.
function content(item, source) {
  const ev = item.event, title = String(item.title || ''), name = source?.target?.name || item.author;
  let head = '';
  if (CHANNEL.has(ev)) head = title === `${name} publicou` || title === `${name}: novo pin` || title === `${name} está ao vivo` ? '' : title;
  else if (/^(like|other|sub|bits|raid)$/.test(ev)) {
    const m = VERB.exec(title);
    head = m ? title.slice(m.index) : ev === 'other' && !/^(Novidade de |Nova notificação$)/.test(title) ? title : '';
  }
  let body = String(item.text || '').replace(/^@[\w.]+[ \t]*(\n|$)/, '').trim();
  if (FIXED.test(body)) body = '';
  if (ev === 'group') body = body.replace(/^[^:\n]{1,60}:\s+/, '');
  const more = (Array.isArray(item.fields) ? item.fields : []).map((f) => f?.value || '');
  // Flare's own sentences ("Preço caiu") are also matched in the language on screen ("dropped").
  const own = i18n.lang === 'en' ? [head, ...body.split('\n')].map(i18n.TR).filter((x, i) => x !== [head, ...body.split('\n')][i]) : [];
  return { has: !NO_TEXT.has(ev) && !!(body || (head && ev !== 'like')), hay: fold([head, body, ...more, ...own].join('\n')) };
}
// Whole word or phrase: "art" doesn't match "part". Emoji have no boundary, they just can't be part of another one (❤ in ❤‍🔥).
function says(hay, term) {
  const t = fold(term), L = '[\\p{L}\\p{N}_]', is = new RegExp(`^${L}$`, 'u'), c = [...t];
  if (!t) return false;
  return new RegExp(`(?<!\u200d${is.test(c[0]) ? '|' + L : ''})${t.replace(/[\\^$.*+?()[\]{}|/-]/g, (x) => (x === '-' ? '\\x2d' : '\\' + x))}(?!\u200d${is.test(c.at(-1)) ? '|' + L : ''})`, 'u').test(hay);
}

function passes(filter, item, source) {
  const { only, never } = cleanFilter(filter);
  if (!only.length && !never.length) return true;
  const who = people(item, source), said = content(item, source);
  const names = new Set(who.names.map(compact)), handles = new Set(who.handles.map(fold));
  const isWho = (t) => names.has(compact(t.slice(1))) || handles.has(fold(t.slice(1)));
  const hit = (t) => (t[0] === '@' ? isWho(t) : says(said.hay, t));
  if (never.some(hit)) return false;
  // No text (live, follower, photo): words can't block it, only people count.
  const need = said.has ? only : only.filter((t) => t[0] === '@');
  return !need.length || need.some(hit);
}
module.exports = { passes, cleanFilter, parseTerms, people, content, fold };
