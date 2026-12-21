'use strict';
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
let S = null; // retrato do app enviado pelo processo principal
let page = 'avisos';
let sheet = null; // folha aberta: { kind, net, ... }

// Mola de verdade: calcula a curva (rigidez e amortecimento) e entrega pro CSS.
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
  // Camada de cima (popover): fica por cima de qualquer folha aberta, sem morar dentro dela.
  if (e.matches(':popover-open')) e.hidePopover();
  e.showPopover();
  e.textContent = t;
  e.getBoundingClientRect();
  e.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => e.classList.remove('on'), 2800);
  clearTimeout(toastGone); toastGone = setTimeout(() => e.hidePopover(), 3400);
}

// ---------------------------------------------------------------- desenho
const I = (d) => `<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const G = (d) => `<svg class="g" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  avisos: I('<path d="M9 2.2c-2.600 0-4.400 2-4.400 4.500 0 3.600-1.600 4.800-1.600 6h12c0-1.200-1.600-2.400-1.600-6C13.400 4.200 11.600 2.200 9 2.200zM7.300 15.200c.4.500 1 .8 1.700.8s1.300-.3 1.700-.8"/>'),
  tela: G('<rect x="1.700" y="2.700" width="12.600" height="8.600" rx="1.600"/><path d="M5.700 13.700h4.600"/>'),
  naTela: I('<rect x="2" y="3" width="14" height="9.500" rx="1.800"/><path d="M6.500 15.500h5"/>'),
  atividade: I('<circle cx="9" cy="9" r="6.600"/><path d="M9 5.200V9l2.600 1.600"/>'),
  contas: I('<circle cx="9" cy="6.200" r="3"/><path d="M3.200 15.200c.5-2.900 2.900-4.500 5.800-4.500s5.300 1.600 5.800 4.500"/>'),
  ajustes: I('<path d="M2.500 5.500h6M12.500 5.500h3M2.500 12.500h3M9.500 12.500h6"/><circle cx="10.500" cy="5.500" r="2"/><circle cx="7.500" cy="12.500" r="2"/>'),
  fechar: I('<path d="m5 5 8 8M13 5l-8 8"/>'),
  voltar: I('<path d="M11 3.500 5.500 9l5.500 5.500"/>'),
  seta: I('<path d="m7 4 5 5-5 5"/>'),
  mais: I('<path d="M9 3.500v11M3.500 9h11"/>'),
  erro: G('<path d="M8 2.300 14.300 13.200H1.700zM8 6.400v3.200"/><circle cx="8" cy="11.300" r=".5" fill="currentColor"/>'),
  desfaz: G('<path d="M3 6.500h6.500a3.500 3.500 0 0 1 0 7H6M5.500 3.500l-3 3 3 3"/>'),
  certo: G('<circle cx="8" cy="8" r="6"/><path d="m5.400 8.200 1.800 1.800 3.400-3.800"/>'),
  espera: G('<circle cx="8" cy="8" r="6"/><path d="M8 4.700V8l2.100 1.300"/>'),
};
const broken = new Set(); // imagens que não carregaram: mostra só o logo da rede
const who = (n, t) => (/^https:/.test(t.avatar || '') && !broken.has(t.avatar)
  ? `<span class="who" data-key="foto"><img src="${esc(t.avatar)}" alt="" referrerpolicy="no-referrer">${logo(n)}</span>`
  : `<span class="who plain" data-key="logo">${logo(n)}</span>`);
const sw = (on, act, data, label, dis, main) => `<button type="button" class="switch${main ? ' main' : ''}" role="switch" aria-checked="${!!on}" data-act="${act}" ${data} aria-label="${esc(label)}" ${dis ? 'disabled' : ''}></button>`;
const errLine = (t) => (t ? `<span class="err" role="alert">${ICONS.erro}<span>${esc(t)}</span></span>` : '<span class="err" role="alert"></span>');
// Marcação guardada: 'everyone', 'here', '<id>' (cargo) e 'u:<id>' (pessoa), separados por vírgula.
const ID_OK = /^\d{15,22}$/;
const ID_HELP = 'https://support.discord.com/hc/pt-br/articles/206346498';
const marksOf = (v) => (v ? v.split(',') : []);
const markName = (k) => { const m = S.marks.find((x) => x.key === k); return '@' + (m ? m.name || k.replace('u:', '') : k.replace('u:', '')); };
const markBtn = (v, attrs, label) => { const t = marksOf(v).map(markName).join(', '); return `<button type="button" class="btn mark ${t ? 'on' : ''}" data-act="marks" ${attrs} aria-label="Marcar em ${esc(label)}${t ? ': ' + esc(t) : ''}" ${t ? `title="${esc(t)}"` : ''}>${t ? esc(t) : 'Ninguém'}</button>`; };
const short = (n) => n.name.split(' ')[0];
const no = (n) => (n.id === 'twitch' ? 'na ' : 'no ') + short(n), doo = (n) => (n.id === 'twitch' ? 'da ' : 'do ') + short(n); // "na Twitch", "no X"
const net = (id) => S.networks.find((n) => n.id === id);
const opts = (list, cur) => list.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(t)}</option>`).join('');
const chOpts = (cur) => opts([...(cur ? [] : [['', 'Escolher…']]), ...S.channels.map((c) => [c.id, c.name]), ['+', 'Novo canal…']], cur);
const titleOf = (n, t) => (t.name === 'Minha conta' ? n.name : t.name); // conta própria: o nome da rede diz mais
const anyStyle = () => { const c = S.settings.screen; return c.on || c.flash || c.windows; };
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
function ago(t) {
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return 'agora';
  if (m < 60) return `há ${m} min`;
  const d = new Date(t), hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? `hoje às ${hm}` : `${d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })} às ${hm}`;
}

// Atualiza só o que mudou, para não cortar animações nem perder o foco.
function morph(a, b) {
  const x = [...a.childNodes], y = [...b.childNodes];
  y.forEach((n, i) => {
    const o = x[i];
    if (!o) return a.appendChild(n);
    if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName || (o.dataset && o.dataset.key !== n.dataset.key)) return o.replaceWith(n);
    if (o.nodeType === 3) { if (o.data !== n.data) o.data = n.data; return; }
    for (const { name } of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name);
    for (const { name, value } of [...n.attributes]) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
    morph(o, n);
    if (o.nodeName === 'SELECT') o.value = n.value;
  });
  x.slice(y.length).forEach((n) => n.remove());
}
function paint(el, html) {
  if (el._html === html) return;
  el._html = html;
  const t = document.createElement('template');
  t.innerHTML = html;
  morph(el, t.content);
}

// ---------------------------------------------------------------- páginas
const badSources = () => S.sources.filter((s) => s.enabled && s.status && s.status.ok === false);
// Conta que existia e parou: precisa entrar de novo.
const lost = (st, id) => st.sources.some((s) => s.network === id && s.enabled && s.status?.ok === false && s.status.kind === 'auth');
const linked = (st, id) => !!st.accounts[id] && !lost(st, id);
const badChannels = () => S.channels.filter((c) => c.error);
const PAGES = { avisos: 'Avisos', naTela: 'Na tela', atividade: 'Histórico', contas: 'Contas', ajustes: 'Ajustes' };
// Só o Kick pede chave: o link leva direto à página onde ela é criada.
const KICK_KEYS = 'https://kick.com/settings/developer';
const WEBHOOK_HELP = 'https://support.discord.com/hc/pt-br/articles/228383668';

// Nome e foto com que os avisos aparecem no Discord. channelId vazio = geral.
// Os monitores como estão na mesa; cada um dividido em 9 lugares. Um clique escolhe o monitor e a posição.
const SPOTS = { 'top-left': 'em cima à esquerda', top: 'em cima', 'top-right': 'em cima à direita', left: 'no meio à esquerda', center: 'no meio', right: 'no meio à direita', 'bottom-left': 'embaixo à esquerda', bottom: 'embaixo', 'bottom-right': 'embaixo à direita' };
const spotMap = () => {
  const s = S.settings, c = s.screen, many = s.displays.length > 1, follow = many && c.monitor === 'cursor';
  const main = s.displays.find((d) => d.main) || s.displays[0], list = follow ? [main] : s.displays;
  const cur = (list.find((d) => d.id === c.monitor) || main).id;
  const x0 = Math.min(...list.map((d) => d.x)), y0 = Math.min(...list.map((d) => d.y)), w = Math.max(...list.map((d) => d.x + d.width)) - x0, h = Math.max(...list.map((d) => d.y + d.height)) - y0;
  const k = Math.min(580 / w, 230 / h, 330 / main.width), pc = (n, t) => `${(n / t * 100).toFixed(2)}%`;
  // O aviso desenhado no lugar e no tamanho de verdade, na proporção do monitor.
  const mini = (d) => `<span class="mini ${c.pos}" data-full="${(400 / d.width * 100).toFixed(2)}" style="--w:${(4 * c.scale / d.width * 100).toFixed(2)}%;--c:${net(demoOf()).color}"><i></i><b></b></span>`;
  return `<div class="map ${c.on ? '' : 'dim'}" role="radiogroup" aria-label="Lugar do aviso" style="width:${Math.round(w * k)}px;aspect-ratio:${w}/${h}">${list.map((d, i) => `<div class="mon ${d.id === cur && c.flash ? 'glow' : ''}" style="--c:${net(demoOf()).color};left:${pc(d.x - x0, w)};top:${pc(d.y - y0, h)};width:${pc(d.width, w)};height:${pc(d.height, h)}">${Object.keys(SPOTS).map((p) => `<button type="button" role="radio" class="spot ${p}" aria-checked="${d.id === cur && p === c.pos}" data-act="spot" data-pos="${p}" data-mon="${follow ? 'cursor' : d.main ? '' : d.id}" aria-label="${list.length > 1 ? `Monitor ${i + 1}, ` : ''}${SPOTS[p]}"></button>`).join('')}${d.id === cur ? mini(d) : ''}</div>`).join('')}</div>`;
};
// Tudo do aviso na tela, sempre à vista: na página "Na tela" e dentro do aviso, em "Ajustar…".
const screenCards = () => {
  const s = S.settings, c = s.screen, many = s.displays.length > 1;
  const row = (key, label, end) => `<div class="row" data-key="${key}"><div class="grow t">${label}</div>${end}</div>`;
  return `<div class="card" data-key="aviso">${row('on', 'Aviso na tela', sw(c.on, 'screenSet', 'data-k="on"', 'Aviso na tela', false, true))}<div class="row maprow" data-key="mapa">${spotMap()}</div>
    ${many ? row('segue', 'Seguir o monitor em uso', sw(c.monitor === 'cursor', 'follow', '', 'Seguir o monitor em uso')) : ''}${row('tamanho', 'Tamanho', `<span class="s num">${c.scale}%</span><input type="range" class="size" min="70" max="200" step="5" value="${c.scale}" data-chg="scale" aria-label="Tamanho do aviso">`)}${row('duracao', 'Duração', `<select data-chg="stay" aria-label="Duração do aviso">${opts([[4, '4 s'], [6, '6 s'], [10, '10 s'], [20, '20 s'], [0, 'Até eu fechar']], c.stay)}</select>`)}</div>
    <div class="card" data-key="mais">${row('brilho', 'Brilho nas bordas', sw(c.flash, 'screenSet', 'data-k="flash"', 'Brilho nas bordas'))}${row('windows', 'Notificação do Windows', sw(c.windows, 'screenSet', 'data-k="windows"', 'Notificação do Windows'))}${row('jogo', 'Modo de jogo', sw(c.game !== false, 'screenSet', 'data-k="game"', 'Modo de jogo'))}</div>`;
};
// Uma cor por rede: vale no Discord, no aviso da tela e no brilho. O exemplo é o aviso como ele é, na cor da última rede mexida.
let demoNet = '';
const demoOf = () => demoNet || S.sources[0]?.network || 'x';
const colorCard = () => `<h2>Cores</h2><div class="card" data-key="cores"><div class="stage"><div class="demo" style="--c:${net(demoOf()).color}"><span class="who plain">${logo(demoOf())}</span><div class="grow"><b>Ana mandou uma mensagem</b><p>Oi! Vi seu trabalho e adorei. Ainda tem vaga?</p></div></div></div><div class="tints">${S.networks.map((n) => `<div class="tint" data-key="cor-${n.id}"><label>${logo(n.id)}<span class="grow one">${esc(short(n))}</span><input type="color" data-chg="color" data-id="${n.id}" value="${n.color}" aria-label="Cor: ${esc(n.name)}"></label>${n.ownColor ? `<button class="undo" data-act="colorReset" data-id="${n.id}" title="Voltar à cor padrão" aria-label="Voltar à cor padrão: ${esc(n.name)}">${ICONS.desfaz}</button>` : ''}</div>`).join('')}</div></div>`;
// Conta conectada que ainda não avisa nada: oferece o que falta.
const idle = () => S.networks.filter((n) => linked(S, n.id) && !S.sources.some((s) => s.network === n.id));
const make = (n) => `<button class="btn main" data-act="pick" data-id="${n.id}">Criar aviso</button>`;
const lookCard = (look, channelId, fallback = 'Nome da rede', inherit = '') => `<div class="card" data-key="look-${channelId}"><label class="row"><span class="grow t">Nome</span><input class="inline wide" data-chg="lookName" data-ch="${channelId}" maxlength="80" placeholder="${esc(fallback)}" value="${esc(look.name)}" autocomplete="off" spellcheck="false"></label><div class="row"><div class="grow t">Foto</div>${look.photo || inherit ? `<img class="face ${look.photo ? '' : 'inherit'}" src="${look.photo || inherit}" alt="Foto atual">` : ''}${look.photo ? `<button type="button" class="btn" data-act="photoClear" data-ch="${channelId}">Remover</button>` : ''}<button type="button" class="btn" data-act="photo" data-ch="${channelId}">Escolher…</button></div><div class="row dcrow">${dcPreview(look.name || (channelId && S.look.name) || 'YouTube', look.photo || inherit)}</div></div>`;
// Prévia de como o aviso aparece no Discord (cores do próprio Discord, tema escuro).
const DC_AVATAR = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#5865f2"/><path fill="#fff" d="M27.6 13.6a17 17 0 0 0-4.2-1.3l-.5 1a16 16 0 0 0-4.8 0l-.5-1a17 17 0 0 0-4.2 1.3c-2.7 4-3.4 7.8-3 11.6a17 17 0 0 0 5.1 2.6l1.1-1.8a11 11 0 0 1-1.7-.8l.4-.3a12 12 0 0 0 10.4 0l.4.3-1.7.8 1.1 1.8a17 17 0 0 0 5.1-2.6c.5-4.4-.8-8.2-3-11.6ZM16.7 22.9c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Zm6.6 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Z"/></svg>');
const hhmm = () => new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dcPreview = (name, photo, avatar = '') => `<div class="dc" aria-label="Prévia no Discord">${avatar || `<img class="dc-av" src="${photo || DC_AVATAR}" alt="">`}<div class="dc-body"><div class="dc-head"><b class="dc-name">${esc(name)}</b><span class="dc-app">APP</span><span class="dc-time">Hoje às ${hhmm()}</span></div><div class="dc-embed" style="border-color:${net('youtube').color}"><div class="dc-title">Novo vídeo no canal</div><div class="dc-text">Assista agora.</div><div class="dc-foot">YouTube · Novo vídeo</div></div><span class="dc-btn">Ver mais <svg viewBox="0 0 12 12"><path d="M4 2h6v6M10 2 3 9" fill="none" stroke="currentColor" stroke-width="1.4"/></svg></span></div></div>`;
const empty = (icon, title, btn = '') => `<div class="empty"><div class="sym">${icon}</div><b>${title}</b>${btn}</div>`;
const view = {
  avisos() {
    if (!S.sources.length && !idle().length) return empty(ICONS.avisos, 'Nenhum aviso ainda', '<button class="btn main" data-act="add">Novo aviso</button>');
    const paused = S.paused ? '<div class="card" data-key="pausa"><div class="row"><div class="grow t">Pausado</div><button class="btn" data-act="resume">Retomar</button></div></div>' : '';
    return paused + S.sources.map((s) => {
      const n = net(s.network), on = n.events.filter((e) => s.events[e.key]?.on), name = titleOf(n, s.target);
      const chans = S.channels.filter((c) => on.some((e) => s.events[e.key].channelId === c.id));
      const where = `${s.pc ? `<span>${ICONS.tela}Tela</span>` : ''}${chans.map((c) => (c.error ? `<button class="dead" data-act="channel" data-id="${c.id}" title="${esc(c.error)}">${ICONS.erro}${esc(c.name)}</button>` : `<span># ${esc(c.name.replace(/^#\s*/, ''))}</span>`)).join('')}`;
      const st = s.enabled ? s.status : null;
      const foot = st?.ok === false
        ? `<div class="row in foot" data-key="erro">${errLine(st.error)}${st.kind === 'auth' ? `<button class="btn" data-act="account" data-id="${n.id}">Reconectar…</button>` : st.kind === 'where' ? `<button class="btn" data-act="edit" data-id="${s.id}">Escolher…</button>` : ''}</div>`
        : st?.note ? `<div class="row in foot" data-key="recado"><div class="grow s">${esc(st.note.text)}</div><button class="btn" data-act="chatOpen" data-id="${n.id}">Abrir…</button></div>` : '';
      return `<section class="card ${s.enabled ? '' : 'off'}" data-key="${s.id}"><div class="row top"><span class="fade">${who(s.network, s.target)}</span><div class="grow fade"><div class="t one">${esc(name)}</div><div class="s one">${esc(on.map((e) => e.label).join(', '))}</div>${where ? `<div class="where">${where}</div>` : ''}</div><button class="btn" data-act="edit" data-id="${s.id}" aria-label="Editar ${esc(name)}">Editar…</button>${sw(s.enabled, 'toggle', `data-id="${s.id}"`, `Avisos de ${name}`, false, true)}</div>${foot}</section>`;
    }).join('') + idle().map((n) => `<section class="card" data-key="livre-${n.id}"><div class="row top"><span class="who plain">${logo(n.id)}</span><div class="grow"><div class="t one">${esc(n.name)}</div><div class="s">Conectado, sem aviso</div></div>${make(n)}</div></section>`).join('');
  },
  naTela: () => screenCards() + colorCard(),
  atividade() {
    if (!S.activity.length) return empty(ICONS.atividade, 'Nada enviado ainda');
    const word = { entregue: `${ICONS.certo}Entregue`, fila: `${ICONS.espera}Na fila`, falhou: `${ICONS.erro}Não chegou` };
    return `<div class="card">${S.activity.map((a) => {
      const inner = `${logo(a.network || 'discord')}<div class="grow"><div class="t one">${esc(a.title)}</div><div class="s one">${a.test ? 'Teste' : esc(a.label)} ${a.channelId ? `para ${esc(a.channelName)}` : 'na tela'}, ${ago(a.at)}</div>${a.error && a.status !== 'entregue' ? `<div class="s">${esc(a.error)}</div>` : ''}</div><span class="state ${a.status}">${word[a.status]}</span>`;
      return a.url ? `<button class="row" data-key="${a.id}" data-act="open" data-url="${esc(a.url)}">${inner}</button>` : `<div class="row" data-key="${a.id}">${inner}</div>`;
    }).join('')}</div>`;
  },
  contas() {
    const needs = S.networks.filter((n) => n.requiresAccount || n.optionalAccount);
    const l = S.settings.loginAlert;
    return `<div class="card">${needs.map((n) => {
      const a = S.accounts[n.id], bad = lost(S, n.id);
      if (a && !bad && idle().includes(n)) return `<div class="row" data-key="${n.id}"><button class="inner" data-act="account" data-id="${n.id}">${logo(n.id)}<span class="grow t">${esc(n.name)}</span><span class="state">${ICONS.certo}Conectado</span></button>${make(n)}</div>`;
      return `<button class="row" data-act="account" data-id="${n.id}" data-key="${n.id}">${logo(n.id)}<div class="grow"><div class="t">${esc(n.name)}</div>${a && a.label !== 'Minha conta' ? `<div class="s">${esc(a.label)}</div>` : ''}</div><span class="state ${bad ? 'falhou' : ''}">${bad ? `${ICONS.erro}Reconectar` : a ? `${ICONS.certo}Conectado` : 'Conectar'}</span><span class="s">${ICONS.seta}</span></button>`;
    }).join('')}</div>
    <h2>Canais do Discord</h2><div class="card" data-key="canais">${S.channels.map((c) => `<button class="row" data-act="channel" data-id="${c.id}" data-key="${c.id}">${logo('discord')}<div class="grow"><div class="t one">${esc(c.name)}</div>${c.error ? errLine(c.error) : ''}</div><span class="s">${ICONS.seta}</span></button>`).join('')}<button class="row" data-act="channel" data-key="novo"><span class="plus">${ICONS.mais}</span><div class="grow t">Adicionar canal</div></button></div>
    ${S.sources.some((s) => net(s.network).requiresAccount || net(s.network).optionalAccount) ? `<div class="card" data-key="login"><div class="row"><div class="grow t">Avisar quando uma conta desconectar</div>${sw(l.on, 'loginOn', '', 'Avisar quando uma conta desconectar')}</div>${l.on && S.channels.length ? `<div class="row" data-key="canal"><div class="grow">Canal</div><select data-chg="loginChannel" aria-label="Canal do aviso de conta">${opts([['', 'O mesmo dos avisos'], ...S.channels.map((c) => [c.id, c.name]), ['+', 'Novo canal…']], l.channelId)}</select></div>
    <div class="row" data-key="marcar"><div class="grow">Marcar</div>${markBtn(l.mention, 'data-login="1"', 'conta desconectada')}</div><div class="row" data-key="teste"><div class="grow">Teste</div><button class="btn" data-act="loginTest">Enviar teste</button></div>` : ''}</div>` : ''}`;
  },
  ajustes() {
    const s = S.settings, mins = s.intervals.map((m) => [m, `${m} min`]), look = S.look;
    return `<div class="card"><div class="row"><div class="grow t">Pausar avisos</div>${sw(S.paused, 'pause', '', 'Pausar avisos')}</div>
    <div class="row"><div class="grow t">Iniciar com o Windows</div>${sw(s.autoStart, 'autostart', '', 'Iniciar com o Windows', !s.canAutoStart)}</div></div>
    ${S.channels.length ? `<h2>No Discord</h2>${lookCard(look, '')}` : ''}
    <h2>Conferir a cada</h2><div class="card"><div class="row"><div class="grow t">Redes e sites</div><select data-chg="interval" aria-label="Frequência das redes">${opts(mins, s.intervalMinutes)}</select></div>
    <div class="row"><div class="grow t">VGen</div><select data-chg="vgenInterval" aria-label="Frequência do VGen">${opts(mins, s.vgenMinutes)}</select></div></div>
    <h2>Sobre</h2><div class="card"><div class="row"><div class="grow t">Atualizar sozinho</div>${sw(s.autoUpdate, 'autoupdate', '', 'Atualizar sozinho')}</div><div class="row"><div class="grow t">Versão ${esc(S.version)}</div>${S.update ? '' : '<button class="btn" data-act="updateCheck">Procurar atualização</button>'}</div>${S.update ? `<div class="row" data-key="nova"><div class="grow t">Versão ${esc(S.update.version)} disponível</div><button class="btn main" data-act="updateInstall" ${S.update.busy ? 'disabled' : ''}>${S.update.busy ? 'Atualizando…' : 'Atualizar'}</button></div>` : ''}<div class="row"><div class="grow t">Pasta de dados</div><button class="btn" data-act="data">Abrir…</button></div></div>`;
  },
};
function render() {
  if (!S) return;
  const bad = badSources().length, badC = badChannels().length;
  paint($('#nav'), Object.entries(PAGES).map(([k, t], i) => {
    const c = k === 'avisos' ? bad : k === 'contas' ? badC : k === 'ajustes' && S.update && !S.update.skipped ? 1 : 0;
    return `<button data-act="go" data-page="${k}" ${k === page ? 'aria-current="page"' : ''} title="${t} (Ctrl+${i + 1})" aria-label="${t}${c ? (k === 'ajustes' ? ', versão nova' : `, ${plural(c, 'problema', 'problemas')}`) : ''}">${ICONS[k]}<span>${t}</span>${c ? `<span class="count">${c}</span>` : ''}</button>`;
  }).join(''));
  const status = !S.sources.length ? '' : S.paused ? 'Pausado' : bad ? plural(bad, 'aviso precisa de atenção', 'avisos precisam de atenção') : S.checking ? 'Conferindo…' : S.lastCheck ? `Conferido ${ago(S.lastCheck)}` : 'Iniciando…';
  const add = page === 'avisos' && (S.sources.length || idle().length) ? ['add', 'Novo aviso'] : null;
  paint($('#bar'), `<div class="grow"><h1>${PAGES[page]}</h1>${page === 'avisos' && status ? `<p>${status}</p>` : ''}</div>${add ? `<button class="btn new" data-act="${add[0]}" title="Ctrl+N">${ICONS.mais}${add[1]}</button>` : page === 'naTela' ? '<button class="btn bar" data-act="screenTest">Testar</button>' : ''}`);
  paint($('#page'), view[page]());
}
setInterval(render, 30000);
// Link já salvo: um clique seleciona tudo, e colar troca.
document.addEventListener('focusin', (e) => { if (e.target.name === 'url' && e.target.value.includes('•')) setTimeout(() => e.target.select()); });

// ---------------------------------------------------------------- folhas
const head = (title, canBack) => `<div class="sh">${canBack ? `<button type="button" class="tool" data-act="back" aria-label="Voltar" title="Voltar">${ICONS.voltar}</button>` : ''}<h3 id="sheet-title">${esc(title)}</h3></div>`;
// Rodapé: ação que remove à esquerda; Cancelar e a ação principal à direita. Com o botão Voltar no topo, não há Cancelar.
const foot = (main, { left = '', err = '', cancel = true } = {}) => `<div class="sf">${left}${errLine(err)}${cancel ? '<button type="button" class="btn" data-act="close">Cancelar</button>' : ''}${main}</div>`;
const mainBtn = (text, busy, attr = '') => `<button class="btn main" ${attr} ${sheet.busy ? 'disabled' : ''}>${sheet.busy ? busy || text : text}</button>`;
const stepKey = () => `${sheet.kind}-${sheet.net || ''}-${sheet.id || ''}`;
const hasAccount = (id) => !id || !!S.accounts[id];
const visibleEvents = () => net(sheet.net).events.filter((e) => !e.own || sheet.target.own);

const sheets = {
  add() {
    const list = S.networks.filter((n) => !(n.ownOnly && S.sources.some((s) => s.network === n.id)));
    return head('Novo aviso') + `<form class="step" data-key="${stepKey()}" data-form="link"><div class="sb"><input name="q" aria-label="Link" placeholder="Cole um link ou escolha abaixo" autocomplete="off" spellcheck="false" value="${esc(sheet.q)}"><div class="grid">${list.map((n) => `<button type="button" data-act="pick" data-id="${n.id}" data-key="${n.id}">${logo(n.id, 'big')}<span><b>${esc(n.name)}</b></span></button>`).join('')}</div></div>${foot(mainBtn('Continuar', 'Buscando…'), { err: sheet.err })}</form>`;
  },
  find() {
    const n = net(sheet.net), rss = n.id === 'rss';
    return head(n.name, true) + `<form class="step" data-key="${stepKey()}" data-form="find"><div class="sb"><input name="q" aria-label="${rss ? 'Endereço do site' : 'Perfil'}" placeholder="${esc(n.placeholder)}" autocomplete="off" spellcheck="false" value="${esc(sheet.q)}"></div>${foot(mainBtn('Continuar', 'Buscando…'), { err: sheet.err, cancel: false })}</form>`;
  },
  // Duas perguntas, nesta ordem: onde avisar e o que avisar.
  events() {
    const n = net(sheet.net), t = sheet.target, name = titleOf(n, t);
    const line = (key, label, end) => `<div class="line" data-key="${key}"><span class="grow">${label}</span>${end}</div>`;
    const pick = (chg, cur, attr, label) => `<select data-chg="${chg}" ${attr} aria-label="Canal${label}">${chOpts(cur)}</select>`;
    const many = onTypes().length > 1, split = sheet.split && many;
    const dc = sheet.dc ? `<div class="sub">${split ? '' : line('canal', 'Canal', pick('dcChannel', sheet.ch, '', '')) + line('marcar', 'Marcar', markBtn(sheet.mention, '', name))}${many ? line('separar', 'Um canal para cada tipo', sw(split, 'split', '', 'Um canal para cada tipo')) : ''}</div>` : '';
    const where = `<div class="ev" data-key="pc"><div class="row"><span class="ico">${ICONS.tela}</span><div class="grow t">Na tela do PC</div>${sw(sheet.pc, 'wherePc', '', 'Na tela do PC')}</div>${sheet.pc ? `<div class="sub"><div class="line"><span class="grow">Monitor, posição e tamanho</span><button class="btn" data-act="screenPage">Ajustar…</button></div></div>` : ''}</div><div class="ev" data-key="dc"><div class="row">${logo('discord', 'mini')}<div class="grow t">No Discord</div>${sw(sheet.dc, 'whereDc', '', 'No Discord')}</div>${dc}</div>`;
    const rows = visibleEvents().map((e) => {
      const v = sheet.events[e.key], locked = !hasAccount(e.needs), on = v.on && !locked;
      const more = on && sheet.dc && split ? `<div class="sub">${line('canal', 'Canal', pick('evChannel', v.channelId || sheet.ch, `data-ev="${e.key}"`, ` de ${esc(e.label)}`))}${line('marcar', 'Marcar', markBtn(v.mention, `data-ev="${e.key}"`, e.label))}</div>` : '';
      return `<div class="ev" data-key="${e.key}"><div class="row"><div class="grow t">${esc(e.label)}</div>${locked ? `<button class="btn" data-act="account" data-id="${e.needs}">Entrar ${esc(no(net(e.needs)))}…</button>` : sw(on, 'ev', `data-ev="${e.key}"`, e.label)}</div>${more}</div>`;
    }).join('');
    return `<div class="sh">${sheet.id ? '' : `<button type="button" class="tool" data-act="back" aria-label="Voltar" title="Voltar">${ICONS.voltar}</button>`}${who(n.id, t)}<h3 id="sheet-title" class="one">${esc(name)}</h3></div><div class="sb step" data-key="${stepKey()}"><div class="h4"><h4>Onde avisar</h4><button class="btn" data-act="draftTest" ${sheet.busy ? 'disabled' : ''}>Testar</button></div><div class="card" data-key="onde">${where}</div><h4>O que avisar</h4><div class="card" data-key="oque">${rows}</div></div>${foot(mainBtn(sheet.id ? 'Salvar' : 'Adicionar', '', 'data-act="saveSource"'), { err: sheet.err, cancel: !!sheet.id, left: sheet.id ? '<button class="btn red" data-act="removeSource">Remover…</button>' : '' })}`;
  },
  screen: () => head('Na tela do PC', true) + `<div class="sb step" data-key="screen">${screenCards()}</div>` + foot('<button class="btn main" data-act="back">Pronto</button>', { cancel: false, left: '<button class="btn" data-act="screenTest">Testar</button>' }),
  marks() {
    const on = new Set(marksOf(sheet.value));
    const row = (k, sub, x) => `<div class="row" data-key="${k}"><div class="grow"><div class="t one">${esc(markName(k))}</div>${sub ? `<div class="s">${sub}</div>` : ''}</div>${x ? `<button type="button" class="link" data-act="markDrop" data-key2="${k}">Remover</button>` : ''}${sw(on.has(k), 'markFlip', `data-key2="${k}"`, markName(k))}</div>`;
    const pend = sheet.pend.map((p, i) => `<div class="row pend" data-key="p${p.n}"><input data-pend="name" data-i="${i}" aria-label="Nome" placeholder="Nome" autocomplete="off" value="${esc(p.name)}"><input data-pend="id" data-i="${i}" aria-label="ID" placeholder="ID" inputmode="numeric" autocomplete="off" value="${esc(p.id)}"><select data-chg="pendKind" data-i="${i}" aria-label="Pessoa ou cargo">${opts([['user', 'Pessoa'], ['role', 'Cargo']], p.kind)}</select></div>`).join('');
    return head(sheet.label ? `Marcar em ${sheet.label}` : 'Quem marcar', !!sheet.prev) + `<form class="step" data-key="${stepKey()}" data-form="marks"><div class="sb"><div class="addmark"><input name="q" aria-label="Nome ou ID" placeholder="Nome ou ID, separados por vírgula" autocomplete="off" spellcheck="false" value="${esc(sheet.q)}"><button type="button" class="btn" data-act="markAdd">Adicionar</button></div>${pend ? `<div class="card" data-key="pend">${pend}</div><button type="button" class="link" data-act="open" data-url="${ID_HELP}">Onde achar o ID?</button>` : ''}<div class="card" data-key="lista">${S.marks.map((m) => row(m.key, m.key.startsWith('u:') ? '' : 'Cargo', true)).join('')}${row('everyone')}${row('here')}</div></div>${foot(mainBtn('Pronto', 'Salvando…'), { err: sheet.err, cancel: !sheet.prev })}</form>`;
  },
  channel() {
    const c = S.channels.find((x) => x.id === sheet.id);
    return head(c ? 'Editar canal' : 'Novo canal do Discord', !!sheet.prev) + `<form class="step" data-key="${stepKey()}" data-form="channel"><div class="sb"><label class="f" style="margin-top:0"><span>Link do webhook${c ? '' : ` <button type="button" class="link" data-act="open" data-url="${WEBHOOK_HELP}">Onde achar?</button>`}</span><input name="url" placeholder="https://discord.com/api/webhooks/…" autocomplete="off" spellcheck="false" value="${esc(c ? c.hook : '')}"></label><label class="f"><span>Nome do canal</span><input name="name" placeholder="Ex.: lives" maxlength="60" autocomplete="off" value="${esc(c ? c.name : '')}"></label>${c ? `<h4>No Discord</h4>${lookCard(c.discord, c.id, S.look.name || 'Nome da rede', S.look.photo)}` : ''}</div>${foot(mainBtn('Salvar', 'Conferindo…'), { err: sheet.err, cancel: !sheet.prev, left: c ? `<button type="button" class="btn red" data-act="removeChannel">Remover…</button><button type="button" class="btn" data-act="testChannel" data-id="${c.id}">Testar</button>` : '' })}</form>`;
  },
  crop() {
    const name = (sheet.ch ? S.channels.find((c) => c.id === sheet.ch)?.discord.name : '') || S.look.name || 'YouTube';
    return head('Foto', !!sheet.prev) + `<div class="sb step" data-key="crop"><div class="crop"><div class="crop-view" data-crop="view"><img class="crop-img" src="${sheet.src}" alt="" draggable="false"></div></div><input class="zoom" type="range" min="1" max="4" step="0.01" value="${sheet.z}" data-crop="zoom" aria-label="Zoom"><div class="card"><div class="row dcrow">${dcPreview(name, '', `<div class="dc-av crop-mini"><img class="crop-img" src="${sheet.src}" alt="" draggable="false"></div>`)}</div></div></div>` + foot(mainBtn('Usar', 'Enviando…', 'type="button" data-act="cropUse"'), { cancel: !sheet.prev });
  },
  account() {
    const n = net(sheet.net), a = linked(S, n.id) && S.accounts[n.id], bad = lost(S, n.id);
    const key = `${stepKey()}${a ? 'ok' : 'form'}`;
    const end = (b) => foot(b, { err: sheet.err || (bad && !sheet.busy ? 'Esta conta desconectou.' : ''), cancel: !a && !sheet.prev, left: a ? '<button type="button" class="btn red" data-act="disconnect">Desconectar…</button>' : '' });
    const top = (t) => head(t, !!sheet.prev);
    if (a) return top(n.name) + `<div class="sb step" data-key="${key}"><div class="card"><div class="row">${logo(n.id)}<div class="grow"><div class="t">${esc(a.label)}</div><div class="s">Conectado</div></div></div></div></div>` + end(`<button class="btn main" data-act="${sheet.prev ? 'back' : 'close'}">${sheet.prev ? 'Continuar' : 'Pronto'}</button>`);
    if (n.login) return top(`Entrar ${no(n)}`) + `<div class="sb step" data-key="${key}"><div class="hero">${logo(n.id, 'big')}</div></div>` + end(`<button class="btn main" data-act="siteOpen">Abrir ${n.id === "twitch" ? "a" : "o"} ${short(n)}…</button>`);
    return top('Conectar ' + n.name) + `<form class="step" data-key="${key}" data-form="account"><div class="sb"><button type="button" class="link" data-act="open" data-url="${KICK_KEYS}">Pegar a chave no Kick…</button>${n.fields.map((f, i) => `<label class="f"${i ? '' : ' style="margin-top:10px"'}><span>${esc(f.label)}</span><input name="${f.key}" type="${f.secret ? 'password' : 'text'}" autocomplete="off" spellcheck="false"></label>`).join('')}</div>${end(mainBtn('Conectar', 'Conferindo…'))}</form>`;
  },
};
// A folha muda de tamanho com mola, em vez de pular, quando o conteúdo troca.
function grow(el, h0) {
  const h1 = el.getBoundingClientRect().height;
  if (!h0 || Math.abs(h1 - h0) < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.getAnimations().forEach((a) => a.id === 'grow' && a.cancel());
  const a = el.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: 420, easing: getComputedStyle(document.documentElement).getPropertyValue('--spring') });
  a.id = 'grow';
}
// ---------------------------------------------------------------- recorte da foto
// A imagem cobre o círculo; arrastar move, o controle e a rodinha dão zoom. A mesma posição vale para a prévia pequena.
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
// Solta a folha na hora: o evento "close" chega atrasado e uma folha já fechada não pode ser redesenhada.
function leave() {
  sheet = null;
  document.body.appendChild($('#toast'));
}
function close() { leave(); $('#sheet').close(); }
$('#sheet').addEventListener('close', () => { if (!$('#sheet').open) leave(); }); // tecla Esc

function ask(title, text, yes) {
  return new Promise((res) => {
    $('#alert-body').innerHTML = `<img src="../../build/icon.png" alt="" width="52" height="52"><b id="alert-title">${esc(title)}</b><p>${esc(text)}</p><div class="acts"><button class="btn" value="n" autofocus>Cancelar</button><button class="btn red" value="y">${esc(yes)}</button></div>`;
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
// Aviso novo já vem pronto para valer: na tela se não há Discord (ou se a pessoa já usa), e no canal usado por último.
const blank = (n) => {
  const used = S.sources.flatMap((s) => Object.values(s.events)).find((e) => e.on && e.channelId)?.channelId, ch = channelName(used) ? used : S.channels[0]?.id || '';
  return { pc: anyStyle() || !ch, dc: !!ch, split: false, ch, mention: '', events: Object.fromEntries(n.events.map((e) => [e.key, { on: e.def && hasAccount(e.needs), channelId: '', mention: '' }])) };
};
// O que vai ser salvo: sem separar por tipo, todos usam o mesmo canal e a mesma marcação.
const outEvents = () => Object.fromEntries(Object.entries(sheet.events).map(([k, v]) => [k, { on: v.on, channelId: !sheet.dc ? '' : (sheet.split && v.channelId) || sheet.ch, mention: sheet.split ? v.mention : sheet.mention }]));
const onTypes = () => visibleEvents().filter((e) => sheet.events[e.key].on && hasAccount(e.needs));
const missing = () => (!onTypes().length ? 'Ligue pelo menos um tipo de aviso.' : !sheet.pc && !(sheet.dc && sheet.ch) ? 'Escolha onde avisar.' : '');
async function findTarget(network, input) {
  const from = sheet;
  const r = await call('resolve', { network, input });
  if (sheet !== from) return; // a pessoa fechou ou voltou enquanto buscava
  if (r.existing) { editSource(r.existing); return toast('Este perfil já está na lista.'); }
  open({ kind: 'events', net: network, target: r.target, ...blank(net(network)), q: input });
}
// Link colado: descobre a rede sozinho.
const LINKS = [['youtube', /youtube\.com|youtu\.be/i], ['twitch', /twitch\.tv/i], ['kick', /kick\.com/i], ['x', /(^|\/\/|\.)(x|twitter)\.com/i], ['instagram', /instagram\.com/i], ['pinterest', /pinterest\.[a-z]/i], ['telegram', /(web\.telegram\.org|\bt\.me)/i], ['bluesky', /bsky\.app/i], ['vgen', /vgen\.co/i]];
function guess(q) {
  const hit = LINKS.find(([, re]) => re.test(q));
  if (hit) return hit[0];
  if (/^https?:\/\/|\.\w{2,}(\/|$)/i.test(q) || /^@[^@\s]+@[^@\s]+$/.test(q)) return 'rss';
  throw new Error('Não reconheci esse link. Escolha a rede abaixo.');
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
  open({ kind: 'events', id, net: s.network, target: s.target, pc: s.pc, dc, split, ch: first.channelId || S.channels[0]?.id || '', mention: first.mention || '', events: structuredClone({ ...base, ...s.events }) });
}
// "lony, bia, 123…": o que já é conhecido liga na hora; o resto vira uma linha pedindo só o que falta.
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
const result = (r, ch) => toast(r.status === 'entregue' ? (ch ? `Teste entregue em ${ch}` : 'Teste enviado') : r.error || 'O teste ficou na fila.');
const flip = (el) => { const on = el.getAttribute('aria-checked') !== 'true'; el.setAttribute('aria-checked', on); return on; };
const channelName = (id) => S.channels.find((c) => c.id === id)?.name || '';
const repaint = () => { $('#page')._html = null; render(); };

// ---------------------------------------------------------------- ações
const acts = {
  go(d) { if (page === d.page) return; page = d.page; $('#page').replaceChildren(); repaint(); $('#main').scrollTop = 0; $('#page').animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 360, easing: getComputedStyle(document.documentElement).getPropertyValue('--spring') }); },
  add: () => open({ kind: 'add' }),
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
  screenTest: () => call('screenTest'),
  colorReset: (d) => call('settings', { color: { id: d.id, value: '' } }),
  autoupdate: (_d, el) => call('settings', { autoUpdate: flip(el) }),
  autostart: (_d, el) => call('settings', { autoStart: flip(el) }),
  ev(d) { const v = sheet.events[d.ev]; v.on = !v.on; sheet.err = ''; drawSheet(); },
  wherePc() { sheet.pc = !sheet.pc; sheet.err = ''; drawSheet(); },
  // Discord sem canal nenhum: ligar já leva a colar o link, e volta ligado.
  whereDc() {
    const p = sheet; p.err = '';
    if (!p.dc && !p.ch) return open({ kind: 'channel', prev: p, done: (id) => { p.ch = id; p.dc = true; } });
    p.dc = !p.dc; drawSheet();
  },
  split() { const p = sheet; p.split = !p.split; if (p.split) for (const v of Object.values(p.events)) { v.channelId = p.ch; v.mention = p.mention; } drawSheet(); },
  draftTest() {
    const err = missing();
    if (err) { sheet.err = err; return drawSheet(); }
    return work(async () => { const r = await call('draftTest', { id: sheet.id, network: sheet.net, events: outEvents(), pc: sheet.pc }); if (r.status !== 'entregue') toast(r.error || 'O teste ficou na fila.'); else if (r.discord) toast('Teste enviado'); });
  },
  async saveSource() {
    sheet.err = missing();
    if (sheet.err) return drawSheet();
    const { id, pc } = sheet, network = sheet.net, events = outEvents();
    await work(async () => {
      await call('sourceSave', { id, network, events, pc });
      close();
      if (page !== 'avisos') acts.go({ page: 'avisos' });
      toast(id ? 'Alterações salvas' : 'Aviso adicionado');
    });
  },
  async removeSource() {
    const { id, target } = sheet;
    if (await ask(`Remover ${target.name}?`, 'Os avisos deste perfil param de chegar.', 'Remover')) { await call('sourceRemove', { id }); close(); }
  },
  marks(d) {
    const base = { kind: 'marks', q: '', pend: [], err: '' };
    if (d.login) return open({ ...base, label: 'conta desconectada', value: S.settings.loginAlert.mention, save: (mention) => call('loginAlertSave', { mention }) });
    const p = sheet, at = d.ev ? p.events[d.ev] : p;
    open({ ...base, label: d.ev ? net(p.net).events.find((e) => e.key === d.ev).label : '', value: at.mention, prev: p, save: (m) => { at.mention = m; } });
  },
  markFlip(d) { const v = new Set(marksOf(sheet.value)); if (!v.delete(d.key2)) v.add(d.key2); sheet.value = [...v].join(','); drawSheet(); },
  async markDrop(d) {
    if (!(await ask(`Remover ${markName(d.key2)}?`, 'Sai de todos os avisos que marcam.', 'Remover'))) return;
    await call('markRemove', { key: d.key2 });
    const out = (v) => marksOf(v).filter((k) => k !== d.key2).join(',');
    if (sheet?.kind === 'marks') { sheet.value = out(sheet.value); if (sheet.prev?.events) for (const e of [sheet.prev, ...Object.values(sheet.prev.events)]) e.mention = out(e.mention); drawSheet(); }
  },
  markAdd() { readMarks(); drawSheet(); ($('#sheet [data-pend=id][value=""]') || $('#sheet [name=q]')).focus(); },
  channel: (d) => open({ kind: 'channel', id: d.id }),
  async removeChannel() {
    const { id } = sheet, n = S.sources.filter((s) => Object.values(s.events).some((e) => e.on && e.channelId === id)).length;
    if (await ask(`Remover ${channelName(id)}?`, n ? `${plural(n, 'perfil para', 'perfis param')} de avisar neste canal. Nada muda no Discord.` : 'Nada muda no Discord.', 'Remover')) { await call('channelRemove', { id }); close(); }
  },
  async testChannel(d, el) { el.disabled = true; try { result(await call('channelTest', { id: d.id }), channelName(d.id)); } finally { el.disabled = false; } },
  account: (d) => open({ kind: 'account', net: d.id, prev: sheet || undefined }),
  async disconnect() {
    const n = net(sheet.net);
    if (await ask(`Desconectar ${n.name}?`, 'Os avisos que dependem desta conta param até você reconectar.', 'Desconectar')) { await call('accountDisconnect', { network: n.id }); close(); }
  },
  siteOpen: () => call('siteOpen', { network: sheet.net }),
  chatOpen: (d) => call('siteOpen', { network: d.id, chat: true }),
  open: (d) => call('openUrl', { url: d.url }),
  data: () => call('openData'),
  async updateCheck(_d, el) { el.disabled = true; try { if (!(await call('updateCheck')).found) toast('Você já tem a versão mais nova'); } finally { el.disabled = false; } },
  updateInstall: () => call('updateInstall'),
  loginOn: (_d, el) => call('loginAlertSave', { on: flip(el) }),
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
      if (r.errors.length) toast(r.errors[0]); else toast('Foto trocada no Discord');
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

const changes = {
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
  loginChannel(_d, v) {
    const save = (channelId) => call('loginAlertSave', { channelId });
    if (v === '+') { repaint(); return open({ kind: 'channel', done: save }); }
    return save(v);
  },
  pendKind(d, v) { sheet.pend[d.i].kind = v; },
  scale: (_d, v) => call('settings', { screen: { scale: +v } }),
  stay: (_d, v) => call('settings', { screen: { stay: +v } }),
  color: (d, v) => call('settings', { color: { id: d.id, value: v } }),
  lookName: (d, v) => call('discordName', { channelId: d.ch, name: v }),
  interval: (_d, v) => call('settings', { intervalMinutes: +v }),
  vgenInterval: (_d, v) => call('settings', { vgenMinutes: +v }),
};
document.addEventListener('change', async (e) => {
  const d = e.target.dataset;
  if (!d.chg) return;
  try { await changes[d.chg](d, e.target.value); } catch (err) { toast(err.message); repaint(); }
});
document.addEventListener('input', (e) => {
  const d = e.target.dataset;
  if (d.chg === 'scale') { const v = +e.target.value, m = $(sheet ? '#sheet .mini' : '#page .mini'); if (m) m.style.setProperty('--w', m.dataset.full * v / 100 + '%'); e.target.previousElementSibling.textContent = v + '%'; return; }
  if (d.chg === 'color') { demoNet = d.id; const b = $('.demo'); if (b) { b.style.setProperty('--c', e.target.value); $('.demo .who').innerHTML = logo(d.id); } return; }
  if (d.crop === 'zoom') { sheet.z = +e.target.value; cropDraw(); return; }
  if (d.chg === 'lookName') { const n = e.target.closest('.card')?.querySelector('.dc-name'); if (n) n.textContent = e.target.value.trim() || e.target.placeholder.replace('Nome da rede', 'YouTube'); }
  if (d.pend) sheet.pend[d.i][d.pend] = e.target.value;
});
document.addEventListener('keydown', (e) => {
  if (!e.ctrlKey || e.altKey || e.shiftKey || !S || sheet || $('#alert').open) return;
  const to = e.key === ',' ? 'ajustes' : Object.keys(PAGES)[e.key - 1];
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
      if (!q) throw new Error('Cole um link ou escolha a rede abaixo.');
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
      if (mine.prev) back(); else { close(); toast('Canal salvo'); }
    },
    account: () => call('accountConnect', { network: mine.net, values: v }),
    async marks() {
      readMarks();
      mine.pend = mine.pend.filter((p) => p.name.trim() || p.id.trim());
      const bad = mine.pend.find((p) => !ID_OK.test(p.id.trim()));
      if (bad) throw new Error(bad.id.trim() ? 'O ID tem de 15 a 22 números.' : `Falta o ID de ${bad.name.trim()}.`);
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

window.app.onState((s) => {
  const had = S;
  S = s;
  render();
  if (!sheet || !had) return;
  // Conectou: se veio de "adicionar aviso", segue direto para o próximo passo.
  if (sheet.kind === 'account' && !linked(had, sheet.net) && linked(S, sheet.net)) {
    toast(`Entrou ${no(net(sheet.net))}`);
    if (sheet.then) return pick(sheet.then);
    if (sheet.prev) return back();
    if (net(sheet.net).requiresAccount && !S.sources.some((s) => s.network === sheet.net)) return pick(sheet.net); // conectou em Contas: falta só o aviso
  }
  if (sheet.kind === 'account' || sheet.kind === 'events' || sheet.kind === 'screen') drawSheet();
});
call('snapshot').then((s) => { S = s; render(); });
