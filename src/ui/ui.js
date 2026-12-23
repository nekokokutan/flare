'use strict';
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
let S = null; // app snapshot sent by the main process
let page = 'avisos';
let sheet = null; // open sheet: { kind, net, ... }

// Real spring: computes the curve (stiffness and damping) and hands it to CSS.
(() => {
  const k = 420, c = 34, w0 = Math.sqrt(k), z = c / (2 * w0), wd = w0 * Math.sqrt(1 - z * z), T = 0.36, pts = [];
  for (let i = 0; i <= 40; i++) {
    const t = (i / 40) * T;
    pts.push((1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t))).toFixed(4));
  }
  pts[40] = 1;
  document.documentElement.style.setProperty('--spring', `linear(${pts.join()})`);
  document.documentElement.style.setProperty('--t', T + 's');
})();

async function call(name, args) {
  const r = await window.app.call(name, args);
  if (!r.ok) throw Object.assign(new Error(r.error), { kind: r.kind });
  return r.data;
}
let toastGone, toastTimer;
function toast(t) {
  const e = $('#toast');
  // Top layer (popover): stays above any open sheet without living inside it.
  if (e.matches(':popover-open')) e.hidePopover();
  e.showPopover();
  e.textContent = t;
  e.getBoundingClientRect();
  e.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => e.classList.remove('on'), 2800);
  clearTimeout(toastGone); toastGone = setTimeout(() => e.hidePopover(), 3400);
}
// Language: switches at once, without restarting. It comes in the snapshot and everything is redrawn in it.
function setLang() {
  if (!S || S.lang === i18n.lang) return;
  i18n.set(S.lang);
  document.documentElement.lang = i18n.locale;
  $('#nav').setAttribute('aria-label', T('Seções'));
  $('#page')._html = null;
  if (sheet) drawSheet();
}

// ---------------------------------------------------------------- drawing
const I = (d) => `<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const G = (d) => `<svg class="g" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
// Test version badge: leave empty to remove it.
const BETA = 'beta';
const beta = () => (BETA ? `<span class="beta">${BETA}</span>` : '');
const ICONS = {
  avisos: I('<path d="M9 2.2c-2.600 0-4.400 2-4.400 4.500 0 3.600-1.600 4.800-1.600 6h12c0-1.200-1.600-2.400-1.600-6C13.400 4.200 11.600 2.200 9 2.200zM7.300 15.200c.4.500 1 .8 1.700.8s1.300-.3 1.700-.8"/>'),
  comissoes: I('<path d="M12.200 3.200 14.800 5.800 6.600 14l-3.400.800.800-3.400zM10.600 4.800l2.600 2.600"/>'),
  tela: G('<rect x="1.700" y="2.700" width="12.600" height="8.600" rx="1.600"/><path d="M5.700 13.700h4.600"/>'),
  canais: I('<path d="M7.200 2.500 5.600 15.500M12.400 2.500l-1.600 13M3 6.500h12.500M2.500 11.500H15"/>'),
  lixo: G('<path d="M2.500 4.300h11M6.300 4.300V2.800h3.400v1.500M3.900 4.300l.7 9h6.800l.7-9"/>'),
  naTela: I('<rect x="2" y="3" width="14" height="9.500" rx="1.800"/><path d="M6.500 15.500h5"/>'),
  quieto: I('<path d="M14.800 10.700A6.300 6.300 0 0 1 7.300 3.200a6.300 6.300 0 1 0 7.500 7.500z"/>'),
  atividade: I('<circle cx="9" cy="9" r="6.600"/><path d="M9 5.200V9l2.600 1.600"/>'),
  contas: I('<circle cx="9" cy="6.200" r="3"/><path d="M3.200 15.200c.5-2.900 2.900-4.500 5.800-4.500s5.300 1.600 5.800 4.500"/>'),
  ajustes: I('<path d="M2.500 5.500h6M12.500 5.500h3M2.500 12.500h3M9.500 12.500h6"/><circle cx="10.500" cy="5.500" r="2"/><circle cx="7.500" cy="12.500" r="2"/>'),
  fechar: I('<path d="m5 5 8 8M13 5l-8 8"/>'),
  voltar: I('<path d="M11 3.500 5.500 9l5.500 5.500"/>'),
  seta: I('<path d="m7 4 5 5-5 5"/>'),
  mais: I('<path d="M9 3.500v11M3.500 9h11"/>'),
  filtro: G('<path d="M2.300 3h11.400L9.300 8.300v4.400L6.700 14V8.300z"/>'),
  erro: G('<path d="M8 2.300 14.300 13.200H1.700zM8 6.400v3.200"/><circle cx="8" cy="11.300" r=".5" fill="currentColor"/>'),
  certo: G('<circle cx="8" cy="8" r="6"/><path d="m5.400 8.200 1.800 1.800 3.400-3.800"/>'),
  espera: G('<circle cx="8" cy="8" r="6"/><path d="M8 4.700V8l2.100 1.300"/>'),
  live: G('<circle cx="8" cy="8" r="1.600"/><path d="M5.300 5.300a3.800 3.800 0 0 0 0 5.400M10.700 5.300a3.800 3.800 0 0 1 0 5.400M3.200 3.200a6.800 6.800 0 0 0 0 9.600M12.800 3.200a6.800 6.800 0 0 1 0 9.600"/>'),
};
const broken = new Set(); // images that failed to load: show only the network logo
const who = (n, t) => (/^https:/.test(t.avatar || '') && !broken.has(t.avatar)
  ? `<span class="who" data-key="foto"><img src="${esc(t.avatar)}" alt="" referrerpolicy="no-referrer">${logo(n)}</span>`
  : `<span class="who plain" data-key="logo">${logo(n)}</span>`);
const sw = (on, act, data, label, dis, main) => `<button type="button" class="switch${main ? ' main' : ''}" role="switch" aria-checked="${!!on}" data-act="${act}" ${data} aria-label="${esc(label)}" ${dis ? 'disabled' : ''}></button>`;
const errLine = (t) => (t ? `<span class="err" role="alert">${ICONS.erro}<span>${esc(t)}</span></span>` : '<span class="err" role="alert"></span>');
// Saved mention: 'everyone', 'here', '<id>' (role) and 'u:<id>' (user), comma separated.
const ID_OK = /^\d{15,22}$/;
const ID_HELP = 'https://support.discord.com/hc/pt-br/articles/206346498';
const marksOf = (v) => (v ? v.split(',') : []);
const markName = (k) => { const m = S.marks.find((x) => x.key === k); return '@' + (m ? m.name || k.replace('u:', '') : k.replace('u:', '')); };
const markBtn = (v, attrs, label) => { const t = marksOf(v).map(markName).join(', '); return `<button type="button" class="btn mark ${t ? 'on' : ''}" data-act="marks" ${attrs} aria-label="${T('Marcar em {a}', { a: esc(label) })}${t ? ': ' + esc(t) : ''}" ${t ? `title="${esc(t)}"` : ''}>${t ? esc(t) : T('Ninguém')}</button>`; };
const short = (n) => n.name.split(' ')[0];
// "na Twitch", "no X"; in English, only the name.
const no = (n) => (i18n.lang === 'en' ? '' : n.id === 'twitch' ? 'na ' : 'no ') + short(n), doo = (n) => (i18n.lang === 'en' ? '' : n.id === 'twitch' ? 'da ' : 'do ') + short(n);
const net = (id) => S.networks.find((n) => n.id === id);
const opts = (list, cur) => list.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(t)}</option>`).join('');
const chOpts = (cur) => opts([...(cur ? [] : [['', T('Escolher…')]]), ...S.channels.map((c) => [c.id, c.name]), ['+', T('Novo canal…')]], cur);
const titleOf = (n, t) => (t.name === 'Minha conta' ? n.name : t.name); // own account: the network name says more
const anyStyle = () => { const c = S.settings.screen; return c.on || c.flash || c.windows; };
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
// Time as each language writes it: 14:05 or 2:05 PM.
const clock = (d) => d.toLocaleTimeString(i18n.locale, { hour: i18n.lang === 'en' ? 'numeric' : '2-digit', minute: '2-digit' });
function ago(t) {
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return T('agora');
  if (m < 60) return T('há {m} min', { m });
  const d = new Date(t), h = clock(d);
  return d.toDateString() === new Date().toDateString() ? T('hoje às {h}', { h }) : T('{d} às {h}', { d: d.toLocaleDateString(i18n.locale, { day: 'numeric', month: 'short' }), h });
}

// Updates only what changed, so animations and focus aren't interrupted.
function morph(a, b) {
  const x = [...a.childNodes].filter((n) => !n.classList?.contains('fx')), y = [...b.childNodes];
  y.forEach((n, i) => {
    const o = x[i];
    if (!o) return a.appendChild(n);
    if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName || (o.dataset && o.dataset.key !== n.dataset.key)) return o.replaceWith(n);
    if (o.nodeName === 'SELECTEDCONTENT') return; // the browser fills this one
    if (o.nodeType === 3) { if (o.data !== n.data) o.data = n.data; return; }
    for (const { name } of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name);
    for (const { name, value } of [...n.attributes]) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
    morph(o, n);
    if (o.nodeName === 'SELECT') o.value = n.value;
  });
  x.slice(y.length).forEach((n) => n.remove());
}
// Tooltip text for each option label (label in Portuguese -> explanation).
const DICAS = {
"Em live ou gravando no OBS": "Não avisar: nada aparece na tela. Só eu vejo: o aviso aparece sem som e o Flare pede ao Windows para escondê-lo das capturas, como as do OBS. O Discord continua recebendo.",
"Em jogo ou vídeo em tela cheia": "Guardar para depois: os avisos esperam e aparecem juntos quando você sair. Mostrar por cima: o aviso aparece, mas o mouse e o clique passam direto e o jogo não perde o foco. O Discord recebe sempre.",
"Longe do PC": "Com o PC bloqueado, dormindo ou parado há 5 minutos, os avisos esperam. Quando você voltar, eles aparecem juntos num resumo. Os urgentes aparecem na hora. O Discord recebe sempre.",
"Com certos apps abertos": "Enquanto um dos apps escolhidos estiver aberto, os avisos na tela esperam.",
"Em certos horários": "Nos horários escolhidos, os avisos na tela esperam.",
"Avisar mesmo assim": "Estes avisos aparecem mesmo com o Não perturbe ligado.",
"Atualizar sozinho": "Baixa a versão nova sozinho e instala em silêncio. Ajustes e logins continuam.",
"Iniciar com o Windows": "O Flare abre escondido perto do relógio quando o PC liga.",
"Pausar avisos": "Para de conferir as redes até você retomar. Nada chega na tela nem no Discord.",
"Usar cor da rede": "Ligado: cada rede usa a própria cor. Desligado: a cor escolhida vale para todas as redes que você não personalizou.",
"Usar o padrão": "Este canal usa o nome e a foto de “Em todos os canais”. Desligue para dar outros só para ele.",
"Seguir o monitor em uso": "O aviso aparece no monitor onde está o mouse.",
"Notificação do Windows": "Também manda a notificação normal do Windows, que fica guardada na central de notificações.",
"Mostrar “Enviado com Flare”": "Uma linha pequena no fim de cada mensagem no Discord, com link para a página do Flare.",
"Conferir a cada": "De quanto em quanto tempo o Flare olha as redes. Menos tempo avisa antes e usa um pouco mais de internet.",
"Avisar quando uma conta desconectar": "Manda um aviso quando uma rede pede login de novo.",
"Balão": "A cor do aviso na tela e da mensagem no Discord.",
"Borda": "A borda em volta do aviso na tela.",
"Brilho": "A luz nas bordas do monitor quando chega um aviso.",
"Resetar login…": "Sai desta conta e abre o login limpo. Use se o login travar.",
"Brilho no monitor": "A luz nas bordas do monitor quando chega um aviso.",
"Borda do aviso": "A borda em volta do aviso na tela."
};
function dicas(root) {
  if (!root) return;
  const map = new Map(Object.entries(DICAS).map(([k, v]) => [T(k), v]));
  for (const el of root.querySelectorAll('.row > .grow.t, .row > .grow > .t, .line > .grow, .nets .heads .col, .btn, h2')) {
    const v = map.get(el.textContent.trim());
    if (v) { const t = T(v); if (el.dataset.dica !== t) el.dataset.dica = t; }
  }
}
// Tab marker: slides to the chosen tab.
function markNav() {
  const n = $('#nav'), b = n.querySelector('[aria-current]');
  if (!b) return;
  n.style.setProperty('--y', b.offsetTop + 'px'); n.style.setProperty('--h', b.offsetHeight + 'px'); n.style.setProperty('--w', b.offsetWidth + 'px'); n.style.setProperty('--x', b.offsetLeft + 'px');
  if (!n.classList.contains('ready')) requestAnimationFrame(() => n.classList.add('ready'));
}
new ResizeObserver(() => { const n = $('#nav'); if (!n) return; n.classList.remove('ready'); markNav(); }).observe(document.querySelector('#nav') || document.body);
if (window.Dica) Dica.iniciar({ margem: 32 });
function paint(el, html) {
  if (el._html === html) return;
  el._html = html;
  const t = document.createElement('template');
  t.innerHTML = html;
  morph(el, t.content);
  fxSync(el);
  dicas(el);
}
// Starts each effect in its place, and restarts only what changed.
function fxSync(root) {
  for (const e of root.querySelectorAll('.stage, .demo')) {
    const want = e.dataset.fx || '';
    if ((e._fx || '') === want) continue;
    e._stop?.(); e._fx = want; e._stop = want ? flareFx(e, JSON.parse(want)) : null;
  }
}

// ---------------------------------------------------------------- pages
const badSources = () => S.sources.filter((s) => s.enabled && s.status && s.status.ok === false);
// Account that existed and stopped: needs to sign in again.
const lost = (st, id) => st.sources.some((s) => s.network === id && s.enabled && s.status?.ok === false && s.status.kind === 'auth');
const linked = (st, id) => !!st.accounts[id] && !lost(st, id);
const badChannels = () => S.channels.filter((c) => c.error);
// Who sends alerts to the channel: profile name (and the disconnected account alert).
const usesOf = (id) => [...S.sources.filter((s) => Object.values(s.events).some((e) => e.on && !e.calm && e.channelId === id)).map((s) => titleOf(net(s.network), s.target)), ...(S.settings.loginAlert.on && S.settings.loginAlert.channelId === id ? [T('Conta desconectada')] : [])];
const pagesOn = () => Object.keys(PAGES).filter((k) => k !== 'comissoes' || S.desk); // only with a VGen account connected
const PAGES = { avisos: 'Avisos', naTela: 'Na tela', canais: 'Discord', quieto: 'Não perturbe', comissoes: 'Comissões', atividade: 'Histórico', contas: 'Contas', ajustes: 'Ajustes' };
// Only Kick asks for a key: the link goes straight to the page where it is created.
const KICK_KEYS = 'https://kick.com/settings/developer';
const WEBHOOK_HELP = 'https://support.discord.com/hc/pt-br/articles/228383668';

// Name and picture shown on Discord. Empty channelId = general.
// The monitors as placed on the desk; each one split into 9 spots. One click picks the monitor and the position.
const SPOTS = { 'top-left': 'em cima à esquerda', top: 'em cima', 'top-right': 'em cima à direita', left: 'no meio à esquerda', center: 'no meio', right: 'no meio à direita', 'bottom-left': 'embaixo à esquerda', bottom: 'embaixo', 'bottom-right': 'embaixo à direita' };
const spotMap = () => {
  const s = S.settings, c = s.screen, many = s.displays.length > 1, follow = many && c.monitor === 'cursor';
  const main = s.displays.find((d) => d.main) || s.displays[0], list = follow ? [main] : s.displays;
  const cur = (list.find((d) => d.id === c.monitor) || main).id;
  const x0 = Math.min(...list.map((d) => d.x)), y0 = Math.min(...list.map((d) => d.y)), w = Math.max(...list.map((d) => d.x + d.width)) - x0, h = Math.max(...list.map((d) => d.y + d.height)) - y0;
  const k = Math.min(672 / w, 300 / h, 430 / main.width), pc = (n, t) => `${(n / t * 100).toFixed(2)}%`;
  // The alert drawn in the chosen spot; its size follows the control.
  const mini = () => `<span class="mini ${c.pos}" data-full="24" style="--w:${(.24 * c.scale).toFixed(2)}%"></span>`;
  return `<div class="map ${c.on ? '' : 'dim'}" role="radiogroup" aria-label="${T('Lugar do aviso')}" style="width:${Math.round(w * k)}px;aspect-ratio:${w}/${h}">${list.map((d, i) => `<div class="mon ${d.id === cur ? 'sel' : ''} ${d.main ? 'main' : ''}" style="left:${pc(d.x - x0, w)};top:${pc(d.y - y0, h)};width:${pc(d.width, w)};height:${pc(d.height, h)}">${Object.keys(SPOTS).map((p) => `<button type="button" role="radio" class="spot ${p}" aria-checked="${d.id === cur && p === c.pos}" data-act="spot" data-pos="${p}" data-mon="${follow ? 'cursor' : d.main ? '' : d.id}" aria-label="${list.length > 1 ? T('Monitor {n}, ', { n: i + 1 }) : ''}${T(SPOTS[p])}"></button>`).join('')}${d.id === cur ? mini() : ''}</div>`).join('')}</div>`;
};
const row = (key, label, end) => `<div class="row" data-key="${key}"><div class="grow t">${label}</div>${end}</div>`;
const line = (key, label, end) => `<div class="line" data-key="${key}"><span class="grow">${label}</span>${end}</div>`;
const range = (label, v, min, max, step, attrs) => `<span class="s num">${v}%</span><input type="range" class="size" min="${min}" max="${max}" step="${step}" value="${v}" style="--p:${((v - min) / (max - min) * 100).toFixed(1)}%" ${attrs} aria-label="${label}">`;
const well = (c, attrs, label) => `<button type="button" class="well" data-act="color" ${attrs} style="--c:${c}" aria-label="${esc(label)}"></button>`;
// Everything about the on-screen alert, always visible: on the "On screen" page and inside the alert, under "Adjust…".
const placeCard = () => {
  const s = S.settings, c = s.screen, many = s.displays.length > 1;
  return `<div class="card ${c.on ? '' : 'off'}" data-key="aviso">${row('on', T('Aviso na tela'), sw(c.on, 'screenSet', 'data-k="on"', T('Aviso na tela'), false, true))}<div class="row maprow" data-key="mapa">${spotMap()}</div>
    ${many ? row('segue', T('Seguir o monitor em uso'), sw(c.monitor === 'cursor', 'follow', '', T('Seguir o monitor em uso'))) : ''}${row('tamanho', T('Tamanho'), range(T('Tamanho do aviso'), c.scale, 70, 200, 5, 'data-chg="scale"'))}${row('duracao', T('Duração'), `<select data-chg="stay" aria-label="${T('Duração do aviso')}">${opts([[4, '4 s'], [6, '6 s'], [10, '10 s'], [20, '20 s'], [0, T('Até eu fechar')]], c.stay)}</select>`)}${row('windows', T('Notificação do Windows'), sw(c.windows, 'screenSet', 'data-k="windows"', T('Notificação do Windows')))}</div>`;
};
// The sample is the alert as it is: border, glow and color change on it right away.
let demoNet = '';
const demoOf = () => demoNet || S.preview.first;
const demoWho = () => S.preview.by[demoOf()] || { title: T('Ana mandou uma mensagem'), label: T('Oi! Vi seu trabalho e adorei. Ainda tem vaga?') };
// Color used for a network's border or glow: its own, the general one, or the network default.
const fxColorOf = (k, id) => S.settings.screen.nets?.[id]?.[k] || S.settings.screen[k].color || net(id).color;
const fxOf = (k) => ({ ...S.settings.screen[k], color: fxColorOf(k, demoOf()), ...(k === 'border' ? { radius: themeR(S.settings.screen.theme) } : {}) });
const demoColor = () => (S.settings.screen.border.fx === 'nenhuma' ? net(demoOf()).color : fxColorOf('border', demoOf())); // with no border, a theme shows the network color
const stage = (test) => {
  const c = S.settings.screen;
  return `<div class="stage" data-key="palco" ${c.flash ? `data-fx='${JSON.stringify({ ...fxOf('glow'), edge: true, unit: 0.3 })}'` : ''}><div class="demo ${c.border.fx === 'nenhuma' ? 'bare' : ''}${themeCls(c.theme)}" style="--c:${demoColor()}" data-fx='${JSON.stringify(fxOf('border'))}'>${who(demoOf(), demoWho())}<div class="grow"><b>${esc(demoWho().title)}</b><p>${esc(demoWho().label)}</p></div></div>${test ? `<button class="btn tryit" data-act="screenTest">${T('Testar')}</button>` : ''}</div>`;
};
const fxRows = (k, label, none, on) => {
  const c = S.settings.screen[k], num = (p, t, min, max) => line(p, t, range(T('{a}: {b}', { a: t, b: label }), c[p], min, max, 5, `data-chg="fxNum" data-k="${k}" data-p="${p}"`));
  return `<div class="ev" data-key="${k}"><div class="row"><div class="grow t">${label}</div><select data-chg="fxKind" data-k="${k}" aria-label="${label}">${opts([['', none], ...Object.entries(FX).map(([v, t]) => [v, T(t)])], on ? c.fx : '')}</select></div>${on ? `<div class="sub">${line('rede', T('Usar cor da rede'), sw(!c.color, 'fxNetColor', `data-k="${k}"`, T('Usar cor da rede')))}${c.color ? line('cor', T('Cor'), well(c.color, `data-k="${k}"`, T('Cor: {a}', { a: label }))) : ''}${num('level', T('Intensidade'), 25, 200)}${num('size', T('Tamanho'), 50, 200)}${num('opacity', T('Opacidade'), 10, 100)}</div>` : ''}</div>`;
};
const soundOpts = (cur, first, pickFile = true) => opts([...first, ...Object.entries(SOUNDS).map(([v, t]) => [v, T(t)]), ...(S.settings.screen.soundName ? [['own', S.settings.screen.soundName]] : []), ...(pickFile ? [['+', T('Do PC…')]] : [])], cur);
// One color per network: used on Discord, the on-screen alert and the glow.
const looks = () => {
  const c = S.settings.screen;
  return `<div class="looks" data-key="visual"><h2>${T('Aparência')}</h2>${themeTiles(c.theme, { network: demoOf(), color: demoColor() })}<div class="card" data-key="efeitos">${fxRows('border', T('Borda do aviso'), T('Nenhuma'), c.border.fx !== 'nenhuma')}${fxRows('glow', T('Brilho no monitor'), T('Desligado'), c.flash)}</div>
  <h2>${T('Cores por rede')}</h2><div class="card nets" data-key="cores"><div class="row heads" data-key="cab"><span class="grow"></span><span class="col">${T('Balão')}</span>${c.border.fx !== 'nenhuma' ? `<span class="col">${T('Borda')}</span>` : ''}${c.flash ? `<span class="col">${T('Brilho')}</span>` : ''}</div>${S.networks.map((n) => { const own = n.ownColor || S.settings.screen.nets?.[n.id]; return `<div class="row ${demoOf() === n.id ? 'cur' : ''}" data-key="cor-${n.id}">${logo(n.id)}<span class="grow t one">${esc(n.name)}</span>${own ? `<button class="btn" data-act="colorReset" data-id="${n.id}" aria-label="${T('Voltar à cor padrão: {a}', { a: esc(n.name) })}">${T('Padrão')}</button>` : ''}<span class="col">${well(n.color, `data-id="${n.id}"`, T('Balão: {a}', { a: n.name }))}</span>${c.border.fx !== 'nenhuma' ? `<span class="col">${well(fxColorOf('border', n.id), `data-id="${n.id}" data-k="border" data-net="1"`, T('Borda: {a}', { a: n.name }))}</span>` : ''}${c.flash ? `<span class="col">${well(fxColorOf('glow', n.id), `data-id="${n.id}" data-k="glow" data-net="1"`, T('Brilho: {a}', { a: n.name }))}</span>` : ''}</div>`; }).join('')}</div></div>
  <h2 data-key="t-som">${T('Som')}</h2><div class="card" data-key="som">${row('som', T('Som'), `${c.sound ? `<button class="btn" data-act="soundPlay">${T('Ouvir')}</button>` : ''}<select data-chg="sound" aria-label="${T('Som do aviso')}">${soundOpts(c.sound, [['', T('Nenhum')]])}</select>`)}${c.sound ? row('volume', T('Volume'), range(T('Volume'), c.volume, 5, 100, 5, 'data-chg="volume"')) : ''}</div>`;
};
const screenCards = () => placeCard() + looks();
// Alert inside the stream: a local link for an OBS browser source. Off by default; says what never shows.
const liveCard = () => {
  const l = S.settings.live;
  // Which alerts go there now: the choice is made in each alert, so the card lists them and opens them.
  const going = S.sources.filter((s) => s.enabled).map((s) => ({ s, evs: net(s.network).events.filter((e) => inUse(e) && e.pub && s.events[e.key]?.on && s.events[e.key].live && !s.events[e.key].calm) })).filter((x) => x.evs.length);
  const which = going.length ? going.map(({ s, evs }) => `<div class="line" data-key="vai-${s.id}">${logo(s.network)}<div class="grow"><div class="t one">${esc(titleOf(net(s.network), s.target))}</div><div class="s one">${esc(evs.map((e) => e.label).join(', '))}</div></div><button class="btn" data-act="edit" data-id="${s.id}">${T('Editar…')}</button></div>`).join('') : `<p class="s">${T('Nenhum aviso vai para a live ainda. Ligue “Na live (OBS)” em Onde avisar, no aviso que quiser.')}</p>`;
  // The saved port was taken: the link in OBS stopped working. Stays until OBS opens the new one or the user says OK.
  const moved = l.moved ? `<div class="row" data-key="porta"><span class="ico warn">${ICONS.erro}</span><div class="grow"><div class="t">${T('O link mudou')}</div><div class="s">${T('A porta {a} estava ocupada por outro programa, então o Flare usou outra. O link antigo parou de funcionar no OBS: cole o novo lá.', { a: l.moved })}</div></div><button class="btn" data-act="liveMovedOk">${T('Entendi')}</button></div>` : '';
  const more = l.on ? `${moved}<div class="ev" data-key="vao"><div class="row"><div class="grow t">${T('Vão para a live')}</div></div><div class="sub">${which}</div></div>${row('link', T('Link para o OBS'), `<input class="inline wide" readonly value="${esc(l.link)}" aria-label="${T('Link para o OBS')}" data-key="live-link" spellcheck="false"><button class="btn" data-act="liveCopy">${T('Copiar')}</button>`)}<div class="row" data-key="como"><div class="grow s">${T('No OBS: Fontes › + › Navegador. Cole o link, largura 800 e altura 200. Só funciona neste PC.')}</div></div><div class="row" data-key="arte">${l.hasArt ? (l.art ? `<img class="app art" src="${esc(l.art)}" alt="${T('Arte escolhida')}">` : `<span class="app art" role="img" aria-label="${T('Arte escolhida')}">${ICONS.tela}</span>`) : ''}<div class="grow t">${T('Arte (imagem ou GIF)')}</div>${l.hasArt ? `<button class="btn" data-act="liveArtClear">${T('Tirar')}</button>` : ''}<button class="btn" data-act="liveArt">${l.hasArt ? T('Trocar…') : T('Escolher…')}</button></div><div class="row" data-key="acoes"><div class="grow s">${l.viewers ? T('Aberto no OBS agora') : T('Ainda não aberto no OBS')}</div><button class="btn" data-act="liveRenew">${T('Novo link')}</button><button class="btn" data-act="liveTest">${T('Testar')}</button></div>` : '';
  return `<h2 data-key="t-live">${T('Na live (OBS)')}</h2><div class="card" data-key="live"><div class="row"><div class="grow"><div class="t">${T('Aviso dentro da live')}</div><div class="s">${T('Cada aviso escolhe se vai para a live, em Onde avisar. Seguidores, inscrições, bits e raids da sua conta já vêm ligados. Aparece só o título, com a sua arte. Mensagens privadas, DMs e e-mails nunca aparecem.')}</div></div>${sw(l.on, 'liveOn', '', T('Aviso dentro da live'))}</div>${more}</div>`;
};
// ---------------------------------------------------------------- do not disturb
const WHY = { now: 'Ligado', obs: 'Ligado agora: OBS ao vivo ou gravando', hours: 'Ligado agora: horário', game: 'Ligado agora: jogo ou vídeo em tela cheia', apps: 'Ligado agora: app da lista aberto', me: 'OBS ao vivo ou gravando: só você vê os avisos' };
let why = '';
const DAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const inUse = (e) => !e.desk || S.settings.desk; // alerts of the Commissions page only exist while it is on
const chips = (s, act) => net(s.network).events.filter((e) => inUse(e) && s.events[e.key]?.on && !s.events[e.key].calm).map((e) => `<button type="button" class="chip" data-act="${act}" data-id="${s.id || ''}" data-ev="${e.key}" aria-pressed="${!!s.events[e.key].through}">${esc(e.label)}</button>`).join('');
const quietPage = () => {
  const q = S.settings.quiet, on = S.sources.filter((s) => s.pc && s.enabled && Object.values(s.events).some((e) => e.on && !e.calm));
  const day = (t, i, d) => `<button type="button" class="day" data-act="day" data-i="${i}" data-d="${d}" aria-pressed="${t.days.includes(d)}" aria-label="${T(DAYS[d])}" data-dica="${T(DAYS[d])}">${T(DAYS[d])[0]}</button>`;
  const clock = (t, i, p, label) => `<input type="time" value="${t[p]}" data-chg="time" data-i="${i}" data-p="${p}" aria-label="${label}">`;
  const times = q.times.map((t, i) => `<div class="time" data-key="h${i}"><div class="days">${[1, 2, 3, 4, 5, 6, 0].map((d) => day(t, i, d)).join('')}</div><div class="hours">${clock(t, i, 'from', T('Começa'))}<span>${T('até')}</span>${clock(t, i, 'to', T('Termina'))}<button type="button" class="undo" data-act="timeDrop" data-i="${i}" aria-label="${T('Remover horário')}" data-dica="${T('Remover')}">${ICONS.fechar}</button></div></div>`).join('');
  const apps = q.apps.map((a) => `<div class="line" data-key="${esc(a.exe)}">${a.icon ? `<img class="app" src="${esc(a.icon)}" alt="">` : ''}<span class="grow t one">${esc(a.name)}</span><button type="button" class="undo" data-act="appDrop" data-exe="${esc(a.exe)}" aria-label="${T('Remover {a}', { a: esc(a.name) })}" data-dica="${T('Remover')}">${ICONS.fechar}</button></div>`).join('');
  return `<div class="card" data-key="agora"><div class="row"><div class="grow"><div class="t">${T('Ligar agora')}</div><div class="s" data-key="agora-s">${S.settings.live.on ? T('Nada aparece no PC. O Discord e o aviso na live (OBS) continuam.') : T('Nada aparece no PC. O Discord continua.')}</div></div>${sw(q.now, 'quiet', 'data-k="now"', T('Ligar o Não perturbe agora'), false, true)}</div></div>
  <h2 data-key="t-so">${T('Ligar sozinho')}</h2><div class="card" data-key="quando">${row('jogo', T('Em jogo ou vídeo em tela cheia'), `<select data-chg="quietGame" aria-label="${T('Em jogo ou vídeo em tela cheia')}">${opts([['wait', T('Guardar para depois')], ['over', T('Mostrar por cima, sem atrapalhar')]], q.game ? 'wait' : 'over')}</select>`)}${row('obs', T('Em live ou gravando no OBS'), `<select data-chg="obs" aria-label="${T('Em live ou gravando no OBS')}">${opts([['hide', T('Não avisar')], ['me', T('Só eu vejo')], ['show', T('Avisar normal')]], q.obs)}</select>`)}${row('longe', T('Longe do PC'), `<select data-chg="quietAway" aria-label="${T('Longe do PC')}">${opts([['sum', T('Juntar num resumo')], ['now', T('Avisar na hora')]], q.away === false ? 'now' : 'sum')}</select>`)}<div class="ev" data-key="apps"><div class="row"><div class="grow t">${T('Com certos apps abertos')}</div><button class="btn" data-act="apps">${T('Escolher…')}</button></div>${apps ? `<div class="sub">${apps}</div>` : ''}</div><div class="ev" data-key="horario"><div class="row"><div class="grow t">${T('Em certos horários')}</div>${sw(q.hours, 'quiet', 'data-k="hours"', T('Em certos horários'))}</div>${q.hours ? `<div class="sub">${times}<button type="button" class="link addtime" data-act="timeAdd">${T('Adicionar horário')}</button></div>` : ''}</div></div>
  ${on.length ? `<h2 data-key="t-furam">${T('Avisar mesmo assim')}</h2><div class="card" data-key="furam">${on.map((s) => `<div class="row wrap" data-key="f-${s.id}">${logo(s.network)}<span class="t one name">${esc(titleOf(net(s.network), s.target))}</span><div class="chips">${chips(s, 'through')}</div></div>`).join('')}</div>` : ''}`;
};
// Connected account without any alerts yet: offers what is missing.
const idle = () => S.networks.filter((n) => linked(S, n.id) && !S.sources.some((s) => s.network === n.id));
const make = (n) => `<button class="btn main" data-act="pick" data-id="${n.id}">${T('Criar aviso')}</button>`;
// Name and picture on Discord. In a channel: follows the default (general) until customized; "Use the default" goes back in one click.
const lookEdit = new Set();
const lookCard = (look, channelId, fallback = T('Nome da rede'), inherit = '') => {
  const custom = !!(look.name || look.photo), edit = lookEdit.has(channelId), follow = channelId && !custom && !edit;
  const name = look.name || (channelId && S.look.name) || 'YouTube', photo = look.photo || inherit;
  return `<div class="card" data-key="look-${channelId}">${channelId ? `<div class="row" data-key="seguir"><div class="grow t">${T('Usar o padrão')}</div>${sw(follow, 'lookFollow', `data-ch="${channelId}"`, T('Usar o padrão'))}</div>` : ''}${follow ? '' : `<label class="row"><span class="grow t">${T('Nome')}</span><input class="inline wide" data-chg="lookName" data-ch="${channelId}" maxlength="80" placeholder="${esc(fallback)}" value="${esc(look.name)}" autocomplete="off" spellcheck="false"></label><div class="row"><div class="grow t">${T('Foto')}</div>${photo ? `<img class="face ${look.photo ? '' : 'inherit'}" src="${photo}" alt="${T('Foto atual')}">` : ''}${look.photo ? `<button type="button" class="btn" data-act="photoClear" data-ch="${channelId}">${T('Remover')}</button>` : ''}<button type="button" class="btn" data-act="photo" data-ch="${channelId}">${T('Escolher…')}</button></div>`}<div class="row dcrow">${dcPreview(name, photo)}</div></div>`;
};
// Preview of the alert on Discord (Discord's own colors, dark theme).
const DC_AVATAR = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#5865f2"/><path fill="#fff" d="M27.6 13.6a17 17 0 0 0-4.2-1.3l-.5 1a16 16 0 0 0-4.8 0l-.5-1a17 17 0 0 0-4.2 1.3c-2.7 4-3.4 7.8-3 11.6a17 17 0 0 0 5.1 2.6l1.1-1.8a11 11 0 0 1-1.7-.8l.4-.3a12 12 0 0 0 10.4 0l.4.3-1.7.8 1.1 1.8a17 17 0 0 0 5.1-2.6c.5-4.4-.8-8.2-3-11.6ZM16.7 22.9c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Zm6.6 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Z"/></svg>');
const hhmm = () => clock(new Date());
const dcPreview = (name, photo, avatar = '') => `<div class="dc" aria-label="${T('Prévia no Discord')}">${avatar || `<img class="dc-av" src="${photo || DC_AVATAR}" alt="">`}<div class="dc-body"><div class="dc-head"><b class="dc-name">${esc(name)}</b><span class="dc-app">APP</span><span class="dc-time">${T('Hoje às {h}', { h: hhmm() })}</span></div><div class="dc-embed" style="border-color:${net('youtube').color}"><div class="dc-title">${T('Novo vídeo no canal')}</div><div class="dc-text">${T('Assista agora.')}</div>${S.look.credit ? `<div class="dc-text dc-sign"><span class="dc-link">${T('Enviado com Flare {v}', { v: esc(S.version) })}</span></div>` : ''}<div class="dc-foot">YouTube · ${T('Novo vídeo')}</div></div><span class="dc-btn">${T('Ver mais')} <svg viewBox="0 0 12 12"><path d="M4 2h6v6M10 2 3 9" fill="none" stroke="currentColor" stroke-width="1.4"/></svg></span></div></div>`;
const empty = (icon, title, btn = '', sub = '') => `<div class="empty"><div class="sym">${icon}</div><b>${title}</b>${sub ? `<p class="empty-sub">${sub}</p>` : ''}${btn}</div>`;
// Passo a passo curto dentro do app (quem nunca viu um webhook ou um ID do Discord não precisa sair para a internet).
const steps = (list, key) => `<ol class="steps" data-key="${key}">${list.map((t) => `<li>${t}</li>`).join('')}</ol>`;
const view = {
  avisos() {
    if (!S.sources.length && !idle().length) return empty(ICONS.avisos, T('Nenhum aviso ainda'), `<button class="btn main" data-act="add">${T('Novo aviso')}</button>`, T('Escolha um perfil do YouTube, da Twitch ou de outra rede. Quando ele publicar, o Flare avisa na tela ou no Discord.'));
    const paused = S.paused ? `<div class="card" data-key="pausa"><div class="row"><div class="grow t">${T('Pausado')}</div><button class="btn" data-act="resume">${T('Retomar')}</button></div></div>` : '';
    const back = S.away ? `<div class="card" data-key="fora"><div class="row"><div class="grow"><div class="t">${T('Enquanto você esteve fora')}</div><div class="s">${plural(S.away.items.length, T('aviso'), T('avisos'))}</div></div><button class="btn" data-act="awaySeen">${T('Dispensar')}</button><button class="btn main" data-act="awayOpen">${T('Ver')}</button></div></div>` : '';
    return paused + back + S.sources.map((s) => {
      const n = net(s.network), on = n.events.filter((e) => inUse(e) && s.events[e.key]?.on), name = titleOf(n, s.target);
      const chans = S.channels.filter((c) => on.some((e) => !s.events[e.key].calm && s.events[e.key].channelId === c.id)), quiet = on.length && on.every((e) => s.events[e.key].calm);
      const onLive = S.settings.live.on && on.some((e) => e.pub && s.events[e.key].live && !s.events[e.key].calm);
      const where = quiet ? `<span>${T('Só no histórico')}</span>` : `${s.pcOn ? `<span>${ICONS.tela}${T('Tela')}</span>${Object.values(s.events).some((e) => e.on && e.through && !e.calm) ? `<span>${T('Urgente')}</span>` : ''}` : ''}${onLive ? `<span data-key="na-live">${ICONS.live}${T('Live')}</span>` : ''}${chans.map((c) => (c.error ? `<button class="dead" data-act="channel" data-id="${c.id}" data-dica="${esc(c.error)}">${ICONS.erro}${esc(c.name)}</button>` : `<span># ${esc(c.name.replace(/^#\s*/, ''))}</span>`)).join('')}`;
      const f = s.filter, sieve = f && (f.only?.length || f.never?.length) ? `<span data-key="filtro" data-dica="${esc([f.only?.length ? T('Só avisar com') + ': ' + f.only.join(', ') : '', f.never?.length ? T('Nunca avisar com') + ': ' + f.never.join(', ') : ''].filter(Boolean).join('\n'))}">${ICONS.filtro}${T('Com filtro')}</span>` : '';
      const st = s.enabled ? s.status : null;
      const foot = st?.ok === false
        ? `<div class="row in foot" data-key="erro">${errLine(st.error)}${st.kind === 'auth' ? `<button class="btn" data-act="account" data-id="${n.id}">${T('Reconectar…')}</button>` : st.kind === 'where' ? `<button class="btn" data-act="edit" data-id="${s.id}">${T('Escolher…')}</button>` : ''}</div>`
        : st?.note ? `<div class="row in foot" data-key="recado"><div class="grow s">${esc(st.note.text)}</div>${n.login ? `<button class="btn" data-act="chatOpen" data-id="${n.id}">${T('Abrir…')}</button>` : ''}</div>` : '';
      return `<section class="card ${s.enabled ? '' : 'off'}" data-key="${s.id}"><div class="row top"><span class="fade">${who(s.network, s.target)}</span><div class="grow fade"><div class="t one">${esc(name)}</div><div class="s one">${esc(on.map((e) => e.label).join(', '))}</div>${where || sieve ? `<div class="where">${where}${sieve}</div>` : ''}</div><button class="btn" data-act="srcTest" data-id="${s.id}" aria-label="${T('Testar {a}', { a: esc(name) })}">${T('Testar')}</button><button class="btn" data-act="edit" data-id="${s.id}" aria-label="${T('Editar {a}', { a: esc(name) })}">${T('Editar…')}</button>${sw(s.enabled, 'toggle', `data-id="${s.id}"`, T('Avisos de {a}', { a: name }), false, true)}</div>${foot}</section>`;
    }).join('') + idle().map((n) => `<section class="card" data-key="livre-${n.id}"><div class="row top"><span class="who plain">${logo(n.id)}</span><div class="grow"><div class="t one">${esc(n.name)}</div><div class="s">${T('Conectado, sem aviso')}</div></div>${make(n)}</div></section>`).join('');
  },
  // The stream card comes first: short while off, and found without scrolling by someone who never saw the app.
  naTela: () => liveCard() + placeCard() + looks(),
  quieto: () => quietPage(),
  atividade() {
    if (!S.activity.length) return empty(ICONS.atividade, T('Nada enviado ainda'));
    const on = hOn(), list = on && hRes ? hRes.list : S.activity;
    const nets = (S.activityNets || []).map((id) => [id, id ? net(id).name : 'Flare']);
    const per = [[0, T('Qualquer data')], [1, T('Hoje')], [7, T('7 dias')], [30, T('30 dias')], [-1, T('Escolher…')]];
    const bar = `<div class="hbar" data-key="busca"><input type="search" data-chg="hq" data-p="q" value="${esc(hq.q)}" placeholder="${T('Buscar')}" aria-label="${T('Buscar no histórico')}" spellcheck="false"><select data-chg="hq" data-p="net" aria-label="${T('Rede')}">${opts([['*', T('Todas as redes')], ...nets], hq.net)}</select><select data-chg="hq" data-p="days" aria-label="${T('Data')}">${opts(per, hq.days)}</select>${hq.days === -1 ? `<input type="date" data-chg="hq" data-p="from" value="${hq.from}" aria-label="${T('De')}"><input type="date" data-chg="hq" data-p="to" value="${hq.to}" aria-label="${T('Até')}">` : ''}</div>${on ? `<div class="hcount" data-key="conta"><span class="s">${hRes ? plural(hRes.total, T('resultado'), T('resultados')) : T('Procurando…')}</span><button class="link" data-act="hClear">${T('Limpar filtros')}</button></div>` : ''}`;
    if (on && hRes && !hRes.total) return bar + empty(ICONS.atividade, T('Nada encontrado'));
    const word = { entregue: `${ICONS.certo}${T('Entregue')}`, fila: `${ICONS.espera}${T('Na fila')}`, falhou: `${ICONS.erro}${T('Não chegou')}` };
    return bar + `<div class="card">${list.map((a) => {
      const back = a.login && !a.test && a.network && S.accounts[a.network] && !lost(S, a.network), dead = a.status === 'falhou' && S.channels.find((c) => c.id === a.channelId && c.error);
      const inner = `${logo(a.network || 'discord')}<div class="grow"><div class="t one">${esc(a.title)}</div><div class="s one">${a.test ? T('Teste') : esc(a.label)}${a.calm ? `, ${T('só no histórico')}` : ` ${a.channelId ? T('para {a}', { a: esc(a.channelName) }) : T('na tela')}`}, ${ago(a.at)}</div>${a.error && a.status !== 'entregue' && !back ? `<div class="s">${esc(a.error)}</div>` : ''}</div>${back ? `<span class="state entregue">${ICONS.certo}${T('Reconectada')}</span>` : a.calm ? '' : `${a.waits ? `<span class="state fila">${ICONS.espera}${T('Guardado')}</span>` : `<span class="state ${a.status}">${word[a.status]}</span>`}`}`;
      if (dead && !a.url) return `<div class="row" data-key="${a.id}">${inner}<button class="btn" data-act="channel" data-id="${dead.id}">${T('Trocar link')}</button></div>`;
      return a.url ? `<button class="row" data-key="${a.id}" data-act="open" data-url="${esc(a.url)}">${inner}</button>` : `<div class="row" data-key="${a.id}">${inner}</div>`;
    }).join('')}</div>`;
  },
  canais() {
    if (!S.channels.length) return empty(ICONS.canais, T('Nenhum canal ainda'), `<button class="btn main" data-act="channel">${T('Novo canal')}</button>`);
    const all = `<h2>${T('Em todos os canais')}</h2>${lookCard(S.look, '')}<div class="card" data-key="assinatura">${row('assinatura', T('Mostrar “Enviado com Flare”'), sw(S.look.credit, 'credit', '', T('Mostrar “Enviado com Flare”')))}</div>`;
    return `<h2>${T('Canais')}</h2><div class="card">${S.channels.map((c) => {
      const used = usesOf(c.id);
      return `<div class="row chan" data-key="${c.id}">${logo('discord')}<div class="grow"><div class="t one">${esc(c.name)}</div>${c.error ? errLine(c.error) : `<div class="s one">${used.length ? esc(used.join(', ')) : T('Nenhum aviso usa este canal')}</div>`}</div>${c.error ? `<button class="btn main" data-act="channel" data-id="${c.id}">${T('Trocar link')}</button>` : `<button class="btn" data-act="testChannel" data-id="${c.id}">${T('Testar')}</button><button class="btn" data-act="channel" data-id="${c.id}">${T('Editar')}</button>`}<button class="tool del" data-act="chanDel" data-id="${c.id}" aria-label="${T('Excluir {a}', { a: esc(c.name) })}" data-dica="${T('Excluir')}">${ICONS.lixo}</button></div>`;
    }).join('')}</div>` + all;
  },
  contas() {
    const needs = S.networks.filter((n) => n.requiresAccount || n.optionalAccount);
    const l = S.settings.loginAlert;
    return `<div class="card">${needs.map((n) => {
      const a = S.accounts[n.id], bad = lost(S, n.id);
      if (a && !bad && idle().includes(n)) return `<div class="row" data-key="${n.id}"><button class="inner" data-act="account" data-id="${n.id}">${logo(n.id)}<span class="grow t">${esc(n.name)}</span><span class="state">${ICONS.certo}${T('Conectado')}</span></button>${make(n)}</div>`;
      return `<button class="row" data-act="account" data-id="${n.id}" data-key="${n.id}">${logo(n.id)}<div class="grow"><div class="t">${esc(n.name)}</div>${a && a.label !== 'Minha conta' ? `<div class="s">${esc(TR(a.label))}</div>` : ''}</div><span class="state ${bad ? 'falhou' : ''}">${bad ? `${ICONS.erro}${T('Reconectar')}` : a ? `${ICONS.certo}${T('Conectado')}` : T('Conectar')}</span><span class="s">${ICONS.seta}</span></button>`;
    }).join('')}</div>
    <p class="s safe" data-key="protegido">${T('Os logins ficam só neste PC, criptografados. A exceção é o Telegram, que guarda o login sem criptografia.')}</p>
    ${S.sources.some((s) => net(s.network).requiresAccount || net(s.network).optionalAccount) ? `<div class="card" data-key="login"><div class="row"><div class="grow t">${T('Avisar quando uma conta desconectar')}</div>${sw(l.on, 'loginOn', '', T('Avisar quando uma conta desconectar'))}</div>${l.on && S.channels.length ? `<div class="row" data-key="canal"><div class="grow">${T('Canal')}</div><select data-chg="loginChannel" aria-label="${T('Canal do aviso de conta')}">${opts([['', T('O mesmo dos avisos')], ...S.channels.map((c) => [c.id, c.name]), ['+', T('Novo canal…')]], l.channelId)}</select></div>
    <div class="row" data-key="marcar"><div class="grow">${T('Marcar')}</div>${markBtn(l.mention, 'data-login="1"', T('conta desconectada'))}</div><div class="row" data-key="teste"><div class="grow">${T('Teste')}</div><button class="btn" data-act="loginTest">${T('Enviar teste')}</button></div>` : ''}</div>` : ''}`;
  },
  ajustes() {
    const s = S.settings, mins = s.intervals.map((m) => [m, T('{m} min', { m })]), look = S.look;
    return `<div class="card"><div class="row"><div class="grow t">${T('Pausar avisos')}</div>${sw(S.paused, 'pause', '', T('Pausar avisos'))}</div>
    <div class="row"><div class="grow t">${T('Iniciar com o Windows')}</div>${sw(s.autoStart, 'autostart', '', T('Iniciar com o Windows'), !s.canAutoStart)}</div>
    <div class="row" data-key="idioma"><div class="grow t">${T('Idioma')}</div><select data-chg="lang" aria-label="${T('Idioma')}">${opts([['pt', 'Português'], ['en', 'English']], S.lang)}</select></div></div>
    ${window.contaAjustes ? contaAjustes() : ''}<h2>${T('Conferir a cada')}</h2><div class="card"><div class="row"><div class="grow t">${T('Redes e sites')}</div><select data-chg="interval" aria-label="${T('Frequência das redes')}">${opts(mins, s.intervalMinutes)}</select></div>
    <div class="row"><div class="grow t">VGen</div><select data-chg="vgenInterval" aria-label="${T('Frequência do VGen')}">${opts(mins, s.vgenMinutes)}</select></div></div>
    <h2>VGen</h2><div class="card"><div class="row" data-key="comissoes"><div class="grow"><div class="t">${T('Página Comissões')}</div><div class="s">${T(S.accounts.vgen ? 'Prazos, clientes esperando resposta e vagas de artistas' : 'Aparece no menu depois de conectar o VGen, em Contas')}</div></div>${sw(s.desk, 'deskOn', '', T('Página Comissões'))}</div></div>
    <h2>${T('Outro PC')}</h2><div class="card"><div class="row" data-key="levar"><div class="grow t">${T('Avisos, canais e ajustes')}</div><button class="btn" data-act="importFile">${T('Importar…')}</button><button class="btn" data-act="exportFile">${T('Exportar…')}</button></div></div>
    <h2>${T('Atualização')}</h2><div class="card">${row('auto', T('Atualizar sozinho'), sw(s.autoUpdate, 'autoupdate', '', T('Atualizar sozinho')))}<div class="row" data-key="versao"><div class="grow"><div class="t">${T('Versão')}</div><div class="s"><b>${esc(S.version)}</b>${S.update ? T(', a {v} já saiu', { v: esc(S.update.version) }) : ''}</div></div>${S.update ? `<button class="btn main" data-act="updateShow" ${S.update.busy ? 'disabled' : ''}>${S.update.busy ? T('Atualizando…') : T('Ver…')}</button>` : `<button class="btn" data-act="updateCheck">${T('Buscar atualizações')}</button>`}</div></div>
    <h2>${T('Sobre')}</h2><div class="card about"><img src="../../build/icon-ui.png" alt="" width="56" height="56"><div class="grow"><b>Flare ${esc(S.version)}${beta()}</b><p>${T('Criado por nekokokutan')}</p><p class="s">${T('Grátis, com código visível para conferir')}</p><button class="link" data-act="open" data-url="https://github.com/nekokokutan/flare">github.com/nekokokutan/flare</button></div><div class="col"><button class="btn" data-feedback>${T('Enviar feedback')}</button><button class="btn" data-act="whatsNew">${T('O que mudou')}</button><button class="btn" data-act="data">${T('Pasta de dados')}</button></div></div>${window.outrosApps ? outrosApps(i18n.lang) : ''}<div class="card" data-key="sair"><button class="row" data-act="quit"><span class="grow t">${T('Sair do Flare')}</span></button></div>`;
  },
};
function render() {
  if (!S) return;
  if (page === 'comissoes' && !S.desk) { page = 'avisos'; $('#page').replaceChildren(); $('#page')._html = null; }
  const bad = badSources().length, badC = badChannels().length;
  paint($('#nav'), pagesOn().map((k, i) => {
    const t = T(PAGES[k]), c = k === 'avisos' ? bad : k === 'canais' ? badC : k === 'contas' ? S.networks.filter((n) => lost(S, n.id)).length : k === 'ajustes' && S.update && !S.update.skipped ? 1 : 0;
    return `<button data-act="go" data-page="${k}" ${k === page ? 'aria-current="page"' : ''} class="${k === 'atividade' || k === 'ajustes' ? 'gap' : ''}" data-dica="${t} (Ctrl+${i + 1})" aria-label="${t}${c ? (k === 'ajustes' ? `, ${T('versão nova')}` : `, ${plural(c, T('problema'), T('problemas'))}`) : ''}">${ICONS[k]}<span>${t}</span>${c ? `<span class="count">${c}</span>` : ''}</button>`;
  }).join(''));
  markNav();
  const wb = (v, label, d) => `<button class="wb ${v === 'close' ? 'x' : ''}" data-act="win" data-v="${v}" data-key="${v}" aria-label="${label}" data-dica="${label}"><svg viewBox="0 0 12 12">${d}</svg></button>`;
  paint($('#win'), wb('min', T('Minimizar'), '<path d="M1.500 6h9"/>') + (S.max ? wb('max', T('Restaurar'), '<rect x="1.500" y="3.500" width="7" height="7" rx="1.600"/><path d="M4 1.500h5a1.500 1.500 0 0 1 1.500 1.500v5"/>') : wb('max', T('Maximizar'), '<rect x="2" y="2" width="8" height="8" rx="1.800"/>')) + wb('close', T('Fechar'), '<path d="M2 2l8 8M10 2l-8 8"/>'));
  const off = S.networks.find((n) => lost(S, n.id)), last = S.activity.find((a) => !a.test && !a.login), nova = S.update && !S.update.skipped;
  const pct = S.update?.busy ? S.update.pct : null, upText = pct == null ? (S.update?.busy ? T('Atualizando…') : T('Atualizar para a {v}', { v: esc(S.update?.version) })) : pct < 100 ? T('Baixando {p}%', { p: pct }) : T('Instalando…');
  // Downloading: the button itself becomes the progress bar (a ring on the icon-only bar).
  paint($('#low'), `${nova ? `<button class="btn main pill ${pct == null ? '' : 'going'}" style="--p:${pct || 0}%" data-act="updateShow" data-key="nova" ${S.update.busy && pct == null ? 'disabled' : ''} aria-label="${upText}" data-dica="${upText}"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.500v8M4.500 7L8 10.500 11.500 7M3 13.500h10"/></svg><span>${upText}</span></button>` : ''}${off ? `<button class="last bad" data-act="account" data-id="${off.id}" data-key="conta" data-dica="${T('Reconectar')}">${logo(off.id)}<span class="grow"><b class="one">${T('{a} desconectou', { a: esc(off.name) })}</b><small class="one">${T('Reconectar')}</small></span></button>` : last ? `<button class="last" data-act="go" data-page="atividade" data-key="ultimo" data-dica="${T('Último aviso')}" aria-label="${T('Último aviso: {a}', { a: esc(last.title) })}">${logo(last.network || 'discord')}<span class="grow"><b class="one">${esc(last.title)}</b><small class="one">${esc(net(last.network)?.name || 'Flare')} · ${ago(last.at)}</small></span></button>` : ''}`);
  document.body.classList.toggle('staged', page === 'naTela');
  paint($('#top'), page === 'naTela' ? stage(true) : '');
  const status = !S.sources.length ? '' : S.paused ? T('Pausado') : bad ? plural(bad, T('aviso precisa de atenção'), T('avisos precisam de atenção')) : S.checking ? T('Conferindo…') : S.lastCheck ? T('Conferido {a}', { a: ago(S.lastCheck) }) : T('Iniciando…');
  const add = page === 'avisos' && (S.sources.length || idle().length) ? ['add', T('Novo aviso')] : page === 'canais' && S.channels.length ? ['channel', T('Novo canal')] : null;
  paint($('#bar'), `<div class="grow"><h1>${T(PAGES[page])}</h1>${page === 'avisos' && status ? `<p>${status}</p>` : page === 'quieto' ? `<p class="why">${T(WHY[why] || 'Desligado agora')}</p>` : page === 'comissoes' ? `<p>${deskStatus()}</p>` : ''}</div>${add ? `<button class="btn new" data-act="${add[0]}" data-dica="Ctrl+N">${ICONS.mais}${add[1]}</button>` : ''}`);
  paint($('#page'), view[page]());
}
setInterval(render, 30000);
// Resizing by the right and bottom edges (the window has no Windows frame).
document.addEventListener('pointerdown', async (e) => {
  const g = e.target.closest('[data-rz]'); if (!g || e.button) return;
  e.preventDefault(); g.setPointerCapture(e.pointerId);
  const k = g.dataset.rz, x0 = e.screenX, y0 = e.screenY, b = await call('size', {});
  let w = b.width, h = b.height, wait = 0;
  const move = (m) => { w = k === 'b' ? b.width : b.width + m.screenX - x0; h = k === 'r' ? b.height : b.height + m.screenY - y0; if (!wait) wait = requestAnimationFrame(() => { wait = 0; call('size', { w, h }); }); };
  g.addEventListener('pointermove', move); g.addEventListener('pointerup', () => g.removeEventListener('pointermove', move), { once: true });
});
$('#bar').addEventListener('dblclick', (e) => { if (!e.target.closest('button, a, input, select')) call('win', { v: 'max' }); });
// A click with a "hidden" page only happens if drawing stopped: ask for a new window.
document.addEventListener('click', () => { if (document.hidden) setTimeout(() => { if (document.hidden) call('stuck', { page }).catch(() => {}); }, 400); }, true);
// On the Do not disturb page, shows live whether it is on and why.
async function askWhy() {
  if (!S || page !== 'quieto' || document.hidden) return;
  const w = (await call('quietWhy').catch(() => ({}))).why || '';
  if (w !== why) { why = w; render(); }
}
setInterval(askWhy, 3000);
// Link already saved: one click selects it all, and pasting replaces it.
document.addEventListener('focusin', (e) => { if (e.target.name === 'url' && e.target.value.includes('•')) setTimeout(() => e.target.select()); });

// ---------------------------------------------------------------- sheets
const head = (title, canBack) => `<div class="sh">${canBack ? `<button type="button" class="tool" data-act="back" aria-label="${T('Voltar')}" data-dica="${T('Voltar')}">${ICONS.voltar}</button>` : ''}<h3 id="sheet-title">${esc(title)}</h3></div>`;
// Footer: the removing action on the left; Cancel and the main action on the right. With a Back button at the top, there is no Cancel.
const foot = (main, { left = '', err = '', cancel = true } = {}) => `<div class="sf">${left}${errLine(err)}${cancel ? `<button type="button" class="btn" data-act="close">${T('Cancelar')}</button>` : ''}${main}</div>`;
const mainBtn = (text, busy, attr = '') => `<button class="btn main" ${attr} ${sheet.busy ? 'disabled' : ''}>${sheet.busy ? busy || text : text}</button>`;
const stepKey = () => `${sheet.kind}-${sheet.net || ''}-${sheet.id || ''}`;
const hasAccount = (id) => !id || !!S.accounts[id];
let filterN = 0;
// What "group similar alerts" means on each network, with an example.
const JOIN_EG = { x: '12 curtidas viram um aviso só', instagram: '12 novidades viram um aviso só', twitch: '12 seguidores viram um aviso só', youtube: '12 comentários viram um aviso só', vgen: '12 notificações viram um aviso só', '': '12 publicações viram um aviso só' };
const visibleEvents = () => net(sheet.net).events.filter((e) => (!e.own || sheet.target.own) && inUse(e));

// How loud each type is. The explanation of each choice shows in the open list only.
const LEVELS = { '': ['Normal', 'Em jogo ou no Não perturbe, espera.'], alta: ['Urgente', 'Aparece mesmo em jogo ou no Não perturbe.'], calma: ['Só no histórico', 'Não aparece na tela nem no Discord.'] };
const levelPick = (e, v) => { const cur = v.calm ? 'calma' : v.through && sheet.pc ? 'alta' : ''; return `<select class="level" data-chg="evLevel" data-ev="${e.key}" aria-label="${T('Prioridade de {a}', { a: esc(e.label) })}"><button><selectedcontent></selectedcontent></button>${Object.entries(LEVELS).filter(([k]) => k !== 'alta' || sheet.pc).map(([k, [t, s]]) => `<option value="${k}" ${k === cur ? 'selected' : ''}><span class="lv"><b>${T(t)}</b><small>${T(!k && !sheet.pc ? 'Chega no Discord na hora.' : s)}</small></span></option>`).join('')}</select>`; };

// "On stream (OBS)" in Where to alert: only with the feature on and for alerts with a public type. Below it, which of the types that are on go there.
const livePubs = () => visibleEvents().filter((e) => e.pub && hasAccount(e.needs));
function liveWhere() {
  const pubs = livePubs();
  if (!S.settings.live.on || !pubs.length) return '';
  const on = pubs.some((e) => sheet.events[e.key].live), shown = pubs.filter((e) => sheet.events[e.key].on);
  const sub = on ? `<div class="sub">${shown.map((e) => line('live-' + e.key, esc(e.label), sw(!!sheet.events[e.key].live, 'evLive', `data-ev="${e.key}"`, T('{a} na live', { a: e.label })))).join('')}<p class="s" data-key="live-so">${T('Na live vai só o título, com a sua arte.')}</p></div>` : '';
  return `<div class="ev" data-key="obs"><div class="row"><span class="ico">${ICONS.live}</span><div class="grow t">${T('Na live (OBS)')}</div>${sw(on, 'whereLive', '', T('Na live (OBS)'))}</div>${sub}</div>`;
}
// First use: two questions, then straight to the new alert, with the screen and Discord set as chosen.
let startWhere = null;
const sheets = {
  chanDel() {
    const c = S.channels.find((x) => x.id === sheet.id), used = usesOf(sheet.id), others = S.channels.filter((x) => x.id !== sheet.id);
    if (!c) return '';
    return head(T('Excluir canal?')) + `<div class="sb step" data-key="del-${c.id}"><div class="card"><div class="row">${logo('discord')}<div class="grow t one">${esc(c.name)}</div></div></div>${used.length ? `<h4>${T('Avisos neste canal')}</h4><div class="card">${used.map((u) => `<div class="row"><div class="grow t one">${esc(u)}</div></div>`).join('')}<div class="row"><div class="grow t">${T('Mover para')}</div><select data-chg="delTo" aria-label="${T('Mover para')}"><button><selectedcontent></selectedcontent></button>${opts([['', T('Nenhum canal')], ...others.map((o) => [o.id, o.name])], sheet.to || '')}</select></div></div>` : `<p class="note">${T('Nenhum aviso usa este canal')}</p>`}</div>` + foot(`<button type="button" class="btn main red" data-act="chanDelGo">${T('Excluir')}</button>`);
  },
  start() {
    if (sheet.step === 'onde') {
      const card = (v, icon, t, s) => `<button type="button" class="pickwhere" data-act="startWhere" data-v="${v}">${icon}<b>${t}</b><span>${s}</span></button>`;
      return head(T('Onde quer ser avisado?')) + `<div class="sb step" data-key="start-onde"><div class="where3">${card('pc', ICONS.tela, T('Na tela do PC'), T('Aviso no monitor'))}${card('dc', logo('discord'), T('No Discord'), T('Cada aviso no seu canal'))}${card('both', `<span class="two">${ICONS.tela}${logo('discord')}</span>`, T('Os dois'), T('Na tela e no Discord'))}</div></div>` + foot('');
    }
    return `<div class="sb step hello" data-key="start-oi"><img src="../../build/icon-ui.png" alt="" width="72" height="72"><h3 id="sheet-title">${T('Bem-vindo ao Flare')}</h3><p>${T('Avisos das suas redes, na tela e no Discord.')}</p></div>` + foot(`<button type="button" class="btn main" data-act="startGo" autofocus>${T('Começar')}</button>`, { left: `<button type="button" class="btn" data-act="startSkip">${T('Agora não')}</button><span class="grow"></span>`, cancel: false });
  },
  add() {
    const list = S.networks.filter((n) => !(n.ownOnly && S.sources.some((s) => s.network === n.id)));
    return head(T('Novo aviso')) + `<form class="step" data-key="${stepKey()}" data-form="link"><div class="sb"><input name="q" aria-label="${T('Link')}" placeholder="${T('Cole um link ou escolha abaixo')}" autocomplete="off" spellcheck="false" value="${esc(sheet.q)}"><div class="grid">${list.map((n) => `<button type="button" data-act="pick" data-id="${n.id}" data-key="${n.id}">${logo(n.id, 'big')}<span><b>${esc(n.name)}</b></span></button>`).join('')}</div></div>${foot(mainBtn(T('Continuar'), T('Buscando…')), { err: sheet.err })}</form>`;
  },
  find() {
    const n = net(sheet.net), rss = n.id === 'rss' || n.id === 'page';
    return head(n.name, true) + `<form class="step" data-key="${stepKey()}" data-form="find"><div class="sb"><input name="q" aria-label="${rss ? T('Endereço do site') : T('Perfil')}" placeholder="${esc(n.placeholder)}" autocomplete="off" spellcheck="false" value="${esc(sheet.q)}"></div>${foot(mainBtn(T('Continuar'), T('Buscando…')), { err: sheet.err, cancel: false })}</form>`;
  },
  // Two questions, in this order: where to alert and what to alert.
  events() {
    const n = net(sheet.net), t = sheet.target, name = titleOf(n, t);
    const pick = (chg, cur, attr, label) => `<select data-chg="${chg}" ${attr} aria-label="${label ? T('Canal de {a}', { a: esc(label) }) : T('Canal')}">${chOpts(cur)}</select>`;
    const many = onTypes().length > 1, split = sheet.split && many;
    const dc = sheet.dc ? `<div class="sub">${split ? '' : line('canal', T('Canal'), pick('dcChannel', sheet.ch, '', '')) + line('marcar', T('Marcar'), markBtn(sheet.mention, '', name))}${many ? line('separar', T('Um canal para cada tipo'), sw(split, 'split', '', T('Um canal para cada tipo'))) : ''}</div>` : '';
    const where = `<div class="ev" data-key="pc"><div class="row"><span class="ico">${ICONS.tela}</span><div class="grow t">${T('Na tela do PC')}</div>${sw(sheet.pc, 'wherePc', '', T('Na tela do PC'))}</div>${sheet.pc ? `<div class="sub">${line('ajustar', T('Lugar e aparência (todos os avisos)'), `<button class="btn" data-act="screenPage">${T('Ajustar…')}</button>`)}${line('som', T('Som'), `<select data-chg="evSound" aria-label="${T('Som deste aviso')}">${soundOpts(sheet.sound || '', [['', T('O mesmo de todos')], ['none', T('Nenhum')]], false)}</select>`)}</div>` : ''}</div><div class="ev" data-key="dc"><div class="row">${logo('discord', 'sm')}<div class="grow t">${T('No Discord')}</div>${sw(sheet.dc, 'whereDc', '', T('No Discord'))}</div>${dc}</div>${liveWhere()}`;
    const rows = visibleEvents().map((e) => {
      const v = sheet.events[e.key], locked = !hasAccount(e.needs), on = v.on && !locked;
      const more = on && sheet.dc && split && !v.calm ? `<div class="sub">${line('canal', T('Canal'), pick('evChannel', v.channelId || sheet.ch, `data-ev="${e.key}"`, e.label))}${line('marcar', T('Marcar'), markBtn(v.mention, `data-ev="${e.key}"`, e.label))}</div>` : '';
      return `<div class="ev" data-key="${e.key}"><div class="row"><div class="grow t">${esc(e.label)}</div>${on ? levelPick(e, v) : ''}${locked ? `<button class="btn" data-act="account" data-id="${e.needs}">${T('Entrar {a}…', { a: esc(no(net(e.needs))) })}</button>` : sw(on, 'ev', `data-ev="${e.key}"`, e.label)}</div>${more}</div>`;
    }).join('');
    const joins = visibleEvents().some((e) => e.joins && sheet.events[e.key]?.on && hasAccount(e.needs)), field = (k, chg, label, eg) => `<label class="row filtro" data-key="${k}"><span class="grow t">${label}</span><input class="inline wide" data-chg="${chg}" maxlength="600" placeholder="${esc(eg)}" value="${esc(sheet[k])}" aria-label="${esc(label)}" autocomplete="off" spellcheck="false"></label>`;
    // The switch shows only when something that can be grouped is on.
    // A new key for each opening: the page reuses elements, and a typed field would keep the text of the last alert opened.
    const sieve = `<div class="card filtro" data-key="filtro-${sheet.fk ??= ++filterN}">${field('only', 'filterOnly', T('Só avisar com'), T(n.id === 'page' ? 'ex.: esgotado' : 'ex.: arte, @bia'))}${field('never', 'filterNever', T('Nunca avisar com'), T(n.id === 'page' ? 'ex.: subiu' : 'ex.: spoiler, @bot'))}${joins ? `<div class="row" data-key="juntar"><div class="grow"><div class="t">${T('Juntar avisos parecidos')}</div><div class="s">${T(JOIN_EG[n.id] || JOIN_EG[''])}</div></div>${sw(sheet.group, 'groupFlip', '', T('Juntar avisos parecidos'))}</div>` : ''}</div>`;
    return `<div class="sh">${sheet.id ? '' : `<button type="button" class="tool" data-act="back" aria-label="${T('Voltar')}" data-dica="${T('Voltar')}">${ICONS.voltar}</button>`}${who(n.id, t)}<h3 id="sheet-title" class="one">${esc(name)}</h3></div><div class="sb step" data-key="${stepKey()}"><div class="h4"><h4>${T('Onde avisar')}</h4><button class="btn" data-act="draftTest" ${sheet.busy ? 'disabled' : ''}>${T('Testar')}</button></div><div class="card" data-key="onde">${where}</div><h4>${T('O que avisar')}</h4>${sheet.hint ? `<p class="note" data-key="dica-preco">${esc(sheet.hint)}</p>` : ''}${n.id === 'page' && sheet.target?.window ? `<p class="note" data-key="dica-janela">${T('Esta página é pesada de ler: o Flare confere no máximo a cada 30 minutos.')}</p>` : ''}<div class="card" data-key="oque">${rows}</div><h4>${T('Filtro')}</h4>${sieve}</div>${foot(mainBtn(sheet.id ? T('Salvar') : T('Adicionar'), '', 'data-act="saveSource"'), { err: sheet.err, cancel: !!sheet.id, left: sheet.id ? `<button class="btn red" data-act="removeSource">${T('Remover…')}</button>` : '' })}`;
  },
  // What arrived while the user was out, by network. Opening it already counts as seen: everything is also in the history.
  resumo() {
    const by = new Map(); for (const a of sheet.items) by.set(a.network, [...(by.get(a.network) || []), a]);
    return head(T('Enquanto você esteve fora')) + `<div class="sb step" data-key="resumo">${[...by].sort((a, b) => b[1].length - a[1].length).map(([id, list]) => `<h4>${esc(id ? net(id)?.name || id : 'Flare')} · ${list.length}</h4><div class="card">${list.map((a) => { const inner = `${logo(id)}<div class="grow"><div class="t one">${esc(a.title)}</div><div class="s one">${a.label ? esc(a.label.split(' · ').at(-1)) + ', ' : ''}${ago(a.at)}</div></div>`; return a.url ? `<button type="button" class="row" data-act="open" data-url="${esc(a.url)}">${inner}</button>` : `<div class="row">${inner}</div>`; }).join('')}</div>`).join('')}</div>` + foot(`<button type="button" class="btn main" data-act="close">${T('Pronto')}</button>`, { cancel: false });
  },
  apps: () => head(T('Com certos apps abertos')) + `<div class="sb step" data-key="apps">${!sheet.list ? `<p class="note">${T('Procurando…')}</p>` : !sheet.list.length ? `<p class="note">${T('Nenhum outro app aberto.')}</p>` : `<div class="card">${sheet.list.map((a) => `<button type="button" class="row" data-key="${esc(a.exe)}" data-act="appAdd" data-exe="${esc(a.exe)}">${a.icon ? `<img class="app" src="${esc(a.icon)}" alt="">` : ''}<span class="grow t one">${esc(a.name)}</span><span class="s">${ICONS.mais}</span></button>`).join('')}</div>`}</div>` + foot('', { err: sheet.err, left: `<button type="button" class="btn" data-act="appAdd">${T('Outro app…')}</button>` }),
  screen: () => head(T('Na tela do PC'), true) + stage() + `<div class="sb step" data-key="screen">${screenCards()}</div>` + foot(`<button class="btn main" data-act="back">${T('Pronto')}</button>`, { cancel: false, left: `<button class="btn" data-act="screenTest">${T('Testar')}</button>` }),
  marks() {
    const on = new Set(marksOf(sheet.value));
    const row = (k, sub, x) => `<div class="row" data-key="${k}"><div class="grow"><div class="t one">${esc(markName(k))}</div>${sub ? `<div class="s">${sub}</div>` : ''}</div>${x ? `<button type="button" class="link" data-act="markDrop" data-key2="${k}">${T('Remover')}</button>` : ''}${sw(on.has(k), 'markFlip', `data-key2="${k}"`, markName(k))}</div>`;
    const pend = sheet.pend.map((p, i) => `<div class="row pend" data-key="p${p.n}"><input data-pend="name" data-i="${i}" aria-label="${T('Nome')}" placeholder="${T('Nome')}" autocomplete="off" value="${esc(p.name)}"><input data-pend="id" data-i="${i}" aria-label="${T('ID')}" placeholder="${T('ID')}" inputmode="numeric" autocomplete="off" value="${esc(p.id)}"><select data-chg="pendKind" data-i="${i}" aria-label="${T('Pessoa ou cargo')}">${opts([['user', T('Pessoa')], ['role', T('Cargo')]], p.kind)}</select></div>`).join('');
    return head(sheet.label ? T('Marcar em {a}', { a: sheet.label }) : T('Quem marcar'), !!sheet.prev) + `<form class="step" data-key="${stepKey()}" data-form="marks"><div class="sb"><div class="addmark"><input name="q" aria-label="${T('Nome ou ID')}" placeholder="${T('Nome ou ID, separados por vírgula')}" autocomplete="off" spellcheck="false" value="${esc(sheet.q)}"><button type="button" class="btn" data-act="markAdd">${T('Adicionar')}</button></div>${pend ? `<div class="card" data-key="pend">${pend}</div>${steps([T('No Discord, abra Configurações de usuário › Avançado e ligue o Modo desenvolvedor.'), T('Clique com o botão direito na pessoa ou no cargo e escolha Copiar ID.'), T('Cole o número no campo ID, ao lado do nome.')], 'idsteps')}<button type="button" class="link" data-act="open" data-url="${T(ID_HELP)}">${T('Ver com imagens no site do Discord')}</button>` : ''}<div class="card" data-key="lista">${S.marks.map((m) => row(m.key, m.key.startsWith('u:') ? '' : T('Cargo'), true)).join('')}${row('everyone')}${row('here')}</div></div>${foot(mainBtn(T('Pronto'), T('Salvando…')), { err: sheet.err, cancel: !sheet.prev })}</form>`;
  },
  channel() {
    const c = S.channels.find((x) => x.id === sheet.id);
    if (c?.error && !sheet.err && !sheet.busy) sheet.err = c.error;
    return head(c ? (c.error ? T('Trocar link') : T('Editar canal')) : T('Novo canal do Discord'), !!sheet.prev) + `<form class="step" data-key="${stepKey()}" data-form="channel"><div class="sb"><label class="f" style="margin-top:0"><span>${T('Link do webhook')}${c ? '' : ` <button type="button" class="link" data-act="open" data-url="${T(WEBHOOK_HELP)}">${T('Ver com imagens')}</button>`}</span><input name="url" placeholder="https://discord.com/api/webhooks/…" autocomplete="off" spellcheck="false" value="${esc(c ? c.hook : '')}"${c?.error ? ' autofocus' : ''}></label>${c ? '' : steps([T('No Discord, passe o mouse no canal onde os avisos vão aparecer e clique na engrenagem.'), T('Vá em Integrações › Webhooks › Novo webhook.'), T('Clique em Copiar URL do webhook e cole aqui em cima.')], 'hooksteps')}<label class="f"><span>${T('Nome do canal')}</span><input name="name" placeholder="${T('Ex.: lives')}" maxlength="60" autocomplete="off" value="${esc(c ? c.name : '')}"></label>${c ? `<h4>${T('No Discord')}</h4>${lookCard(c.discord, c.id, S.look.name || T('Nome da rede'), S.look.photo)}` : ''}</div>${foot(mainBtn(T('Salvar'), T('Conferindo…')), { err: sheet.err, cancel: !sheet.prev, left: c ? `<button type="button" class="btn red" data-act="chanDel" data-id="${c.id}">${T('Excluir…')}</button><button type="button" class="btn" data-act="testChannel" data-id="${c.id}">${T('Testar')}</button>` : '' })}</form>`;
  },
  crop() {
    const name = (sheet.ch ? S.channels.find((c) => c.id === sheet.ch)?.discord.name : '') || S.look.name || 'YouTube';
    return head(T('Foto'), !!sheet.prev) + `<div class="sb step" data-key="crop"><div class="crop"><div class="crop-view" data-crop="view"><img class="crop-img" src="${sheet.src}" alt="" draggable="false"></div></div><input class="zoom" type="range" min="1" max="4" step="0.01" value="${sheet.z}" data-crop="zoom" aria-label="${T('Zoom')}"><div class="card"><div class="row dcrow">${dcPreview(name, '', `<div class="dc-av crop-mini"><img class="crop-img" src="${sheet.src}" alt="" draggable="false"></div>`)}</div></div></div>` + foot(mainBtn(T('Usar'), T('Enviando…'), 'type="button" data-act="cropUse"'), { cancel: !sheet.prev });
  },
  account() {
    const n = net(sheet.net), a = linked(S, n.id) && S.accounts[n.id], bad = lost(S, n.id);
    const key = `${stepKey()}${a ? 'ok' : 'form'}`;
    const end = (b) => foot(b, { err: sheet.err || (bad && !sheet.busy && !n.login ? T('Esta conta desconectou.') : ''), cancel: !a && !sheet.prev, left: `${a ? `<button type="button" class="btn red" data-act="disconnect">${T('Desconectar…')}</button>` : ''}${n.login && (a || bad) ? `<button type="button" class="btn" data-act="resetLogin">${T('Resetar login…')}</button>` : ''}${a || (n.login && bad) ? '<span class="grow"></span>' : ''}` });
    const top = (t) => head(t, !!sheet.prev);
    // Small dialog: icon, title and buttons share one center line (.hero in style.css).
    const mini = (title, sub = '') => `<div class="step" data-key="${key}">${sheet.prev ? `<button type="button" class="tool" data-act="back" aria-label="${T('Voltar')}" data-dica="${T('Voltar')}">${ICONS.voltar}</button>` : ''}<div class="hero">${logo(n.id, 'big')}<h3 id="sheet-title">${esc(title)}</h3>${sub}</div></div>`;
    if (a) return mini(n.name, `<p>${esc(TR(a.label))}</p><p>${T('Conectado')}</p>`) + end(`<button class="btn main" data-act="${sheet.prev ? 'back' : 'close'}">${sheet.prev ? T('Continuar') : T('Pronto')}</button>`);
    if (n.login) return mini(T('Entrar {a}', { a: no(n) })) + end(`<button class="btn main" data-act="siteOpen">${T('Abrir {a}…', { a: (i18n.lang === 'en' ? '' : n.id === 'twitch' ? 'a ' : 'o ') + short(n) })}</button>`);
    return top(T('Conectar {a}', { a: n.name })) + `<form class="step" data-key="${key}" data-form="account"><div class="sb"><button type="button" class="link" data-act="open" data-url="${KICK_KEYS}">${T('Pegar a chave no Kick…')}</button>${n.fields.map((f, i) => `<label class="f"${i ? '' : ' style="margin-top:10px"'}><span>${esc(f.label)}</span><input name="${f.key}" type="${f.secret ? 'password' : 'text'}" autocomplete="off" spellcheck="false"></label>`).join('')}</div>${end(mainBtn(T('Conectar'), T('Conferindo…')))}</form>`;
  },
};
// The sheet resizes with a spring instead of jumping when its content changes.
function grow(el, h0) {
  const h1 = el.getBoundingClientRect().height;
  if (!h0 || Math.abs(h1 - h0) < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.getAnimations().forEach((a) => a.id === 'grow' && a.cancel());
  const a = el.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: 420, easing: getComputedStyle(document.documentElement).getPropertyValue('--spring') });
  a.id = 'grow';
}
// ---------------------------------------------------------------- picture crop
// The image covers the circle; dragging moves it, the control and the wheel zoom. The small preview uses the same position.
const CROP = 240;
function cropFit() {
  const img = $('.crop-view .crop-img');
  if (!img || !img.naturalWidth) return null;
  const w = img.naturalWidth, h = img.naturalHeight, s = (CROP / Math.min(w, h)) * sheet.z;
  const mx = (w * s - CROP) / 2, my = (h * s - CROP) / 2;
  sheet.x = Math.max(-mx, Math.min(mx, sheet.x)); sheet.y = Math.max(-my, Math.min(my, sheet.y));
  return { w, h, s };
}
function cropDraw() {
  $('[data-crop=zoom]')?.style.setProperty('--p', `${((sheet.z - 1) / 3 * 100).toFixed(1)}%`);
  const f = cropFit();
  if (!f) return;
  document.querySelectorAll('#sheet .crop-img').forEach((img) => {
    const box = img.parentElement.clientWidth, k = box / CROP;
    Object.assign(img.style, { width: f.w * f.s * k + 'px', height: f.h * f.s * k + 'px', transform: `translate(${sheet.x * k}px, ${sheet.y * k}px)` });
  });
}
function cropOut() {
  const f = cropFit(), img = $('.crop-view .crop-img'), c = document.createElement('canvas');
  c.width = c.height = 256;
  const side = CROP / f.s, cx = f.w / 2 - sheet.x / f.s, cy = f.h / 2 - sheet.y / f.s;
  c.getContext('2d').drawImage(img, cx - side / 2, cy - side / 2, side, side, 0, 0, 256, 256);
  return c.toDataURL('image/png');
}
let dragFrom = null;
document.addEventListener('pointerdown', (e) => {
  const v = e.target.closest('[data-crop=view]');
  if (!v || sheet?.kind !== 'crop') return;
  v.setPointerCapture(e.pointerId); dragFrom = { px: e.clientX, py: e.clientY, x: sheet.x, y: sheet.y };
});
document.addEventListener('pointermove', (e) => { if (!dragFrom || sheet?.kind !== 'crop') return; sheet.x = dragFrom.x + e.clientX - dragFrom.px; sheet.y = dragFrom.y + e.clientY - dragFrom.py; cropDraw(); });
document.addEventListener('pointerup', () => { dragFrom = null; });
document.addEventListener('wheel', (e) => {
  if (sheet?.kind !== 'crop' || !e.target.closest('[data-crop=view]')) return;
  e.preventDefault(); sheet.z = Math.max(1, Math.min(4, sheet.z * Math.exp(-e.deltaY / 500))); $('[data-crop=zoom]').value = sheet.z; cropDraw();
}, { passive: false });
document.addEventListener('load', (e) => { if (e.target.classList?.contains('crop-img')) cropDraw(); }, true);

function drawSheet(focus) {
  if (!sheet) return;
  const d = $('#sheet'), h0 = d.open ? d.getBoundingClientRect().height : 0;
  paint($('#sheet-body'), sheets[sheet.kind]());
  if (!d.open) d.showModal();
  if (sheet.kind === 'crop') cropDraw();
  if (h0) grow(d, h0);
  if (focus) ($('#sheet .sb input') || $('#sheet .sb button, #sheet .sb select, #sheet .btn.main') || $('#sheet button')).focus({ focusVisible: !!$('#sheet .sb input') });
}
function open(next) { sheet = next; $('#sheet-body')._html = null; drawSheet(true); }
function back() {
  if (sheet.prev) return open(Object.assign(sheet.prev, { err: '' }));
  open(sheet.kind === 'events' && !net(sheet.net).ownOnly ? { kind: 'find', net: sheet.net, q: sheet.q } : { kind: 'add' });
}
// Release the sheet at once: the "close" event arrives late, and a closed sheet can't be redrawn.
function leave() {
  sheet = null;
  const t = $('#toast'); if (t.parentElement !== document.body) document.body.appendChild(t); // moving the toast closes its popover: only move it when needed
  setTimeout(showUp, 400); // what was waiting for the sheet to close
}
function close() { leave(); $('#sheet').close(); }
$('#sheet').addEventListener('close', () => { if (!$('#sheet').open) leave(); }); // Esc key

function ask(title, text, yes, safe) {
  return new Promise((res) => {
    $('#alert-body').innerHTML = `<img src="../../build/icon-ui.png" alt="" width="52" height="52"><b id="alert-title">${esc(title)}</b><p>${esc(text)}</p><div class="acts"><button class="btn" value="n" autofocus>${T('Cancelar')}</button><button class="btn ${safe ? 'main' : 'red'}" value="y">${esc(yes)}</button></div>`;
    const d = $('#alert');
    let ok = false;
    d.querySelectorAll('button').forEach((b) => (b.onclick = () => { ok = b.value === 'y'; d.close(); }));
    d.addEventListener('close', () => res(ok), { once: true });
    d.showModal();
  });
}
async function work(fn) {
  const mine = sheet;
  mine.busy = true; mine.err = '';
  drawSheet();
  try { await fn(); } catch (e) { mine.err = e.message; } finally { mine.busy = false; if (sheet === mine) drawSheet(); }
}
// A new alert starts ready to work: on screen if there is no Discord (or if already in use), and in the last used channel.
const blank = (n) => {
  const used = S.sources.flatMap((s) => Object.values(s.events)).find((e) => e.on && e.channelId)?.channelId, ch = channelName(used) ? used : S.channels[0]?.id || '';
  if (startWhere) return { pc: startWhere.pc, dc: startWhere.dc && !!ch, split: false, ch, mention: '', only: '', never: '', group: true, events: Object.fromEntries(n.events.map((e) => [e.key, { on: e.def && hasAccount(e.needs), channelId: '', mention: '', through: !!e.through, live: !!e.liveDef }])) };
  return { pc: anyStyle() || !ch, dc: !!ch, split: false, ch, mention: '', only: '', never: '', group: true, events: Object.fromEntries(n.events.map((e) => [e.key, { on: e.def && hasAccount(e.needs), channelId: '', mention: '', through: !!e.through, live: !!e.liveDef }])) };
};
// What will be saved: when not split by type, all of them use the same channel and mention.
const outEvents = () => Object.fromEntries(Object.entries(sheet.events).map(([k, v]) => [k, { on: v.on, channelId: !sheet.dc ? '' : (sheet.split && v.channelId) || sheet.ch, mention: sheet.split ? v.mention : sheet.mention, through: !!v.through, calm: !!v.calm, live: !!v.live }]));
const onTypes = () => visibleEvents().filter((e) => sheet.events[e.key].on && hasAccount(e.needs));
const toLive = (e) => S.settings.live.on && e.pub && !!sheet.events[e.key].live;
// With the stream covering some types, says which ones still have nowhere to go.
const missing = () => {
  if (!onTypes().length) return T('Ligue pelo menos um tipo de aviso.');
  const lost = !sheet.pc && !(sheet.dc && sheet.ch) ? onTypes().filter((e) => !sheet.events[e.key].calm && !toLive(e)) : [];
  if (!lost.length) return '';
  return onTypes().some(toLive) ? T('Sem lugar para avisar: {a}. Ligue a tela, o Discord ou a live, ou desligue esses tipos em O que avisar.', { a: lost.map((e) => e.label).join(', ') }) : T('Escolha onde avisar.');
};
async function findTarget(network, input) {
  const from = sheet;
  const r = await call('resolve', { network, input });
  if (sheet !== from) return; // the user closed or went back during the search
  if (r.existing) { editSource(r.existing); return toast(T('Este perfil já está na lista.')); }
  network = r.network || network; // a site without RSS comes back as a watched page
  const fresh = blank(net(network));
  // Watched page without a price: said now, before creating it, and the text alert starts on instead.
  if (r.hint && r.hint.price === null) { fresh.events.price.on = false; fresh.events.change.on = true; }
  open({ kind: 'events', net: network, target: r.target, ...fresh, q: input, hint: r.hint ? (r.hint.price ? T('Preço agora: {a}', { a: r.hint.price }) : T('Não achei preço nesta página. Só dá para avisar quando o texto mudar.')) : '' });
}
// Pasted link: detects the network by itself.
const LINKS = [['youtube', /youtube\.com|youtu\.be/i], ['twitch', /twitch\.tv/i], ['kick', /kick\.com/i], ['x', /(^|\/\/|\.)(x|twitter)\.com/i], ['instagram', /instagram\.com/i], ['pinterest', /pinterest\.[a-z]/i], ['telegram', /(web\.telegram\.org|\bt\.me)/i], ['bluesky', /bsky\.app/i], ['vgen', /vgen\.co/i]];
function guess(q) {
  const hit = LINKS.find(([, re]) => re.test(q));
  if (hit) return hit[0];
  if (/^https?:\/\/|\.\w{2,}(\/|$)/i.test(q) || /^@[^@\s]+@[^@\s]+$/.test(q)) return 'rss';
  throw new Error(T('Não reconheci esse link. Escolha a rede abaixo.'));
}
function pick(id) {
  const n = net(id);
  if (n.requiresAccount && !linked(S, id)) return open({ kind: 'account', net: id, prev: { kind: 'add' }, then: id });
  if (n.ownOnly) { if (sheet?.kind !== 'add') open({ kind: 'add' }); return work(() => findTarget(id, '')); }
  open({ kind: 'find', net: id });
}
function editSource(id) {
  const s = S.sources.find((x) => x.id === id);
  const base = Object.fromEntries(net(s.network).events.map((e) => [e.key, { on: false, channelId: '', mention: '' }]));
  const on = Object.values(s.events).filter((e) => e.on), first = on.find((e) => e.channelId) || on[0] || {};
  const dc = on.some((e) => e.channelId), split = dc && on.some((e) => e.channelId !== first.channelId || e.mention !== first.mention);
  open({ kind: 'events', id, net: s.network, target: s.target, pc: s.pcOn, sound: s.sound || '', dc, split, ch: first.channelId || S.channels[0]?.id || '', mention: first.mention || '', only: (s.filter?.only || []).join(', '), never: (s.filter?.never || []).join(', '), group: s.group !== false, events: structuredClone({ ...base, ...s.events }) });
}
// "7zone, bia, 123…": known ones are enabled at once; the others become a row asking only for what is missing.
let pendN = 0;
function readMarks() {
  const q = $('#sheet [name=q]'), on = new Set(marksOf(sheet.value));
  for (const raw of q.value.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean)) {
    const tag = raw.match(/^<@([!&]?)(\d{15,22})>$/), id = tag ? tag[2] : ID_OK.test(raw) ? raw : '', name = id ? '' : raw.replace(/^@+/, '');
    if (name === 'everyone' || name === 'here') { on.add(name); continue; }
    const hit = S.marks.find((m) => (id ? m.key.replace('u:', '') === id : m.name.toLowerCase() === name.toLowerCase()));
    if (hit) on.add(hit.key);
    else if (!sheet.pend.some((p) => (id ? p.id === id : p.name.toLowerCase() === name.toLowerCase()))) sheet.pend.push({ n: ++pendN, name, id, kind: tag && tag[1] === '&' ? 'role' : 'user' });
  }
  sheet.value = [...on].join(','); sheet.q = ''; q.value = ''; sheet.err = '';
}
const result = (r, ch) => toast(r.status === 'entregue' ? (ch ? T('Teste entregue em {a}', { a: ch }) : T('Teste enviado')) : r.error || T('O teste ficou na fila.'));
const flip = (el) => { const on = el.getAttribute('aria-checked') !== 'true'; el.setAttribute('aria-checked', on); return on; };
const channelName = (id) => S.channels.find((c) => c.id === id)?.name || '';
// A control changed: the sample follows before saving.
function live(k, part) {
  if (part.color && k === 'border') for (const e of document.querySelectorAll('.demo')) e.style.setProperty('--c', part.color);
  for (const e of document.querySelectorAll(k === 'glow' ? '.stage[data-fx]' : part.color ? '.demo[data-fx]' : '.stage .demo[data-fx]')) e.dataset.fx = JSON.stringify({ ...JSON.parse(e.dataset.fx), ...part });
  fxSync(document);
}
const repaintLive = () => { render(); if (sheet?.kind === 'screen') drawSheet(); };
async function hear(id, volume = S.settings.screen.volume) { if (id && id !== 'none') await playSound(id, volume, id === 'own' ? (await call('soundData')).data : '').catch(() => toast(T('Esse som não tocou. Use outro arquivo.'))); }
// First time it closes: says it keeps running. Only once.
function showTold() {
  const d = $('#alert');
  if (!S?.tell || d.open) return;
  $('#alert-body').innerHTML = `<img src="../../build/icon-ui.png" alt="" width="52" height="52"><b id="alert-title">${T('O Flare continua ligado perto do relógio')}</b><p>${T('Para sair de vez, use o ícone da bandeja ou Ajustes.')}</p><button class="btn main wide" autofocus>${T('Entendi')}</button>`;
  d.querySelector('button').onclick = () => d.close();
  d.addEventListener('close', () => call('told'), { once: true });
  d.showModal();
}
// ---------------------------------------------------------------- new version
// The whole app blurs and shows what changed. After updating, the same sheet tells what arrived.
let upAsk = false;
const upPct = () => { const b = $('#up.going .bar'); if (b && S?.update?.pct != null) { b.style.setProperty('--p', S.update.pct + '%'); b.querySelector('span').textContent = S.update.pct + '%'; } };
function showUp() {
  const d = $('#up'), u = S?.update, news = S?.news;
  if (d.open || sheet || $('#alert').open || !(news || (u && (u.busy ? upAsk && u.pct != null : upAsk || u.ask)))) return;
  const fresh = !news || upAsk, list = fresh ? u.changes : news.changes;
  $('#up-body').innerHTML = `<div class="up"><img src="../../build/icon-ui.png" alt="" width="64" height="64"><div><b id="up-title">Flare ${esc(fresh ? u.version : news.version)}</b><p>${fresh ? T('Versão nova. Você está na {v}.', { v: esc(S.version) }) : news.again ? T('A versão que você está usando.') : T('Atualizado para a {v}.', { v: esc(news.version) })}</p></div></div><div class="bar" hidden><i></i><span>0%</span></div>${list.length ? `<div class="news"><h4>${T('O que mudou')}</h4><ul>${list.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>` : ''}<div class="ub">${fresh ? `<button class="link" data-up="skip">${T('Pular esta')}</button><span class="grow"></span><button class="btn" data-up="later">${T('Depois')}</button><button class="btn main" data-up="install" autofocus>${T('Atualizar agora')}</button>` : `<button class="link" data-up="seen" data-feedback="praise">${T('Contar o que achei')}</button><span class="grow"></span><button class="btn main" data-up="seen" autofocus>${T('Continuar')}</button>`}</div>`;
  let v = fresh ? 'later' : 'seen'; upAsk = false;
  const going = () => { v = ''; d.classList.add('going'); d.querySelector('.up p').textContent = T('Pode continuar usando. A gente avisa quando terminar.'); d.querySelector('.bar').hidden = false;
    d.querySelector('.ub').innerHTML = `<span class="grow"></span><button class="btn" autofocus>${T('Esconder')}</button>`; d.querySelector('.ub .btn').onclick = () => d.close(); d.querySelector('.ub .btn').focus(); };
  d.classList.remove('going'); if (fresh && u.busy) going();
  d.querySelectorAll('[data-up]').forEach((b) => (b.onclick = () => {
    v = b.dataset.up;
    if (v !== 'install') return d.close();
    // Updating: the same box shows the progress; "Hide" lets the user keep going.
    // If it fails, the box stays open with the reason and "Try again".
    const run = () => { going(); call('updateChoice', { v: 'install' }).catch((e) => { if (!d.open) d.showModal(); d.classList.remove('going'); d.querySelector('.up p').textContent = e.message; d.querySelector('.bar').hidden = true;
      d.querySelector('.ub').innerHTML = `<span class="grow"></span><button class="btn">${T('Esconder')}</button><button class="btn main">${T('Tentar de novo')}</button>`; const [h, t] = d.querySelectorAll('.ub .btn'); h.onclick = () => d.close(); t.onclick = run; t.focus(); }); };
    run();
  }));
  d.addEventListener('close', () => { if (v === 'seen') call('newsSeen'); else if (v) call('updateChoice', { v }); }, { once: true });
  d.showModal(); upPct();
}
const repaint = () => { $('#page')._html = null; render(); };

// ---------------------------------------------------------------- actions
const acts = {
  // Tab switch: new content at once, short entrance using only opacity and transform; fast switching doesn't pile up.
  go(d) { if (page === d.page) return; const keys = Object.keys(PAGES), down = keys.indexOf(d.page) >= keys.indexOf(page); page = d.page; const p = $('#page'); for (const a of p.getAnimations()) a.cancel(); p.replaceChildren(); repaint(); $('#main').scrollTop = 0; if (!matchMedia('(prefers-reduced-motion: reduce)').matches) p.animate([{ opacity: .35, transform: `translateY(${down ? 8 : -8}px)` }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.22,.8,.24,1)' }); askWhy(); if (page === 'comissoes') call('deskOpen'); },
  add: () => open({ kind: 'add' }),
  credit: (_d, el) => call('settings', { credit: flip(el) }),
  // Channel: turning on "Use the default" clears only this channel's name and picture; turning it off opens the fields.
  async lookFollow(d) {
    const c = S.channels.find((x) => x.id === d.ch); if (!c) return;
    if (c.discord.name || c.discord.photo || lookEdit.has(d.ch)) { lookEdit.delete(d.ch); if (c.discord.name) await call('discordName', { channelId: d.ch, name: '' }); if (c.discord.photo) await call('discordPhotoClear', { channelId: d.ch }); }
    else lookEdit.add(d.ch);
    if (sheet) { sheet._html = null; drawSheet(); } else repaint();
  },
  hClear() { Object.assign(hq, { q: '', net: '*', days: 0, from: '', to: '' }); hRes = null; render(); for (const i of document.querySelectorAll('.hbar input')) i.value = ''; },
  // Test straight from the list: goes out where the alert does, without asking. The button itself shows the result.
  async srcTest(d, el) {
    const s = S.sources.find((x) => x.id === d.id); if (!s || el.disabled) return;
    el.disabled = true; const was = el.textContent;
    let t = T('Enviado');
    try { const r = await call('draftTest', { id: s.id, network: s.network, events: s.events, pc: s.pcOn, sound: s.sound || '' }); if (r.calm) { t = T('Só no histórico'); toast(T('Estes avisos vão só para o histórico.')); } if (r.status !== 'entregue') { t = T('Não chegou'); toast(r.error || T('O teste ficou na fila.')); } }
    catch (e) { t = T('Não deu'); toast(e.message); }
    el.textContent = t; setTimeout(() => { el.textContent = was; el.disabled = false; }, 1800);
  },
  chanDel: (d) => open({ kind: 'chanDel', id: d.id, to: S.channels.find((c) => c.id !== d.id && !c.error)?.id || '' }),
  async chanDelGo() { const { id, to } = sheet; await call('channelRemove', { id, to }); close(); toast(T('Canal excluído')); },
  startGo() { sheet.step = 'onde'; drawSheet(); },
  startSkip() { call('settings', { started: true }); close(); },
  startWhere(d) {
    startWhere = { pc: d.v !== 'dc', dc: d.v !== 'pc' }; call('settings', { started: true });
    if (startWhere.dc && !S.channels.length) return open({ kind: 'channel', prev: { kind: 'add' } }); // channel first, then the network
    open({ kind: 'add' });
  },
  pick: (d) => pick(d.id),
  back, close,
  edit: (d) => editSource(d.id),
  toggle: (d, el) => call('sourceToggle', { id: d.id, on: flip(el) }),
  resume: () => call('pause', { on: false }),
  pause: (_d, el) => call('pause', { on: flip(el) }),
  spot: (d) => call('settings', { screen: { monitor: d.mon, pos: d.pos } }),
  screenPage: () => open({ kind: 'screen', prev: sheet }),
  follow: (_d, el) => call('settings', { screen: { monitor: flip(el) ? 'cursor' : '' } }),
  screenSet: (d, el) => call('settings', { screen: { [d.k]: flip(el) } }),
  theme: (d) => call('settings', { screen: { theme: d.theme } }),
  screenTest: () => call('screenTest', { network: demoOf() }),
  async exportFile() {
    if (S.channels.length && !(await ask(T('Exportar?'), T('O arquivo leva os links dos seus canais do Discord. Não mande para ninguém.'), T('Exportar'), true))) return;
    if (!(await call('exportFile')).canceled) toast(T('Arquivo salvo'));
  },
  async importFile() {
    const r = await call('importFile'); if (r.canceled) return;
    if (!(await ask(T('Trocar pelos do arquivo?'), T('{a} e {b}. Os seus avisos, canais e ajustes de agora saem.', { a: plural(r.alerts, T('perfil'), T('perfis')), b: plural(r.channels, T('canal'), T('canais')) }), T('Trocar')))) return;
    await call('importApply'); toast(r.skipped ? T('Importado. {n} não entraram.', { n: r.skipped }) : T('Importado'));
  },
  // Whose color it is: a network, the border or the glow. The sample changes while the user drags.
  color(d, el) {
    const k = d.k, id = d.id;
    if (id) { demoNet = id; repaintLive(); }
    if (d.net) { // border or glow of this network only: the default is the general one
      const std = S.settings.screen[k].color || net(id).color;
      return openColor(el, { value: fxColorOf(k, id), base: std, isBase: !S.settings.screen.nets?.[id]?.[k], label: T('Padrão'),
        onMove: (c) => { el.style.setProperty('--c', c); live(k, { color: c }); },
        onSave: (c) => call('settings', { screen: { net: { id, k, value: c } } }).catch((e) => toast(e.message)) });
    }
    const base = net(k ? demoOf() : id);
    openColor(el, { value: k ? fxOf(k).color : base.color, base: k ? base.color : base.stdColor, isBase: k ? !S.settings.screen[k].color : !base.ownColor, label: k ? T('Da rede') : T('Padrão'),
      onMove: (c) => { el.style.setProperty('--c', c); if (k) live(k, { color: c }); else for (const x of ['border', 'glow']) if (!S.settings.screen[x].color) live(x, { color: c }); },
      onSave: (c) => call('settings', k ? { screen: { [k]: { color: c } } } : { color: { id, value: c } }).catch((e) => toast(e.message)) });
  },
  soundPlay: () => hear(S.settings.screen.sound),
  quiet: (d, el) => call('quietSet', { [d.k]: flip(el) }).then(askWhy),
  day(d) { const t = structuredClone(S.settings.quiet.times), x = t[d.i], n = +d.d; x.days = x.days.includes(n) ? x.days.filter((y) => y !== n) : [...x.days, n]; return call('quietSet', { times: t }).then(askWhy); },
  timeAdd() { const t = S.settings.quiet.times, free = [1, 2, 3, 4, 5, 6, 0].filter((n) => !t.some((x) => x.days.includes(n))); return call('quietSet', { times: [...t, { days: free, from: '12:00', to: '14:00' }] }).then(askWhy); },
  timeDrop: (d) => call('quietSet', { times: S.settings.quiet.times.filter((_, i) => i !== +d.i) }).then(askWhy),
  through: (d, el) => { const on = el.getAttribute('aria-pressed') !== 'true'; el.setAttribute('aria-pressed', on); return call('through', { id: d.id, event: d.ev, on }); },
  awayOpen() { if (!S.away) return; const { items } = S.away; S.away = null; call('awaySeen'); open({ kind: 'resumo', items }); render(); },
  awaySeen: () => call('awaySeen'),
  async apps() { open({ kind: 'apps', list: null }); const mine = sheet; mine.list = await call('appsOpen'); if (sheet === mine) drawSheet(); },
  async appAdd(d) { const mine = sheet, r = await call('appAdd', { exe: d.exe }); if (r.added && sheet === mine) { close(); askWhy(); } },
  appDrop: (d) => call('appRemove', { exe: d.exe }).then(askWhy),
  updateShow() { upAsk = true; showUp(); },
  async whatsNew() { S.news = { ...(await call('whatsNew')), again: true }; showUp(); },
  win: (d) => call('win', { v: d.v }),
  quit: () => call('quit'),
  colorReset: (d) => call('settings', { color: { id: d.id, value: '' }, screen: { net: { id: d.id, k: 'all', value: '' } } }),
  // On: each network with its own color. Off: one color for all, starting from the sample's network.
  fxNetColor: (d) => call('settings', { screen: { [d.k]: { color: S.settings.screen[d.k].color ? '' : net(demoOf()).color } } }),
  deskOn: (_d, el) => call('deskOn', { on: flip(el) }),
  autoupdate: (_d, el) => call('settings', { autoUpdate: flip(el) }),
  autostart: (_d, el) => call('settings', { autoStart: flip(el) }),
  ev(d) { const v = sheet.events[d.ev]; v.on = !v.on; sheet.err = ''; drawSheet(); },
  wherePc() { sheet.pc = !sheet.pc; sheet.err = ''; drawSheet(); },
  // On: the usual types (followers, subs, bits, raids) if the alert has them, otherwise all of its public types. Off: none.
  whereLive() {
    const pubs = livePubs(), on = !pubs.some((e) => sheet.events[e.key].live), usual = pubs.some((e) => e.liveDef);
    for (const e of pubs) sheet.events[e.key].live = on && (!usual || e.liveDef);
    sheet.err = ''; drawSheet();
  },
  evLive(d) { const v = sheet.events[d.ev]; v.live = !v.live; sheet.err = ''; drawSheet(); },
  // Discord without any channel: turning it on leads to pasting the link, and returns turned on.
  whereDc() {
    const p = sheet; p.err = '';
    if (!p.dc && !p.ch) return open({ kind: 'channel', prev: p, done: (id) => { p.ch = id; p.dc = true; } });
    p.dc = !p.dc; drawSheet();
  },
  groupFlip() { sheet.group = !sheet.group; drawSheet(); },
  split() { const p = sheet; p.split = !p.split; if (p.split) for (const v of Object.values(p.events)) { v.channelId = p.ch; v.mention = p.mention; } drawSheet(); },
  draftTest() {
    const err = missing();
    if (err) { sheet.err = err; return drawSheet(); }
    return work(async () => { const r = await call('draftTest', { id: sheet.id, network: sheet.net, events: outEvents(), pc: sheet.pc, sound: sheet.sound || '' }); if (r.status !== 'entregue') toast(r.error || T('O teste ficou na fila.')); else if (r.calm) toast(T('Estes avisos vão só para o histórico.')); else if (r.discord) toast(T('Teste enviado')); else if (r.live) toast(r.viewers ? T('Teste enviado para a live') : T('Abra o link no OBS primeiro')); });
  },
  async saveSource() {
    sheet.err = missing();
    if (sheet.err) return drawSheet();
    const { id, pc, sound = '', only, never, group } = sheet, network = sheet.net, events = outEvents();
    await work(async () => {
      await call('sourceSave', { id, network, events, pc, sound, only, never, group });
      close();
      if (page !== 'avisos') acts.go({ page: 'avisos' });
      toast(id ? T('Alterações salvas') : T('Aviso adicionado')); startWhere = null;
    });
  },
  async removeSource() {
    const { id, target } = sheet;
    if (await ask(T('Remover {a}?', { a: TR(target.name) }), T('Os avisos deste perfil param de chegar.'), T('Remover'))) { await call('sourceRemove', { id }); close(); }
  },
  marks(d) {
    const base = { kind: 'marks', q: '', pend: [], err: '' };
    if (d.login) return open({ ...base, label: T('conta desconectada'), value: S.settings.loginAlert.mention, save: (mention) => call('loginAlertSave', { mention }) });
    const p = sheet, at = d.ev ? p.events[d.ev] : p;
    open({ ...base, label: d.ev ? net(p.net).events.find((e) => e.key === d.ev).label : '', value: at.mention, prev: p, save: (m) => { at.mention = m; } });
  },
  markFlip(d) { const v = new Set(marksOf(sheet.value)); if (!v.delete(d.key2)) v.add(d.key2); sheet.value = [...v].join(','); drawSheet(); },
  async markDrop(d) {
    if (!(await ask(T('Remover {a}?', { a: markName(d.key2) }), T('Sai de todos os avisos que marcam.'), T('Remover')))) return;
    await call('markRemove', { key: d.key2 });
    const out = (v) => marksOf(v).filter((k) => k !== d.key2).join(',');
    if (sheet?.kind === 'marks') { sheet.value = out(sheet.value); if (sheet.prev?.events) for (const e of [sheet.prev, ...Object.values(sheet.prev.events)]) e.mention = out(e.mention); drawSheet(); }
  },
  markAdd() { readMarks(); drawSheet(); ($('#sheet [data-pend=id][value=""]') || $('#sheet [name=q]')).focus(); },
  channel: (d) => open({ kind: 'channel', id: d.id }),
  async removeChannel() {
    const { id } = sheet, n = S.sources.filter((s) => Object.values(s.events).some((e) => e.on && e.channelId === id)).length;
    if (await ask(T('Remover {a}?', { a: channelName(id) }), n ? T(n === 1 ? '{n} perfil para de avisar neste canal. Nada muda no Discord.' : '{n} perfis param de avisar neste canal. Nada muda no Discord.', { n }) : T('Nada muda no Discord.'), T('Remover'))) { await call('channelRemove', { id }); close(); }
  },
  async testChannel(d, el) { el.disabled = true; try { result(await call('channelTest', { id: d.id }), channelName(d.id)); } finally { el.disabled = false; } },
  account: (d) => open({ kind: 'account', net: d.id, prev: sheet || undefined }),
  async disconnect() {
    const n = net(sheet.net);
    if (await ask(T('Desconectar {a}?', { a: n.name }), T('Os avisos que dependem desta conta param até você reconectar.'), T('Desconectar'))) { await call('accountDisconnect', { network: n.id }); close(); }
  },
  async resetLogin() {
    const n = net(sheet.net);
    if (await ask(T('Resetar o login {a}?', { a: doo(n) }), T('Sai desta conta e abre o login limpo. Avisos, canais e ajustes ficam.'), T('Resetar'))) { await call('accountReset', { network: n.id }); toast(T('Login resetado')); }
  },
  siteOpen: () => call('siteOpen', { network: sheet.net }),
  chatOpen: (d) => call('siteOpen', { network: d.id, chat: true }),
  open: (d) => call('openUrl', { url: d.url }),
  data: () => call('openData'),
  async updateCheck(_d, el) { el.disabled = true; try { if (!(await call('updateCheck')).found) return toast(T('Você já tem a versão mais nova')); S = await call('snapshot'); acts.updateShow(); } finally { el.disabled = false; } },
  loginOn: (_d, el) => call('loginAlertSave', { on: flip(el) }),
  liveOn: (_d, el) => call('liveSet', { on: flip(el) }),
  // A wrong click in the middle of a stream would take the source off OBS: asks first.
  liveRenew: async () => { if (!(await ask(T('Trocar o link?'), T('O link de agora para de funcionar no OBS. Você vai ter que colar o novo lá.'), T('Trocar link')))) return; await call('liveRenew'); toast(T('Link novo. Troque no OBS.')); },
  liveArt: () => call('liveArt', {}),
  liveMovedOk: () => call('liveMovedOk'),
  liveArtClear: () => call('liveArtClear'),
  liveCopy: async () => { await navigator.clipboard.writeText(S.settings.live.link); toast(T('Link copiado')); },
  liveTest: async () => { const r = await call('liveTest'); toast(r.viewers ? T('Teste enviado para a live') : T('Abra o link no OBS primeiro')); },
  async photo(d, el) {
    el.disabled = true;
    try {
      const r = await call('discordPhoto', { channelId: d.ch, file: window.__testPhoto });
      if (r && r.pick) open({ kind: 'crop', ch: d.ch || '', src: r.pick, z: 1, x: 0, y: 0, prev: sheet && sheet.kind === 'channel' ? sheet : undefined });
    } finally { el.disabled = false; }
  },
  async cropUse() {
    const mine = sheet;
    await work(async () => {
      const r = await call('discordPhotoSave', { channelId: mine.ch, data: cropOut() });
      if (r.errors.length) toast(r.errors[0]); else toast(T('Foto trocada no Discord'));
      if (mine.prev) open(Object.assign(mine.prev, { err: '' })); else close();
    });
  },
  async photoClear(d, el) { el.disabled = true; try { const r = await call('discordPhotoClear', { channelId: d.ch }); if (r.errors.length) toast(r.errors[0]); } finally { el.disabled = false; } },
  async loginTest(_d, el) { el.disabled = true; try { const r = await call('loginAlertTest'); result(r, r.channelName); } finally { el.disabled = false; } },
};
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  try { await acts[el.dataset.act](el.dataset, el); } catch (err) { toast(err.message); }
});

// History search: the list comes from the main process, which looks at everything saved.
const hq = { q: '', net: '*', days: 0, from: '', to: '' };
let hRes = null, hTimer = 0, hSeq = 0;
const hOn = () => !!(hq.q.trim() || hq.net !== '*' || hq.days);
function hFind() {
  clearTimeout(hTimer);
  if (!hOn()) { hRes = null; return render(); }
  hTimer = setTimeout(async () => { const my = ++hSeq, r = await call('historyFind', { ...hq, days: hq.days > 0 ? hq.days : 0, from: hq.days === -1 ? hq.from : '', to: hq.days === -1 ? hq.to : '' }); if (my === hSeq) { hRes = r; render(); } }, 160);
}
const changes = {
  hq(d, v) { hq[d.p] = d.p === 'days' ? +v : v; hFind(); },
  dcChannel(_d, v) {
    const p = sheet;
    if (v === '+') return open({ kind: 'channel', prev: p, done: (id) => { p.ch = id; } });
    p.ch = v; p.err = ''; drawSheet();
  },
  evChannel(d, v) {
    const p = sheet;
    if (v === '+') return open({ kind: 'channel', prev: p, done: (id) => { p.events[d.ev].channelId = id; } });
    p.events[d.ev].channelId = v; p.err = '';
    drawSheet();
  },
  delTo(_d, v) { sheet.to = v; },
  loginChannel(_d, v) {
    const save = (channelId) => call('loginAlertSave', { channelId });
    if (v === '+') { repaint(); return open({ kind: 'channel', done: save }); }
    return save(v);
  },
  pendKind(d, v) { sheet.pend[d.i].kind = v; },
  scale: (_d, v) => call('settings', { screen: { scale: +v } }),
  stay: (_d, v) => call('settings', { screen: { stay: +v } }),
  fxKind: (d, v) => call('settings', { screen: d.k === 'glow' ? { flash: !!v, ...(v ? { glow: { fx: v } } : {}) } : { border: { fx: v || 'nenhuma' } } }),
  fxNum: (d, v) => call('settings', { screen: { [d.k]: { [d.p]: +v } } }),
  async sound(_d, v) {
    if (v === '+') { const r = await call('soundPick').catch((e) => { toast(e.message); return {}; }); S = await call('snapshot'); repaint(); drawSheet(); return r.picked && hear('own'); }
    await call('settings', { screen: { sound: v } }); hear(v);
  },
  volume: async (_d, v) => { await call('settings', { screen: { volume: +v } }); hear(S.settings.screen.sound, +v); },
  filterOnly(_d, v) { sheet.only = v; },
  filterNever(_d, v) { sheet.never = v; },
  evSound(_d, v) { sheet.sound = v; hear(v || S.settings.screen.sound); },
  obs: (_d, v) => call('quietSet', { obs: v }).then(askWhy),
  evLevel(d, v) { const e = sheet.events[d.ev]; e.through = v === 'alta'; e.calm = v === 'calma'; sheet.err = ''; drawSheet(); },
  quietAway: (_d, v) => call('quietSet', { away: v === 'sum' }).then(askWhy),
  quietGame: (_d, v) => call('quietSet', { game: v === 'wait' }).then(askWhy),
  time(d, v) { if (!v) return repaint(); const t = structuredClone(S.settings.quiet.times); t[d.i][d.p] = v; return call('quietSet', { times: t }).then(askWhy); },
  lookName: (d, v) => call('discordName', { channelId: d.ch, name: v }),
  interval: (_d, v) => call('settings', { intervalMinutes: +v }),
  vgenInterval: (_d, v) => call('settings', { vgenMinutes: +v }),
  lang: (_d, v) => call('settings', { lang: v }),
};
document.addEventListener('change', async (e) => {
  const d = e.target.dataset;
  if (!d.chg) return;
  try { await changes[d.chg](d, e.target.value); } catch (err) { toast(err.message); repaint(); }
});
document.addEventListener('input', (e) => {
  const d = e.target.dataset;
  if (e.target.type === 'range') e.target.style.setProperty('--p', `${((e.target.value - e.target.min) / (e.target.max - e.target.min) * 100).toFixed(1)}%`);
  if (d.chg === 'scale') { const v = +e.target.value, m = $(sheet ? '#sheet .mini' : '#page .mini'); if (m) m.style.setProperty('--w', m.dataset.full * v / 100 + '%'); e.target.previousElementSibling.textContent = v + '%'; return; }
  if (d.chg === 'fxNum' || d.chg === 'volume') { e.target.previousElementSibling.textContent = e.target.value + '%'; if (d.k) live(d.k, { [d.p]: +e.target.value }); return; }
  if (d.crop === 'zoom') { sheet.z = +e.target.value; cropDraw(); return; }
  if (d.chg === 'hq' && d.p === 'q') { hq.q = e.target.value; hFind(); return; }
  if (d.chg === 'lookName') { const n = e.target.closest('.card')?.querySelector('.dc-name'); if (n) n.textContent = e.target.value.trim() || e.target.placeholder.replace(T('Nome da rede'), 'YouTube'); }
  if (d.pend) sheet.pend[d.i][d.pend] = e.target.value;
  if (d.chg === 'filterOnly') sheet.only = e.target.value;
  if (d.chg === 'filterNever') sheet.never = e.target.value;
});
document.addEventListener('keydown', (e) => {
  if (!e.ctrlKey || e.altKey || e.shiftKey || !S || sheet || $('#alert').open || $('#up').open) return;
  const to = e.key === ',' ? 'ajustes' : pagesOn()[e.key - 1];
  if (to) acts.go({ page: to });
  else if (e.key === 'n') acts.add();
  else return;
  e.preventDefault();
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const v = Object.fromEntries(new FormData(e.target)), mine = sheet;
  if (mine.busy) return;
  const run = {
    find() { mine.q = v.q; return findTarget(mine.net, v.q); },
    async link() {
      const q = (v.q || '').trim();
      if (!q) throw new Error(T('Cole um link ou escolha a rede abaixo.'));
      const id = guess(q);
      mine.q = q;
      const n = net(id);
      if (n.ownOnly || (n.requiresAccount && !linked(S, id))) return pick(id);
      open({ kind: 'find', net: id, q, prev: undefined });
      return work(() => findTarget(id, q));
    },
    async channel() {
      const { id } = await call('channelSave', { id: mine.id, ...v });
      S = await call('snapshot');
      if (mine.done) await mine.done(id);
      render();
      if (mine.prev) back(); else { close(); toast(T('Canal salvo')); }
    },
    account: () => call('accountConnect', { network: mine.net, values: v }),
    async marks() {
      readMarks();
      mine.pend = mine.pend.filter((p) => p.name.trim() || p.id.trim());
      const bad = mine.pend.find((p) => !ID_OK.test(p.id.trim()));
      if (bad) throw new Error(bad.id.trim() ? T('O ID tem de 15 a 22 números.') : T('Falta o ID de {a}.', { a: bad.name.trim() }));
      const list = mine.pend.map((p) => ({ key: (p.kind === 'user' ? 'u:' : '') + p.id.trim(), name: p.name }));
      if (list.length) { await call('marksAdd', { list }); S = await call('snapshot'); }
      mine.value = [...new Set([...marksOf(mine.value), ...list.map((m) => m.key)])].join(','); mine.pend = [];
      await mine.save(mine.value);
      if (mine.prev) back(); else close();
    },
  };
  work(run[e.target.dataset.form]);
});
document.addEventListener('error', (e) => {
  if (e.target.tagName !== 'IMG') return;
  broken.add(e.target.getAttribute('src'));
  repaint(); drawSheet();
}, true);

// The user clicked the summary on the screen: its list opens as soon as nothing else is open.
function showAway() {
  if (S.goPage && !sheet && !$('#up').open && !$('#alert').open) { const p = S.goPage; S.goPage = ''; call('pageSeen'); acts.go({ page: p }); }
  if (S.away?.show && !sheet && !$('#up').open && !$('#alert').open) acts.awayOpen(); }
window.app.onState((s) => {
  const had = S;
  S = s;
  document.documentElement.classList.toggle('max', !!S.max); document.documentElement.classList.toggle('teste', !!S.test);
  if (BETA && !$('#brand .beta')) $('#brand').insertAdjacentHTML('beforeend', beta());
  setLang(); render(); showUp(); showTold(); upPct();
  if (hOn() && had && had.activity[0]?.id !== S.activity[0]?.id) hFind(); // a new alert arrived: the search follows
  if (S.start && !sheet && !$('#up').open && !$('#alert').open) open({ kind: 'start' });
  showAway();
  if (!sheet || !had) return;
  // Connected: if it came from "add alert", go straight to the next step.
  if (sheet.kind === 'account' && !linked(had, sheet.net) && linked(S, sheet.net)) {
    toast(T('Entrou {a}', { a: no(net(sheet.net)) }));
    if (sheet.then) return pick(sheet.then);
    if (sheet.prev) return back();
    if (net(sheet.net).requiresAccount && !S.sources.some((s) => s.network === sheet.net)) return pick(sheet.net); // connected in Accounts: only the alert is missing
  }
  if (sheet.kind === 'account' || sheet.kind === 'events' || sheet.kind === 'screen' || sheet.kind === 'channel') drawSheet();
});
call('snapshot').then((s) => { S = s; document.documentElement.classList.toggle('teste', !!S.test); if (BETA && !$('#brand .beta')) $('#brand').insertAdjacentHTML('beforeend', beta()); setLang(); render(); showUp(); if (S.start && !sheet && !$('#up').open && !$('#alert').open) open({ kind: 'start' }); showAway(); });
