// Leitura genérica de página: não depende do layout de nenhum site.
// `scanPage` roda DENTRO da página aberta com o login da pessoa e só olha o que está na tela:
//  - a lista que mais parece um feed (o maior grupo de irmãos parecidos, com texto);
//  - os números de "não lido" (bolinhas com número dentro de links e botões, e o "(3)" do título).
// Se o site mudar o visual, a lista continua sendo "muitos blocos iguais com texto", então segue funcionando.

function scanPage() {
  const LOGIN = /\/(login|signin|sign_in|i\/flow\/login|accounts\/login|ServiceLogin|v3\/signin)\b/i;
  const shown = (e) => e.getClientRects().length > 0;
  const chat = /^\/(messages|i\/chat|direct)(\/|$)/.test(location.pathname);
  const pass = [...document.querySelectorAll('input[type=password]')].some(shown);
  // O chat novo do X pede um código próprio para abrir as mensagens. Isso não é "saiu da conta".
  const locked = chat && !LOGIN.test(location.href) && (/\/pin(\/|$)/.test(location.pathname) || pass || [...document.querySelectorAll('input[inputmode=numeric],input[autocomplete=one-time-code]')].some(shown));
  const loggedOut = LOGIN.test(location.href) || (pass && !locked);
  const TIME = /(\bhá\s+)?\b\d{1,3}\s?(s|seg|min|m|h|d|sem|w|mo|a|y)\b(\s+(atrás|ago))?|\b(agora|now|ontem|yesterday|just now)\b/gi;
  const chrome = (e) => e.closest('nav,header,footer,aside,[role=navigation],[role=banner],[role=dialog],[role=menu],[aria-hidden="true"]');
  const sig = (e) => `${e.tagName}|${e.getAttribute('role') || ''}|${e.getAttribute('data-testid') || [...e.classList].sort()[0] || ''}`;

  // 1) A lista: entre todos os elementos com 3+ filhos do mesmo tipo, fica o de mais itens com texto de verdade.
  let best = null, bestScore = 0;
  for (const p of document.body.querySelectorAll('*')) {
    if (p.childElementCount < 3) continue;
    const groups = new Map();
    for (const c of p.children) { const k = sig(c); groups.set(k, (groups.get(k) || []).concat(c)); }
    for (const list of groups.values()) {
      if (list.length < 3) continue;
      const lens = list.map((c) => c.textContent.trim().length).filter((n) => n >= 6 && n <= 1500);
      if (lens.length < 3) continue;
      const score = lens.length * Math.min(lens.reduce((a, b) => a + b, 0) / lens.length, 160);
      if (score > bestScore && !chrome(p)) { best = list; bestScore = score; }
    }
  }
  // Caixa de mensagens: uma linha por conversa, mesmo que só exista uma.
  if (chat) {
    const talk = (a) => { try { return (new URL(a.href).pathname.match(/^\/(?:messages|i\/chat|direct\/t)\/([\w:-]*\d[\w:-]*)\/?$/) || [])[1]; } catch { return null; } };
    const rows = new Map();
    for (const a of document.querySelectorAll('a[href]')) {
      const id = talk(a);
      if (id && !rows.has(id) && !a.closest('nav,header')) rows.set(id, a.closest('[role=listitem],[role=row],li,[data-testid*="conversation" i]') || a);
    }
    if (rows.size) best = [...new Set(rows.values())];
  } else {
    // Notificações marcadas como <article>: valem mesmo que sejam só uma ou duas.
    const arts = [...document.querySelectorAll('main article')].filter((a) => !a.parentElement.closest('article'));
    if (arts.length && location.pathname.startsWith('/notifications')) best = arts;
  }
  const linkScore = (h) => (/\d{5,}/.test(h) ? 2 : 0) + h.split('/').length / 10;
  const items = (best || []).map((c) => {
    const r = c.getBoundingClientRect();
    if (!r.height) return null;
    const t = c.querySelector('time');
    const tt = t ? t.innerText.trim() : '';
    const lines = (c.innerText || c.textContent).split('\n').map((s) => s.trim()).filter((s) => s && s !== tt && s.replace(TIME, '').replace(/[·•\s]/g, '') && !(chat && /^\d{1,3}\+?$/.test(s))); // na caixa de mensagens, número solto é a bolinha de não lidas
    const key = lines.join(' ').replace(TIME, '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (key.length < 3) return null;
    const links = [...(c.matches('a[href]') ? [c] : []), ...c.querySelectorAll('a[href]')].map((a) => a.href).filter((h) => /^https?:/.test(h));
    const img = [...c.querySelectorAll('img')].map((i) => i.currentSrc || i.getAttribute('src') || '').find((s) => /^https:/.test(s));
    return { key, title: (lines[0] || '').slice(0, 200), text: lines.slice(1).join('\n').slice(0, 600), url: links.sort((a, b) => linkScore(b) - linkScore(a))[0], avatar: img, when: (t && t.getAttribute('datetime')) || undefined };
  }).filter(Boolean);

  // 2) Números de "não lido".
  const badges = [];
  for (const e of document.body.querySelectorAll('*')) {
    if (e.childElementCount) continue;
    const s = e.textContent.trim();
    if (!/^\d{1,3}\+?$/.test(s)) continue;
    const r = e.getBoundingClientRect();
    if (!r.width || r.width > 44 || r.height > 32) continue;
    const host = e.closest('a,button,[role=link],[role=button],[role=tab]');
    if (!host) continue;
    badges.push({ n: parseInt(s, 10), label: `${host.getAttribute('aria-label') || ''} ${host.getAttribute('href') || ''} ${host.textContent.trim().slice(0, 60)}` });
  }
  for (const e of document.querySelectorAll('[aria-label]')) {
    const m = e.getAttribute('aria-label').match(/(\d+)\s+(notifica|mensage|conversa|não lid|unread|new )/i);
    if (m && !badges.some((b) => b.label.includes(e.getAttribute('aria-label')))) badges.push({ n: +m[1], label: e.getAttribute('aria-label') + ' ' + (e.getAttribute('href') || '') });
  }
  // Bolinha sem número no ícone de mensagens: conta como uma.
  for (const a of document.querySelectorAll('a[href="/messages"],a[href="/i/chat"]')) {
    if (/unread|não lid|\bnew\b|\bnov[ao]s?\b/i.test(a.getAttribute('aria-label') || '') && !badges.some((b) => /messag|mensag|chat|direct/i.test(b.label))) { badges.push({ n: 1, label: 'chat' }); break; }
  }
  // Só a estrutura (sem nomes, textos nem números de conta), para o registro ajudar quando o site mudar.
  const mask = (s) => s.replace(/[\w-]*\d[\w-]*/g, '#');
  const shape = chat ? { at: mask(location.pathname), ids: [...new Set([...document.querySelectorAll('main [data-testid]')].map((e) => mask(e.getAttribute('data-testid'))))].slice(0, 25), links: [...new Set([...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href').split('?')[0]).filter((h) => /^\/(messages|i\/chat)/.test(h)).map(mask))].slice(0, 10) } : undefined;
  const title = +((document.title.match(/^\((\d+)\+?\)/) || [])[1] || 0);
  return { shape, loggedOut, locked, items, badges, title, url: location.href, life: window.__avm || 0 };
}

// Só o que é novo. Se quase tudo "virou novo" de uma vez, o site mudou o visual: marca sem avisar.
function pickNew(items, seen) {
  const fresh = items.filter((i) => !seen(i.key));
  if (fresh.length > 6 && fresh.length >= items.length * 0.6) return fresh.map((i) => ({ ...i, quiet: true }));
  return fresh;
}
// Caixa de mensagens: cada conversa é um item (nome em cima, última mensagem embaixo).
// Quando a última mensagem muda, a chave muda e vira aviso. Mensagem que você mesmo mandou não avisa.
const MINE = /^(você|voce|you)\s*:/i;
const said = (n) => (n.text || '').split('\n').map((s) => s.trim()).filter((s) => s && !/^@\w+$/.test(s))[0] || ''; // sem a linha do @usuario
// memo guarda a última mensagem de cada conversa: "oi" hoje e "oi" amanhã são duas mensagens, mesmo com o texto igual a uma antiga.
function directs(items, seen, prefix, memo) {
  const known = memo && Object.keys(memo).length > 0, talk = (i) => (/\/(messages|chat|t)\/[\w:-]*\d/.test(i.url || '') ? i.url : '');
  const isSeen = new Map(items.map((i) => [i.key, known && talk(i) && memo[talk(i)] ? memo[talk(i)] === i.key : seen(prefix + i.key)]));
  if (memo) for (const i of items) if (talk(i)) memo[talk(i)] = i.key;
  return pickNew(items, (k) => isSeen.get(k)).map((i) => (seen(prefix + i.key) ? { ...i, again: ':' + Date.now() } : i)).filter((n) => n.title && !MINE.test(said(n))).map((n) => ({
    event: 'dm', id: n.key, key: prefix + n.key + (n.again || ''), quiet: n.quiet, avatar: n.avatar, url: n.url,
    title: `${n.title} mandou uma mensagem`, text: said(n).replace(/\s*·\s*\d+\s*\w+$/, '').slice(0, 300),
  }));
}
// Tipo do aviso pelo texto, em português e inglês. O que não bate cai em "other".
const classify = (text, rules) => (rules.find(([, re]) => re.test(text)) || ['other'])[0];
// Números de "não lido": mensagens de um lado, o resto do outro.
function unread(r) {
  const msg = r.badges.filter((b) => /direct|inbox|messag|mensag|conversa|chat/i.test(b.label)).reduce((a, b) => a + b.n, 0);
  const all = r.badges.reduce((a, b) => a + b.n, 0);
  return { message: msg, other: Math.max(all - msg, r.title - msg, 0) };
}
module.exports = { directs, scanPage, pickNew, classify, unread };
