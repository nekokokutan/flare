// Leitura genérica de página: não depende do layout de nenhum site.
// `scanPage` roda DENTRO da página aberta com o login da pessoa e só olha o que está na tela:
//  - a lista que mais parece um feed (o maior grupo de irmãos parecidos, com texto);
//  - os números de "não lido" (bolinhas com número dentro de links e botões, e o "(3)" do título).
// Se o site mudar o visual, a lista continua sendo "muitos blocos iguais com texto", então segue funcionando.

function scanPage() {
  const LOGIN = /\/(login|signin|sign_in|i\/flow\/login|accounts\/login|ServiceLogin|v3\/signin)\b/i;
  const shown = (e) => e.getClientRects().length > 0;
  const chat = /^\/(messages|i\/chat|direct)(\/|$)/.test(location.pathname);
  // O chat novo do X mora em "shadow roots": pedaços isolados da página, que a busca comum não enxerga. Aqui entra em cada um.
  const roots = [document];
  if (chat) for (let i = 0; i < roots.length && roots.length < 200; i++) for (const e of roots[i].querySelectorAll('*')) if (e.shadowRoot) roots.push(e.shadowRoot);
  const deep = (q) => roots.flatMap((r) => [...r.querySelectorAll(q)]);
  const pass = deep('input[type=password]').some(shown);
  // O chat novo do X pede um código próprio para abrir as mensagens. Isso não é "saiu da conta".
  const locked = chat && !LOGIN.test(location.href) && (/\/pin(\/|$)/.test(location.pathname) || pass || deep('input[inputmode=numeric],input[autocomplete=one-time-code],input[pattern="[0-9]*"],[data-testid="pin-title"],[data-testid="pin-code-input-container"],[data-testid="pin-onboarding-title"]').some(shown));
  const tg = location.hostname === 'web.telegram.org';
  const loggedOut = LOGIN.test(location.href) || (pass && !locked) || (tg && !!document.querySelector('#auth-qr-form,#auth-phone-number-form,#auth-code-form,#auth-password-form'));
  const TIME = /(\bhá\s+)?\b\d{1,3}\s?(s|seg|min|m|h|d|sem|w|mo|a|y)\b(\s+(atrás|ago))?|\b(agora|now|ontem|yesterday|just now)\b/gi;
  // Hora por extenso, de relógio ou data: também não faz parte do item, senão ele "vira novo" a cada leitura.
  const U = '(?:s|seg|segundos?|secs?|seconds?|min|mins|minutos?|minutes?|m|h|hrs?|horas?|hours?|d|dias?|days?|sem|semanas?|w|wk|weeks?|mo|mês|meses|months?|a|anos?|y|yrs?|years?)';
  const REL = `(?:há\\s+(?:\\d{1,3}|uma?)\\s?${U}|(?:\\d{1,3}|uma?|an?|one)\\s?${U}\\s+(?:atrás|ago))`;
  const MONTH = '(?:jan|fev|feb|mar|abr|apr|mai|may|jun|jul|ago|aug|set|sep|out|oct|nov|dez|dec)[a-zç]{0,7}\\.?';
  const AGO = new RegExp(`\\b${REL}(?![\\wà-ú])`, 'gi'), CLOCK = /^\d{1,2}:\d{2}(:\d{2})?(\s?[ap]\.?m\.?)?$/i;
  const WHEN = new RegExp(`^(?:${REL}|\\d{1,3}\\s?${U}\\.?|agora( mesmo)?|now|just now|(ontem|yesterday|hoje|today)([\\s,]+(às|at))?([\\s,]*\\d{1,2}:\\d{2}(\\s?[ap]m)?)?|\\d{1,2}(\\s+de)?\\s+${MONTH}(,?\\s+(de\\s+)?\\d{4})?|${MONTH}\\s+\\d{1,2}(,?\\s+\\d{4})?|\\d{1,2}/\\d{1,2}(/\\d{2,4})?)$`, 'i');
  // Só conta como hora o pedacinho da página que é a hora inteira. "Vamos às 20:00?" é conversa e continua no item.
  const clocks = (c, t) => {
    const all = [...c.querySelectorAll('*')].filter((e) => !e.childElementCount).map((e) => e.textContent.trim()).filter((s) => s && s.length < 32), rel = all.filter((s) => WHEN.test(s));
    if (rel.length) return !chat ? rel : rel.some((s) => !s.replace(TIME, '').trim()) ? [] : rel.slice(-1);
    return t ? (CLOCK.test(t) ? [t] : []) : all.filter((s) => CLOCK.test(s)).slice(-1);
  };
  const noClock = (lines, times) => {
    const out = [...lines];
    for (const t of times) {
      const whole = out.indexOf(t), i = whole >= 0 ? whole : out.findIndex((s) => s.endsWith(t) || s.startsWith(t + ' '));
      if (whole >= 0) out.splice(whole, 1);
      else if (i >= 0) out[i] = (out[i].endsWith(t) ? out[i].slice(0, -t.length) : out[i].slice(t.length)).replace(/^[\s·•]+|[\s·•]+$/g, '');
    }
    return out.filter(Boolean);
  };
  const chrome = (e) => e.closest('nav,header,footer,aside,[role=navigation],[role=banner],[role=dialog],[role=menu],[aria-hidden="true"]');
  const sig = (e) => `${e.tagName}|${e.getAttribute('role') || ''}|${e.getAttribute('data-testid') || [...e.classList].sort()[0] || ''}`;

  // 1) A lista: entre todos os elementos com 3+ filhos do mesmo tipo, fica o de mais itens com texto de verdade.
  let best = null, bestScore = 0;
  for (const p of document.body.querySelectorAll('*')) {
    if (p.childElementCount < 3) continue;
    const groups = new Map();
    for (const c of p.children) { const k = sig(c); groups.set(k, (groups.get(k) || []).concat(c)); }
    for (const all of groups.values()) {
      const rate = (list) => {
        const lens = list.map((c) => c.textContent.trim().length).filter((n) => n >= 6 && n <= 1500);
        return lens.length < 3 ? 0 : lens.length * Math.min(lens.reduce((a, b) => a + b, 0) / lens.length, 160);
      };
      if (all.length < 3 || rate(all) <= bestScore || chrome(p)) continue;
      // Menu escondido com muito texto não pode ganhar da lista que está na tela.
      const list = all.filter(shown), score = rate(list);
      if (score > bestScore) { best = list; bestScore = score; }
    }
  }
  // Caixa de mensagens: uma linha por conversa, mesmo que só exista uma.
  if (chat) {
    const talk = (a) => { try { return (new URL(a.href).pathname.match(/^\/(?:messages|i\/chat|direct\/t)\/([\w:-]*\d[\w:-]*)\/?$/) || [])[1]; } catch { return null; } };
    // Link vazio esticado por cima da linha (chat novo do X): a linha é o primeiro bloco em volta com texto e sem outra conversa dentro.
    const rowOf = (a, id) => { let e = a; while (!(e.innerText || '').trim() && e.parentElement && [...e.parentElement.querySelectorAll('a[href]')].every((x) => [id, undefined, null].includes(talk(x)))) e = e.parentElement; return e; };
    const rows = new Map();
    for (const a of deep('a[href]')) {
      const id = talk(a);
      if (id && !rows.has(id) && !a.closest('nav,header')) rows.set(id, a.closest('[role=listitem],[role=row],li,[data-testid*="conversation" i]') || rowOf(a, id));
    }
    if (rows.size) best = [...new Set(rows.values())];
    else if (/(^|\.)x\.com$/.test(location.hostname)) best = null; // sem conversa na tela, uma lista qualquer não é mensagem
  } else {
    // Notificações marcadas como <article>: valem mesmo que sejam só uma ou duas.
    const arts = [...document.querySelectorAll('main article')].filter((a) => !a.parentElement.closest('article'));
    if (arts.length && location.pathname.startsWith('/notifications')) best = arts;
    // Uma ou duas linhas não formam "lista": vale o que a própria página diz ser um item.
    if (!best) {
      const q = 'ytcp-comment-thread,[role=feed]>*,[role=article],article', few = [...document.querySelectorAll(q)].filter((e) => shown(e) && !chrome(e) && !e.parentElement.closest(q) && e.textContent.trim().length >= 6);
      if (few.length) best = few;
    }
  }
  const linkScore = (h) => (/\d{5,}/.test(h) ? 2 : 0) + h.split('/').length / 10;
  // Chat novo do X: nome, hora, última mensagem e bolinha de não lida ficam sempre nos mesmos lugares da linha.
  const DM = 'dm-conversation-item-';
  const talks = chat ? deep(`[data-testid^="${DM}"],[data-testid="dm-message-requests-inbox-row"]`).filter(shown).map((c) => {
    const id = c.getAttribute('data-testid'), ask = !id.startsWith(DM), a = c.matches('a[href]') ? c : c.querySelector('a[href*="/chat/"]');
    const row = c.querySelector('[data-inbox-row]') || c, box = row.lastElementChild || row;
    const line = (e) => ((e && e.innerText) || '').replace(/\s+/g, ' ').trim();
    const [head, body] = box.children, img = c.querySelector('img');
    const all = (c.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean);
    const title = line(head && (head.firstElementChild || head)) || all[0] || '';
    return {
      dm: true, ask, title: title.slice(0, 200), text: (line(body && (body.firstElementChild || body)) || '').slice(0, 600),
      age: head && head.childElementCount > 1 ? line(head.lastElementChild) : '',
      unread: !!c.querySelector('[data-inbox-row-dot="unread"],svg[data-icon="icon-circle-fill"],[aria-label^="unread" i],[aria-label^="não lid" i]'), typing: !!c.querySelector('[data-testid="dm-typing-indicator"]'),
      url: a ? a.href : 'https://x.com/i/chat/' + id.slice(DM.length).replace(/:/g, '-'), avatar: img && /^https:/.test(img.src) ? img.src : undefined,
    };
  }).filter((t) => t.title).map((t) => ({ ...t, key: `${t.url} ${t.text}` })) : [];
  // Telegram: a lista de conversas do site oficial, que tem código aberto.
  // Sem as marcas de sempre, vale o link da conversa (#número). Linha sem número fica de fora: não dá para saber se é a do código de login.
  const tgId = (c) => ((c.getAttribute('data-testid') || '').match(/^chat-item-(.+)/) || [])[1] || [c, ...c.querySelectorAll('a[href]')].map((a) => ((a.getAttribute('href') || '').match(/^(?:https:\/\/web\.telegram\.org\/a\/)?#(-?\d+)$/) || [])[1]).find(Boolean);
  const tgRows = !tg ? [] : [() => [...document.querySelectorAll('[data-testid^="chat-item-"]')], () => [...document.querySelectorAll('.ListItem.Chat')], () => [...document.querySelectorAll('a[href*="#"]')].filter(tgId).map((a) => a.closest('[class*="ListItem"],[role=listitem],li') || a)].map((f) => f().filter((c) => shown(c) && tgId(c))).find((l) => l.length) || [];
  for (const c of new Set(tgRows)) {
    const id = tgId(c);
    if (id === '777000') continue; // conta oficial do Telegram: é por ela que chega o código de login
    const line = (q) => ((c.querySelector(q) || {}).innerText || '').replace(/\s+/g, ' ').trim();
    const known = line('.info-row h3') || line('.info-row .title') || line('h3'), body = line('.subtitle .last-message') || line('.subtitle p') || line('.last-message');
    // Visual novo: nome em cima, mensagem embaixo; hora e número soltos não são mensagem.
    const bits = [...c.querySelectorAll('*')].filter((e) => !e.childElementCount && !e.closest('h3,p')).map((e) => e.textContent.trim()), isAge = (s) => WHEN.test(s) || CLOCK.test(s);
    const rest = known && body ? [] : noClock((c.innerText || '').split('\n').map((s) => s.trim()).filter((s) => s && s !== known), bits.filter((s) => isAge(s) || /^\d{1,4}\+?$/.test(s)).reverse());
    if (rest.length > 1 && rest[0].length <= 2 && !known) rest.shift(); // iniciais no lugar da foto
    const title = known || rest.shift() || '', text = body || rest.join(' ');
    const mark = c.querySelector('.subtitle [data-testid="chat-unread"]') || c.querySelector('[data-testid="chat-unread"],.ChatBadge.unread') || [...c.querySelectorAll('*')].find((e) => !e.childElementCount && shown(e) && /^\d{1,4}\+?$/.test(e.textContent.trim()) && e.textContent.trim() !== text && !e.closest('h3,p')), img = c.querySelector('.Avatar img');
    const url = `https://web.telegram.org/a/#${id}`;
    if (title) talks.push({ dm: true, title: title.slice(0, 200), text: text.slice(0, 600), age: line('.LastMessageMeta .time') || line('.time') || bits.find(isAge) || '', n: mark ? parseInt(mark.innerText, 10) || 1 : 0, unread: !!mark, typing: !!c.querySelector('.typing-status'), muted: !!c.querySelector('.icon-muted,.muted'), marks: !!c.querySelector('.info-row'), mine: !!c.querySelector('.MessageOutgoingStatus'), url, avatar: img && /^https:/.test(img.src) ? img.src : undefined, key: `${url} ${text}` });
  }
  const items = talks.length ? talks : tg ? [] : (best || []).map((c) => {
    const r = c.getBoundingClientRect();
    if (!r.height) return null;
    const t = c.querySelector('time');
    const tt = t ? t.innerText.trim() : '';
    const raw = (c.innerText || c.textContent).split('\n').map((s) => s.trim()).filter((s) => s && s !== tt && s.replace(TIME, '').replace(/[·•\s]/g, '') && !(chat && /^\d{1,3}\+?$/.test(s))); // na caixa de mensagens, número solto é a bolinha de não lidas
    const lines = noClock(raw, clocks(c, tt));
    if (chat && lines.length > 1 && lines[0].length === 1 && lines[1].startsWith(lines[0])) lines.shift(); // inicial no lugar da foto
    const id = (s) => s.replace(TIME, '').replace(/\s+/g, ' ').trim().slice(0, 300);
    const key = id(chat ? lines.join(' ') : lines.join(' ').replace(AGO, '')), old = id(raw.join(' ')); // old: a chave das versões anteriores
    if (key.length < 3) return null;
    const links = [...(c.matches('a[href]') ? [c] : []), ...c.querySelectorAll('a[href]')].map((a) => a.href).filter((h) => /^https?:/.test(h));
    const img = [...c.querySelectorAll('img')].map((i) => i.currentSrc || i.getAttribute('src') || '').find((s) => /^https:/.test(s));
    return { key, old: old === key ? undefined : old, title: (lines[0] || '').slice(0, 200), text: lines.slice(1).join('\n').slice(0, 600), url: links.sort((a, b) => linkScore(b) - linkScore(a))[0], avatar: img, when: (t && t.getAttribute('datetime')) || undefined };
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
    const l = e.getAttribute('aria-label'), menu = e.matches('a[href="/messages"],a[href="/i/chat"],a[href="/notifications"],a[href="/direct/inbox/"]'); // no menu, o número vale em qualquer idioma
    const m = l.match(/(\d+)\s+(notifica|mensage|conversa|não lid|unread|new )/i) || (menu && l.match(/(?:^|\D)(\d{1,3})(?!\d)/));
    if (m && !badges.some((b) => b.label.includes(l))) badges.push({ n: +m[1], label: l + ' ' + (e.getAttribute('href') || '') });
  }
  // Bolinha sem número no ícone de mensagens: conta como uma.
  for (const a of document.querySelectorAll('a[href="/messages"],a[href="/i/chat"]')) {
    if (/unread|não lid|\bnew\b|\bnov[ao]s?\b/i.test(a.getAttribute('aria-label') || '') && !badges.some((b) => /messag|mensag|chat|direct/i.test(b.label))) { badges.push({ n: 1, label: 'chat' }); break; }
  }
  // Só a estrutura (sem nomes, textos nem números de conta), para o registro ajudar quando o site mudar.
  const mask = (s) => s.replace(/[\w-]*\d[\w-]*/g, '#');
  const shape = chat ? { at: mask(location.pathname), partes: roots.length - 1, novas: talks.filter((t) => t.unread).length, ids: [...new Set(deep('[data-testid]').map((e) => e.getAttribute('data-testid').replace(/\d+/g, '#')).filter((s) => /^(dm-|pin-|conversation|message)/i.test(s)))].slice(0, 25), links: [...new Set(deep('a[href]').map((a) => a.getAttribute('href').split('?')[0]).filter((h) => /^\/(messages|i\/chat)/.test(h)).map(mask))].slice(0, 10) } : undefined;
  const title = +((document.title.match(/^\((\d+)\+?\)/) || [])[1] || 0);
  return { shape, pane: tg ? !!document.querySelector('#LeftColumn,.chat-list') || tgRows.length > 0 : undefined, inbox: talks.length > 0 || deep('[data-testid="dm-inbox-panel"]').some(shown), loggedOut, locked, items, badges, title, url: location.href, life: window.__avm || 0 };
}

// Só o que é novo. Se quase tudo "virou novo" de uma vez, o site mudou o visual: marca sem avisar.
function pickNew(items, seen) {
  // Já visto com a chave de uma versão anterior: troca de chave sem avisar.
  const fresh = items.filter((i) => !seen(i.key)).map((i) => (i.old && seen(i.old) ? { ...i, quiet: true } : i)), news = fresh.filter((i) => !i.quiet);
  if (news.length > 6 && news.length >= items.length * 0.6) return fresh.map((i) => ({ ...i, quiet: true }));
  return fresh;
}
// Caixa de mensagens: cada conversa é um item (nome em cima, última mensagem embaixo).
// Quando a última mensagem muda, a chave muda e vira aviso. Mensagem que você mesmo mandou não avisa.
const MINE = /^(você|voce|you)\s*:/i;
const said = (n) => (n.text || '').split('\n').map((s) => s.trim()).filter((s) => s && !/^@\w+$/.test(s))[0] || ''; // sem a linha do @usuario
// memo guarda a última mensagem de cada conversa: "oi" hoje e "oi" amanhã são duas mensagens, mesmo com o texto igual a uma antiga.
function directs(items, seen, prefix, memo) {
  const known = memo && Object.keys(memo).length > 0, talk = (i) => (/\/(messages|chat|t)\/[\w:-]*\d/.test(i.url || '') ? i.url : '');
  const isSeen = new Map(items.map((i) => [i.key, known && talk(i) && memo[talk(i)] ? [i.key, i.old].includes(memo[talk(i)]) : seen(prefix + i.key) || !!(i.old && seen(prefix + i.old))]));
  if (memo) for (const i of items) if (talk(i)) memo[talk(i)] = i.key;
  return pickNew(items, (k) => isSeen.get(k)).map((i) => (seen(prefix + i.key) ? { ...i, again: ':' + Date.now() } : i)).filter((n) => n.title && !MINE.test(said(n))).map((n) => ({
    event: 'dm', id: n.key, key: prefix + n.key + (n.again || ''), quiet: n.quiet, avatar: n.avatar, url: n.url,
    title: `${n.title} mandou uma mensagem`, text: said(n).replace(/\s*·\s*\d+\s*\w+$/, '').slice(0, 300),
  }));
}
// "now", "2m", "3 h", "1 sem" em minutos. Data ou texto desconhecido: null.
function ageOf(s) {
  if (/^(now|just now|agora)/i.test(s || '')) return 0;
  if (/^(ontem|yesterday)/i.test(s || '')) return 1440;
  const c = /^(\d{1,2}):(\d{2})\s*([ap])?/i.exec(s || ''); // hora do relógio: mensagem de hoje
  if (c) { const d = new Date(), t = ((+c[1] % (c[3] ? 12 : 24)) + (/p/i.test(c[3] || '') ? 12 : 0)) * 60 + +c[2]; return Math.max(0, d.getHours() * 60 + d.getMinutes() - t); }
  const m = /^(?:há\s+|hace\s+|vor\s+|il y a\s+)?(\d+)\s*(?:(s|seg|segundos?|secs?|seconds?)|(m|mins?|minutos?|minutes?)|(h|hrs?|horas?|hours?)|(d|dias?|days?)|(sem|semanas?|w|weeks?))\b/i.exec(s || '');
  return m ? m[1] * [0, 1, 60, 1440, 10080][m.slice(2).findIndex(Boolean)] : null;
}
// Chat novo do X: a bolinha diz o que está sem ler. Avisa quando a conversa ganha a bolinha, muda de texto ou fica mais recente.
function chats(items, memo) {
  const first = !Object.keys(memo).length, out = [];
  for (const i of items) {
    if (i.typing) continue; // "digitando…" no lugar da mensagem
    const was = memo[i.url], age = ageOf(i.age);
    memo[i.url] = { t: i.text, u: i.unread, a: age, ...(i.n !== undefined ? { n: i.n, h: i.age } : {}) };
    if (first || !i.unread || i.mine || MINE.test(i.text)) continue;
    // Conversa que nunca apareceu: só é novidade se for recente (a lista antiga pode ir chegando aos poucos).
    const isNew = was && i.n !== undefined ? i.n > (was.n || 0) || (i.n === was.n && was.t !== i.text && was.h !== i.age) : was ? !was.u || was.t !== i.text || (age !== null && was.a !== null && age < was.a) : age === null ? !i.age : age <= 60;
    if (isNew) out.push({ event: 'dm', id: `${i.url} ${Date.now()}`, key: `xdm:${i.key}:${Date.now()}`, avatar: i.avatar, url: i.url, title: i.ask ? 'Novo pedido de mensagem no X' : `${i.title} mandou uma mensagem`, text: i.text.slice(0, 300) });
  }
  return out;
}
// Tipo do aviso pelo texto, em português e inglês. O que não bate cai em "other".
const classify = (text, rules) => (rules.find(([, re]) => re.test(text)) || ['other'])[0];
// Números de "não lido": mensagens de um lado, o resto do outro.
function unread(r) {
  const msg = r.badges.filter((b) => /direct|inbox|messag|mensag|conversa|chat/i.test(b.label)).reduce((a, b) => a + b.n, 0);
  const all = r.badges.reduce((a, b) => a + b.n, 0);
  return { message: msg, other: Math.max(all - msg, r.title - msg, 0) };
}
module.exports = { directs, chats, ageOf, scanPage, pickNew, classify, unread };
