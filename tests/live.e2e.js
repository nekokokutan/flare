// Alert inside the stream, end to end: turn on, art, the OBS page in a hidden browser, public alerts only, new link, off. PT and EN, wide and narrow.
// Usage: electron tests/live.e2e.js <output-folder>. Hidden and muted; nothing outside 127.0.0.1 is reached and OBS is not opened.
const { app, BrowserWindow } = require('electron');
process.on('uncaughtException', (e) => { console.log('ERRO', e.stack || String(e)); process.exit(1); });
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const out = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'flare-live-fotos-'));
fs.mkdirSync(out, { recursive: true });
process.env.AVISANTE_TEST = '1';
const data = process.env.VGEN_NOTIFIER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'flare-live-e2e-'));
process.on('exit', () => { try { fs.rmSync(data, { recursive: true, force: true }); } catch {} });
const ev = (on = true) => ({ on, channelId: '', mention: '' });
const nets = require('../src/sources');
nets.page.again = 300;
// Twitch read by a made-up list; a watched page on a fake local shop.
let follows = [];
nets.twitch.poll = async () => follows;
const site = { price: 'R$ 199' };
const shop = () => `<html><head><title>Caneca</title></head><body><main><h1>Caneca</h1><p>Por ${site.price}</p><p>Linha um da página</p><p>Linha dois da página</p><p>Caneca de cerâmica pintada à mão, com um dragão verde que dá a volta inteira na alça.</p><p>Cabe 350 ml de café, chá ou chocolate quente e pode ir ao micro-ondas e à lava-louças.</p><p>Feita sob encomenda por uma artista independente; cada peça sai um pouco diferente da outra.</p><p>Enviamos para todo o Brasil em caixa reforçada, com código de rastreio por e-mail.</p></main></body></html>`;
const srv = http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end(shop()); });
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => { if (/^http:\/\/127\.0\.0\.1:\d+\//.test(String(u))) return realFetch(u, o); throw new TypeError('sem internet no teste'); };
app.commandLine.appendSwitch('mute-audio');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const timeout = setTimeout(() => { console.log('FALHOU: passou do tempo'); app.exit(1); }, 240000);
const status = (url) => new Promise((resolve) => { http.get(url, (s) => { s.resume(); resolve(s.statusCode); }).on('error', (e) => resolve(e.code)); });

(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const shopUrl = `http://127.0.0.1:${srv.address().port}/caneca`;
  fs.writeFileSync(path.join(data, 'avisante.json'), JSON.stringify({ version: 2, started: true, autoUpdate: false, channels: [], screen: { on: true, sound: '', stay: 0 }, sources: [
    { id: 'tttttttttttt', network: 'twitch', enabled: true, pc: true, group: true, target: { id: 'lumalua', name: 'Luma Lua', handle: 'lumalua', url: 'https://www.twitch.tv/lumalua' }, events: { live: ev(), follow: ev(), sub: ev(false), bits: ev(false), raid: ev() } },
    { id: 'pppppppppppp', network: 'page', enabled: true, pc: true, target: { id: shopUrl, name: 'Caneca', url: shopUrl }, events: { price: ev(), change: ev(false) } },
  ] }));
  // Signed in to Twitch as the channel owner (cookies of a made-up login in the test partition): followers, subs, bits and raids show in the sheet.
  app.whenReady().then(async () => { const tw = require('electron').session.fromPartition('persist:twitch'); for (const [name, value] of [['login', 'lumalua'], ['auth-token', 'teste']]) await tw.cookies.set({ url: 'https://www.twitch.tv/', domain: '.twitch.tv', name, value, expirationDate: Date.now() / 1000 + 3600 }); });
  require('../src/main.js');
  await app.whenReady();
  let win; while (!(win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('index.html')) || null)) await sleep(50);
  const problems = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error') problems.push('console: ' + e.message); });
  if (win.webContents.isLoading()) await new Promise((r) => win.webContents.once('did-finish-load', r));
  const js = (c, w = win) => w.webContents.executeJavaScript(c, true);
  const until = async (c, what, ms = 10000, w = win) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(`!!(${c})`, w)) return; await sleep(80); } throw new Error('não aconteceu: ' + what); };
  const click = (sel) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)throw new Error('sem '+${JSON.stringify(sel)});e.scrollIntoView({block:'center'});e.click()})()`);
  const cap = async (w = win) => { for (let i = 0; ; i++) try { return await w.webContents.capturePage(undefined, { stayHidden: true }); } catch (e) { if (i > 8) throw e; await sleep(120); } };
  const settle = async (w = win, n = 6) => { for (let i = 0; i < n; i++) { await cap(w); await sleep(90); } };
  let shot = 0; const pad = (x) => String(x).padStart(2, '0');
  const save = async (name, w = win) => { await settle(w); fs.writeFileSync(path.join(out, `${pad(++shot)}-${name}.png`), (await cap(w)).toPNG()); };
  const ok = (c, m) => { if (!c) throw new Error(m); console.log('ok', m); };
  const size = (w, h) => win.setContentSize(w + 48, h + 48);
  const disk = () => JSON.parse(fs.readFileSync(path.join(data, 'avisante.json'), 'utf8'));
  const check = async () => { await js(`call('checkNow')`); await sleep(300); await until(`!S.checking`, 'leitura', 20000); await sleep(500); };
  const showCard = () => js(`document.querySelector('[data-key=live]').scrollIntoView({block:'start'})`);
  const layout = () => js(`(()=>{const o=[],c=document.querySelector('#main [data-key=live]').getBoundingClientRect();for(const e of document.querySelectorAll('#main [data-key=live] .btn,#main [data-key=live] input,#main [data-key=live] .switch')){const r=e.getBoundingClientRect();if(r.right>c.right+1||r.left<c.left-1)o.push('fora do cartão: '+(e.textContent||e.dataset.act||e.value))}if(document.querySelector('#main').scrollWidth>document.querySelector('#main').clientWidth+1)o.push('rolagem de lado');return o})()`);

  size(960, 760);
  await until(`typeof S==='object' && S && S.sources.length===2`, 'tela pronta');
  await until(`S.sources.every(s=>s.status&&s.status.ok)`, 'primeiras leituras', 20000);
  await click('[data-act=go][data-page=naTela]');
  await until(`document.querySelector('[data-key=live]')`, 'cartão da live');
  // Found without scrolling: the card title is inside the first screen of "On screen".
  await js(`document.querySelector('#main').scrollTop=0`); await sleep(150);
  const where = await js(`(()=>{const m=document.querySelector('#main').getBoundingClientRect(),t=document.querySelector('[data-key=t-live]').getBoundingClientRect(),c=document.querySelector('[data-key=live]').getBoundingClientRect();return {title:Math.round(t.top-m.top),card:Math.round(c.bottom-m.top),view:Math.round(m.height)}})()`);
  ok(where.card <= where.view, `cartão inteiro sem rolar: título a ${where.title} px, fim a ${where.card} px, janela de ${where.view} px`);
  await save('live-sem-rolar-pt-960');
  ok(await js(`document.querySelector('[data-key=live] [data-act=liveOn]').getAttribute('aria-checked')==='false'&&!document.querySelector('[data-key=live-link]')`), 'vem desligado, sem link');
  ok(disk().live?.on !== true, 'desligado no disco');
  ok(await js(`document.querySelector('[data-key=live]').textContent.includes('Mensagens privadas, DMs e e-mails nunca aparecem.')`), 'a tela diz o que nunca aparece');
  await showCard(); await save('live-desligado-pt-960');

  // ---- turn on
  await click('[data-key=live] [data-act=liveOn]');
  await until(`document.querySelector('[data-key=live-link]')?.value`, 'link');
  const link = await js(`document.querySelector('[data-key=live-link]').value`);
  ok(/^http:\/\/127\.0\.0\.1:\d+\/live\/[\w-]{24,}$/.test(link), 'link só em 127.0.0.1, com código: ' + link.replace(/live\/.*/, 'live/…'));
  ok(disk().live.on === true && disk().live.token.length >= 24, 'ligado e código guardado neste PC');
  ok(await js(`document.querySelector('[data-key=live]').textContent.includes('Ainda não aberto no OBS')`), 'diz que o OBS ainda não abriu');
  // Art: the app icon (a PNG) and a made-up 1x1 GIF.
  const gif = path.join(data, 'teste.gif'); fs.writeFileSync(gif, Buffer.from('R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64'));
  await js(`call('liveArt',{file:${JSON.stringify(gif)}})`); await sleep(300);
  ok(disk().live.art === 'arte-live.gif', 'GIF aceito como arte');
  const artShown = `document.querySelector('[data-key=live] .art')&&document.querySelector('[data-key=live] [data-act=liveArtClear]')`;
  await until(artShown, 'GIF: miniatura e Tirar');
  ok(await js(`document.querySelector('[data-key=live] img.art')?.src.startsWith('data:image/gif')`), 'GIF: a miniatura é o próprio GIF');
  await showCard(); await save('live-arte-gif-pt-960');
  const webp = path.join(data, 'teste.webp'); fs.writeFileSync(webp, Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64'));
  await js(`call('liveArt',{file:${JSON.stringify(webp)}})`); await sleep(300);
  ok(disk().live.art === 'arte-live.webp' && !fs.existsSync(path.join(data, 'arte-live.gif')), 'WEBP aceito, o GIF saiu');
  await until(artShown + `&&document.querySelector('[data-key=live] img.art')?.src.startsWith('data:image/webp')`, 'WEBP: miniatura e Tirar');
  ok(true, 'WEBP: miniatura e Tirar');
  // A big GIF (over 150 KB): no inline copy, but the screen still shows there is art and can remove it.
  const big = path.join(data, 'grande.gif'); fs.writeFileSync(big, Buffer.concat([Buffer.from('R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64'), Buffer.alloc(300 * 1024)]));
  await js(`call('liveArt',{file:${JSON.stringify(big)}})`); await sleep(500);
  ok(disk().live.art === 'arte-live.gif', 'GIF grande aceito');
  await until(artShown, 'GIF grande: miniatura e Tirar');
  ok(true, 'GIF grande: ' + (await js(`document.querySelector('[data-key=live] .art').tagName`)) + ' no lugar da miniatura, com Tirar');
  // Remove: the file goes away.
  await click('[data-key=live] [data-act=liveArtClear]');
  await until(`!document.querySelector('[data-key=live] .art')&&!document.querySelector('[data-key=live] [data-act=liveArtClear]')`, 'Tirar');
  ok(disk().live.art === '' && !fs.readdirSync(data).some((f) => f.startsWith('arte-live.')), 'Tirar apaga o arquivo da arte');
  const png = path.join(__dirname, '..', 'build', 'icon.png');
  await js(`call('liveArt',{file:${JSON.stringify(png)}})`); await sleep(300);
  await js(`call('liveArt',{file:${JSON.stringify(gif)}})`); await sleep(300);
  await js(`call('liveArt',{file:${JSON.stringify(png)}})`); await sleep(300);
  ok(disk().live.art === 'arte-live.png' && !fs.existsSync(path.join(data, 'arte-live.gif')), 'trocar a arte apaga a antiga');
  const bad = await js(`call('liveArt',{file:${JSON.stringify(path.join(data, 'avisante.json'))}}).then(()=>'',e=>e.message)`);
  ok(/não abriu/.test(bad), 'arquivo que não é imagem é recusado: ' + bad);
  await until(`document.querySelector('[data-key=live] img.art')`, 'miniatura da arte');
  problems.push(...(await layout()));
  await showCard(); await save('live-ligado-pt-960');

  // ---- the OBS page, in a hidden browser
  const obs = new BrowserWindow({ show: false, width: 800, height: 200, transparent: true, frame: false, webPreferences: { sandbox: true, contextIsolation: true } });
  await obs.loadURL(link);
  await sleep(500);
  await js(`window.got=[];es.addEventListener('alert',e=>got.push(JSON.parse(e.data).title))`, obs);
  await until(`document.querySelector('[data-key=live]').textContent.includes('Aberto no OBS agora')`, 'a tela vê que o OBS abriu');
  ok(true, 'com a página aberta, a tela diz "Aberto no OBS agora"');
  let n = 0; const f = (who) => ({ event: 'follow', id: 'f' + ++n, title: `${who} seguiu`, handle: who.toLowerCase() });
  follows = [f('Bia'), f('Caio'), f('Duda')];
  site.price = 'R$ 149';
  await check();
  await until(`got.length>=1`, 'aviso na página do OBS', 8000, obs);
  await sleep(1200);
  const got1 = await js(`got`, obs);
  ok(JSON.stringify(got1) === JSON.stringify(['3 seguidores novos']), 'na live: os 3 seguidores juntos; o preço da página vigiada não foi: ' + JSON.stringify(got1));
  ok(await js(`S.activity.some(a=>a.title==='Caneca — Preço caiu: R$ 199 → R$ 149')`), 'o preço chegou na tela do PC (histórico), só não na live');
  ok(await js(`document.getElementById('t').textContent==='3 seguidores novos'&&!document.getElementById('art').hidden`, obs), 'a página mostra o título e a arte');
  ok(!(await js(`document.body.innerText`, obs)).includes('Bia seguiu'), 'sem o texto do aviso');
  await save('obs-pagina-aviso', obs);
  // Test button: reaches the open page.
  await click('[data-key=live] [data-act=liveTest]');
  await until(`got.includes('Ana começou a seguir você')`, 'teste na live', 8000, obs);
  ok(true, 'Testar manda para a página aberta');

  // ---- each alert chooses: "On stream (OBS)" in Where to alert
  const sheetOpen = async (id) => { await click('[data-act=go][data-page=avisos]'); await until(`document.querySelector('[data-act=edit][data-id=${id}]')`, 'lista'); await click(`[data-act=edit][data-id=${id}]`); await until(`document.querySelector('#sheet [data-key=onde]')`, 'folha'); await sleep(300); };
  await js(`call('siteStatus',{network:'twitch'})`);
  await until(`S.accounts.twitch&&S.sources[0].target.own`, 'conta da Twitch (inventada) entrou', 15000);
  await click('[data-act=go][data-page=avisos]'); await until(`document.querySelector('[data-key=tttttttttttt]')`, 'lista');
  ok(await js(`!!document.querySelector('[data-key=tttttttttttt] [data-key=na-live]')`), 'na lista, o aviso da Twitch mostra que vai para a live');
  await save('lista-com-live-pt');
  await sheetOpen('tttttttttttt');
  const lrow = '#sheet [data-key=onde] [data-key=obs]';
  ok(await js(`!!document.querySelector('${lrow}')`), '"Na live (OBS)" aparece em Onde avisar, junto de tela e Discord');
  const flags = () => js(`Object.fromEntries([...document.querySelectorAll('${lrow} [data-act=evLive]')].map(b=>[b.dataset.ev,b.getAttribute('aria-checked')==='true']))`);
  const f1 = await flags();
  ok(await js(`document.querySelector('${lrow} [data-act=whereLive]').getAttribute('aria-checked')==='true'`) && f1.follow === true && f1.raid === true && f1.live === false, 'de fábrica: seguidores e raids da própria conta ligados, "entrou ao vivo" desligado: ' + JSON.stringify(f1));
  await js(`document.querySelector('${lrow}').scrollIntoView({block:'center'})`); await save('folha-onde-avisar-live-pt');
  // Only followers, and only on stream: raid off, screen off.
  await click(`${lrow} [data-act=evLive][data-ev=raid]`);
  await click('#sheet [data-act=wherePc]');
  await sleep(200);
  ok(await js(`!document.querySelector('#sheet .err, #sheet [role=alert]')?.textContent`), 'sem "Escolha onde avisar": a live basta');
  await save('folha-so-seguidores-so-live-pt');
  await click('#sheet [data-act=saveSource]'); await sleep(300);
  const lost = await js(`document.querySelector('#sheet .err').textContent`);
  ok(/Sem lugar para avisar: Entrou ao vivo, Raid\./.test(lost), 'sem tela e sem Discord, a folha diz quais tipos ficaram sem lugar: ' + lost);
  await save('folha-tipos-sem-lugar-pt');
  await click('#sheet [data-act=ev][data-ev=live]'); await click('#sheet [data-act=ev][data-ev=raid]');
  await click('#sheet [data-act=saveSource]');
  await until(`!document.querySelector('#sheet').open`, 'salvou');
  const tw = disk().sources.find((x) => x.id === 'tttttttttttt');
  ok(tw.pc === false && tw.events.follow.live === true && tw.events.raid.live === false && tw.events.live.live === false && !tw.events.raid.on && !tw.events.live.on, 'no disco: só seguidores na live, tela desligada');
  ok(!(await js(`S.sources[0].status&&S.sources[0].status.kind==='where'`)), 'a lista não reclama de "onde avisar"');
  const shownBefore = await js(`S.activity.filter(a=>/na tela/.test(JSON.stringify(a))).length`);
  follows = [f('Gabi'), { event: 'raid', id: 'r9', title: 'Hugo deu raid com 12' }, { event: 'live', id: 'l9', title: 'Luma Lua está ao vivo', live: true }];
  const gotBefore = (await js(`got`, obs)).length;
  await check(); await sleep(1500);
  const got2 = (await js(`got`, obs)).slice(gotBefore);
  ok(JSON.stringify(got2) === JSON.stringify(['Gabi seguiu']), 'com a tela e o Discord desligados, só o seguidor chegou na live: ' + JSON.stringify(got2));
  await save('obs-so-seguidor', obs);
  // Do not disturb on: the stream keeps getting alerts (that is what the user wants), and the page says so in one sentence.
  await js(`call('quietSet',{now:true})`); await until(`S.settings.quiet.now`, 'Não perturbe ligado');
  const gotDnd = (await js(`got`, obs)).length;
  follows = [f('Iara')];
  await check(); await sleep(1500);
  ok(JSON.stringify((await js(`got`, obs)).slice(gotDnd)) === JSON.stringify(['Iara seguiu']), 'com o Não perturbe ligado, o seguidor chegou na live');
  await click('[data-act=go][data-page=quieto]'); await until(`document.querySelector('[data-key=agora-s]')`, 'página do Não perturbe');
  ok(await js(`document.querySelector('[data-key=agora-s]').textContent==='Nada aparece no PC. O Discord e o aviso na live (OBS) continuam.'`), 'a página do Não perturbe diz, em uma frase, que a live continua');
  await save('nao-perturbe-live-pt');
  await js(`call('quietSet',{now:false})`); await until(`!S.settings.quiet.now`, 'Não perturbe desligado');
  // An alert with no public type (the watched page) has no stream switch.
  await sheetOpen('pppppppppppp');
  ok(!(await js(`!!document.querySelector('${lrow}')`)), 'página vigiada: sem "Na live (OBS)"');
  await click('#sheet [data-act=close]'); await sleep(300);
  await click('[data-act=go][data-page=naTela]'); await until(`document.querySelector('[data-key=live] [data-key=vai-tttttttttttt]')`, 'volta ao cartão');
  ok(await js(`document.querySelector('[data-key=vai-tttttttttttt]').innerText.includes('Novo seguidor')&&!document.querySelector('[data-key=vai-pppppppppppp]')`), 'o cartão lista o que vai para a live: Luma Lua, Novo seguidor');
  await showCard(); await save('live-cartao-lista-pt-960');
  // ---- new link: the old one stops at once
  await click('[data-key=live] [data-act=liveRenew]');
  await until(`document.querySelector('#alert').open`, 'Novo link pergunta antes');
  ok(await js(`document.querySelector('#alert').innerText.includes('para de funcionar no OBS')`), 'Novo link pergunta e diz que o link de agora para no OBS');
  await save('live-novo-link-pergunta');
  await js(`document.querySelector('#alert button[value=n]').click()`); await sleep(400);
  ok(await js(`document.querySelector('[data-key=live-link]').value===${JSON.stringify(link)}`) && await status(link) === 200, 'Cancelar: o link continua o mesmo e funcionando');
  await click('[data-key=live] [data-act=liveRenew]');
  await until(`document.querySelector('#alert').open`, 'pergunta de novo');
  await js(`document.querySelector('#alert button[value=y]').click()`);
  await until(`document.querySelector('[data-key=live-link]').value!==${JSON.stringify(link)}`, 'link novo');
  const link2 = await js(`document.querySelector('[data-key=live-link]').value`);
  ok(await status(link) === 404 && await status(link2) === 200, 'link velho dá 404, o novo abre');
  const before = (await js(`got`, obs)).length;
  await js(`call('liveTest')`); await sleep(1500);
  ok((await js(`got`, obs)).length === before, 'a página com o link velho não recebe mais nada');
  obs.destroy();
  await until(`document.querySelector('[data-key=live]').textContent.includes('Ainda não aberto no OBS')`, 'a tela vê que fechou');

  // ---- EN, 640
  await js(`call('settings',{lang:'en'})`); await until(`S.lang==='en'`, 'inglês');
  size(640, 520); await sleep(300);
  ok(await js(`(()=>{const t=document.querySelector('[data-key=live]').innerText;return t.includes('On stream')||document.body.innerText.includes('On stream (OBS)')})()`) && await js(`document.querySelector('[data-key=live]').innerText.includes('Private messages, DMs and e-mails never show.')`), 'EN: textos do cartão');
  ok(!(await js(`/Aviso|Arte|Novo link|Copiar|Testar|Mensagens/.test(document.querySelector('[data-key=live]').innerText)`)), 'EN: sem português no cartão');
  problems.push(...(await layout()));
  await showCard(); await save('live-ligado-en-640');
  await sheetOpen('tttttttttttt');
  ok(await js(`document.querySelector('${lrow}').innerText.includes('On stream (OBS)')&&!/Na live|Novo seguidor/.test(document.querySelector('${lrow}').innerText)`), 'EN: "On stream (OBS)" na folha, sem português');
  await js(`document.querySelector('${lrow}').scrollIntoView({block:'center'})`); await save('folha-onde-avisar-live-en-640');
  await click('#sheet [data-act=close]'); await sleep(300); await click('[data-act=go][data-page=naTela]'); await until(`document.querySelector('[data-key=live]')`, 'volta ao cartão');

  // ---- off: nothing answers
  await click('[data-key=live] [data-act=liveOn]');
  await until(`!document.querySelector('[data-key=live-link]')`, 'desligou');
  ok(await status(link2) === 'ECONNREFUSED', 'desligado: o endereço nem responde');
  await sheetOpen('tttttttttttt');
  ok(!(await js(`!!document.querySelector('${lrow}')`)), 'função desligada: "Na live (OBS)" some da folha');
  await click('#sheet [data-act=close]'); await sleep(300); await click('[data-act=go][data-page=naTela]'); await until(`document.querySelector('[data-key=live]')`, 'volta ao cartão');
  await showCard(); await save('live-desligado-en-640');

  // ---- port taken by another program while Flare was off: turning on uses another port and says so on screen
  const squat = async (port) => { const sv = http.createServer().listen(port, '127.0.0.1'); await new Promise((r) => sv.once('listening', r)); return sv; };
  const portOf = (u) => +new URL(u).port;
  const busy1 = await squat(portOf(link2));
  await js(`call('settings',{lang:'pt'})`); await until(`S.lang==='pt'`, 'português'); size(960, 760);
  await click('[data-key=live] [data-act=liveOn]');
  await until(`document.querySelector('[data-key=live-link]')?.value`, 'religou');
  const link3 = await js(`document.querySelector('[data-key=live-link]').value`);
  ok(portOf(link3) !== portOf(link2), `porta ${portOf(link2)} ocupada por outro programa: o Flare usou a ${portOf(link3)}`);
  await until(`document.querySelector('[data-key=live] [data-key=porta]')`, 'aviso da porta na tela');
  ok(await js(`document.querySelector('[data-key=porta]').innerText.includes('A porta ${portOf(link2)} estava ocupada')`) && disk().live.moved === portOf(link2), 'a tela avisa que o link mudou e por quê');
  await showCard(); await save('live-porta-ocupada-pt-960');
  const obs3 = new BrowserWindow({ show: false, width: 800, height: 200, transparent: true, frame: false, webPreferences: { sandbox: true, contextIsolation: true } });
  await obs3.loadURL(link3);
  await until(`!document.querySelector('[data-key=porta]')`, 'o aviso some quando o OBS abre o link novo');
  ok(disk().live.moved === 0, 'o OBS abriu o link novo: o aviso some sozinho');
  obs3.destroy(); busy1.close();
  // Again, and this time the user dismisses it.
  await click('[data-key=live] [data-act=liveOn]'); await until(`!document.querySelector('[data-key=live-link]')`, 'desligou');
  const busy2 = await squat(portOf(link3));
  await click('[data-key=live] [data-act=liveOn]');
  await until(`document.querySelector('[data-key=live] [data-key=porta]')`, 'aviso da porta de novo');
  await js(`call('settings',{lang:'en'})`); await until(`S.lang==='en'`, 'inglês'); size(640, 520); await sleep(300);
  ok(await js(`document.querySelector('[data-key=porta]').innerText.includes('was taken by another program')`), 'EN: aviso da porta em inglês');
  await click('[data-act=go][data-page=quieto]'); await until(`document.querySelector('[data-key=agora-s]')`, 'Não perturbe em inglês');
  ok(await js(`document.querySelector('[data-key=agora-s]').textContent==='Nothing shows on the PC. Discord and the stream alert (OBS) keep going.'`), 'EN: a frase do Não perturbe');
  await save('nao-perturbe-live-en-640');
  await click('[data-act=go][data-page=naTela]'); await until(`document.querySelector('[data-key=live] [data-key=porta]')`, 'volta ao cartão');
  problems.push(...(await layout()));
  await showCard(); await save('live-porta-ocupada-en-640');
  await click('[data-key=live] [data-act=liveMovedOk]');
  await until(`!document.querySelector('[data-key=porta]')`, 'Entendi');
  ok(disk().live.moved === 0, '"Entendi" tira o aviso');
  busy2.close();
  await click('[data-key=live] [data-act=liveOn]'); await until(`!document.querySelector('[data-key=live-link]')`, 'desligou no fim');

  ok(!problems.length, 'sem erros de console nem de layout: ' + problems.join(' / '));
  console.log('FIM OK');
  clearTimeout(timeout); srv.close(); app.exit(0);
})().catch((e) => { console.log('FALHOU', e.stack || String(e)); app.exit(1); });
