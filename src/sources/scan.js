// Generic page reader: doesn't depend on any site's layout.
// `scanPage` runs INSIDE the page opened with the user's login and only looks at what is on screen:
//  - the list that looks most like a feed (the largest group of similar siblings with text);
//  - the unread counts (badges with a number inside links and buttons, and the "(3)" in the title).
// If the site changes its look, the list is still "many similar blocks with text", so it keeps working.

function scanPage() {
  const LOGIN = /\/(login|signin|sign_in|i\/flow\/login|accounts\/login|ServiceLogin|v3\/signin)\b/i;
  const shown = (e) => e.getClientRects().length > 0;
  const chat = /^\/(messages|i\/chat|direct)(\/|$)/.test(location.pathname);
  // X's new chat lives in shadow roots: isolated parts of the page a normal query can't see. This goes into each one.
  const roots = [document];
  if (chat) for (let i = 0; i < roots.length && roots.length < 200; i++) for (const e of roots[i].querySelectorAll('*')) if (e.shadowRoot) roots.push(e.shadowRoot);
  const deep = (q) => roots.flatMap((r) => [...r.querySelectorAll(q)]);
  const pass = deep('input[type=password]').some(shown);
  // X's new chat asks for its own code to open the messages. That doesn't mean "signed out".
  const locked = chat && !LOGIN.test(location.href) && (/\/pin(\/|$)/.test(location.pathname) || pass || deep('input[inputmode=numeric],input[autocomplete=one-time-code],input[pattern="[0-9]*"],[data-testid="pin-title"],[data-testid="pin-code-input-container"],[data-testid="pin-onboarding-title"]').some(shown));
  const tg = location.hostname === 'web.telegram.org';
  const loggedOut = LOGIN.test(location.href) || (pass && !locked) || (tg && !!document.querySelector('#auth-qr-form,#auth-phone-number-form,#auth-code-form,#auth-password-form'));
  const TIME = /(\bhá\s+)?\b\d{1,3}\s?(s|seg|min|m|h|d|sem|w|mo|a|y)\b(\s+(atrás|ago))?|\b(agora|now|ontem|yesterday|just now)\b/gi;
  // A written-out time, clock time or date isn't part of the item either, otherwise it "becomes new" on every read.
  const U = '(?:s|seg|segundos?|secs?|seconds?|min|mins|minutos?|minutes?|m|h|hrs?|horas?|hours?|d|dias?|days?|sem|semanas?|w|wk|weeks?|mo|mês|meses|months?|a|anos?|y|yrs?|years?)';
  const REL = `(?:há\\s+(?:\\d{1,3}|uma?)\\s?${U}|(?:\\d{1,3}|uma?|an?|one)\\s?${U}\\s+(?:atrás|ago))`;
  const MONTH = '(?:jan|fev|feb|mar|abr|apr|mai|may|jun|jul|ago|aug|set|sep|out|oct|nov|dez|dec)[a-zç]{0,7}\\.?';
  const AGO = new RegExp(`\\b${REL}(?![\\wà-ú])`, 'gi'), CLOCK = /^\d{1,2}:\d{2}(:\d{2})?(\s?[ap]\.?m\.?)?$/i;
  const WHEN = new RegExp(`^(?:${REL}|\\d{1,3}\\s?${U}\\.?|agora( mesmo)?|now|just now|(ontem|yesterday|hoje|today)([\\s,]+(às|at))?([\\s,]*\\d{1,2}:\\d{2}(\\s?[ap]m)?)?|\\d{1,2}(\\s+de)?\\s+${MONTH}(,?\\s+(de\\s+)?\\d{4})?|${MONTH}\\s+\\d{1,2}(,?\\s+\\d{4})?|\\d{1,2}/\\d{1,2}(/\\d{2,4})?)$`, 'i');
  // Only a page fragment that is entirely a time counts as time. "See you at 20:00?" is conversation and stays in the item.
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

  // 1) The list: among all elements with 3+ children of the same type, the one with the most items with real text wins.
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
      // A hidden menu with a lot of text can't beat the list on screen.
      const list = all.filter(shown), score = rate(list);
      if (score > bestScore) { best = list; bestScore = score; }
    }
  }
  // Inbox: one row per conversation, even if there is only one.
  if (chat) {
    const talk = (a) => { try { return (new URL(a.href).pathname.match(/^\/(?:messages|i\/chat|direct\/t)\/([\w:-]*\d[\w:-]*)\/?$/) || [])[1]; } catch { return null; } };
    // Empty link stretched over the row (X's new chat): the row is the first surrounding block with text and no other conversation inside.
    const rowOf = (a, id) => { let e = a; while (!(e.innerText || '').trim() && e.parentElement && [...e.parentElement.querySelectorAll('a[href]')].every((x) => [id, undefined, null].includes(talk(x)))) e = e.parentElement; return e; };
    const rows = new Map();
    for (const a of deep('a[href]')) {
      const id = talk(a);
      if (id && !rows.has(id) && !a.closest('nav,header')) rows.set(id, a.closest('[role=listitem],[role=row],li,[data-testid*="conversation" i]') || rowOf(a, id));
    }
    if (rows.size) best = [...new Set(rows.values())];
    else if (/(^|\.)x\.com$/.test(location.hostname)) best = null; // no conversations on screen: a random list isn't messages
  } else {
    // Notifications marked as <article>: valid even if there are only one or two.
    const arts = [...document.querySelectorAll('main article')].filter((a) => !a.parentElement.closest('article'));
    if (arts.length && location.pathname.startsWith('/notifications')) best = arts;
    // One or two rows don't make a "list": use what the page itself marks as an item.
    if (!best) {
      const q = 'ytcp-comment-thread,[role=feed]>*,[role=article],article', few = [...document.querySelectorAll(q)].filter((e) => shown(e) && !chrome(e) && !e.parentElement.closest(q) && e.textContent.trim().length >= 6);
      if (few.length) best = few;
    }
  }
  const linkScore = (h) => (/\d{5,}/.test(h) ? 2 : 0) + h.split('/').length / 10;
  // X's new chat: name, time, last message and unread badge are always in the same places in the row.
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
  // Telegram: the conversation list of the official site, which is open source.
  // Without the usual marks, use the conversation link (#number). Rows without a number are skipped: they could be the login code one.
  const tgId = (c) => ((c.getAttribute('data-testid') || '').match(/^chat-item-(.+)/) || [])[1] || [c, ...c.querySelectorAll('a[href]')].map((a) => ((a.getAttribute('href') || '').match(/^(?:https:\/\/web\.telegram\.org\/a\/)?#(-?\d+)$/) || [])[1]).find(Boolean);
  const tgRows = !tg ? [] : [() => [...document.querySelectorAll('[data-testid^="chat-item-"]')], () => [...document.querySelectorAll('.ListItem.Chat')], () => [...document.querySelectorAll('a[href*="#"]')].filter(tgId).map((a) => a.closest('[class*="ListItem"],[role=listitem],li') || a)].map((f) => f().filter((c) => shown(c) && tgId(c))).find((l) => l.length) || [];
  for (const c of new Set(tgRows)) {
    const id = tgId(c);
    if (id === '777000') continue; // official Telegram account: login codes arrive through it
    const line = (q) => ((c.querySelector(q) || {}).innerText || '').replace(/\s+/g, ' ').trim();
    const known = line('.info-row h3') || line('.info-row .title') || line('h3'), body = line('.subtitle .last-message') || line('.subtitle p') || line('.last-message');
    // New layout: name on top, message below; a lone time or number isn't a message.
    const bits = [...c.querySelectorAll('*')].filter((e) => !e.childElementCount && !e.closest('h3,p')).map((e) => e.textContent.trim()), isAge = (s) => WHEN.test(s) || CLOCK.test(s);
    const rest = known && body ? [] : noClock((c.innerText || '').split('\n').map((s) => s.trim()).filter((s) => s && s !== known), bits.filter((s) => isAge(s) || /^\d{1,4}\+?$/.test(s)).reverse());
    if (rest.length > 1 && rest[0].length <= 2 && !known) rest.shift(); // initials in place of the picture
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
    const raw = (c.innerText || c.textContent).split('\n').map((s) => s.trim()).filter((s) => s && s !== tt && s.replace(TIME, '').replace(/[·•\s]/g, '') && !(chat && /^\d{1,3}\+?$/.test(s))); // in the inbox, a lone number is the unread badge
    const lines = noClock(raw, clocks(c, tt));
    if (chat && lines.length > 1 && lines[0].length === 1 && lines[1].startsWith(lines[0])) lines.shift(); // initial in place of the picture
    const id = (s) => s.replace(TIME, '').replace(/\s+/g, ' ').trim().slice(0, 300);
    const key = id(chat ? lines.join(' ') : lines.join(' ').replace(AGO, '')), old = id(raw.join(' ')); // old: the key used by previous versions
    if (key.length < 3) return null;
    const links = [...(c.matches('a[href]') ? [c] : []), ...c.querySelectorAll('a[href]')].map((a) => a.href).filter((h) => /^https?:/.test(h));
    const img = [...c.querySelectorAll('img')].map((i) => i.currentSrc || i.getAttribute('src') || '').find((s) => /^https:/.test(s));
    return { key, old: old === key ? undefined : old, title: (lines[0] || '').slice(0, 200), text: lines.slice(1).join('\n').slice(0, 600), url: links.sort((a, b) => linkScore(b) - linkScore(a))[0], avatar: img, when: (t && t.getAttribute('datetime')) || undefined };
  }).filter(Boolean);

  // 2) Unread counts.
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
    const l = e.getAttribute('aria-label'), menu = e.matches('a[href="/messages"],a[href="/i/chat"],a[href="/notifications"],a[href="/direct/inbox/"]'); // in the menu, the number is valid in any language
    const m = l.match(/(\d+)\s+(notifica|mensage|conversa|não lid|unread|new )/i) || (menu && l.match(/(?:^|\D)(\d{1,3})(?!\d)/));
    if (m && !badges.some((b) => b.label.includes(l))) badges.push({ n: +m[1], label: l + ' ' + (e.getAttribute('href') || '') });
  }
  // Badge without a number on the messages icon: counts as one.
  for (const a of document.querySelectorAll('a[href="/messages"],a[href="/i/chat"]')) {
    if (/unread|não lid|\bnew\b|\bnov[ao]s?\b/i.test(a.getAttribute('aria-label') || '') && !badges.some((b) => /messag|mensag|chat|direct/i.test(b.label))) { badges.push({ n: 1, label: 'chat' }); break; }
  }
  // Structure only (no names, texts or account numbers), so the log helps when the site changes.
  const mask = (s) => s.replace(/[\w-]*\d[\w-]*/g, '#');
  const shape = chat ? { at: mask(location.pathname), partes: roots.length - 1, novas: talks.filter((t) => t.unread).length, ids: [...new Set(deep('[data-testid]').map((e) => e.getAttribute('data-testid').replace(/\d+/g, '#')).filter((s) => /^(dm-|pin-|conversation|message)/i.test(s)))].slice(0, 25), links: [...new Set(deep('a[href]').map((a) => a.getAttribute('href').split('?')[0]).filter((h) => /^\/(messages|i\/chat)/.test(h)).map(mask))].slice(0, 10) } : undefined;
  const title = +((document.title.match(/^\((\d+)\+?\)/) || [])[1] || 0);
  return { shape, pane: tg ? !!document.querySelector('#LeftColumn,.chat-list') || tgRows.length > 0 : undefined, inbox: talks.length > 0 || deep('[data-testid="dm-inbox-panel"]').some(shown), loggedOut, locked, items, badges, title, url: location.href, life: window.__avm || 0 };
}

// Only what is new. If almost everything "became new" at once, the site changed its look: mark without alerting.
function pickNew(items, seen) {
  // Already seen under a previous version's key: switch keys without alerting.
  const fresh = items.filter((i) => !seen(i.key)).map((i) => (i.old && seen(i.old) ? { ...i, quiet: true } : i)), news = fresh.filter((i) => !i.quiet);
  if (news.length > 6 && news.length >= items.length * 0.6) return fresh.map((i) => ({ ...i, quiet: true }));
  return fresh;
}
// Inbox: each conversation is an item (name on top, last message below).
// When the last message changes, the key changes and it becomes an alert. Messages you sent yourself don't alert.
const MINE = /^(você|voce|you)\s*:/i;
const said = (n) => (n.text || '').split('\n').map((s) => s.trim()).filter((s) => s && !/^@\w+$/.test(s))[0] || ''; // without the @username line
// memo keeps the last message of each conversation: "hi" today and "hi" tomorrow are two messages, even when the text matches an old one.
function directs(items, seen, prefix, memo) {
  const known = memo && Object.keys(memo).length > 0, talk = (i) => (/\/(messages|chat|t)\/[\w:-]*\d/.test(i.url || '') ? i.url : '');
  const isSeen = new Map(items.map((i) => [i.key, known && talk(i) && memo[talk(i)] ? [i.key, i.old].includes(memo[talk(i)]) : seen(prefix + i.key) || !!(i.old && seen(prefix + i.old))]));
  if (memo) for (const i of items) if (talk(i)) memo[talk(i)] = i.key;
  return pickNew(items, (k) => isSeen.get(k)).map((i) => (seen(prefix + i.key) ? { ...i, again: ':' + Date.now() } : i)).filter((n) => n.title && !MINE.test(said(n))).map((n) => ({
    event: 'dm', id: n.key, key: prefix + n.key + (n.again || ''), quiet: n.quiet, avatar: n.avatar, url: n.url,
    title: `${n.title} mandou uma mensagem`, text: said(n).replace(/\s*·\s*\d+\s*\w+$/, '').slice(0, 300),
  }));
}
// "now", "2m", "3 h", "1 sem" (week) in minutes. Unknown date or text: null.
function ageOf(s) {
  if (/^(now|just now|agora)/i.test(s || '')) return 0;
  if (/^(ontem|yesterday)/i.test(s || '')) return 1440;
  const c = /^(\d{1,2}):(\d{2})\s*([ap])?/i.exec(s || ''); // clock time: a message from today
  if (c) { const d = new Date(), t = ((+c[1] % (c[3] ? 12 : 24)) + (/p/i.test(c[3] || '') ? 12 : 0)) * 60 + +c[2]; return Math.max(0, d.getHours() * 60 + d.getMinutes() - t); }
  const m = /^(?:há\s+|hace\s+|vor\s+|il y a\s+)?(\d+)\s*(?:(s|seg|segundos?|secs?|seconds?)|(m|mins?|minutos?|minutes?)|(h|hrs?|horas?|hours?)|(d|dias?|days?)|(sem|semanas?|w|weeks?))\b/i.exec(s || '');
  return m ? m[1] * [0, 1, 60, 1440, 10080][m.slice(2).findIndex(Boolean)] : null;
}
// X's new chat: the badge says what is unread. Alerts when a conversation gains the badge, changes text or becomes more recent.
function chats(items, memo) {
  const first = !Object.keys(memo).length, out = [];
  for (const i of items) {
    if (i.typing) continue; // "typing…" in place of the message
    const was = memo[i.url], age = ageOf(i.age);
    memo[i.url] = { t: i.text, u: i.unread, a: age, ...(i.n !== undefined ? { n: i.n, h: i.age } : {}) };
    if (first || !i.unread || i.mine || MINE.test(i.text)) continue;
    // A conversation never seen before is only news if it is recent (the old list may arrive in pieces).
    const isNew = was && i.n !== undefined ? i.n > (was.n || 0) || (i.n === was.n && was.t !== i.text && was.h !== i.age) : was ? !was.u || was.t !== i.text || (age !== null && was.a !== null && age < was.a) : age === null ? !i.age : age <= 60;
    if (isNew) out.push({ event: 'dm', id: `${i.url} ${Date.now()}`, key: `xdm:${i.key}:${Date.now()}`, avatar: i.avatar, url: i.url, title: i.ask ? 'Novo pedido de mensagem no X' : `${i.title} mandou uma mensagem`, text: i.text.slice(0, 300) });
  }
  return out;
}
// Alert type from the text, in Portuguese and English. Anything unmatched becomes "other".
const classify = (text, rules) => (rules.find(([, re]) => re.test(text)) || ['other'])[0];
// Unread counts: messages on one side, everything else on the other.
function unread(r) {
  const msg = r.badges.filter((b) => /direct|inbox|messag|mensag|conversa|chat/i.test(b.label)).reduce((a, b) => a + b.n, 0);
  const all = r.badges.reduce((a, b) => a + b.n, 0);
  return { message: msg, other: Math.max(all - msg, r.title - msg, 0) };
}
module.exports = { directs, chats, ageOf, scanPage, pickNew, classify, unread };
