// Commissions page (VGen), end to end: the list, deadlines, clients waiting and artists opening, with clicks on the real screen.
// Usage: electron tests/vgen-desk.e2e.js <output-folder>. Opens the real app, hidden and muted.
// VGen is a fake site served inside the app (made-up accounts and answers); nothing reaches the internet and no link is opened.
const { app, BrowserWindow, session, shell } = require('electron');
process.on('uncaughtException', (e) => { console.log('ERRO', e.stack || String(e)); process.exit(1); }); // console only, never a window on screen
const fs = require('fs'), os = require('os'), path = require('path');
const out = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'flare-desk-fotos-'));
fs.mkdirSync(out, { recursive: true });
process.env.AVISANTE_TEST = '1';
const data = process.env.VGEN_NOTIFIER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'flare-desk-e2e-'));
app.commandLine.appendSwitch('mute-audio');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const timeout = setTimeout(() => { console.log('FALHOU: passou do tempo'); app.exit(1); }, 480000);

// Clock: the app lives at 14:00 today, so deadline alerts (only from 9:00) always apply. Moving it forward stands for time passing.
const real = Date.now.bind(Date), noon = new Date(); noon.setHours(14, 0, 0, 0);
let shift = +noon - real();
Date.now = () => real() + shift;
const pad = (n) => String(n).padStart(2, '0');
const day = (n) => { const d = new Date(Date.now()); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

// Links are recorded, never opened.
const opened = []; shell.openExternal = async (u) => { opened.push(u); };

const EVENTS = ['commission', 'message', 'due', 'waiting', 'open', 'shop', 'other'];
fs.writeFileSync(path.join(data, 'avisante.json'), JSON.stringify({ version: 2, started: true, paused: false, xLikes: true, vgenDesk: true, autoUpdate: false, channels: [], intervalMinutes: 30, vgenMinutes: 30,
  screen: { on: true, sound: '', stay: 0, pos: 'top' }, desk: { on: process.env.DESK_OFF !== '1', hours: 5, lead: 2, artists: [] },
  sources: [{ id: 'aaaaaaaaaaaa', network: 'vgen', enabled: true, pc: true, target: { id: 'me', name: 'Minha conta', url: 'https://vgen.co/' }, events: Object.fromEntries(EVENTS.map((k) => [k, { on: ['due', 'waiting', 'open'].includes(k), channelId: '', mention: '' }])) }] }));
fs.writeFileSync(path.join(data, 'avisante-estado.json'), JSON.stringify({ vgen: { loggedIn: true, initialized: true, myId: 'eu', chatAt: Date.now() }, desk: { since: 1 } }));

// ---------------------------------------------------------------- the fake VGen
const FACE = (c) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" width="80" height="80"><rect width="80" height="80" fill="${c}"/><circle cx="40" cy="34" r="16" fill="#f3cfb3"/><path d="M12 80C14 60 28 54 40 54S66 60 68 80Z" fill="#5b3a57"/></svg>`;
const PROFILES = { ana_arts: { id: 'u-ana', name: 'Ana Arts', said: 'CLOSED', services: ['CLOSED'], color: '#8fc7d8' }, bia: { id: 'u-bia', name: 'Bia Desenhos', said: 'OPEN', services: ['OPEN', 'CLOSED'], color: '#e8b4c8' } };
const profileHtml = (h, p) => `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { user: { userID: p.id, username: h, displayName: p.name, servicesStatus: p.said, avatarURL: `https://foto.teste/${h}.svg` }, services: p.services.map((status) => ({ status, marketplaceVisibility: 'VISIBLE' })) } } })}</script></html>`;
const fetched = [];
global.fetch = async (url) => {
  const u = new URL(String(url));
  if (u.hostname !== 'vgen.co') throw new TypeError('fetch failed'); // offline for everything else
  const h = decodeURIComponent(u.pathname.slice(1)); fetched.push(h);
  const p = PROFILES[h];
  return p ? new Response(profileHtml(h, p), { status: 200, headers: { 'content-type': 'text/html' } }) : new Response('not found', { status: 404 });
};
let work = { commissions: [] }, workDelay = 0, workDown = false, chats = null, chatHits = 0;
const com = (id, status, who, what, x = {}) => ({ commissionID: id, status, client: { userID: 'c-' + id, displayName: who }, service: { serviceName: what }, created: new Date(Date.now() - +id.replace(/\D/g, '') * 3600000).toISOString(), ...x });
const CORS = { 'access-control-allow-origin': 'https://vgen.co', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'v-client-id', 'content-type': 'application/json' };
const PAGE = `<meta charset=utf-8><title>VGen</title><script>
const h={credentials:'include',headers:{'v-client-id':'c1'}};
fetch('https://api.vgen.co/user/me',h);
if(location.pathname.startsWith('/creator/commissions'))fetch('https://api.vgen.co/creator/commissions?limit=20',h);
else fetch('https://chat.stream-io-api.com/channels?t='+Math.random(),{credentials:'include'}); // never from the cache
</script><p>VGen de teste</p>`;
function fakeVgen() {
  session.fromPartition('persist:vgen').protocol.handle('https', async (rq) => {
    const u = new URL(rq.url);
    if (rq.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (u.hostname === 'chat.stream-io-api.com') { chatHits++; console.log('  (chat lido', chatHits + ')'); } if (u.hostname === 'chat.stream-io-api.com') return new Response(JSON.stringify(chats || { channels: [] }), { headers: CORS });
    if (u.hostname === 'api.vgen.co') {
      if (u.pathname.startsWith('/creator/commissions')) { await sleep(workDelay); return new Response(JSON.stringify(work), { headers: CORS }); }
      return new Response(u.pathname.includes('notifications') ? '[]' : '{"userID":"eu"}', { headers: CORS });
    }
    if (u.hostname === 'vgen.co') {
      if (workDown && u.pathname.startsWith('/creator/commissions')) return Response.error();
      return new Response(PAGE, { headers: { 'content-type': 'text/html' } });
    }
    return new Response('', { status: 404 });
  });
  session.defaultSession.protocol.handle('https', (q) => {
    const m = /^https:\/\/foto\.teste\/(\w+)\.svg$/.exec(q.url);
    return m && PROFILES[m[1]] ? new Response(FACE(PROFILES[m[1]].color), { headers: { 'content-type': 'image/svg+xml' } }) : new Response('', { status: 404 });
  });
}

(async () => {
  app.whenReady().then(fakeVgen);
  require('../src/main.js');
  await app.whenReady();
  let win; while (!(win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('index.html')))) await sleep(50);
  const problems = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') problems.push('tela: ' + e.message); });
  if (win.webContents.isLoading()) await new Promise((r) => win.webContents.once('did-finish-load', r));
  const js = (c) => win.webContents.executeJavaScript(c, true);
  await js(`(()=>{const r=Date.now.bind(Date);window.__shift=${shift};Date.now=()=>r()+window.__shift})()`); // the screen follows the same clock
  const later = async (min) => { shift += min * 60000; await js(`window.__shift=${shift}`); };
  const until = async (c, what, ms = 8000) => { const t = real(); while (real() - t < ms) { if (await js(`!!(${c})`)) return; await sleep(80); } throw new Error('não aconteceu: ' + what + ' | toast: ' + await js(`document.querySelector('#toast')?.textContent`)); };
  const click = (sel) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)throw new Error('sem '+${JSON.stringify(sel)});e.click()})()`);
  const type = (sel, v) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  const ok = (c, m) => { if (!c) throw new Error(m); console.log('ok', m); };
  const cap = async (w) => { for (let i = 0; ; i++) try { return await w.webContents.capturePage(undefined, { stayHidden: true }); } catch (e) { if (i > 8) throw e; await sleep(120); } };
  const settle = async (w, n = 5) => { for (let i = 0; i < n; i++) { await cap(w); await sleep(90); } };
  const size = (w, h) => win.setContentSize(w + 48, h + 48);
  const titles = () => js(`call('snapshot').then(s=>s.activity.filter(a=>a.network==='vgen'&&!a.test).map(a=>a.title))`);
  const page = () => js(`document.querySelector('#page').innerText`);
  const PT_LEFT = /Vence|Venceu|Pôr prazo|Novas|Em andamento|Entregues|Esperando resposta|Avisar quando|Quando avisar|Conferid|Lendo as|Nenhuma comiss|Não entendi|Não consegui|Mais \d+ no VGen|Responder|Adicionar|Fechado|Aberto|Fila de espera|dias antes|depois de/;
  const setLang = async (l) => { await js(`call('settings',{lang:'${l}'})`); await until(`S.lang==='${l}'&&document.querySelector('#bar h1').textContent==='${l === 'en' ? 'Commissions' : 'Comissões'}'`, 'idioma ' + l); };
  let n = 0;
  // Every state: Portuguese and English, wide and narrow. Nothing may stick out of the window; in English no Portuguese is left.
  async function shots(name) {
    for (const lang of ['pt', 'en']) {
      await setLang(lang);
      for (const [w, h] of [[960, 760], [640, 520]]) {
        size(w, h); await sleep(200); await settle(win);
        const over = await js(`(()=>{const o=[];for(const e of document.querySelectorAll('#page *')){const r=e.getBoundingClientRect();if(!r.width||e.closest('#toast')||e.matches('input[type=date]'))continue;if(r.right>innerWidth+1)o.push('fora:'+(e.className||e.tagName));if(e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).overflowX==='visible'&&e.clientWidth&&!['SPAN','svg'].includes(e.tagName))o.push('vaza:'+(e.className||e.tagName))}if(document.querySelector('#main').scrollWidth>document.querySelector('#main').clientWidth)o.push('página larga');return [...new Set(o)]})()`);
        if (over.length) problems.push(`${name} ${lang} ${w}px: ${over.join(', ')}`);
        if (lang === 'en') { const left = PT_LEFT.exec(await js(`document.querySelector('#bar').innerText+'\\n'+[...document.querySelectorAll('#page h2,#page .s,#page .btn,#page .state,#page .row>.grow,#page option,#page [aria-label]')].map(e=>e.innerText+' '+(e.getAttribute('aria-label')||'')).join('\\n')`)); if (left) problems.push(`${name}: português no inglês: "${left[0]}"`); }
        fs.writeFileSync(path.join(out, `${pad(++n)}-${name}-${lang}-${w}.png`), (await cap(win)).toPNG());
      }
    }
    await setLang('pt'); size(960, 760);
  }
  const bw = () => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('banner.html'));
  async function bannerShot(name) {
    const b = bw(); if (!b) return problems.push('sem janela de aviso para ' + name);
    await settle(b, 6); fs.writeFileSync(path.join(out, `${pad(++n)}-aviso-${name}.png`), (await cap(b)).toPNG());
    await b.webContents.executeJavaScript(`document.querySelectorAll('.slot .x:not(.later)').forEach(x=>x.click())`).catch(() => {}); await sleep(600);
  }
  // A new read of the list: the page asks for it when opened, and only after 2 minutes.
  async function read(what) {
    const b = await js(`JSON.stringify([S.desk?.at||0,S.desk?.problem||''])`); await later(3);
    await js(`call('deskOpen')`);
    await until(`S.desk&&(S.desk.reading||JSON.stringify([S.desk.at,S.desk.problem])!==${JSON.stringify(b)})`, 'começou: ' + what, 15000).catch(() => {});
    await until(`S.desk&&!S.desk.reading`, 'leitura: ' + what, 70000);
  }

  // ---------------------------------------------------------------- with an account: the page, reading and empty
  size(960, 760);
  await until(`document.querySelector('[data-page=comissoes]')`, 'menu com Comissões', 15000);
  ok(true, 'com conta do VGen, "Comissões" aparece no menu');
  await until(`!S.checking`, 'primeira conferência', 60000);
  workDelay = 6000; await later(3);
  await click('[data-page=comissoes]');
  await until(`S.desk&&S.desk.reading&&document.querySelector('#page').innerText.includes('Lendo as suas comissões')`, 'lendo', 15000);
  ok(await js(`document.querySelector('#bar p').textContent==='Conferindo…'`), 'lendo: a página diz que está lendo');
  await shots('lendo');
  await until(`S.desk&&!S.desk.reading`, 'fim da leitura', 70000); workDelay = 0;
  await until(`document.querySelector('#page').innerText.includes('Nenhuma comissão agora')`, 'vazia: ' + JSON.stringify(await js(`[S.desk.problem,S.desk.at,document.querySelector('#page').innerText.slice(0,200)]`)), 4000);
  ok(true, 'lista vazia de verdade: "Nenhuma comissão agora"');
  ok(await js(`document.querySelector('#bar p').textContent.startsWith('Conferido')`), 'mostra quando conferiu');
  await shots('vazia');

  // ---------------------------------------------------------------- errors: says so and never alerts
  workDown = true; await read('erro');
  ok(await js(`S.desk.problem==='network'`) && (await page()).includes('Não consegui ler as comissões agora'), 'site fora do ar: diz que não conseguiu e que tenta sozinho');
  await shots('erro'); workDown = false;
  work = { data: [{ ref: 'x1', state: 'ACTIVE', buyer: 'alguém' }] }; await read('formato novo');
  ok(await js(`S.desk.problem==='shape'`) && (await page()).includes('Não entendi a lista de comissões'), 'formato que não conheço: diz que não entendeu');
  await shots('nao-entendi');

  // ---------------------------------------------------------------- commissions and deadlines
  const LONG_WHO = 'Maria Antonieta de Bourbon-Habsburgo-Lorena da Silva Sauro Júnior', LONG_WHAT = 'Ilustração completa com fundo detalhado, dois personagens, expressões extras e animação em loop para stream';
  work = { commissions: [
    com('1', 'NEW', 'Bia Souza', 'Retrato simples'), com('2', 'PENDING_PAYMENT', LONG_WHO, LONG_WHAT),
    com('3', 'IN_PROGRESS', 'Ana Lima', 'Emotes (3)', { guaranteedDeliveryDate: day(2) }),
    com('4', 'IN_PROGRESS', 'Caio Rocha', 'Avatar Vtuber', { guaranteedDeliveryDate: day(0) }),
    com('5', 'IN_PROGRESS', 'Duda Melo', 'Banner para Twitch', { guaranteedDeliveryDate: day(-3) }),
    com('6', 'IN_PROGRESS', 'Enzo Prado', 'Ref sheet', { guaranteedDeliveryDate: day(10) }),
    com('7', 'IN_PROGRESS', 'Fê Castro', 'Chibi', { guaranteedDeliveryDate: day(1) }),
    com('8', 'IN_PROGRESS', 'Gabi Nunes', 'Retrato de casal'),
    com('9', 'COMPLETED', 'Hugo Reis', 'Overlay'), com('10', 'CANCELLED', 'Iara Luz', 'Logo'), com('11', 'QUASE_PRONTO', 'Jó Alves', 'Pixel art'),
  ] };
  await read('comissões');
  ok(await js(`!S.desk.problem&&S.desk.items.length===9&&S.desk.unknown===1`), '9 comissões entendidas, 1 cancelada fora, 1 com estado desconhecido');
  const text = await page();
  ok(/Novas 2/.test(text) && /Em andamento 6/.test(text) && /Entregues 1/.test(text), 'separa novas, em andamento e entregues');
  ok(text.includes('Não entendi o estado de 1 comissão.'), 'o estado desconhecido é dito na página, nunca adivinhado');
  ok(await js(`[...document.querySelectorAll('[data-key=g-doing] .row.work .t')].map(e=>e.textContent).join('|')==='Banner para Twitch|Avatar Vtuber|Chibi|Emotes (3)|Ref sheet|Retrato de casal'`), 'em andamento: prazo mais perto primeiro, sem prazo no fim');
  ok(await js(`(()=>{const t=(id)=>document.querySelector('[data-key=c-'+id+'] .btn.date').textContent, c=(id)=>document.querySelector('[data-key=c-'+id+'] .btn.date').className;return t(5)==='Venceu há 3 dias'&&c(5).includes('late')&&t(4)==='Vence hoje'&&c(4).includes('soon')&&t(7)==='Vence amanhã'&&t(3)==='Vence em 2 dias'&&!c(6).includes('soon')&&t(8)==='Pôr prazo'})()`), 'atrasada em vermelho, vence hoje, amanhã, em 2 dias e sem prazo');
  ok(await js(`(()=>{const e=document.querySelector('[data-key=c-2] .t');return e.scrollWidth>e.clientWidth&&getComputedStyle(e).textOverflow==='ellipsis'})()`), 'nome comprido é cortado com reticências');
  await sleep(800);
  let t = await titles();
  ok(t.length === 3 && t.includes('A comissão de Caio Rocha vence hoje') && t.includes('A comissão de Fê Castro vence amanhã') && t.includes('A comissão de Ana Lima vence em 2 dias'), 'prazo: avisa hoje, amanhã e em 2 dias; atrasada, longe e sem data não: ' + t.join(' / '));
  await bannerShot('prazos');
  await read('de novo'); await sleep(500);
  ok((await titles()).length === 3, 'ler de novo não repete o aviso');
  await shots('comissoes');
  await js(`document.querySelector('[data-key=g-doing]').scrollIntoView()`); await settle(win); fs.writeFileSync(path.join(out, `${pad(++n)}-comissoes-rolada-pt-960.png`), (await cap(win)).toPNG());

  // Set and remove a deadline
  const setDate = (id, v) => js(`(()=>{const i=document.querySelector('[data-key=c-${id}] input[type=date]');i.value='${v}';i.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await setDate(8, day(5)); await until(`document.querySelector('[data-key=c-8] .btn.date')?.textContent==='Vence em 5 dias'`, 'pôr prazo');
  ok(await js(`!!document.querySelector('[data-key=c-8] [data-act=deskClear]')`), 'pôr prazo: o botão mostra a data e aparece o X para tirar');
  await shots('prazo-posto');
  await setDate(1, day(1)); await until(`document.querySelector('[data-key=c-1] .btn.date')?.textContent==='Vence amanhã'`, 'prazo em pedido novo'); await sleep(500);
  ok((await titles()).length === 3, 'a data que a pessoa acabou de pôr não vira aviso na hora');
  await click('[data-key=c-8] [data-act=deskClear]'); await until(`document.querySelector('[data-key=c-8] .btn.date')?.textContent==='Pôr prazo'`, 'tirar prazo');
  ok(true, 'tirar prazo volta para "Pôr prazo"');
  await click('[data-key=c-3] [data-act=deskClear]'); await until(`document.querySelector('[data-key=c-3] .btn.date')?.textContent==='Pôr prazo'`, 'tirar o prazo do VGen');
  ok(true, 'o prazo vindo do VGen também pode ser tirado');
  await js(`call('deskDate',{id:'3',date:'2026-02-31'}).then(()=>{throw 0},e=>e.message)`).then((m) => ok(/não vale/.test(m), 'data impossível é recusada'));
  // Next day: the date set yesterday is due today, one alert
  await later(24 * 60); await read('dia seguinte'); await sleep(800);
  t = await titles();
  ok(t.filter((x) => /Bia Souza/.test(x)).join() === 'A comissão de Bia Souza vence hoje', 'no dia, a data posta pela pessoa avisa uma vez');
  ok(!t.some((x) => /Ana Lima/.test(x) && x !== 'A comissão de Ana Lima vence em 2 dias'), 'prazo tirado não avisa mais');
  await bannerShot('vence-hoje');
  await shots('dia-seguinte');

  // ---------------------------------------------------------------- 100+ items
  work = { commissions: Array.from({ length: 130 }, (_, i) => com('w' + (i + 1), 'IN_PROGRESS', 'Cliente ' + (i + 1), 'Comissão número ' + (i + 1), i % 3 ? {} : { guaranteedDeliveryDate: day(20 + (i % 9)) })) };
  await read('130 itens');
  const t0 = real(); await js(`render()`); const ms = real() - t0;
  ok(await js(`document.querySelectorAll('[data-key=g-doing] .row.work').length===100&&document.querySelector('[data-key=g-doing] [data-key=mais]').textContent==='Mais 30 no VGen'`), `130 em andamento: mostra 100 e "Mais 30 no VGen" (desenha em ${ms} ms)`);
  ok(ms < 1500, 'a página com muitos itens desenha rápido');
  await shots('muitos');
  await js(`document.querySelector('[data-key=mais]').scrollIntoView()`); await settle(win); fs.writeFileSync(path.join(out, `${pad(++n)}-muitos-fim-pt-960.png`), (await cap(win)).toPNG());
  work = { commissions: [com('1', 'NEW', 'Bia Souza', 'Retrato simples'), com('4', 'IN_PROGRESS', 'Caio Rocha', 'Avatar Vtuber', { guaranteedDeliveryDate: day(-1) }), com('9', 'COMPLETED', 'Hugo Reis', 'Overlay')] };
  await read('volta ao normal');

  // ---------------------------------------------------------------- client without an answer
  // The conversation list is downloaded while VGen is checked: waits for that download and for the check to end.
  async function check(what) {
    const h = chatHits; await js(`call('checkNow')`);
    for (const t = real(); chatHits === h; await sleep(100)) if (real() - t > 90000) throw new Error('o VGen não foi conferido: ' + what);
    await sleep(500); await until(`!S.checking`, what, 90000);
  }
  const at = (h) => new Date(Date.now() - h * 3600000).toISOString(), msg = (id, user, name, h) => ({ id, user: { id: user, name, image: user === 'joao' ? 'https://foto.teste/bia.svg' : undefined }, created_at: at(h), text: 'oi', type: 'regular' });
  const ch = (cid, messages, readH, x = {}) => ({ channel: { cid, member_count: 2 }, messages, read: [{ user: { id: 'eu' }, last_read: at(readH), unread_messages: 1 }], ...x });
  chats = { channels: [
    ch('messaging:1', [msg('m1', 'eu', 'Eu', 30), msg('m2', 'joao', 'João Pedro', 6)], 30),
    ch('messaging:2', [msg('m3', 'lia', 'Lia', 8), msg('m4', 'eu', 'Eu', 7)], 7), // answered
    ch('messaging:3', [msg('m5', 'rui', 'Rui', 2)], 9), // too recent
    ch('messaging:4', [msg('m6', 'ze', 'Zé', 9)], 0.5), // opened on the phone
    ch('messaging:5', [msg('m7', 'gru', 'Grupo', 9)], 20, { channel: { cid: 'messaging:5', member_count: 6 } }), // group
  ] };
  const before = (await titles()).length;
  await check('conferência do VGen'); await sleep(800);
  t = (await titles()).slice(0, (await titles()).length - before);
  ok(t.join() === 'João Pedro mandou mensagem há 6 h e você não abriu', 'cliente sem resposta: só quem espera há mais de 5 h, sem resposta e sem abrir: ' + t.join(' / '));
  await bannerShot('sem-resposta');
  await until(`document.querySelector('[data-key=espera]')`, 'lista de espera');
  ok(await js(`document.querySelectorAll('[data-key=espera] .row').length===1&&document.querySelector('[data-key=espera]').innerText.includes('João Pedro')&&document.querySelector('[data-key=espera]').innerText.includes('há 6 h')`), 'a página mostra quem espera e há quanto tempo');
  await click('[data-key=espera] [data-act=open]'); await sleep(300);
  ok(opened.at(-1) === 'https://vgen.co/?chat=joao', '"Responder" abre a conversa certa');
  await shots('sem-resposta');
  await check('de novo'); await sleep(500);
  ok((await titles()).filter((x) => /João Pedro/.test(x)).length === 1, 'a mesma mensagem não avisa duas vezes');
  chats = { channels: [ch('messaging:1', [msg('m2', 'joao', 'João Pedro', 6), msg('m8', 'eu', 'Eu', 0.1)], 0.1)] };
  await check('respondido'); await sleep(500);
  ok(await js(`!document.querySelector('[data-key=espera]')`), 'respondeu no site: sai da lista');

  // ---------------------------------------------------------------- artists opening
  await js(`document.querySelector('#artist').scrollIntoView()`);
  for (const [q, err] of [['https://evil.com/ana', 'Cole o link do artista no VGen'], ['https://vgen.co/creator/commissions', 'Cole o link do artista no VGen'], ['@ninguem_aqui', 'Não achei esse artista no VGen.']]) {
    await type('#artist', q); await click('[data-act=artistAdd]');
    await until(`document.querySelector('#toast').textContent.includes(${JSON.stringify(err)})`, 'erro de ' + q);
    ok(await js(`document.querySelectorAll('[data-key=vagas] .row').length===1`), `link errado "${q}": diz o que fazer e nada entra`);
  }
  await settle(win); fs.writeFileSync(path.join(out, `${pad(++n)}-link-errado-pt-960.png`), (await cap(win)).toPNG());
  await type('#artist', 'https://vgen.co/ana_arts'); await click('[data-act=artistAdd]');
  await until(`document.querySelector('[data-key=a-u-ana]')&&document.querySelector('#toast').textContent==='Aviso adicionado'`, 'adiciona Ana');
  ok(await js(`document.querySelector('[data-key=a-u-ana] .state').textContent==='Fechado'&&document.querySelector('#artist').value===''`), 'adicionar pelo link: mostra o nome e "Fechado"');
  await type('#artist', '@bia'); await js(`document.querySelector('#artist').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`);
  await until(`document.querySelector('[data-key=a-u-bia]')&&document.querySelector('#toast').textContent==='Bia Desenhos já está com vagas abertas'`, 'adiciona Bia com Enter');
  ok(true, 'adicionar pelo @ com Enter; quem já está aberto avisa na hora, só na tela');
  await type('#artist', 'ana_arts'); await click('[data-act=artistAdd]'); await until(`document.querySelector('#toast').textContent==='Este artista já está na lista.'`, 'repetido');
  ok(true, 'o mesmo artista não entra duas vezes');
  await shots('artistas');
  // Ana opens: a minute later it is read again, and only then the alert goes out
  PROFILES.ana_arts.said = 'OPEN'; PROFILES.ana_arts.services = ['OPEN'];
  const opens = () => titles().then((l) => l.filter((x) => /abriu vagas/.test(x)));
  ok((await opens()).length === 0, 'ninguém abriu ainda');
  await later(16); fetched.length = 0; await js(`call('deskOpen')`); await until(`S.desk.artists.length===2`, ''); await sleep(7500);
  ok(fetched.includes('ana_arts') && (await opens()).length === 0, 'abriu numa leitura só: ainda não avisa');
  await later(1.2); fetched.length = 0; await js(`call('deskOpen')`); await sleep(7500);
  ok(fetched.includes('ana_arts') && !fetched.includes('bia'), 'confere de novo só quem mudou, um minuto depois');
  ok((await opens()).join() === 'Ana Arts abriu vagas para comissão', 'abriu nas duas leituras: avisa uma vez');
  await until(`document.querySelector('[data-key=a-u-ana] .state').textContent==='Aberto'`, 'estado na página');
  await bannerShot('vagas');
  await later(16); await js(`call('deskOpen')`); await sleep(7500);
  ok((await opens()).length === 1, 'continua aberto: não repete');
  await shots('artista-aberto');
  await click('[data-key=a-u-bia] [data-act=artistRemove]'); await until(`!document.querySelector('[data-key=a-u-bia]')`, 'remover');
  ok(await js(`S.desk.artists.map(a=>a.id).join()==='u-ana'`), 'remover tira o artista da lista');
  const disk = JSON.parse(fs.readFileSync(path.join(data, 'avisante.json'), 'utf8')).desk;
  ok(disk.artists.length === 1 && disk.artists[0].handle === 'ana_arts', 'a lista de artistas fica gravada');

  // ---------------------------------------------------------------- when to alert
  await js(`(()=>{const e=document.querySelector('[data-chg=deskLead]');e.value='5';e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await js(`(()=>{const e=document.querySelector('[data-chg=deskHours]');e.value='12';e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await until(`S.desk.lead===5&&S.desk.hours===12`, 'ajustes');
  ok(true, 'quando avisar: dias antes do prazo e horas sem resposta mudam');
  await js(`document.querySelector('[data-key=quando]').scrollIntoView()`); await shots('quando-avisar');

  // ---------------------------------------------------------------- the switch in Settings
  await click('[data-page=ajustes]'); await until(`document.querySelector('[data-act=deskOn]')`, 'chave em Ajustes');
  await click('[data-act=deskOn]'); await until(`!S.settings.desk&&!document.querySelector('[data-page=comissoes]')`, 'desligar');
  ok(true, 'desligar em Ajustes: "Comissões" some do menu'); await js(`document.querySelector('[data-act=deskOn]').scrollIntoView({block:'center'})`);
  for (const l of ['pt', 'en']) { await js(`call('settings',{lang:'${l}'})`); await until(`S.lang==='${l}'`, l); for (const [w, h] of [[960, 760], [640, 520]]) { size(w, h); await settle(win); await js(`document.querySelector('[data-act=deskOn]').scrollIntoView({block:'center'})`); await settle(win, 2); fs.writeFileSync(path.join(out, `${pad(++n)}-ajustes-${l}-${w}.png`), (await cap(win)).toPNG()); } }
  await js(`call('settings',{lang:'pt'})`); size(960, 760); await until(`S.lang==='pt'`, 'pt');
  await click('[data-page=avisos]'); await click('[data-act=edit]'); await until(`document.querySelector('.ev')`, 'folha'); ok(!/Prazo de entrega|Cliente sem resposta|Vagas de artistas/.test(await js(`document.querySelector('#sheet').innerText`)), 'desligada: os avisos dela não aparecem na folha'); await click('[data-act=close]').catch(() => js(`document.querySelector('#sheet').close()`));
  await click('[data-page=ajustes]'); await click('[data-act=deskOn]'); await until(`S.settings.desk&&document.querySelector('[data-page=comissoes]')`, 'ligar'); ok(true, 'ligar: volta na hora');
  await click('[data-page=comissoes]'); await until(`S.desk&&!S.desk.reading&&S.desk.at`, 'lê de novo ao ligar', 70000);
  await js(`document.querySelector('[data-page=comissoes]').scrollIntoView()`);

  // ---------------------------------------------------------------- signing out: nothing is left for the next account
  await js(`call('accountDisconnect',{network:'vgen'})`);
  await until(`!S.desk&&!document.querySelector('[data-page=comissoes]')&&document.querySelector('#bar h1').textContent==='Avisos'`, 'saiu', 15000);
  ok(true, 'saiu da conta: "Comissões" some do menu e a tela volta para Avisos');
  const st = JSON.parse(fs.readFileSync(path.join(data, 'avisante-estado.json'), 'utf8'));
  ok(st.desk.list === null && Object.keys(st.vgen.waits || {}).length === 0, 'a lista de comissões e quem esperava resposta saem do disco');
  ok(await js(`call('deskOpen').then(()=>1,()=>1)`) && await js(`call('snapshot').then(s=>s.desk===null)`), 'sem conta, nada de comissões chega à tela');
  size(960, 760); await settle(win); fs.writeFileSync(path.join(out, `${pad(++n)}-sem-conta-pt-960.png`), (await cap(win)).toPNG());

  console.log(problems.length ? 'PROBLEMAS:\n' + [...new Set(problems)].join('\n') : 'sem erros de console nem de layout');
  clearTimeout(timeout); app.exit(problems.length ? 1 : 0);
})().catch((e) => { console.log('FALHOU:', e.stack); app.exit(1); });
