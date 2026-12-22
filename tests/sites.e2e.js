// Tests the generic reader and the page watchdog, with fake pages and with a real page that changes by itself.
// Usage: electron tests/sites.e2e.js
const { app, session, BrowserWindow, webContents } = require('electron');
process.on('uncaughtException', (e) => { console.log('ERRO', e.stack || String(e)); process.exit(1); }); // test error: console only, never a window on screen
const fs = require('fs'), os = require('os'), path = require('path');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'avisante-sites-')));
app.commandLine.appendSwitch('mute-audio');
app.on('window-all-closed', () => {}); // the test window closes; the app goes on
const nets = require('../src/sources');
const { createSite } = require('../src/site-window');
const { scanPage, unread, classify, pickNew, ageOf } = require('../src/sources/scan');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(() => { console.log('FALHOU: demorou demais'); app.exit(1); }, 235000);
const ok = (c, m) => { if (!c) throw new Error(m); console.log('ok', m); };

// Three sites with very different looks, none with a selector the app knows.
const nav = '<nav><a href="/home">Início</a><a href="/notifications">Notificações <span>4</span></a><a href="/messages" aria-label="Mensagens">Mensagens <span>2</span></a></nav>';
const xCell = (i, t) => `<div class="css-1dbjc4n r-${i % 3}"><article><img src="https://pbs.twimg.com/p/${i}.jpg"><a href="https://x.com/ana">Ana</a> ${t} <a href="https://x.com/ana/status/17${i}000000"><time datetime="2026-12-20T20:00:00Z">${i} h</time></a></article></div>`;
const X = `<title>(4) Notificações / X</title>${nav}<main><section><div>${[1, 2, 3, 4].map((i) => xCell(i, i === 1 ? 'respondeu: que legal!' : 'seguiu você')).join('')}</div></section></main>`;
const feedRow = (t) => `<div class="tw-feed-row"><p class="a">${t}</p><span class="b">há 2 min</span></div>`;
const TW = `<title>Feed de atividades</title><div id="root"><div class="scroll">${['Ana seguiu você', 'Bia se inscreveu no nível 1', 'Caio mandou 100 bits', 'Duda fez uma raid com 12 espectadores'].map(feedRow).join('')}</div></div>`;
const IG = `<title>Instagram</title><div role="navigation"><a href="/direct/inbox/"><svg aria-label="Direct"></svg><span>3</span></a><a href="#" role="link" aria-label="Notificações"><span>1</span></a></div><main><p>Feed</p></main>`;

app.whenReady().then(async () => {
  // 1) Generic reader on fake pages
  const w = new BrowserWindow({ show: false, width: 1000, height: 800 });
  const scan = async (html) => { await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<meta charset=utf-8>' + html)); return w.webContents.executeJavaScript(`(${scanPage})()`); };
  const rx = await scan(X);
  ok(rx.items.length === 4 && rx.items[0].url.endsWith('/ana/status/171000000') && /respondeu/.test(rx.items[0].key), 'X: acha a lista sem seletor do X e pega o link certo');
  ok(nets.x.toItem(rx.items[0]).event === 'mention' && nets.x.toItem(rx.items[1]).event === 'follow', 'X: separa resposta e seguidor pelo texto');
  ok(!/\d h/.test(rx.items[1].key), 'o "2 h" não entra na identidade do item');
  ok(rx.title === 4 && unread(rx).message === 2, 'acha o "(4)" do título e o número de mensagens');
  const rt = await scan(TW);
  ok(rt.items.length === 4 && rt.items.map((i) => classify(i.key, nets.twitch.RULES)).join() === 'follow,sub,bits,raid', 'Twitch: lê o feed e reconhece seguidor, inscrição, bits e raid');
  const ri = await scan(IG);
  ok(unread(ri).message === 3 && unread(ri).other === 1, 'Instagram: separa mensagens do resto');
  ok((await scan('<form><input type=password></form>')).loggedOut, 'tela de senha = saiu da conta');

  // A written-out time, clock time or date doesn't change the identity; a time said in the conversation stays in it.
  {
    const names = ['Ana seguiu você', 'Bia seguiu você', 'Caio seguiu você'], list = (f) => scan(`<div>${names.map((x) => `<div class="r">${f(x)}</div>`).join('')}</div>`);
    const keys = async (f) => (await list(f)).items.map((i) => i.key).join('|'), want = names.join('|');
    for (const t of ['há 5 minutos', '6 minutes ago', 'há uma hora', 'an hour ago', '14:05', '2:06 PM', '3 horas', 'ontem às 14:05', '20 de dez.', 'Dec 3', '21/12/2026']) ok(await keys((x) => `<p>${x}</p><span>${t}</span>`) === want && await keys((x) => `<span>${x}</span> <span>${t}</span>`) === want, `"${t}" fica fora da identidade, em linha própria ou na mesma`);
    ok(await keys((x) => `<p>${x} há 5 minutos</p>`) === want, 'hora no meio do texto também sai');
    const say = async (h) => (await list((x) => `<p>${x}: vamos às ${h}?</p><span>há 2 min</span>`)).items[0].key;
    ok(await say('20:00') !== await say('21:00') && /20:00/.test(await say('20:00')), 'hora dita na mensagem continua valendo');
    const it = (await list((x) => `<p>${x}</p><span>14:05</span>`)).items, had = new Set(it.map((i) => i.old));
    ok(pickNew(it, (k) => had.has(k)).every((i) => i.quiet), 'quem já usava: a chave antiga é trocada sem avisar de novo');
    ok(pickNew([{ key: 'a' }, { key: 'b' }, { key: 'c' }], () => false).every((i) => !i.quiet), 'três novidades reais numa lista curta continuam avisando');
    ok(ageOf('5 minutes') === 5 && ageOf('há 2 horas') === 120 && ageOf('2m') === 2 && ageOf('ontem') === 1440 && ageOf('Dec 3') === null, 'idade da conversa: curta e por extenso');
    const one = await scan('<main><div role="feed"><div><b>Ana</b><p>adorei o vídeo</p></div></div></main>');
    ok(one.items.length === 1 && /adorei/.test(one.items[0].key), 'feed com um item só também é lido');
    ok(unread(await scan('<nav><a href="/i/chat" aria-label="Direktnachrichten (2 ungelesene)">x</a></nav>')).message === 2, 'número do menu vale em outro idioma');
    const c = (t) => classify(t, nets.twitch.RULES);
    ok(['Ana é sua nova seguidora', 'Ana começou a seguir você', 'Bia: Tier 1', 'Meta de seguidores: 100', 'Hype Train nível 2', 'Ana é a primeira aqui'].map(c).join() === 'follow,follow,sub,other,other,other', 'Twitch: textos novos reconhecidos, sem confundir meta e hype train');
  }

  // X inbox: served at the real address through a local protocol.
  {
    const s2 = session.fromPartition('caixa'); let html = '';
    s2.protocol.handle('https', () => new Response('<meta charset=utf-8>' + html, { headers: { 'content-type': 'text/html' } }));
    const v = new BrowserWindow({ show: false, width: 1000, height: 800, webPreferences: { session: s2 } });
    const at = async (url, h) => { html = h; await v.loadURL(url); return v.webContents.executeJavaScript(`(${scanPage})()`); };
    const menu = '<nav><a href="/notifications" aria-label="Notifications">N</a><a href="/i/chat" aria-label="Direct Messages (2 unread)"><span>2</span></a></nav>';
    const side = '<aside><div>' + [1, 2, 3, 4].map((i) => `<div class="s"><a href="/i/t/${i}">Assunto do momento número ${i}</a></div>`).join('') + '</div></aside>';
    const row = (id, a, m) => `<div class="k"><a href="/i/chat/${id}"><div>${a}</div><div>@${a.toLowerCase()}</div><div>2m</div><div>${m}</div></a></div>`;
    let r = await at('https://x.com/i/chat', menu + side + '<main><div>' + row('11-22', 'Nina', 'oi') + '</div></main>');
    ok(r.items.length === 1 && r.items[0].title === 'Nina' && /oi$/.test(r.items[0].text) && r.items[0].url === 'https://x.com/i/chat/11-22', 'DM: acha a conversa mesmo sendo só uma, com o link dela');
    r = await at('https://x.com/i/chat/pin/recovery?from=%2Fi%2Fchat', menu + '<main><p>Enter your passcode</p><input type=password></main>');
    ok(r.locked && !r.loggedOut && unread(r).message === 2, 'chat trancado pelo código não é "saiu da conta", e o número segue visível');
    ok(!JSON.stringify(r.shape).match(/nina|\d{2}/i), 'o registro só leva a estrutura, sem nomes nem números');
    r = await at('https://x.com/notifications', '<nav><a href="/i/chat" aria-label="Chat (novas mensagens)">C</a></nav><main></main>');
    ok(unread(r).message === 1, 'bolinha sem número no chat conta como uma');
    r = await at('https://x.com/notifications', menu + side + '<main><div><div><article><a href="/nina">Nina</a> curtiu seu post<div>meu post</div></article></div></div></main>');
    ok(r.items.length === 1 && nets.x.toItem(r.items[0]).event === 'like', 'uma curtida só já é vista');
    const over = (id, a, m) => `<div class="k"><a href="/i/chat/${id}" style="position:absolute"></a><div>${a[0]}</div><div><div>${a}</div><div>3h</div></div><div>${m}</div></div>`;
    r = await at('https://x.com/i/chat', menu + '<main><div>' + over('11-22', 'Nina', 'oi') + over('11-33', 'Ana', 'tudo bem') + '</div></main>');
    ok(r.items.map((i) => `${i.title}|${i.text.split('\n').pop()}|${i.url.split('/').pop()}`).join() === 'Nina|oi|11-22,Ana|tudo bem|11-33', 'DM sem nenhuma marca conhecida e com o link vazio por cima: ainda lê nome e texto');
    v.destroy();
  }
  // X without relying on a single mark, and one part failing doesn't silence the other.
  {
    const data = {}, fails = [], row = (o) => ({ dm: true, title: 'Nina', text: 'oi', url: 'https://x.com/i/chat/1-2', key: 'k', unread: false, ...o });
    const p = (n, items, bad) => nets.x.poll({}, { sites: { x: { read: async (u) => { if (bad === (u ? 'dm' : 'sino')) throw Object.assign(new Error('x'), { kind: 'api' }); return u ? { items } : { items: [], badges: n ? [{ n, label: 'chat' }] : [] }; } } }, events: ['dm', 'like'], data, seen: () => false, fail: (k, e) => fails.push(k.join() + e.kind) });
    await p(0, [row()]);
    ok((await p(1, [row()])).map((i) => i.title).join() === 'Nova mensagem no X', 'X: a bolinha da conversa sumiu do HTML, o número do menu avisa');
    ok((await p(2, [row({ unread: true, text: 'e aí' })])).map((i) => i.title).join() === 'Nina mandou uma mensagem', 'X: com a bolinha na tela, avisa uma vez só e com o nome');
    const d = await p(0, [row({ unread: true, text: 'chegou?' })], 'sino');
    ok(d.length === 1 && fails.join() === 'likeapi' && data.dms === 2, 'X: a página do sino falhou, a DM avisa mesmo assim e o erro aparece');
    ok((await p(3, [], 'dm')).length === 1 && fails[1] === 'dmapi', 'X: a caixa falhou, o número avisa e o erro aparece');
    const g = (t) => ({ title: 'Nina', text: '3h\n' + t, url: 'https://x.com/i/chat/1-2', key: 'Nina ' + t });
    ok((await p(3, [g('chegou?')])).length === 0 && (await p(3, [g('outra')])).length === 1, 'X: troca para a leitura genérica não repete a mensagem conhecida');
  }

  // X's new chat, with the same structure as their published code: everything inside nested shadow roots.
  {
    const px = session.fromPartition('persist:x'); let rows = [], locked = true, badge = 0;
    const line = ({ id, name, text, age, un, typing }) => `<div data-testid="dm-conversation-item-${id}" aria-description="${name}, @${name}, ${age}" data-index="0"><div data-inbox-row=""><a href="/i/chat/${id}" aria-labelledby="c${id}" style="position:absolute"></a><div>${name[0]}</div><div id="c${id}"><div><div>${name}</div><div><span>${age}</span></div></div><div><div>${typing ? '<i data-testid="dm-typing-indicator">…</i>' : `<span>${text}</span>`}</div><div>${un ? '<span data-inbox-row-dot="unread"><svg data-icon="icon-circle-fill" width="8" height="8"></svg></span>' : ''}</div></div></div></div></div>`;
    const pin = '<h1 data-testid="pin-title">Enter Passcode</h1><div data-testid="pin-code-input-container"><input maxlength="1"><input maxlength="1"></div>';
    const chatPage = () => `<nav><a href="/i/chat" aria-label="Chat">C${badge ? `<span>${badge}</span>` : ''}</a></nav><main><div id="h"></div></main><script>const r=document.getElementById('h').attachShadow({mode:'open'});r.innerHTML='<div id="in"></div>';const q=r.getElementById('in').attachShadow({mode:'open'});setTimeout(()=>{q.innerHTML=${JSON.stringify(locked ? pin : '§')}.replace('§',${JSON.stringify('<div data-testid="dm-inbox-panel">' + rows.map(line).join('') + '</div>').replace(/<\//g, '<\\/')})},700)</script>`.replace('</h1>', '<\\/h1>').replace(/(<\/div>)(?=")/g, '<\\/div>');
    const bell = () => `<nav><a href="/i/chat" aria-label="Chat">C${badge ? `<span>${badge}</span>` : ''}</a></nav>${X.replace(nav, '')}`;
    px.protocol.handle('https', (rq) => { const p = new URL(rq.url).pathname; if (p === '/messages') return new Response('', { status: 302, headers: { location: locked ? 'https://x.com/i/chat/pin/recovery' : 'https://x.com/i/chat' } }); return new Response('<meta charset=utf-8>' + (p.startsWith('/i/chat') ? chatPage() : bell()), { headers: { 'content-type': 'text/html' } }); });
    await px.cookies.set({ url: 'https://x.com/', name: 'auth_token', value: '1', expirationDate: Date.now() / 1000 + 9999 });
    const pins = []; let hinted = 0;
    const s = createSite({ id: 'x', name: 'X', site: nets.x.site, icon: path.join(__dirname, '../build/icon.png'), onChange() {}, onHint: () => hinted++, onPin: (d) => pins.push(d), log: () => {}, ghost: true });
    const data = {}, seen = new Set(), logs = []; let note = null;
    const poll = async () => { note = null; const r = await nets.x.poll({}, { sites: { x: s }, events: ['dm', 'like'], data, seen: (k) => seen.has(k), note: (n) => { note = n; }, log: (...a) => logs.push(a.join(' ')) }); r.forEach((i) => seen.add(i.key)); return r.filter((i) => i.event === 'dm' && !i.quiet); };
    ok((await poll()).length === 0 && /código/.test(note?.text) && s.visible() && pins.join() === 'false', 'chat trancado: a tela do código abre sozinha, com o recado');
    rows = [{ id: '11-22', name: 'Nina', text: 'antiga', age: '3h', un: true }, { id: '11-33', name: 'Ana', text: 'You: beleza', age: '1d' }];
    locked = false;
    webContents.getAllWebContents().find((x) => x.session === px).loadURL('https://x.com/i/chat').catch(() => {});
    for (let i = 0; i < 20 && s.visible(); i++) await sleep(500);
    ok(!s.visible() && pins.join() === 'false,true' && hinted > 0, 'código digitado: a tela se fecha sozinha e confere na hora');
    ok((await poll()).length === 0 && !note, 'primeira leitura do chat não despeja mensagem antiga');
    rows[0] = { ...rows[0], text: 'chegou?', age: 'now' }; badge = 1;
    let d = await poll();
    ok(d.length === 1 && d[0].title === 'Nina mandou uma mensagem' && d[0].text === 'chegou?' && d[0].url === 'https://x.com/i/chat/11-22', 'DM NOVA dentro do shadow root vira aviso, com nome, texto e link');
    ok((await poll()).length === 0, 'a mesma DM não avisa duas vezes');
    rows[0] = { ...rows[0], age: '4m' }; await poll(); rows[0] = { ...rows[0], age: 'now' };
    ok((await poll()).length === 1, 'o mesmo texto de novo avisa de novo');
    rows[1] = { id: '11-33', name: 'Ana', text: 'You: tchau', age: 'now' };
    ok((await poll()).length === 0, 'mensagem que a própria pessoa mandou não avisa');
    rows.unshift({ id: '11-44', name: 'Bia', text: 'primeira vez', age: '1m', un: true });
    rows.push({ id: '11-55', name: 'Velho', text: 'de outro ano', age: 'Dec 3', un: true });
    d = await poll();
    ok(d.length === 1 && /^Bia/.test(d[0].title), 'conversa nova avisa; conversa velha que só apareceu agora, não');
    rows[0] = { ...rows[0], typing: true };
    ok((await poll()).length === 0, '"digitando…" não vira aviso');
    ok(logs.length && !/Nina|Ana|Bia|chegou|11-22/.test(logs.join()), 'o registro não leva nomes, textos nem números de conta');
    console.log('   registro:', logs[logs.length - 1]);
    s.quit(); s.close(); px.protocol.unhandle('https'); await px.clearStorageData();
  }

  // Telegram: same structure as the official site (open source). The login doesn't use a cookie.
  {
    const pt = session.fromPartition('persist:telegram'); let inside = false, fresh = false, broken = false, rows = [];
    const bare = ({ id, name, text, time, n }) => `<li><a href="#${id}"><div>${name}</div><div>${text}</div></a><i>${time}</i>${n ? `<b>${n}</b>` : ''}</li>`;
    const row = ({ id, name, text, time, n, mine, muted }) => `<div class="ListItem Chat ${id < 0 ? 'group' : 'private'}" data-testid="chat-item-${id}"><div class="status"><div class="Avatar">${name[0]}</div></div><div class="info"><div class="info-row"><div class="title"><h3>${name}</h3></div>${muted ? '<i class="icon icon-muted">m</i>' : ''}<div class="LastMessageMeta">${mine ? '<div class="MessageOutgoingStatus">v</div>' : ''}<span class="time">${time}</span></div></div><div class="subtitle"><p class="last-message">${text}</p>${n ? `<div data-testid="chat-unread">${n}</div>` : ''}</div></div></div>`;
    pt.protocol.handle('https', () => new Response('<meta charset=utf-8>' + (broken ? '<p>outra coisa</p>' : fresh ? `<ul>${rows.map(bare).join('')}</ul>` : inside ? `<div id="LeftColumn">${rows.map(row).join('')}</div>` : '<div id="auth-qr-form">QR</div>'), { headers: { 'content-type': 'text/html' } }));
    const s = createSite({ id: 'telegram', name: 'Telegram', site: nets.telegram.site, icon: path.join(__dirname, '../build/icon.png'), onChange() {}, onHint() {}, log: () => {}, ghost: true });
    const data = {}; const poll = () => nets.telegram.poll({}, { sites: { telegram: s }, events: ['dm', 'group'], data, seen: () => false });
    ok((await poll().catch((e) => e)).kind === 'auth', 'Telegram: sem login, pede para entrar');
    await s.open(); await sleep(2500); ok(!(await s.status()), 'Telegram: tela do QR code ainda não é login');
    const page = webContents.getAllWebContents().find((x) => x.session === pt), draw = async () => { await page.loadURL('https://web.telegram.org/a/'); await sleep(300); };
    inside = true; rows = [{ id: 11, name: 'Caio', text: 'velha', time: '09:00', n: 1 }, { id: -22, name: 'Grupo', text: 'Bia: oi', time: 'Dec 3' }, { id: 33, name: 'Mudo', text: 'a', time: '09:00' }];
    await draw(); ok(await s.status(), 'Telegram: leu o QR code, o login aparece sozinho');
    page.getOwnerBrowserWindow().hide();
    ok((await poll()).length === 0, 'Telegram: primeira leitura não despeja nada');
    const hm = new Date().toTimeString().slice(0, 5);
    rows = [{ id: 44, name: 'Nova', text: 'primeiro contato', time: hm, n: 1 }, { id: 11, name: 'Caio', text: 'velha', time: hm, n: 2 }, { id: -22, name: 'Grupo', text: 'Bia: chegou', time: hm, n: 1 }, { id: 33, name: 'Mudo', text: 'b', time: hm, n: 5, muted: true }, { id: 777000, name: 'Telegram', text: 'Login code: 12345', time: hm, n: 1 }];
    await draw(); const d = await poll();
    ok(d.map((x) => `${x.event}|${x.title}|${x.text}`).join() === 'dm|Nova mandou uma mensagem|primeiro contato,dm|Caio mandou uma mensagem|velha,group|Grupo|Bia: chegou', 'Telegram: privada, texto repetido e grupo avisam; silenciada e código de login não');
    ok((await poll()).length === 0, 'Telegram: não repete');
    rows[1] = { ...rows[1], text: 'respondi', n: 0, mine: true }; await draw(); ok((await poll()).length === 0, 'Telegram: mensagem própria não avisa');
    const old = rows, none = (dados, pane) => nets.telegram.poll({}, { sites: { telegram: { read: async () => ({ items: [], pane }) } }, events: ['dm'], data: dados, seen: () => false }).then((r) => r.length, (e) => e.kind);
    ok(await none({}, true) === 0, 'Telegram: conta nova, sem conversa nenhuma, não é erro');
    ok(await none(data, true) === 'api', 'Telegram: as conversas conhecidas sumiram todas: erro visível');
    // New layout: none of the old marks, only each conversation's #number link.
    fresh = true; rows = old.map((r) => (r.id === 11 ? { ...r, text: 'mudou tudo', n: 4, mine: false } : r)); await draw();
    const f = await poll();
    ok(f.map((x) => `${x.title}|${x.text}`).join() === 'Caio mandou uma mensagem|mudou tudo', 'Telegram: visual novo continua lendo nome e texto, e a silenciada segue quieta: ' + JSON.stringify(f.map((x) => x.title)));
    ok(!JSON.stringify([f, data, (await s.read()).items]).includes('12345'), 'Telegram: o código de login segue de fora no visual novo');
    fresh = false; broken = true; await draw();
    ok((await nets.telegram.poll({}, { sites: { telegram: s }, events: ['dm'], data: {}, seen: () => false }).catch((e) => e)).kind === 'api', 'Telegram: tela irreconhecível é erro, não silêncio');
    broken = false;
    inside = false; await draw(); ok((await poll().catch((e) => e)).kind === 'auth' && !(await s.status()), 'Telegram: saiu da conta, pede para entrar de novo');
    s.quit(); s.close(); pt.protocol.unhandle('https'); await pt.clearStorageData();
  }

  // 2) Real page that changes by itself: Wikipedia's recent changes.
  await w.loadURL('https://pt.wikipedia.org/wiki/Especial:Mudan%C3%A7as_recentes?hidebots=1&limit=50&days=1&enhanced=0').catch(() => {});
  await sleep(2500);
  const real = await w.webContents.executeJavaScript(`(${scanPage})()`);
  ok(real.items.length >= 20 && real.items.every((i) => i.key.length > 10), `página real: achou a lista sozinho (${real.items.length} itens)`);
  w.destroy();

  // 3) Login and watchdog, with the site served by a local protocol and a fake clock
  let loads = 0, hints = 0, freeze = false, fake = Date.now();
  const ses = session.fromPartition('persist:x');
  ses.protocol.handle('https', () => { loads++; return new Response('<meta charset=utf-8>' + (freeze ? '<title>x</title>' : X), { headers: { 'content-type': 'text/html' } }); });
  const site = createSite({ id: 'x', name: 'X', site: nets.x.site, icon: path.join(__dirname, '../build/icon.png'), onChange() {}, onHint: () => hints++, log: () => {}, now: () => fake });
  const e = await site.read().catch((err) => err);
  ok(e.kind === 'auth' && loads === 0, 'sem login, pede para entrar e nem abre a página');
  await ses.cookies.set({ url: 'https://x.com/', name: 'auth_token', value: '1', expirationDate: Date.now() / 1000 + 9999 });
  ok((await site.read()).items.length === 4, 'com login, lê a página');
  const tick = async () => { for (let i = 0; i < 7; i++) await site.testHooks.watch(); };
  await tick();
  const wc = webContents.getAllWebContents().find((x) => x.session === ses);
  await wc.executeJavaScript(`document.querySelector('main div').insertAdjacentHTML('afterbegin', ${JSON.stringify(xCell(9, 'seguiu você'))})`);
  await tick();
  ok(hints === 1, 'novidade na página: confere na hora, sem recarregar');
  const before = loads;
  fake += 31 * 60000; // half an hour without a sign of life
  await tick(); await sleep(1500);
  ok(loads === before + 1 && site.testHooks.state().fails === 1, 'parou de dar sinal de vida: recarrega sozinho');
  await tick(); ok(loads === before + 1, 'não recarrega em loop: espera antes de tentar de novo');
  fake += 60000; await sleep(1000); await tick();
  ok(site.testHooks.state().fails === 0 && site.health.ok, 'voltou a funcionar: zera as tentativas');
  freeze = true;
  for (let i = 0; i < 4; i++) { fake += 70 * 60000; await tick(); await sleep(1300); }
  ok(site.health.ok === false, 'continua quebrada depois de várias tentativas: aí sim mostra o problema');
  wc.forcefullyCrashRenderer(); await sleep(800);
  freeze = false; site.health = { ok: true };
  ok((await site.read()).items.length === 4, 'página caiu: abre de novo sozinha na próxima leitura');
  await site.logout();
  ok((await site.status()) === false, 'desconectar apaga o login');
  app.exit(0);
}).catch((e) => { console.log('FALHOU:', e.message); app.exit(1); });
