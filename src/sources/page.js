// Any web page: alerts when its price or its text changes.
// Never a false alert: a change is read twice before it counts, clocks, counters and ads are left out,
// and a page that doesn't open is an error, not a change.
const { SourceError, decode } = require('../core/http');

// 2000 lines: about 170 KB saved per page and well under 0.1 s per read, even for a 2 MB page (measured).
const LINES = 2000, LINE = 300, NOISY = 200;
// Says who is reading: never pretends to be another browser.
const HEADERS = { 'user-agent': `Flare/${require('../../package.json').version} (Windows; page alerts)`, 'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8' };
const THIN = 300; // fewer letters than this: the site didn't really show the page
// Whole elements that never count: code, media, menus and the like.
const RAW = /<(script|style|noscript|template|svg|iframe|canvas|video|audio|object|select|textarea|button)\b[\s\S]*?<\/\1\s*>/gi;
const DROP = new Set(['nav', 'footer', 'aside', 'time', 'form', 'dialog', 'ins', 'marquee']);
// Ads, cookie bars, timers and live counters, by class, id, role or data attribute.
const NOISE = /(^|[\s_-])(ads?|advert\w*|adsbygoogle|ad-?slot|sponsor\w*|patrocin\w*|publicidade|anuncio|banner-?ads?|cookies?|consent|gdpr|lgpd|countdown|contador|timer|clock|relogio|newsletter|popup|modal|toast|live-?count\w*|viewers?|visitors?|carousel|recommend\w*|related)([\s_-]|$)/i;
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
// Tags whose closing tag is optional, and the open tags that close them, so a skipped "<p class=ad>" without "</p>" ends where the browser would end it.
const P_ENDS = ['p', 'div', 'ul', 'ol', 'dl', 'table', 'section', 'article', 'header', 'footer', 'nav', 'aside', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'figure', 'hr', 'main', 'li', 'menu'];
const AUTO = { p: P_ENDS, li: ['li'], td: ['td', 'th', 'tr'], th: ['td', 'th', 'tr'], tr: ['tr', 'tbody', 'thead', 'tfoot'], option: ['option', 'optgroup'], dd: ['dd', 'dt'], dt: ['dd', 'dt'] };
const BOX = new Set(['ul', 'ol', 'dl', 'menu', 'table', 'tbody', 'thead', 'tfoot', 'select', 'datalist', 'div', 'section', 'article', 'main', 'body', 'form', 'blockquote', 'figure', 'nav', 'aside', 'header', 'footer']);
const BLOCK = /^(p|div|li|ul|ol|h[1-6]|tr|table|section|article|main|header|br|dd|dt|dl|blockquote|pre|figcaption|figure|td|th|label|option)$/i;

// Parts of a line that change by themselves: times, dates, "5 min ago", counters.
const VOLATILE = [
  /\b\d{1,2}:\d{2}(:\d{2})?(\s*(am|pm|h))?\b/gi,
  /\b\d{4}-\d{2}-\d{2}(t[\d:.]+z?)?\b/gi,
  /\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g,
  /\b\d{1,2}\s+de\s+[a-zç]+(\s+de\s+\d{4})?\b/gi,
  /\b(jan|feb|fev|mar|apr|abr|may|mai|jun|jul|aug|ago|sep|set|oct|out|nov|dec|dez)[a-z]*\.?\s+\d{1,2}(,?\s+\d{4})?\b/gi,
  /\b(h[áa]|faz)\s+(\d+|um|uma|alguns|algumas)\s+[a-zç]+/gi,
  /\b(\d+|an?)\s*(seconds?|minutes?|hours?|days?|weeks?|months?|segundos?|minutos?|horas?|dias?|semanas?|meses|m[eê]s|s|min|h|d)\s+(ago|atr[áa]s)\b/gi,
  /\b(agora mesmo|just now|ontem|yesterday|hoje|today)\b/gi,
  /\b\d+\s*(d|dias?|days?)\s*\d+\s*(h|horas?|hours?)(\s*\d+\s*(m|min))?\b/gi,
  /\b\d[\d.,]*\s*(k|mil|mi)?\s*(visualiza[çc][õo]es|views?|pessoas|people|vendidos?|sold|online|comprando|buying|watching|assistindo|vendo|avalia[çc][õo]es|reviews?|ratings?|curtidas|likes?|seguidores|followers|coment[áa]rios|comments|visitas|visits|downloads?|unidades|units|em estoque|in stock|dispon[íi]ve(l|is)|restantes?|left)\b/gi,
  /\b(restam|faltam|only|apenas|s[óo])\s+\d+\b/gi,
  // Random codes: ids, request traces, tokens (letters and numbers mixed, long hex, UUID).
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
  /\b[0-9a-f]{12,}\b/gi,
  /\b(?=[\w-]*\d)(?=[\w-]*[a-z])[\w-]{10,}\b/gi,
];
const steady = (s) => VOLATILE.reduce((t, re) => t.replace(re, ' '), s).replace(/\s+/g, ' ').trim();
const shape = (s) => s.replace(/\d+/g, '#');
const MONEY_OR_PCT = /(R\$|US\$|\$|€|£|¥|¤)\s?\d|\d\s?%|¤/;

// ---- price
const CUR = { 'R$': 'BRL', 'US$': 'USD', $: 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY' };
const SYM = Object.fromEntries(Object.entries(CUR).reverse().map(([k, v]) => [v, k]));
const MONEY = /(R\$|US\$|\$|€|£|¥)\s?(\d{1,3}(?:[.,\s]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?![\d])/g;
const BAD = /\d+\s*x\s*(de|sem)?\b|parcela|economi[sz]e|desconto|you save|\bsave\b|frete|shipping|cashback|\boff\b|cupom|cupons|coupon|ganh[ea]|\bganhou|b[ôo]nus|cr[ée]dito|primeira compra|compras? acima|acima de|a partir de|starting at|\bfrom\b.*\bto\b|at[ée] R\$|\bup to\b|reembolso|pontos|points/i;
// "1.299,90", "1,299.90", "199" -> number
function amount(s) {
  const t = String(s).replace(/\s/g, ''), last = Math.max(t.lastIndexOf(','), t.lastIndexOf('.'));
  if (last < 0 || t.length - last - 1 === 3) return Number(t.replace(/[.,]/g, ''));
  return Number(t.slice(0, last).replace(/[.,]/g, '') + '.' + t.slice(last + 1));
}
const show = (value, currency) => `${SYM[currency] || currency + ' '}${SYM[currency] ? ' ' : ''}${value.toLocaleString(currency === 'BRL' ? 'pt-BR' : 'en-US', { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 })}`.replace(/\s+/g, ' ');
const attr = (tag, name) => { const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag) || []; return decode(m[1] ?? m[2] ?? m[3] ?? ''); };
// The page's own data first (shops publish it for Google), the visible text only without it.
function priceOf(html, lines) {
  const metas = html.match(/<meta\b[^>]*>/gi) || [];
  const meta = (k) => attr(metas.find((m) => new RegExp(`(property|name|itemprop)\\s*=\\s*["']${k}["']`, 'i').test(m)) || '', 'content');
  let v = meta('product:price:amount') || meta('og:price:amount'), cur = meta('product:price:currency') || meta('og:price:currency');
  if (!v) {
    // itemprop="price": "14.99" or "14,99". Several different ones (a list, or one per edition): no price.
    const own = new Set((html.match(/<[^>]+itemprop\s*=\s*["']price["'][^>]*>/gi) || []).map((t) => attr(t, 'content').trim()).filter(Boolean));
    if (own.size > 1) return null;
    v = [...own][0] || ''; cur ||= attr((html.match(/<[^>]+itemprop\s*=\s*["']priceCurrency["'][^>]*>/i) || [''])[0], 'content');
  }
  if (!v) {
    // A list of products (a home page, a search) has many prices in its data: none of them is "the" price.
    const ld = [...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
    const prices = new Set(ld.flatMap((j) => [...j.matchAll(/"price"\s*:\s*"?([\d.,]+)"?/g)].map((p) => p[1])));
    if (prices.size === 1) { v = [...prices][0]; cur ||= (ld.map((j) => /"priceCurrency"\s*:\s*"([A-Z]{3})"/.exec(j)).find(Boolean) || [])[1] || ''; }
  }
  // Without a currency in the data, only the number: never a guess.
  const num = !v ? NaN : /^\d+(\.\d+)?$/.test(v.trim()) ? +v : /^\d{1,3}([.,\s]\d{3})*([.,]\d{1,2})?$|^\d+,\d{1,2}$/.test(v.trim()) ? amount(v) : NaN;
  if (num > 0) { const value = num, c = /^[A-Z]{3}$/i.test(cur.trim()) ? cur.trim().toUpperCase() : ''; return { value, currency: c, text: c ? show(value, c) : v.trim(), from: 'data' }; }
  // Visible text: a short line that is about the price ("Por R$ 199", "R$ 199,90 à vista", "De R$ 299 por R$ 199" = 199).
  // Coupons, installments, shipping, "a partir de" and prices inside a sentence don't count. In doubt, no price: better quiet than wrong.
  const found = [];
  lines.forEach((line, at) => {
    if (BAD.test(line)) return;
    const all = [...line.matchAll(MONEY)];
    if (!all.length || line.replace(MONEY, '').trim().length > 40) return;
    let m = all.length === 1 ? all[0] : null;
    if (all.length === 2 && /\bde\b[^\d]*$/i.test(line.slice(0, all[0].index)) && /\bpor\b/i.test(line.slice(all[0].index, all[1].index))) m = all[1]; // "de X por Y"
    if (!m && all.length > 1) return found.push(null); // several prices on one line: can't tell
    if (/^\s*(de|antes|was|from)\b/i.test(line) && all.length === 1) return; // the old, crossed-out price
    const value = amount(m[2]);
    if (value > 0 && Number.isFinite(value)) found.push({ value, currency: CUR[m[1]], text: show(value, CUR[m[1]]), from: 'text', at });
  });
  const [a, b] = found;
  if (!a) return null;
  if (new Set(found.filter(Boolean).map((f) => f.text)).size > 2) return null; // many different prices: a list of products
  return b === null || (b && b.at - a.at <= 3 && (b.value !== a.value || b.currency !== a.currency)) ? null : (({ at, ...x }) => x)(a);
}

// ---- text
function read(html) {
  const head = html.slice(0, Math.max(0, html.search(/<body\b/i))) || html;
  const title = decode((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(head) || [])[1] || '').replace(/\s+/g, ' ').trim();
  const metas = head.match(/<meta\b[^>]*>/gi) || [];
  const image = attr(metas.find((m) => /property\s*=\s*["']og:image["']/i.test(m)) || '', 'content');
  let body = html.replace(/<!--[\s\S]*?-->/g, ' ').replace(RAW, ' ');
  body = (/<body\b[^>]*>([\s\S]*)<\/body>/i.exec(body) || [, body])[1];
  const main = /<main\b[^>]*>([\s\S]*)<\/main>/i.exec(body); // the page's own content, when it says where it is
  if (main) body = main[1];
  const out = []; let cur = '', skip = null, depth = 0, inner = 0;
  // "R$ 5 . 299 , 99" (each part in its own tag) is "R$ 5.299,99".
  const flush = () => { const t = decode(cur).replace(/\s+/g, ' ').replace(/(\d) ?([.,]) ?(?=\d)/g, '$1$2').trim(); if (t) out.push(t); cur = ''; };
  for (const m of body.matchAll(/<(\/?)([a-zA-Z][\w:-]*)([^>]*)>|([^<]+)/g)) {
    if (m[4] !== undefined) { if (!skip) cur += m[4]; continue; }
    const close = !!m[1], tag = m[2].toLowerCase(), rest = m[3] || '';
    if (skip && AUTO[skip]) {
      // Boxes opened inside the skipped part are its own; a box that closes without being opened here is the parent ending.
      if (BOX.has(tag) && !close) { inner++; continue; }
      if (BOX.has(tag) && close && inner) { inner--; continue; }
      if (inner) continue;
      const ends = close ? (tag === skip || BOX.has(tag)) : AUTO[skip].includes(tag);
      if (!ends) continue;
      const was = skip; skip = null;
      if (close && tag === was) continue;
    }
    if (skip) {
      if (tag === skip && !VOID.has(tag) && !/\/\s*$/.test(rest)) depth += close ? -1 : 1;
      if (!depth) skip = null;
      continue;
    }
    if (!close && !VOID.has(tag) && !/\/\s*$/.test(rest) && (DROP.has(tag) || (!main && tag === 'header') || NOISE.test(attr(rest, 'class')) || NOISE.test(attr(rest, 'id')) || /\b(role\s*=\s*["'](timer|marquee|banner|alert)["']|aria-live\s*=|data-ad[\w-]*\s*=|(^|\s)hidden(\s|=|$)|aria-hidden\s*=\s*["']true)/i.test(rest))) { skip = tag; depth = 1; inner = 0; continue; }
    if (BLOCK.test(tag)) flush(); else cur += ' ';
  }
  flush();
  const lines = []; let cut = false;
  for (const l of out) { const t = [...l].slice(0, LINE).join(''); if (t === lines.at(-1)) continue; if (lines.length >= LINES) { cut = true; break; } lines.push(t); }
  return { title, image, lines, cut };
}
// A verification page instead of the real one. The strong words count anywhere at the top; the weak ones only on a near-empty page.
const STRONG = /captcha|are you a robot|not a robot|verify you are human|verifique que voc[eê] [ée] humano|just a moment|attention required|you have been blocked|unusual traffic/i;
const WEAK = /access denied|acesso negado|acesso bloqueado|enable javascript|ative o javascript|too many requests|forbidden|robô|robot/i;
const letters = (p) => p.lines.join('').length;
const thin = (p) => letters(p) < THIN || p.lines.length < 6;
const blocked = (p) => { const top = p.lines.slice(0, 40).join(' '); return STRONG.test(top) || (thin(p) && WEAK.test(top)); };
const NOT_OPEN = (status) => new SourceError('api', `A página não abriu (erro ${status}). Isso não conta como mudança.`);
const WONT = 'O site não deixa o Flare ler esta página (pede uma verificação). Isso não conta como mudança.';
const EMPTY = 'A página veio quase vazia. Isso não conta como mudança.';

// The page in its own encoding (header, then <meta>): a latin-1 page keeps its accents. Only here: the other networks read as before.
async function getPage(ctx, url) {
  let res, buf;
  try {
    res = await ctx.fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(20000) });
    buf = Buffer.from(await res.arrayBuffer());
  } catch (e) { throw new SourceError('network', e.name === 'TimeoutError' ? 'O site demorou demais para responder.' : 'Sem conexão com o site.'); }
  if (buf.length > 6 * 1024 * 1024) throw new SourceError('api', 'A resposta do site é grande demais.');
  let cs = (/charset=["']?([\w-]+)/i.exec(res.headers.get('content-type') || '') || [])[1];
  cs ||= (/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(buf.subarray(0, 4096).toString('latin1')) || [])[1];
  let text; try { text = new TextDecoder(cs || 'utf-8').decode(buf); } catch { text = new TextDecoder('utf-8').decode(buf); }
  return { status: res.status, ok: res.ok, text, headers: res.headers, url: res.url || url };
}
// Simple read first. If it fails or comes back empty, the page may need JavaScript: a hidden window of Flare's own reads it (ctx.render).
// via: 'window' when the last good read needed the window, so the simple one is skipped.
async function fetchPage(ctx, url, via = '') {
  let r = null, err = null, p = null;
  if (via !== 'window' || !ctx.render) {
    try { r = await getPage(ctx, url); } catch (e) { err = e; }
    if (r && r.ok && !/html|xml|text/i.test(r.headers?.get?.('content-type') || 'text/html')) throw new SourceError('input', 'Esse link não é uma página.');
    if (r && r.ok) { const page = read(r.text); p = { ...page, price: priceOf(r.text, page.lines), url: r.url, via: 'fetch' }; }
  }
  if ((!p || thin(p) || blocked(p)) && ctx.render) {
    let w = null;
    try { w = await ctx.render(url); } catch (e) { ctx.log?.('Janela da página falhou:', e.message); }
    if (w && w.html) { const page = read(w.html); const q = { ...page, price: priceOf(w.html, page.lines), url: w.url || url, via: 'window' }; if (!p || !thin(q) || blocked(p)) p = q; }
    else if (!p && w && w.status >= 400) throw NOT_OPEN(w.status);
  }
  if (!p) throw err || NOT_OPEN(r ? r.status : 0);
  if (blocked(p)) throw new SourceError('api', WONT);
  if (thin(p)) throw new SourceError('api', EMPTY);
  return p;
}
// What a read shows, ready to compare: the steady part of each line. With the price watched apart, prices leave the text.
// noisy: shapes ("Vistos # vezes") and patterns ("Sorteio *") learned from lines that changed between two reads seconds apart.
const words = (l) => l.split(' ');
function noisyLine(l, keep) {
  if (keep.has(shape(l))) return true;
  const w = words(l);
  for (const k of keep) {
    if (!k.startsWith('P:')) continue;
    const pw = words(k.slice(2));
    if (pw.length === w.length && pw.every((x, i) => x === '*' || x === w[i])) return true;
  }
  return false;
}
// Two lines that differ only in a few words: the pattern of the part that stays.
function patternOf(a, b) {
  const x = words(a), y = words(b);
  if (x.length !== y.length || x.length < 2) return null;
  const diffs = x.filter((w, i) => w !== y[i]).length;
  return diffs && diffs <= Math.max(1, Math.floor(x.length / 3)) ? 'P:' + x.map((w, i) => (w === y[i] ? w : '*')).join(' ') : null;
}
function view(page, noisy, cutPrices) {
  const keep = new Set(noisy), out = [];
  out.orig = {}; // a line with its prices taken out -> the line as the page shows it (the person never sees "¤")
  for (const raw of page.lines) {
    const l = steady(cutPrices ? raw.replace(MONEY, '¤') : raw);
    if (l.length <= 2 || noisyLine(l, keep)) continue;
    out.push(l);
    if (l.includes('¤')) out.orig[l] ??= steady(raw);
  }
  return out;
}
// The "¤" lines of the saved base keep their original, so a removed line also shows as it was.
const keepOrig = (d, list, ...from) => { const o = {}; for (const l of list) if (l.includes('¤')) { const v = from.map((f) => f?.[l]).find(Boolean); if (v) o[l] = v; } d.orig = o; };
function diff(before, after) {
  const count = (list) => list.reduce((m, l) => m.set(l, (m.get(l) || 0) + 1), new Map());
  const a = count(before), b = count(after);
  return { added: [...b].filter(([l, n]) => n > (a.get(l) || 0)).map(([l]) => l), removed: [...a].filter(([l, n]) => n > (b.get(l) || 0)).map(([l]) => l) };
}
// Two prices compare only when they come from the same place (page data or text) in the same currency.
const comparable = (p, q) => !!p && !!q && p.from === q.from && p.currency === q.currency;
const same = (p, q) => comparable(p, q) && p.value === q.value;
const cut = (s, n) => { const c = [...s]; return c.length > n ? c.slice(0, n - 1).join('').trimEnd() + '…' : s; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const page = module.exports = {
  id: 'page', name: 'Página da web', color: 0x2bb673, icon: 'page', read, priceOf, steady,
  again: 4000, // ms before the second read that confirms a change
  slow: 30 * 60000, // ms between reads of a page that needs the hidden window
  placeholder: 'https://loja.com/produto',
  events: [
    { key: 'price', label: 'Preço mudou', sample: 'Preço caiu: R$ 199 → R$ 149', def: true },
    { key: 'change', label: 'Texto mudou', sample: 'O texto da página mudou', def: false },
  ],
  async resolve(input, ctx) {
    let s = String(input || '').trim();
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    let u; try { u = new URL(s); } catch { throw new SourceError('input', 'Esse endereço não é válido.'); }
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw new SourceError('input', 'Esse endereço não é válido.');
    // A page that didn't really come (blocked, empty) is refused here: it would only give false alerts later.
    const p = await fetchPage(ctx, u.href).catch((e) => {
      if (e.kind !== 'api') throw e;
      throw new SourceError('input', e.message === WONT ? 'O site não deixa o Flare ler esta página (pede uma verificação).' : e.message === EMPTY ? 'Não deu para ler esta página: ela veio quase sem texto.' : 'A página não abriu. Confira o link.');
    });
    // hint: the price found now, so the sheet can say it before the alert is created (not saved with the alert).
    return { id: u.href, name: cut(p.title || u.hostname, 120), url: u.href, ...(p.via === 'window' ? { window: true } : {}), ...(/^https:\/\//.test(p.image) ? { avatar: p.image } : {}), hint: { price: p.price ? p.price.text : null } };
  },
  async poll(source, ctx) {
    const d = ctx.data, wantPrice = ctx.events.includes('price'), wantText = ctx.events.includes('change'), name = source.target.name;
    // A page that needs the hidden window is heavy (hundreds of MB for a few seconds): read at most every 30 minutes,
    // also after reopening Flare or on repeated "Check now", and never while paused.
    // A read that failed waits too, and its error stays on screen until the next one.
    const soon = d.winAt && Date.now() - d.winAt < page.slow && Date.now() >= d.winAt;
    if (ctx.render) {
      if (d.via === 'window' && ctx.paused?.()) return [];
      if (d.via === 'window' && soon) { if (d.winErr) throw new SourceError('api', d.winErr); return []; }
      const { render } = ctx;
      ctx = { ...ctx, render: soon ? undefined : (url) => { d.winAt = Date.now(); return render(url); } };
    }
    let first;
    try { first = await fetchPage(ctx, source.target.id, d.via); delete d.winErr; } catch (e) { if (d.via === 'window') d.winErr = e.message; throw e; }
    d.via = first.via;
    if (d.lines && d.cut !== wantPrice) delete d.lines; // the price switch changes how lines read: start again quietly
    d.cut = wantPrice;
    const noisy = d.noisy || [];
    const v1 = view(first, noisy, wantPrice);
    if (d.lines && d.lines.length >= 8 && v1.length < d.lines.length / 4) throw new SourceError('api', EMPTY);
    if (wantPrice && !first.price) ctx.note({ text: wantText ? 'Não achei preço nesta página. O Flare avisa só se o texto mudar.' : 'Não achei preço nesta página. Ligue "Texto mudou" para ser avisado quando ela mudar.' });
    else if (wantText && first.cut) ctx.note({ text: 'Página muito grande: o Flare vigia só o começo dela.' });
    // A price from another place (page data now, text before) or in another currency is not a change: start from it, quietly.
    if (d.price && first.price && !comparable(d.price, first.price)) d.price = first.price;
    const firstTime = !d.lines;
    const priceMoved = wantPrice && d.price && first.price && !same(d.price, first.price);
    const t1 = d.lines ? diff(d.lines, v1) : { added: [], removed: [] };
    const textMoved = wantText && (t1.added.length || t1.removed.length);
    if (firstTime || (!priceMoved && !textMoved)) {
      d.lines = v1; keepOrig(d, v1, v1.orig); if (first.price) d.price = first.price; // a price missing in one read is not "price removed"
      return [];
    }
    // Something changed: read again before saying anything.
    await wait(page.again);
    const second = await fetchPage(ctx, source.target.id, d.via);
    const v2 = view(second, noisy, wantPrice), out = [];
    // What changed between two reads seconds apart changes by itself: from now on it doesn't count.
    // Numbers that flipped keep their shape ("Vistos # vezes"); words that flipped become a pattern ("Sorteio *").
    const moving = diff(v1, v2), gone = new Set(moving.removed.map(shape)), learned = moving.added.map(shape).filter((x) => gone.has(x));
    for (const a of moving.added) for (const r of moving.removed) { const pat = patternOf(a, r); if (pat) learned.push(pat); }
    if (learned.length) d.noisy = [...new Set([...noisy, ...learned])].slice(-NOISY);
    const keep = new Set(d.noisy || []);
    // The price moves only when both reads agree; otherwise the old one stays and the next read looks again.
    // The title is the page's name; what changed goes below it (on screen, in Discord and in the history).
    if (priceMoved && same(first.price, second.price)) {
      const down = second.price.value < d.price.value, what = `${down ? 'Preço caiu' : 'Preço subiu'}: ${d.price.text} → ${second.price.text}`;
      out.push({ event: 'price', id: String((d.n = (d.n || 0) + 1)), title: name, text: what, sub: what, url: source.target.url });
      d.price = second.price;
    }
    if (!wantText) { d.lines = v1; keepOrig(d, v1, v1.orig); return out; }
    const t2 = diff(d.lines, v2);
    let added = t1.added.filter((l) => t2.added.includes(l) && !noisyLine(l, keep)), removed = t1.removed.filter((l) => t2.removed.includes(l) && !noisyLine(l, keep));
    // A line where only a plain number changed ("93 points" -> "94 points", "1.234 views") is a counter, not news. Money and % stay.
    const counter = new Set(removed.filter((l) => !MONEY_OR_PCT.test(l)).map(shape));
    const counted = added.filter((l) => !MONEY_OR_PCT.test(l) && counter.has(shape(l))).map(shape);
    if (counted.length) {
      const c = new Set(counted);
      added = added.filter((l) => !c.has(shape(l))); removed = removed.filter((l) => !c.has(shape(l)));
      d.noisy = [...new Set([...(d.noisy || []), ...c])].slice(-NOISY);
    }
    if (added.length || removed.length) {
      const shown = (l) => cut(v1.orig[l] || d.orig?.[l] || l.replace(/¤/g, '…'), 120);
      const lines = [...added.slice(0, 3).map((l) => `+ ${shown(l)}`), ...removed.slice(0, 3).map((l) => `− ${shown(l)}`)];
      const more = added.length + removed.length - lines.length;
      out.push({ event: 'change', id: String((d.n = (d.n || 0) + 1)), title: name, text: lines.join('\n') + (more > 0 ? `\n(+${more})` : ''), sub: 'O texto da página mudou', url: source.target.url });
    }
    // What was saved moves only by what was alerted, or dropped as noise. Anything not confirmed is looked at again next time.
    const now = new Set(d.noisy || []), base = d.lines.filter((l) => !noisyLine(l, now));
    for (const l of removed) { const i = base.indexOf(l); if (i >= 0) base.splice(i, 1); }
    d.lines = [...base, ...added];
    keepOrig(d, d.lines, d.orig, v1.orig);
    return out;
  },
};
