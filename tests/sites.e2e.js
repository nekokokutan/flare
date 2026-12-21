// Testa a leitura genérica e o vigia das guias, com páginas de mentira e com uma página real que muda sozinha.
// Uso: electron tests/sites.e2e.js
const { app, session, BrowserWindow, webContents } = require('electron');
const fs = require('fs'), os = require('os'), path = require('path');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'avisante-sites-')));
app.commandLine.appendSwitch('mute-audio');
app.on('window-all-closed', () => {}); // a janela de teste fecha; o app segue
const nets = require('../src/sources');
const { createSite } = require('../src/site-window');
const { scanPage, unread, classify } = require('../src/sources/scan');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(() => { console.log('FALHOU: demorou demais'); app.exit(1); }, 55000);
const ok = (c, m) => { if (!c) throw new Error(m); console.log('ok', m); };

// Três sites com visuais bem diferentes, nenhum com seletor conhecido pelo app.
const nav = '<nav><a href="/home">Início</a><a href="/notifications">Notificações <span>4</span></a><a href="/messages" aria-label="Mensagens">Mensagens <span>2</span></a></nav>';
const xCell = (i, t) => `<div class="css-1dbjc4n r-${i % 3}"><article><img src="https://pbs.twimg.com/p/${i}.jpg"><a href="https://x.com/ana">Ana</a> ${t} <a href="https://x.com/ana/status/17${i}000000"><time datetime="2026-12-20T20:00:00Z">${i} h</time></a></article></div>`;
const X = `<title>(4) Notificações / X</title>${nav}<main><section><div>${[1, 2, 3, 4].map((i) => xCell(i, i === 1 ? 'respondeu: que legal!' : 'seguiu você')).join('')}</div></section></main>`;
const feedRow = (t) => `<div class="tw-feed-row"><p class="a">${t}</p><span class="b">há 2 min</span></div>`;
const TW = `<title>Feed de atividades</title><div id="root"><div class="scroll">${['Ana seguiu você', 'Bia se inscreveu no nível 1', 'Caio mandou 100 bits', 'Duda fez uma raid com 12 espectadores'].map(feedRow).join('')}</div></div>`;
const IG = `<title>Instagram</title><div role="navigation"><a href="/direct/inbox/"><svg aria-label="Direct"></svg><span>3</span></a><a href="#" role="link" aria-label="Notificações"><span>1</span></a></div><main><p>Feed</p></main>`;

app.whenReady().then(async () => {
  // 1) Leitura genérica em páginas de mentira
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

  // 2) Página real, que muda sozinha: Mudanças recentes da Wikipédia.
  await w.loadURL('https://pt.wikipedia.org/wiki/Especial:Mudan%C3%A7as_recentes?hidebots=1&limit=50&days=1&enhanced=0').catch(() => {});
  await sleep(2500);
  const real = await w.webContents.executeJavaScript(`(${scanPage})()`);
  ok(real.items.length >= 20 && real.items.every((i) => i.key.length > 10), `página real: achou a lista sozinho (${real.items.length} itens)`);
  w.destroy();

  // 3) Login e vigia, com o site servido por um protocolo local e um relógio de mentira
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
  fake += 31 * 60000; // meia hora sem sinal de vida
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
