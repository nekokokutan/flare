// Filtro de cada aviso, por palavra e por pessoa. "Nunca" vence "só". Vale para o PC e para o Discord.
const TERMS = 30, SIZE = 60;
// Sem maiúsculas, acentos nem letras enfeitadas (𝓐𝓷𝓪 = ana). Espaços e quebras de linha viram um espaço só.
const fold = (s) => String(s ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const compact = (s) => fold(s).replace(/[^\p{L}\p{N}_.-]/gu, '') || fold(s); // "Bia ✨ Souza" = "biasouza"
const clip = (s, n) => [...s].slice(0, n).join('').trim(); // por letra inteira: não corta emoji no meio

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

// ---- quem mandou
const CHANNEL = new Set(['live', 'video', 'short', 'post']); // quem publica é o próprio perfil acompanhado
const VERB = /\s+(e mais|e outr[ao]s?|and \d+ others?|mandou|enviou|comentou|come[cç]ou|come[cç]aram|seguiu|seguiram|est[aá] seguindo|curtiu|curtiram|gostou|gostaram|repostou|repostaram|republicou|republicaram|respondeu|mencionou|citou|publicou|invadiu|assinou|se inscreveu|presenteou|torceu|liked|reposted|retweeted|followed|replied|mentioned|quoted|sent|posted|subscribed|cheered|gifted|raided|is now)(?![\p{L}\p{N}])/iu;
const GENERIC = /^(nov[ao]s?|voc[eê]|\d+)(?![\p{L}\p{N}])/iu; // "Nova mensagem no X", "3 novidades": não dizem quem foi
const RESERVED = /^(notifications|messages|home|explore|i|settings|search)$/i;

// { names, handles } de quem mandou. `item` é o que a fonte devolveu, antes de o motor pôr o nome da conta em author.
function people(item, source) {
  const names = [], handles = [], t = source?.target || {}, title = String(item.title || '').trim(), text = String(item.text || '');
  if (item.handle) handles.push(item.handle);
  if (CHANNEL.has(item.event)) { names.push(t.name || item.author); handles.push(t.handle, /^(twitch|kick)$/.test(source?.network) ? t.id : ''); }
  else {
    const m = VERB.exec(title);
    if (item.author) names.push(item.author);
    else if (m && m.index) {
      const who = title.slice(0, m.index);
      // "curtiu" é uma pessoa só, mesmo com vírgula no nome; "curtiram" e "e mais 3" podem ser várias.
      names.push(...(/u$/i.test(m[1]) ? [who] : who.split(/,\s*|\s+(?:e|and)\s+/)));
    } else if (title && !GENERIC.test(title) && !/^(other|activity|commission|shop)$/.test(item.event)) names.push(title); // só o nome na primeira linha
    if (item.event === 'group') names.push((/^([^:\n]{1,60}):/.exec(text) || [])[1]); // "Bia: oi" dentro do grupo
    // No X o @ vem sozinho na primeira linha. Um @ no meio da mensagem é de outra pessoa.
    const at = /^(mention|other)$/.test(item.event) && (/^@([\w.]+)[ \t]*(?:\n|$)/.exec(text) || [])[1];
    const link = item.event === 'mention' ? /^https:\/\/(?:x|twitter)\.com\/(\w+)\/status\// : item.event === 'follow' ? /^https:\/\/(?:x|twitter)\.com\/(\w+)\/?$/ : null;
    const h = at || (link && (link.exec(item.url || '') || [])[1]);
    if (h && !RESERVED.test(h)) handles.push(h);
  }
  const clean = (l) => [...new Set(l.filter(Boolean).map((x) => String(x).trim()).filter(Boolean))];
  for (const n of names) if (/^@\S+$/.test(n || '')) handles.push(n);
  return { names: clean(names), handles: clean(handles.map((h) => String(h || '').replace(/^@/, ''))) };
}

// ---- o que foi dito
const NO_TEXT = new Set(['live', 'follow', 'raid', 'sub', 'bits']);
const FIXED = /^(\d+ anexo\(s\)|Chegaram enquanto o app estava fechado\.|Está ao vivo agora\.)$/; // frases do Flare, não da pessoa
// Só conta o que alguém escreveu: "mandou uma mensagem" e o nome de quem mandou ficam de fora.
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
  return { has: !NO_TEXT.has(ev) && !!(body || (head && ev !== 'like')), hay: fold([head, body, ...more].join('\n')) };
}
// Palavra ou frase inteira: "arte" não pega "parte". Emoji não tem borda, só não pode ser pedaço de outro (❤ em ❤‍🔥).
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
  // Sem texto (live, seguidor, foto): palavra não tem como barrar, só as pessoas contam.
  const need = said.has ? only : only.filter((t) => t[0] === '@');
  return !need.length || need.some(hit);
}
module.exports = { passes, cleanFilter, parseTerms, people, content, fold };
