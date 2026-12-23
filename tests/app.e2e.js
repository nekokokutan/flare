// Opens the real app, hidden and muted, and drives the screen with clicks.
// Usage: electron tests/app.e2e.js <output-folder>
// Discord is a local server; YouTube and Bluesky are the real sites.
const { app, BrowserWindow, nativeTheme, Tray } = require('electron');
process.on('uncaughtException', (e) => { console.log('ERRO', e.stack || String(e)); process.exit(1); }); // test error: console only, never a window on screen
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const out = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'flare-fotos-'));
fs.mkdirSync(out, { recursive: true });
process.env.AVISANTE_TEST = '1';
process.env.VGEN_NOTIFIER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'avisante-e2e-'));
app.commandLine.appendSwitch('mute-audio');
nativeTheme.themeSource = 'light'; // light Windows: the app must stay dark
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const got = [], patched = [];
const dead = new Set();
const srv = http.createServer((q, s) => {
  let b = '';
  q.on('data', (c) => (b += c));
  q.on('end', () => {
    if (dead.has(q.url.split('?')[0])) { s.writeHead(404); return s.end('{}'); }
    if (q.method === 'GET') { s.writeHead(200, { 'content-type': 'application/json' }); return s.end('{"name":"Gancho"}'); }
    if (q.method === 'PATCH') { patched.push({ url: q.url, body: JSON.parse(b) }); s.writeHead(200, { 'content-type': 'application/json' }); return s.end('{}'); }
    got.push({ url: q.url.split('?')[0], query: q.url.split('?')[1] || '', body: JSON.parse(b) }); s.writeHead(204); s.end();
  });
});
const timeout = setTimeout(() => { console.log('FALHOU: passou de 75 s'); app.exit(1); }, 330000);

(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  require('../src/main.js');
  await app.whenReady();
  let win;
  while (!(win = BrowserWindow.getAllWindows()[0])) await sleep(50);
  const problems = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') { problems.push(e.message); console.log('CONSOLE', e.message); } });
  if (win.webContents.isLoading()) await new Promise((r) => win.webContents.once('did-finish-load', r));
  const js = (c) => win.webContents.executeJavaScript(c, true);
  const until = async (c, what, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(`!!(${c})`)) return; await sleep(60); } throw new Error('não aconteceu: ' + what + ' | erro na tela: ' + await js(`document.querySelector('.sf .err')?.textContent`)); };
  const click = (sel) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)throw new Error('sem '+${JSON.stringify(sel)});e.click()})()`);
  const type = (sel, v) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  const choose = (sel, label) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});const o=[...e.options].find(o=>o.textContent===${JSON.stringify(label)});if(!o)throw new Error('sem opção '+${JSON.stringify(label)});e.value=o.value;e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  let n = 0;
  async function cap() {
    for (let i = 0; ; i++) try { return await win.webContents.capturePage(undefined, { stayHidden: true }); } catch (e) { if (i > 8) throw e; await sleep(120); }
  }
  async function shot(name, w = 960, h = 760) {
    win.setContentSize(w + 48, h + 48); // + the room for the frame shadow
    // A hidden window only draws when captured: extra captures let the animation finish.
    await sleep(150);
    for (let i = 0; i < 4; i++) { await cap(); await sleep(170); }
    const over = await js(`(()=>{const o=[];for(const e of document.querySelectorAll('body *')){const r=e.getBoundingClientRect();if(!r.width||e.closest('#toast,.switch')||e.matches('.demo,canvas.fx'))continue;if(e.classList.contains('line')&&e.querySelector('.switch'))continue; /* área de clique da chave */ if(r.right>innerWidth+1)o.push(e.className||e.tagName);if(e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).overflowX==='visible'&&e.clientWidth&&!['SPAN','svg'].includes(e.tagName))o.push('vaza:'+(e.className||e.tagName))}return [...new Set(o)]})()`);
    if (over.length) problems.push(`${name} ${w}px: ${over.join(', ')}`);
    fs.writeFileSync(path.join(out, `${String(++n).padStart(2, '0')}-${name}-${w}.png`), (await cap()).toPNG());
  }
  const ok = (c, m) => { if (!c) throw new Error(m); console.log('ok', m); };

  await until(`document.querySelector('.empty')`, 'tela vazia');
  await shot('vazio');
  ok(await js(`matchMedia('(prefers-color-scheme: dark)').matches`), 'escuro mesmo com o Windows claro');
  // Factory state, without alerts: everything about the on-screen alert is already visible
  await click('[data-page=naTela]'); await sleep(400);
  ok(await js(`!S.settings.screen.on&&!!document.querySelector('.mini')&&document.querySelectorAll('.spot').length===9*S.settings.displays.length&&['[data-chg=scale]','[data-chg=stay]','[data-chg=fxKind][data-k=border]','[data-chg=fxKind][data-k=glow]','[data-k=windows]','[data-chg=sound]','.demo canvas.fx'].every(q=>document.querySelector(q))&&document.querySelectorAll('.well[data-id]:not([data-net])').length===S.networks.length`), 'de fábrica, desligado: monitor, posição, tamanho, duração e todas as cores à vista');
  await shot('natela-fabrica'); await shot('natela-estreito', 640, 520); await shot('natela-largo', 1600, 900); win.setContentSize(1008, 808);
  await click('.spot.center'); await until(`S.settings.screen.on&&S.settings.screen.pos==='center'&&document.querySelector('.mini.center')`, 'liga ao escolher o lugar'); ok(true, 'clicar num lugar já liga o aviso na tela');
  await sleep(900); { const b = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('banner.html')); const a = require('electron').screen.getPrimaryDisplay().workArea, r = b.getBounds();
    ok(Math.abs(r.y + r.height / 2 - (a.y + a.height / 2)) <= 1 && Math.abs(r.x + r.width / 2 - (a.x + a.width / 2)) <= 1, 'no meio da tela, bem no centro');
    for (let i = 0; i < 8; i++) { await b.webContents.capturePage(undefined, { stayHidden: true }); await sleep(100); } fs.writeFileSync(path.join(out, '94-meio.png'), (await b.webContents.capturePage(undefined, { stayHidden: true })).toPNG());
    ok(await b.webContents.executeJavaScript(`(()=>{const r=document.querySelector('.slot.in .ban').getBoundingClientRect();return Math.abs(r.top+r.height/2-innerHeight/2)<3})()`), 'o aviso fica centralizado'); b.destroy(); }
  await shot('natela-meio');
  await js(`call('settings',{screen:{pos:'top',on:false}})`); await sleep(200); await js(`call('settings',{screen:{on:false}})`); await until('!S.settings.screen.on', 'volta ao de fábrica'); await click('[data-page=avisos]'); await until(`document.querySelector('.empty')`, 'vazio');
  await click('[data-act=add]'); await until(`document.querySelector('.grid')`, 'redes');
  await shot('redes');
  // First use: picks YouTube without any channel
  await click('[data-act=pick][data-id=youtube]'); await until(`document.querySelector('[name=q]')`, 'busca');
  ok(await js(`document.activeElement.name==='q'`), 'o campo de busca já vem com foco');
  await type('[name=q]', '@canal-que-nao-existe-918273'); await click('.sf .main'); await until(`document.querySelector('.sf .err').textContent`, 'erro de busca');
  await shot('busca-erro');
  await type('[name=q]', '@YouTube'); await click('.sf .main'); await until(`document.querySelector('.ev')`, 'tipos de aviso');
  // Without Discord: ready to alert on screen, and can be tested before saving
  ok(await js(`document.querySelector('[data-act=wherePc]').getAttribute('aria-checked')==='true'&&document.querySelector('[data-act=whereDc]').getAttribute('aria-checked')==='false'`), 'sem Discord: o aviso já vem na tela do PC');
  await shot('novo-sem-discord');
  const pageOf = (f) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes(f));
  await click('[data-act=draftTest]'); for (let i = 0; i < 60 && !pageOf('banner.html'); i++) await sleep(50); { const t0 = Date.now(), up = () => pageOf('banner.html')?.webContents.executeJavaScript(`document.querySelectorAll('.slot').length`).catch(() => 0); while (Date.now() - t0 < 6000 && !(await up())) await sleep(50); console.log('aviso em', Date.now() - t0, 'ms'); }
  ok(await pageOf('banner.html').webContents.executeJavaScript(`document.querySelectorAll('.slot').length===1`) && !got.length, 'testar antes de salvar: aparece na tela'); pageOf('banner.html').destroy();
  await click('[data-act=wherePc]'); await until(`document.querySelector('[data-act=wherePc]').getAttribute('aria-checked')==='false'`, 'desliga a tela'); await click('[data-act=saveSource]'); await until(`document.querySelector('.sf .err').textContent==='Escolha onde avisar.'`, 'pede onde'); ok(true, 'sem lugar nenhum, diz o que falta');
  await click('[data-act=wherePc]'); await click('[data-act=saveSource]'); await until(`document.querySelector('section.card')&&!document.querySelector('#sheet').open`, 'salvo sem Discord');
  await until(`S.sources[0].pc&&S.settings.screen.on&&S.sources[0].status?.ok`, 'lida', 15000); ok(true, 'aviso criado e lido sem nenhum canal do Discord'); await shot('lista-so-tela');
  await js(`(()=>{const x=S.sources[0];window.__id=x.id})()`);
  // Turning on Discord without a channel: leads to pasting the link
  await click('section.card [data-act=edit]'); await until(`document.querySelector('[data-act=whereDc]')`, 'editar'); await click('[data-act=whereDc]'); await until(`document.querySelector('[name=url]')`, 'novo canal');
  await shot('novo-canal');
  await click('[data-act=back]'); await until(`document.querySelector('[data-act=whereDc]')`, 'volta'); ok(await js(`document.querySelector('[data-act=whereDc]').getAttribute('aria-checked')==='false'`), 'voltar sem colar: Discord continua desligado'); await click('[data-act=whereDc]'); await until(`document.querySelector('[name=url]')`, 'novo canal');
  await type('[name=url]', 'https://google.com'); await click('.sf .main'); await until(`document.querySelector('.sf .err').textContent`, 'webhook inválido');
  await type('[name=url]', base + '/videos'); await type('[name=name]', 'vídeos'); await click('.sf .main'); await until(`document.querySelector('.ev')`, 'volta aos tipos');
  ok(await js(`document.querySelector('[data-act=whereDc]').getAttribute('aria-checked')==='true'&&document.querySelector('[data-chg=dcChannel]').selectedOptions[0].textContent==='vídeos'`), 'canal criado já vem ligado e escolhido');
  ok(await js(`document.querySelectorAll('#sheet select:not([data-chg=evSound],[data-chg=evLevel])').length===1`), 'um canal só para o aviso inteiro'); await shot('editar-dois-lugares');
  // Adjust monitor, position and size without leaving the alert
  await click('[data-act=screenPage]'); await until(`document.querySelector('#sheet .mini')`, 'ajustar'); await shot('ajustar-no-aviso'); await shot('ajustar-no-aviso-estreito', 640, 520); win.setContentSize(1008, 808); await click('#sheet .spot.bottom'); await until(`S.settings.screen.pos==='bottom'&&document.querySelector('#sheet .mini.bottom')`, 'muda ali'); await click('.sf .main'); await until(`document.querySelector('[data-chg=dcChannel]')`, 'volta ao aviso'); ok(await js(`document.querySelector('[data-act=whereDc]').getAttribute('aria-checked')==='true'`), 'ajustar a tela e voltar não perde nada do aviso'); await js(`call('settings',{screen:{pos:'top'}})`);
  // One channel for each type
  await click('[data-act=split]'); await until(`document.querySelector('[data-chg=evChannel][data-ev=short]')`, 'separado');
  await choose('[data-chg=evChannel][data-ev=short]', 'Novo canal…'); await until(`document.querySelector('[name=url]')`, 'segundo canal');
  await type('[name=url]', base + '/shorts'); await type('[name=name]', 'shorts'); await click('.sf .main'); await until(`document.querySelector('.ev')`, 'volta 2');
  await click('[data-act=marks][data-ev=short]'); await until(`document.querySelector('[data-form=marks]')`, 'folha de marcar'); await click('[data-act=markFlip][data-key2=everyone]'); await click('.sf .main'); await until(`document.querySelector('.ev')`, 'volta da marcação'); ok(await js(`document.querySelector('[data-act=marks][data-ev=short]').textContent==='@everyone'`), 'marcação escolhida aparece no tipo');
  await shot('tipos'); await shot('tipos-estreito', 640, 520);
  win.setContentSize(1008, 808);
  await click('[data-act=draftTest]'); for (let i = 0; i < 100 && got.length < 2; i++) await sleep(50);
  ok(got.map((g) => g.url).sort().join() === '/shorts,/videos' && got.every((g) => !g.body.content), 'teste: um em cada canal, sem marcar ninguém'); await until(`!document.querySelector('[data-act=draftTest]').disabled`, 'fim do teste');
  await click('[data-act=saveSource]'); await until(`document.querySelector('section.card')&&!document.querySelector('#sheet').open`, 'aviso na lista');
  await until(`S.sources[0].events.short.channelId===S.channels[1].id&&S.sources[0].events.video.channelId===S.channels[0].id&&S.sources[0].events.short.mention==='everyone'&&S.sources[0].pc`, 'salvar por tipo'); ok(true, 'cada tipo salvo no seu canal'); const first = got.splice(0);
  ok(got.length === 0, 'adicionar não dispara avisos antigos');
  // Second real network
  await click('[data-act=add]'); await click('[data-act=pick][data-id=bluesky]'); await type('[name=q]', 'bsky.app'); await click('.sf .main'); await until(`document.querySelector('.ev')`, 'bluesky');
  ok(await js(`document.querySelector('[data-chg=dcChannel]').selectedOptions[0].textContent==='vídeos'&&document.querySelector('[data-act=wherePc]').getAttribute('aria-checked')==='true'`), 'segundo aviso: já vem com o canal e a tela usados antes'); await click('[data-act=saveSource]'); await until(`document.querySelectorAll('section.card').length===2&&!document.querySelector('#sheet').open`, 'dois avisos');
  await sleep(2500);
  ok(await js(`S.sources.every(s=>s.status&&s.status.ok)`), 'as duas redes reais foram lidas');
  // Reopening to edit shows the split by type
  await click('section.card:last-of-type [data-act=edit]'); await until(`document.querySelector('[data-chg=evChannel][data-ev=short]')`, 'separação guardada'); ok(await js(`document.querySelector('[data-chg=evChannel][data-ev=short]').selectedOptions[0].textContent==='shorts'`), 'editar mostra um canal por tipo');
  await js(`document.querySelector('[data-chg=evChannel][data-ev=video]').scrollIntoView({block:'center'})`); await js(`document.querySelector('[data-chg=evChannel][data-ev=video]').showPicker()`); await shot('menu'); await js(`document.activeElement.blur(); document.querySelectorAll('select').forEach(s=>s.matches(':open')&&s.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})))`);
  await click('[data-act=close]'); await sleep(3200);
  ok(!(await js(`!!document.querySelector('#page select')`)), 'a lista só mostra');
  await shot('avisos'); await shot('avisos-estreito', 640, 520); await shot('avisos-largo', 1600, 900);
  win.setContentSize(1008, 808);
  // Deleted webhook
  dead.add('/shorts');
  await click('[data-page=canais]'); await click('#page .row.chan:nth-of-type(2) [data-act=channel]'); await until(`document.querySelector('#sheet [data-act=testChannel]')`, 'folha do canal'); await click('#sheet [data-act=testChannel]'); await until(`S.channels.some(c=>c.error)`, 'canal com erro');
  await click('[data-act=close]'); await sleep(3200); await shot('contas-canais');
  await js(`S.channels.filter(c=>c.error).length`);
  await click('[data-page=atividade]'); await shot('atividade');
  await click('[data-page=contas]'); await shot('contas');
  // Disconnected account alert: its own channel and mention
  await choose('[data-chg=loginChannel]', 'vídeos'); await click('[data-act=marks][data-login]'); await until(`document.querySelector('[data-form=marks]')`, 'folha de marcar'); await click('[data-act=markFlip][data-key2=here]'); await click('.sf .main'); await until(`S.settings.loginAlert.channelId===S.channels[0].id&&S.settings.loginAlert.mention==='here'`, 'salva o aviso de login');
  let c0 = got.length; await click('[data-act=loginTest]'); while (got.length === c0) await sleep(30);
  ok(got.at(-1).url === '/videos' && !got.at(-1).body.content, 'teste do aviso de login chega no canal escolhido, sem marcar');
  await until(`document.querySelector('#toast').textContent==='Teste entregue em vídeos'`, 'mensagem de entregue'); ok(true, 'a tela diz que o teste chegou');
  await shot('teste-enviado');
  await sleep(3000); await shot('contas-marcar', 940, 820); await shot('contas-estreito', 640, 520); win.setContentSize(1008, 808);
  await click('[data-act=loginOn]'); await until(`!S.settings.loginAlert.on&&!document.querySelector('[data-chg=loginChannel]')`, 'desliga'); await click('[data-act=loginOn]'); await until('S.settings.loginAlert.on', 'liga'); ok(true, 'liga e desliga');
  await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:',',ctrlKey:true,bubbles:true}))`); ok(await js(`document.querySelector('#bar h1').textContent==='Ajustes'`), 'Ctrl+, abre Ajustes'); await click('[data-page=contas]');
  await click('[data-act=account][data-id=twitch]'); await until(`document.querySelector('[data-act=siteOpen]')`, 'conta twitch'); await shot('conta-twitch');
  ok(!(await js(`document.querySelector('#sheet input')`)), 'Twitch: entra com a conta, sem pedir Client ID');
  await click('[data-act=close]'); await sleep(250);
  await click('[data-act=account][data-id=x]'); await until(`document.querySelector('[data-act=siteOpen]')`, 'entrar no X'); await shot('conta-x');
  ok(await js(`document.querySelector('.sf .err').textContent===''`), 'nada de "false" no rodapé');
  await require('electron').session.fromPartition('persist:x').cookies.set({ url: 'https://x.com/', name: 'auth_token', value: '1', expirationDate: Date.now() / 1000 + 600 });
  await js(`call('siteStatus',{network:'x'})`); await until(`S.accounts.x&&document.querySelector('[data-act=wherePc]')`, 'login visto'); ok(true, 'conectou em Contas: já segue para criar o aviso'); await click('[data-act=back]'); await click('[data-act=close]'); await sleep(300); await click('[data-act=account][data-id=x]'); await until(`document.querySelector('[data-act=disconnect]')`, 'conta'); await shot('x-conectado');
  ok(await js(`document.querySelector('.sf .err').textContent===''`), 'logado: some o "desconectou" e mostra Conectado');
  await click('[data-act=disconnect]'); await click('#alert [value=y]'); await until('!S.accounts.x', 'desconecta');
  await click('[data-act=close]'); await sleep(250);
  // Signing in from "New alert": the window closes by itself and the screen goes to the next step
  { const xwin = () => BrowserWindow.getAllWindows().find((w) => w !== win && w.isVisible() && w.getTitle() === 'X');
    await click('[data-page=avisos]'); await click('[data-act=add]'); await click('[data-act=pick][data-id=x]'); await until(`document.querySelector('[data-act=siteOpen]')`, 'entrar'); await click('[data-act=siteOpen]');
    for (let i = 0; i < 60 && !xwin(); i++) await sleep(50); ok(xwin(), 'abre a janela do X');
    await require('electron').session.fromPartition('persist:x').cookies.set({ url: 'https://x.com/', name: 'auth_token', value: '1', expirationDate: Date.now() / 1000 + 600 });
    await until(`document.querySelector('[data-act=wherePc]')&&S.accounts.x`, 'segue para o aviso', 8000); for (let i = 0; i < 60 && xwin(); i++) await sleep(50);
    ok(!xwin(), 'entrou: a janela fecha sozinha e o aviso já está pronto para salvar'); await shot('x-novo'); await click('[data-act=back]'); await click('[data-act=close]'); await sleep(300);
    ok(await js(`!!document.querySelector('[data-key=livre-x] [data-act=pick]')`), 'X conectado sem aviso: a lista oferece criar'); await shot('x-sem-aviso'); await click('[data-page=contas]'); await sleep(200); await shot('contas-sem-aviso'); await click('[data-key=x] [data-act=pick]'); await until(`document.querySelector('[data-act=wherePc]')`, 'criar aviso'); ok(true, 'Criar aviso em Contas vai direto para o aviso do X'); await click('[data-act=back]'); await click('[data-act=close]'); await sleep(300);
    await js(`call('accountDisconnect',{network:'x'})`); await until('!S.accounts.x', 'sai'); await sleep(300); }
  await click('[data-page=ajustes]'); await shot('ajustes');
  await click('[data-act=pause]'); await until('S.paused', 'pausa'); await click('[data-page=avisos]'); await shot('pausado');
  await click('[data-act=resume]'); await until('!S.paused', 'retoma');
  // Disconnected account: the screen shows where to reconnect
  await js(`(()=>{const r0=render;window.undo=()=>{render=r0};render=()=>{const s=S;s.sources[0].status={ok:false,kind:'auth',error:'O acesso à Twitch venceu. Conecte de novo em Contas.'};s.sources[0].network='twitch';s.accounts.twitch={label:'7zone'};r0()};render()})()`);
  await shot('conta-caiu'); ok(await js(`!!document.querySelector('.foot [data-act=account][data-id=twitch]')`), 'aviso parado mostra Reconectar');
  await click('.foot [data-act=account]'); await until(`document.querySelector('[data-act=siteOpen]')`, 'reconectar'); await shot('reconectar'); await click('[data-act=close]'); await js('undo()'); await js(`call('snapshot').then(s=>{S=s;render()})`); await sleep(250);
  // Removing asks for confirmation
  await click('section.card [data-act=edit]'); await sleep(200); await click('[data-act=removeSource]'); await until(`document.querySelector('#alert').open`, 'confirmação'); await shot('remover');
  await click('#alert [value=n]'); await sleep(300); ok((await js('S.sources.length')) === 2, 'cancelar não remove');
  await click('[data-act=removeSource]'); await sleep(200); await click('#alert [value=y]'); await until('S.sources.length===1', 'remove'); ok(true, 'confirmar remove');
  // Pasting a link: the app detects the network by itself (real Twitch, no Client ID)
  await click('[data-act=add]'); await type('#sheet [name=q]', 'https://www.twitch.tv/lirik'); await click('.sf .main'); await until(`document.querySelector('.ev')`, 'twitch pelo link', 15000);
  await shot('twitch-tipos');
  ok(await js(`document.querySelector('.sh h3').textContent==='LIRIK'&&!document.querySelector('[data-ev=follow]')`), 'link colado vira o perfil certo; seguidores só aparecem no seu canal');
  await click('[data-act=saveSource]'); await until(`S.sources.some(s=>s.network==='twitch')&&!document.querySelector('#sheet').open`, 'twitch salvo');
  await until(`S.sources.find(s=>s.network==='twitch').status?.ok`, 'twitch lida de verdade', 15000); ok(true, 'Twitch lida de verdade, sem chave');
  await click('[data-act=add]'); await type('#sheet [name=q]', 'qualquer coisa'); await click('.sf .main'); await until(`document.querySelector('.sf .err').textContent.includes('Escolha a rede')`, 'link desconhecido'); ok(true, 'link que não reconhece: explica o que fazer');
  await click('[data-act=close]'); await sleep(250);
  // Name and picture on Discord, and "See more"
  await click('[data-page=canais]'); await until(`document.querySelector('[data-chg=lookName]')`, 'nome no discord');
  await type('[data-chg=lookName]', 'Discord Bot'); await js(`document.querySelector('[data-chg=lookName]').dispatchEvent(new Event('change',{bubbles:true}))`);
  await until(`document.querySelector('#toast').textContent.includes('Clyde')`, 'nome proibido explica'); ok(true, 'nome que o Discord recusa: explica na hora');
  await type('[data-chg=lookName]', 'Vigia Bot'); await js(`document.querySelector('[data-chg=lookName]').dispatchEvent(new Event('change',{bubbles:true}))`); await until(`S.look.name==='Vigia Bot'`, 'nome salvo');
  // Portrait picture (rectangle): the user picks the crop by dragging and zooming
  const tall = path.join(os.tmpdir(), 'vigia-foto-em-pe.png');
  fs.writeFileSync(tall, require('electron').nativeImage.createFromPath(path.join(__dirname, '../build/icon.png')).resize({ width: 200, height: 420 }).toPNG());
  const p0 = patched.length; await js(`window.__testPhoto=${JSON.stringify(tall)}`); await click('[data-act=photo]');
  await until(`document.querySelector('.crop-view .crop-img')?.naturalWidth`, 'recorte aberto'); await sleep(700);
  // The test window is hidden, so animations don't run: measure the layout (offset), which doesn't depend on them.
  ok(await js(`(()=>{const v=document.querySelector('.crop-view'),i=document.querySelector('.crop-view .crop-img');return i.offsetWidth===240&&i.offsetHeight>v.offsetHeight})()`), 'foto em pé cobre o círculo e sobra para arrastar');
  const r0 = await js(`new DOMMatrix(getComputedStyle(document.querySelector('.crop-view .crop-img')).transform).f`);
  await sleep(500); const [cx, cy] = await js(`(()=>{const r=document.querySelector('.crop-view').getBoundingClientRect();return [Math.round(r.x+r.width/2),Math.round(r.y+40)]})()`);
  await win.webContents.sendInputEvent({ type: 'mouseDown', x: cx, y: cy, button: 'left', clickCount: 1 });
  for (let k = 1; k <= 5; k++) { await win.webContents.sendInputEvent({ type: 'mouseMove', x: cx, y: cy + k * 20, button: 'left' }); await sleep(16); }
  await win.webContents.sendInputEvent({ type: 'mouseUp', x: cx, y: cy + 100, button: 'left', clickCount: 1 });
  await sleep(100); ok((await js(`new DOMMatrix(getComputedStyle(document.querySelector('.crop-view .crop-img')).transform).f`)) > r0 + 50, 'arrastar move a foto');
  await js(`(()=>{const z=document.querySelector('[data-crop=zoom]');z.value=2;z.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  ok(await js(`document.querySelector('.crop-view .crop-img').offsetWidth===480`), 'zoom aumenta a foto');
  ok(await js(`document.querySelector('.crop-mini .crop-img').style.transform!==''`), 'prévia do Discord acompanha o recorte'); await shot('recorte');
  await click('[data-act=cropUse]');
  await until(`!!S.look.photo&&document.querySelector('img.face')&&!document.querySelector('#sheet').open`, 'foto aparece'); await shot('ajustes-discord');
  ok(await js(`document.querySelector('.dc-name').textContent==='Vigia Bot'&&document.querySelector('.dc-av').src.startsWith('data:image/png')`), 'prévia do Discord mostra nome e foto');
  ok(patched.length - p0 === (await js('S.channels.filter(c=>!c.error).length')) && patched.slice(p0).every((x) => x.body.avatar.startsWith('data:image/png;base64,')), 'foto vai para cada canal do Discord');
  const vid = await js(`S.channels.find(c=>c.name==='vídeos').id`), g0 = got.length;
  await js(`call('channelTest',{id:'${vid}'})`); while (got.length === g0) await sleep(30);
  ok(got.at(-1).body.username === 'Vigia Bot', 'aviso sai com o nome escolhido');
  const vm = first.find((g) => g.body.components); ok(vm && vm.query === 'with_components=true' && vm.body.components[0].components[0].label === 'Ver mais', 'aviso com link leva o botão Ver mais');
  await click('[data-page=canais]'); await click(`#page [data-act=channel][data-id="${vid}"]`); await until(`document.querySelector('#sheet [data-act=lookFollow][aria-checked=true]')`, 'canal segue o padrão'); await click('#sheet [data-act=lookFollow]'); await until(`document.querySelector('#sheet [data-chg=lookName]')`, 'nome por canal');
  ok(await js(`document.querySelector('#sheet [name=url]').value.includes('•')`), 'editar canal mostra que o link está salvo'); await click('.sf .main'); await until(`!document.querySelector('#sheet').open`, 'salvar sem mexer no link'); await click(`[data-act=channel][data-id="${vid}"]`); await until(`document.querySelector('#sheet [data-chg=lookName]')`, 'reabre'); await sleep(300); await shot('canal-discord');
  await type('#sheet [data-chg=lookName]', 'Lives'); await js(`document.querySelector('#sheet [data-chg=lookName]').dispatchEvent(new Event('change',{bubbles:true}))`); await until(`S.channels.find(c=>c.id==='${vid}').discord.name==='Lives'`, 'nome do canal');
  await click('[data-act=close]'); await sleep(300);
  const g1 = got.length; await js(`call('channelTest',{id:'${vid}'})`); while (got.length === g1) await sleep(30);
  ok(got.at(-1).body.username === 'Lives', 'canal com nome próprio usa o dele');
  // Mention a user
  // Mention from the list: names and ID on the same row; each user's ID is asked only once
  await click('[data-page=avisos]'); await sleep(300);
  const edit = async () => { await click('section.card:last-of-type [data-act=edit]'); await until(`document.querySelector('#sheet [data-act=marks]')`, 'editar'); if (await js(`document.querySelector('[data-act=split]')?.getAttribute('aria-checked')==='true'`)) await click('[data-act=split]'); }, mk = '#sheet [data-act=marks]:not([data-ev])';
  const save = async () => { await click('.sf .main'); await until(`document.querySelector('[data-act=saveSource]')`, 'volta'); await click('[data-act=saveSource]'); await until(`!document.querySelector('#sheet').open`, 'salva'); await sleep(250); };
  const evOn = await js(`Object.keys(S.sources.at(-1).events).find(k=>S.sources.at(-1).events[k].on)`), men = `S.sources.at(-1).events.${evOn}.mention`;
  await edit(); await click(mk); await until(`document.querySelector('[data-form=marks]')`, 'folha de marcar');
  await type('#sheet [name=q]', '@7zone, <@&323456789012345678>, 223456789012345678'); await click('[data-act=markAdd]'); await until(`document.querySelectorAll('.row.pend').length===3`, 'três para completar');
  await click('.sf .main'); await until(`document.querySelector('.sf .err').textContent.includes('Falta o ID de 7zone')`, 'pede o ID'); await sleep(300); await shot('marcar-novo'); await shot('marcar-novo-estreito', 640, 520); win.setContentSize(1008, 808);
  ok(await js(`document.querySelectorAll('[data-chg=pendKind]')[1].value==='role'`), 'menção de cargo colada já vem como cargo');
  await type('[data-pend=id][data-i="0"]', '123456789012345678'); await type('[data-pend=name][data-i="1"]', 'Equipe'); await type('[data-pend=name][data-i="2"]', 'bia');
  await save();
  await until(`${men}==='u:123456789012345678,323456789012345678,u:223456789012345678'`, 'três marcados'); ok(true, 'marca três de uma vez');
  await sleep(300); await shot('avisos-marcados'); await shot('avisos-marcados-estreito', 640, 520); win.setContentSize(1008, 808);
  await edit(); await click(mk); await until(`document.querySelector('[data-form=marks]')`, 'folha de marcar'); await js(`document.querySelectorAll('#sheet [data-act=markFlip][aria-checked=true]').forEach(b=>b.click())`); await type('#sheet [name=q]', '7zone, bia'); await sleep(200); await shot('marcar-nomes'); await save();
  await until(`${men}==='u:123456789012345678,u:223456789012345678'`, 'pelo nome'); ok(true, 'depois da primeira vez, basta o nome');
  await edit(); await click(mk); await until(`document.querySelector('[data-form=marks]')`, 'folha de marcar'); await click('[data-act=markDrop][data-key2="u:223456789012345678"]'); await click('#alert [value=y]'); await until(`S.marks.length===2`, 'removida'); await save();
  ok(await js(`!JSON.stringify(S.sources).includes('223456789012345678')`), 'remover a pessoa tira de todos os avisos');
  // Alert at the top of the screen
  {
    await click('[data-page=naTela]'); await sleep(300); await click('[data-act=screenSet][data-k=on]'); await until(`!S.settings.screen.on`, 'desliga');
    for (const k of ['on', 'windows']) { await click(`[data-act=screenSet][data-k=${k}]`); await until(`S.settings.screen.${k}`, k); } await js(`call('settings',{screen:{flash:true,border:{fx:'simples'},glow:{fx:'simples'}}})`);
    await sleep(300); await shot('no-pc'); await shot('no-pc-estreito', 640, 520); win.setContentSize(1008, 808);
    const page = (f) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes(f));
    await click('[data-act=screenTest]'); for (let i = 0; i < 60 && !page('banner.html'); i++) await sleep(50);
    const b = page('banner.html'); if (b.webContents.isLoading()) await new Promise((r) => b.webContents.once('did-finish-load', r));
    b.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') problems.push('banner: ' + e.message); });
    const bj = (c) => b.webContents.executeJavaScript(c); await sleep(700);
    const demo = JSON.parse(await js(`JSON.stringify({title:demoWho().title,color:net(demoOf()).color,real:!!S.preview.by[demoOf()]})`)); ok(demo.real, 'o exemplo usa um perfil já adicionado: ' + demo.title);
    ok(await bj(`document.querySelectorAll('.slot.in').length===1&&document.querySelector('.ban b').textContent===${JSON.stringify(demo.title)}`), 'aviso desce no topo da tela');
    ok(!b.isFocusable() && b.getBounds().y === require('electron').screen.getPrimaryDisplay().workArea.y, 'no topo do monitor principal, sem roubar o teclado');
    ok(!!page('flash.html'), 'as bordas brilham');
    ok(await bj(`getComputedStyle(document.querySelector('.ban')).getPropertyValue('--c').trim()==='${demo.color}'&&!!document.querySelector('.ban canvas.fx')`) && page('flash.html').webContents.getURL().toLowerCase().includes('color=%23' + demo.color.slice(1).toLowerCase()), 'aviso e brilho na cor padrão da rede, com efeito');
    for (let i = 0; i < 4; i++) await js(`call('screenTest')`);
    await sleep(600); ok(await bj(`document.querySelectorAll('.slot:not(.out)').length<=3&&document.body.scrollWidth<=innerWidth`), 'no máximo três de uma vez');
    for (let i = 0; i < 3; i++) { await b.webContents.capturePage(undefined, { stayHidden: true }); await sleep(120); }
    fs.writeFileSync(path.join(process.argv.at(-1), '91-banner.png'), (await b.webContents.capturePage(undefined, { stayHidden: true })).toPNG());
    await bj(`document.querySelector('.slot:not(.out) .x').click()`); await sleep(400);
    const t0 = Date.now(); while (Date.now() - t0 < 25000 && await bj(`document.querySelectorAll('.slot').length`)) await sleep(200);
    ok(await bj(`!document.querySelector('.slot')`), 'some sozinho');
    // Monitor, position, size and duration
    { const frames = async () => { for (let i = 0; i < 8; i++) { await b.webContents.capturePage(undefined, { stayHidden: true }); await sleep(100); } }; // a hidden window only animates when captured
      const scr = require('electron').screen, ds = scr.getAllDisplays(), last = ds.at(-1), prim = scr.getPrimaryDisplay();
      const n = await js(`document.querySelectorAll('.mon').length`); ok(n === ds.length && await js(`document.querySelectorAll('.spot[aria-checked=true]').length===1&&document.querySelector('.spot[aria-checked=true]').dataset.pos==='top'`), 'mapa mostra os monitores, no topo de fábrica');
      const id = last.id === prim.id ? '' : String(last.id);
      await js(`document.querySelector('.spot.bottom-right[data-mon="${id}"]').click()`); await until(`S.settings.screen.pos==='bottom-right'`, 'posição'); await sleep(900);
      const r = b.getBounds(), a = last.workArea; ok(r.x + r.width === a.x + a.width && r.y + r.height === a.y + a.height, 'vai para o canto escolhido, no monitor escolhido');
      await frames(); ok(await bj(`document.body.classList.contains('down')&&document.querySelector('.slot.in .ban').getBoundingClientRect().bottom>innerHeight-60&&document.querySelector('.slot.in .ban').getBoundingClientRect().bottom<innerHeight`), 'um exemplo aparece na hora, embaixo');
      await js(`(()=>{const i=document.querySelector('[data-chg=scale]');i.value='150';i.dispatchEvent(new Event('change',{bubbles:true}))})()`); await until(`S.settings.screen.scale===150`, 'tamanho'); await sleep(900);
      await frames(); console.log('banner', b.getBounds().width, await bj('document.documentElement.scrollWidth+" "+innerWidth+" "+document.querySelector(".slot.in .ban")?.getBoundingClientRect().width')); ok(b.getBounds().width === 696 && await bj(`document.documentElement.scrollWidth<=innerWidth&&document.querySelector('.slot.in .ban').getBoundingClientRect().width>560`), 'tamanho muito grande cabe na janela');
      for (let i = 0; i < 3; i++) { await b.webContents.capturePage(undefined, { stayHidden: true }); await sleep(120); }
      fs.writeFileSync(path.join(process.argv.at(-1), '93-embaixo.png'), (await b.webContents.capturePage(undefined, { stayHidden: true })).toPNG());
      await js(`(()=>{const i=document.querySelector('[data-chg=stay]');i.value='0';i.dispatchEvent(new Event('change',{bubbles:true}))})()`); await until(`S.settings.screen.stay===0`, 'duração');
      await shot('mapa'); await shot('mapa-estreito', 640, 520); win.setContentSize(1008, 808);
      await sleep(7500); ok(await bj(`document.querySelectorAll('.slot:not(.out)').length>=1`), 'até eu fechar: não some sozinho');
      await bj(`document.querySelectorAll('.slot .x').forEach((x)=>x.click())`); await sleep(500);
      if (n > 1) { await click('[data-act=follow]'); await until(`S.settings.screen.monitor==='cursor'&&document.querySelectorAll('.mon').length===1`, 'segue'); ok(true, 'no monitor em uso: um desenho só'); await click('[data-act=follow]'); await until(`S.settings.screen.monitor===''`, 'volta'); }
      await js(`call('settings',{screen:{monitor:'',pos:'top',scale:100,stay:4}})`); await sleep(6500); ok(await bj(`!document.querySelector('.slot')`), '4 segundos: some'); await js(`call('settings',{screen:{stay:6}})`); await sleep(300);
      await js(`(()=>{S.settings.displays=[{id:'1',main:true,x:0,y:0,width:2560,height:1440}];repaint()})()`); await sleep(200); ok(await js(`document.querySelectorAll('.mon').length===1&&!document.querySelector('[data-act=follow]')`), 'com um monitor só, sem opção de monitor'); await shot('mapa-um');
      await js(`(()=>{S.settings.displays=[{id:'2',main:false,x:-1080,y:-400,width:1080,height:1920},{id:'1',main:true,x:0,y:0,width:2560,height:1440},{id:'3',main:false,x:2560,y:200,width:1920,height:1080}];repaint()})()`); await sleep(200); await shot('mapa-tres', 640, 520); win.setContentSize(1008, 808);
      await bj(`document.querySelectorAll('.slot .x').forEach((x)=>x.click())`); await js(`call('settings',{})`); await sleep(900); }
    // Color of each network: open the picker, change it, restore the default
    const well = '.well[data-id=youtube]', hexTo = (v) => js(`(()=>{const i=document.querySelector('#color .hex');i.value='${v}';i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await js(`document.querySelector('#main').scrollTop=0`); ok(await js(`document.querySelector('${well}').style.getPropertyValue('--c')==='#ff0000'&&!document.querySelector('[data-act=colorReset]')`), 'cada rede já vem com a sua cor');
    await js(`document.querySelector('${well}').scrollIntoView({block:'center'})`); await click(well); await until(`document.querySelector('#color:popover-open')`, 'seletor'); ok(await js(`document.querySelector('#color .base').getAttribute('aria-pressed')==='true'&&(()=>{const r=document.querySelector('#color').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.right<=innerWidth})()`), 'seletor cabe na janela e mostra que está no padrão');
    await hexTo('12ab34'); await until(`S.networks.find(n=>n.id==='youtube').color==='#12ab34'&&document.querySelector('[data-act=colorReset][data-id=youtube]')`, 'cor trocada'); await shot('seletor');
    ok(await js(`JSON.parse(document.querySelector('.demo').dataset.fx).color==='#12ab34'&&!!document.querySelector('#color:popover-open')`), 'o exemplo muda na hora e o seletor continua aberto');
    { const [x, y] = await js(`(()=>{const r=document.querySelector('#color .sv').getBoundingClientRect();return [Math.round(r.x+r.width/2),Math.round(r.y+r.height/2)]})()`); win.webContents.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 }); win.webContents.sendInputEvent({ type: 'mouseMove', x: x + 30, y: y - 20, button: 'left' }); await sleep(80); win.webContents.sendInputEvent({ type: 'mouseUp', x: x + 30, y: y - 20, button: 'left', clickCount: 1 }); await until(`S.networks.find(n=>n.id==='youtube').color!=='#12ab34'`, 'arrastar escolhe'); ok(true, 'arrastar no quadro escolhe a cor'); }
    await click('#color .base'); await until(`S.networks.find(n=>n.id==='youtube').color==='#ff0000'&&!document.querySelector('[data-act=colorReset]')`, 'Padrão no seletor'); ok(true, 'Padrão, no seletor, volta à cor da rede');
    await hexTo('#12ab34'); await until(`document.querySelector('[data-act=colorReset][data-id=youtube]')`, 'de novo'); await js(`document.querySelector('#color').hidePopover()`); await click('[data-page=canais]'); await sleep(200); ok(await js(`getComputedStyle(document.querySelector('.dc-embed')).borderLeftColor==='rgb(18, 171, 52)'`), 'a prévia do Discord mostra a cor nova'); await click('[data-page=naTela]'); await sleep(200);
    await js(`document.querySelector('[data-key=cores]').scrollIntoView({block:'center'})`); await shot('cores'); await shot('cores-estreito', 640, 520); win.setContentSize(1008, 808);
    await click('[data-act=colorReset][data-id=youtube]'); await until(`!document.querySelector('[data-act=colorReset]')&&S.networks.find(n=>n.id==='youtube').color==='#ff0000'`, 'volta à cor padrão'); ok(true, 'Padrão na lista volta à cor da rede');
    // Border and glow: each effect, each setting, and turning them off
    for (const [k, label] of [['border', 'borda'], ['glow', 'brilho']]) {
      for (const fx of ['fade', 'aura', 'raio', 'neve', 'fogo', 'simples']) { await js(`(()=>{const e=document.querySelector('[data-chg=fxKind][data-k=${k}]');e.value='${fx}';e.dispatchEvent(new Event('change',{bubbles:true}))})()`); await until(`S.settings.screen.${k}.fx==='${fx}'`, fx); }
      for (const [f, v] of [['level', 150], ['size', 80], ['opacity', 60]]) { await js(`(()=>{const e=document.querySelector('[data-chg=fxNum][data-k=${k}][data-p=${f}]');e.value=${v};e.dispatchEvent(new Event('input',{bubbles:true}));window.__live=JSON.parse(document.querySelector('${k === 'glow' ? '.stage' : '.demo'}').dataset.fx).${f};e.dispatchEvent(new Event('change',{bubbles:true}))})()`); ok(await js(`window.__live===${v}`), `${label}: ${f} muda no exemplo enquanto arrasta`); await until(`S.settings.screen.${k}.${f}===${v}`, f); }
      await click(`[data-act=fxNetColor][data-k=${k}]`); await until(`S.settings.screen.${k}.color!==''&&document.querySelector('.well[data-k=${k}]')`, 'desliga cor da rede');
      await click(`.well[data-k=${k}]`); await until(`document.querySelector('#color:popover-open')`, 'cor'); await click('#color .sq'); await until(`S.settings.screen.${k}.color==='#ff3b30'`, 'cor própria'); await js(`document.querySelector('#color').hidePopover()`); await sleep(200); await click(`[data-act=fxNetColor][data-k=${k}]`); await until(`S.settings.screen.${k}.color===''`, 'da rede'); await sleep(300); ok(true, `${label}: cor própria e de volta à da rede`);
    }
    await js(`(()=>{const e=document.querySelector('[data-chg=fxKind][data-k=border]');e.value='';e.dispatchEvent(new Event('change',{bubbles:true}))})()`); await until(`S.settings.screen.border.fx==='nenhuma'&&!document.querySelector('.well[data-k=border]')&&document.querySelector('.demo.bare')`, 'sem borda'); ok(true, 'sem borda: some os ajustes dela'); await shot('sem-borda'); await js(`call('settings',{screen:{border:{fx:'simples'}}})`);
    // Sound
    await js(`(()=>{window.__s=[];const p=playSound;playSound=(...a)=>{__s.push(a);return Promise.resolve()}})()`); await js(`(()=>{const e=document.querySelector('[data-chg=sound]');e.value='gota';e.dispatchEvent(new Event('change',{bubbles:true}))})()`); await until(`S.settings.screen.sound==='gota'&&__s.length===1&&document.querySelector('[data-chg=volume]')`, 'som'); ok(await js(`__s[0][0]==='gota'`), 'escolher o som já toca e mostra o volume'); await js(`(()=>{const e=document.querySelector('[data-chg=sound]');e.value='';e.dispatchEvent(new Event('change',{bubbles:true}))})()`); await until(`S.settings.screen.sound===''&&!document.querySelector('[data-chg=volume]')`, 'sem som');
    // Do not disturb
    const none = () => bj(`!document.querySelector('.slot')`), clean = async () => { await bj(`document.querySelectorAll('.slot .x:not(.later)').forEach((x)=>x.click())`); await sleep(450); }, titles = () => bj(`[...document.querySelectorAll('.slot:not(.out) .ban b')].map(x=>x.textContent).join()`);
    await click('[data-page=quieto]'); await sleep(300); await shot('quieto'); ok(await js(`document.querySelector('[data-chg=quietGame]').value==='wait'&&document.querySelector('[data-act=quiet][data-k=now]').getAttribute('aria-checked')==='false'`), 'de fábrica: cala só na tela cheia');
    global.__flareGame = true; for (let i = 1; i <= 2; i++) global.__flareShow({ title: 'Jogo ' + i, network: 'x' });
    await sleep(700); ok(await none(), 'em tela cheia, nada aparece'); await until(`document.querySelector('#bar p')?.textContent.includes('tela cheia')`, 'diz por quê'); ok(true, 'a página diz por que está ligado');
    global.__flareShow({ title: 'Comissão nova', network: 'vgen', through: true }); await sleep(500); ok((await titles()) === 'Comissão nova', 'comissão fura o jogo, sem puxar os outros'); await clean();
    global.__flareGame = false; await sleep(900); ok(await bj(`document.querySelectorAll('.slot.in').length===2`), 'saiu da tela cheia: desce o que chegou');
    global.__flareGame = true; for (let i = 1; i <= 5; i++) global.__flareShow({ title: 'Jogo ' + i, network: 'x' });
    await sleep(300); global.__flareGame = false; await sleep(900); ok(await bj(`[...document.querySelectorAll('.ban b')].filter(x=>x.textContent==='5 avisos novos').length===1`), 'muitos viram um só'); for (let i = 0; i < 3; i++) { await b.webContents.capturePage(undefined, { stayHidden: true }); await sleep(120); } fs.writeFileSync(path.join(process.argv.at(-1), '92-juntos.png'), (await b.webContents.capturePage(undefined, { stayHidden: true })).toPNG()); await clean();
    global.__flareGame = true; await js(`(()=>{const e=document.querySelector('[data-chg=quietGame]');e.value='over';e.dispatchEvent(new Event('change',{bubbles:true}))})()`); await until('!S.settings.quiet.game', 'desliga'); global.__flareShow({ title: 'Sem esperar', network: 'x' }); await sleep(700);
    ok((await titles()).includes('Sem esperar'), 'desligado: aparece na hora'); global.__flareGame = false; await clean(); await js(`(()=>{const e=document.querySelector('[data-chg=quietGame]');e.value='wait';e.dispatchEvent(new Event('change',{bubbles:true}))})()`); await until('S.settings.quiet.game', 'religa');
    await click('[data-act=quiet][data-k=now]'); await until('S.settings.quiet.now', 'agora'); global.__flareShow({ title: 'Calado', network: 'x' }); await sleep(500); ok(await none(), 'Ligar agora: nada aparece'); await click('[data-act=quiet][data-k=now]'); await sleep(900); ok((await titles()) === 'Calado', 'desligou: aparece'); await clean();
    global.__flareObs = true; global.__flareShow({ title: 'Na live', network: 'x' }); global.__flareShow({ title: 'Comissão na live', network: 'vgen', through: true }); await sleep(500); ok(await none(), 'live no OBS: nem a comissão aparece, porque todo mundo veria');
    let guard = null; { const f = b.setContentProtection.bind(b); b.setContentProtection = (v) => { guard = v; f(v); }; }
    await js(`(()=>{const e=document.querySelector('[data-chg=obs]');e.value='me';e.dispatchEvent(new Event('change',{bubbles:true}))})()`); await until(`S.settings.quiet.obs==='me'`, 'só eu vejo'); await sleep(700); ok((await titles()).split(',').length === 2 && guard === true, 'Só eu vejo: aparece, com a janela protegida da captura'); await clean();
    global.__flareObs = false; global.__flareShow({ title: 'Fora da live', network: 'x' }); await sleep(500); ok(guard === false, 'fora da live a proteção sai'); await clean(); await js(`call('quietSet',{obs:'hide'})`);
    await click('[data-act=apps]'); await until(`document.querySelector('[data-act=appAdd][data-exe="photoshop.exe"]')`, 'apps abertos'); await sleep(300); await shot('apps'); await click('[data-act=appAdd][data-exe="photoshop.exe"]'); await until(`S.settings.quiet.apps.length===1&&!document.querySelector('#sheet').open`, 'app na lista'); ok(true, 'app escolhido entra na lista');
    global.__flareApps = ['photoshop.exe']; global.__flareShow({ title: 'Com app', network: 'x' }); await sleep(500); ok(await none(), 'com o app aberto, nada aparece'); global.__flareApps = []; await sleep(700); ok((await titles()) === 'Com app', 'fechou o app: aparece'); await clean(); await click('[data-act=appDrop]'); await until('!S.settings.quiet.apps.length', 'tira o app');
    await click('[data-act=quiet][data-k=hours]'); await until(`document.querySelectorAll('.time').length===2`, 'horários'); ok(await js(`document.querySelectorAll('.time')[0].querySelectorAll('.day[aria-pressed=true]').length===6&&document.querySelectorAll('.time')[1].querySelector('[data-p=to]').value==='10:00'`), 'horário: segunda a sábado num padrão, domingo em outro');
    { const d = new Date(), hm = (m) => { const x = new Date(d.getTime() + m * 60000); return `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; }; await js(`call('quietSet',{times:[{days:[0,1,2,3,4,5,6],from:'${hm(-5)}',to:'${hm(20)}'}]})`); global.__flareShow({ title: 'De noite', network: 'x' }); await sleep(500); ok(await none(), 'no horário, nada aparece'); await shot('quieto-horario'); await shot('quieto-estreito', 640, 520); win.setContentSize(1008, 808); }
    await click('[data-act=quiet][data-k=hours]'); await sleep(900); ok((await titles()) === 'De noite', 'sem horário: aparece'); await js(`call('quietSet',{times:[{days:[1,2,3,4,5,6],from:'22:00',to:'08:00'},{days:[0],from:'22:00',to:'10:00'}]})`);
    // Remind in 10 min
    await bj(`document.querySelector('.slot:not(.out) .later').click()`); await sleep(450); ok(await none(), 'Lembrar em 10 min: some'); await sleep(1500); ok((await titles()) === 'De noite', 'e volta depois'); await clean();
    await js(`document.querySelector('[data-act=through]')?.scrollIntoView()`); { const q = '[data-act=through][data-ev=video]'; if (await js(`!!document.querySelector('${q}')`)) { await click(q); await until(`S.sources.some(s=>s.events.video?.through)`, 'furar'); ok(true, 'escolher o que fura é um clique'); await click(q); } }
    await click('[data-page=naTela]'); await sleep(200); await js(`call('settings',{screen:{flash:false}})`);
    for (const k of ['on', 'windows']) await click(`[data-act=screenSet][data-k=${k}]`);
    b.destroy();
  }
  // New version: own pop-up (no Windows notification) and Settings > About
  {
    const exe = Buffer.from('instalador de mentira');
    // Version signed with a key created only for the test
    const { sigMessage } = require('../src/core/updater'), kp = require('crypto').generateKeyPairSync('ed25519');
    process.env.AVISANTE_TEST_SIGKEY = kp.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
    const signEntry = (e) => ({ ...e, sig_key: 'teste', sig: require('crypto').sign(null, sigMessage('vigia', e), kp.privateKey).toString('base64') });
    const up = require('http').createServer((q, r) => (q.url.endsWith('.json') ? r.end(JSON.stringify({ vigia: signEntry({ version: up.v, changes: { pt: ['Não perturbe por horário.', 'Bordas animadas.'], en: ['Do not disturb.'] }, url: up.base + '/Vigia.exe', sha256: require('crypto').createHash('sha256').update(exe).digest('hex') }) })) : r.end(exe)));
    await new Promise((r) => up.listen(0, '127.0.0.1', r)); up.base = 'http://127.0.0.1:' + up.address().port; up.v = '1.0.0';
    await click('[data-page=ajustes]'); await sleep(300);
    process.env.AVISANTE_TEST_UPDATE = up.base + '/version.json';
    await click('[data-act=updateCheck]'); await until(`document.querySelector('#toast').textContent.includes('mais nova')`, 'já é a mais nova'); ok(true, 'sem versão nova, diz que já é a mais nova');
    ok(await js(`document.querySelector('[data-act=autoupdate]').getAttribute('aria-checked')==='true'`), 'Atualizar sozinho vem ligado');
    // On: installs without asking, once per version. The fake installer doesn't open, so next time it asks.
    up.v = '98.0.0'; await global.__vigiaCheck(); await sleep(1200);
    const log = () => fs.readFileSync(path.join(process.env.VGEN_NOTIFIER_DATA, 'avisante.log'), 'utf8');
    ok(/Atualização falhou/.test(log()), 'ligado: tenta instalar sozinho'); ok(!require('electron').BrowserWindow.getAllWindows().some((w) => w.webContents.getURL().includes('update.html')), 'ligado: sem pop-up');
    await global.__vigiaCheck(true); { let p; for (let i = 0; i < 80 && !p; i++) { await sleep(50); p = require('electron').BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('update.html')); } ok(p, 'se não deu certo, pergunta em vez de insistir'); ok(!(await js(`document.querySelector('#up').open`)), 'e só num lugar'); p.destroy(); }
    await click('[data-act=autoupdate]'); await sleep(200); ok(await js(`S.settings.autoUpdate===false`), 'dá para desligar');
    up.v = '99.0.0'; await js(`call('updateCheck')`); await sleep(300);
    await until(`document.querySelector('[data-act=updateShow]')`, 'versão nova em Sobre'); ok(true, 'versão nova aparece em Ajustes, em Sobre');
    global.__flareFront = true; await click('[data-act=updateShow]'); await until(`document.querySelector('#up').open`, 'folha da versão'); await sleep(300); await shot('versao'); await shot('versao-estreito', 640, 520); win.setContentSize(1008, 808); ok(await js(`document.querySelectorAll('#up li').length===2&&document.querySelector('#up-title').textContent==='Flare 99.0.0'`), 'a folha mostra a versão e o que mudou'); await click('[data-up=later]'); await until(`!document.querySelector('#up').open`, 'fecha'); await sleep(400);
    await global.__vigiaCheck(true); await until(`document.querySelector('#up').open`, 'sozinha'); ok(true, 'com o Flare aberto, a folha aparece sozinha no app'); await click('[data-up=later]'); await sleep(400); ok(!(await js(`document.querySelector('#up').open`)), 'Depois: fecha e não volta'); global.__flareFront = false;
    await js(`document.querySelector('#main').scrollTop=9999`); await sleep(3200); await shot('sobre-nova'); await shot('sobre-nova-estreito', 640, 520); win.setContentSize(1008, 808);
    const { BrowserWindow } = require('electron'); const pops = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('update.html'));
    ok(!pops().length, 'procurar na mão não abre pop-up por cima');
    global.__vigiaCheck(true); while (!pops().length || pops()[0].webContents.isLoading()) await sleep(50); await sleep(600);
    const w = pops()[0]; fs.writeFileSync(path.join(process.argv.at(-1), '90-popup.png'), (await w.webContents.capturePage()).toPNG());
    ok(await w.webContents.executeJavaScript(`document.querySelector('#t').textContent==='Flare 99.0.0'&&document.querySelectorAll('#n li').length===2&&document.body.scrollWidth<=innerWidth&&document.body.scrollHeight<=innerHeight`), 'pop-up mostra a versão e cabe na janela');
    const press = (x, v) => x.webContents.executeJavaScript(`document.querySelector('[data-v=${v}]').click()`);
    await press(w, 'later'); while (pops().length) await sleep(30); await global.__vigiaCheck(); await sleep(300); ok(!pops().length, 'Depois: não insiste na mesma hora');
    global.__vigiaCheck(true); while (!pops().length || pops()[0].webContents.isLoading()) await sleep(50); await sleep(300); await press(pops()[0], 'skip'); while (pops().length) await sleep(30);
    await global.__vigiaCheck(true); await sleep(300); ok(!pops().length && await js(`!!document.querySelector('[data-act=updateShow]')`), 'Pular: o pop-up some de vez, mas Sobre ainda deixa atualizar');
    up.v = '99.1.0'; global.__vigiaCheck(true); while (!pops().length) await sleep(50); ok(true, 'a versão seguinte à pulada volta a avisar'); pops()[0].destroy(); await sleep(300);
    // Update now: downloads right there, with the percentage, and can be hidden
    global.__flareFront = true; await click('[data-act=updateShow]'); await until(`document.querySelector('#up').open`, 'folha'); await click('[data-up=install]');
    await until(`document.querySelector('#up.going .bar:not([hidden])')&&document.querySelector('#up .ub .btn').textContent==='Esconder'`, 'andamento'); await shot('baixando');
    ok(await js(`document.querySelector('#up .up p').textContent.includes('continuar usando')`), 'Atualizar agora: mostra o andamento e deixa continuar usando');
    for (let i = 0; i < 60 && !/baixada e conferida: 99.1.0/.test(log()); i++) await sleep(100); ok(/baixada e conferida: 99.1.0/.test(log()), 'baixa e confere o arquivo');
    await click('#up .ub .btn'); await until(`!document.querySelector('#up').open`, 'esconder'); ok(true, 'Esconder fecha o quadro'); global.__flareFront = false;
    up.close(); delete process.env.AVISANTE_TEST_UPDATE; delete process.env.AVISANTE_TEST_SIGKEY;
  }
  // Removed channel: the alert stays, and says what is missing if no destination is left
  {
    await js(`call('settings',{screen:{on:false,flash:false,windows:false}})`); for (const id of await js('S.channels.map(c=>c.id)')) await js(`call('channelRemove',{id:'${id}'})`);
    await click('[data-page=avisos]'); await until(`document.querySelector('.foot [data-act=edit]')`, 'sem lugar'); await shot('sem-lugar'); ok(await js(`document.querySelector('.foot .err').textContent==='Escolha onde avisar.'`), 'aviso sem lugar diz o que falta, e abre no clique');
    await click('.foot [data-act=edit]'); await click('[data-act=wherePc]'); await click('[data-act=saveSource]'); await until(`S.settings.screen.on&&!document.querySelector('#sheet').open`, 'volta a avisar'); ok(true, 'ligar "Na tela do PC" no aviso liga o aviso na tela');
  }
  // Window buttons: same order and same role in every app
  {
    ok(await js(`[...document.querySelectorAll('#win .wb')].map(b=>b.dataset.v).join()==='min,max,close'&&document.querySelector('#win').getBoundingClientRect().right===document.body.getBoundingClientRect().right-10`), 'minimizar, maximizar e fechar, a 10 px do canto');
    await click('[data-page=ajustes]'); await sleep(200); await click('[data-act=whatsNew]'); await until(`document.querySelector('#up').open`, 'o que mudou'); await click('[data-up=seen]'); await sleep(400);
    await click('[data-v=close]'); await until(`document.querySelector('#alert').open`, 'primeira vez'); await sleep(300); await shot('fechar'); ok(await js(`document.querySelector('#alert').textContent.includes('continua ligado')`), 'na primeira vez que fecha, conta que continua ligado');
    const files0 = fs.readdirSync(process.env.VGEN_NOTIFIER_DATA); ok(files0.length, 'dados no disco');
    ok(!(await js('JSON.stringify(S)')).includes('127.0.0.1'), 'a tela nunca recebe o link do webhook');
    await click('#alert button'); for (let i = 0; i < 60 && !win.isDestroyed(); i++) await sleep(50); ok(win.isDestroyed(), 'Entendi: a janela fecha e o Flare continua');
  }
  const files = fs.readdirSync(process.env.VGEN_NOTIFIER_DATA);
  ok(files.includes('avisante.json') && files.includes('avisante-estado.json'), 'configuração gravada');
  console.log(problems.length ? 'PROBLEMAS DE TELA:\n' + [...new Set(problems)].join('\n') : 'sem erros de console nem layout vazando');
  clearTimeout(timeout);
  app.exit(0);
})().catch((e) => { console.log('FALHOU:', e.message); app.exit(1); });
