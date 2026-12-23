// Priority of each alert type and the "While you were away" summary, end to end, with clicks on the real screens.
// Usage: electron tests/fora.e2e.js <output-folder>. Opens the real app, hidden and muted; Discord is a local server.
const { app, BrowserWindow } = require('electron');
process.on('uncaughtException', (e) => { console.log('ERRO', e.stack || String(e)); process.exit(1); });
const fs = require('fs'), os = require('os'), path = require('path');
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
process.env.AVISANTE_TEST = '1';
const data = process.env.VGEN_NOTIFIER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'flare-fora-e2e-'));
fs.writeFileSync(path.join(data, 'avisante.json'), JSON.stringify({ version: 2, started: true, paused: true, autoUpdate: false, channels: [], screen: { on: true, sound: '', stay: 0 },
  sources: [{ id: 'aaaaaaaaaaaa', network: 'youtube', enabled: true, pc: true, target: { id: 'UC' + 'a'.repeat(22), name: 'Estúdio Maçã', url: 'https://www.youtube.com/' }, events: { video: { on: true, channelId: '', mention: '' }, live: { on: true, channelId: '', mention: '' } } }] }));
app.commandLine.appendSwitch('mute-audio');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), timeout = setTimeout(() => { console.log('FALHOU: passou do tempo'); app.exit(1); }, 150000);
(async () => {
  require('../src/main.js'); await app.whenReady();
  let win; while (!(win = BrowserWindow.getAllWindows()[0])) await sleep(50);
  const problems = []; win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') problems.push(e.message); });
  if (win.webContents.isLoading()) await new Promise((r) => win.webContents.once('did-finish-load', r));
  const js = (c) => win.webContents.executeJavaScript(c, true), ok = (c, m) => { if (!c) throw new Error(m); console.log('ok', m); };
  const until = async (c, what, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(`!!(${c})`)) return; await sleep(60); } throw new Error('não aconteceu: ' + what); };
  const click = (s) => js(`(()=>{const e=document.querySelector(${JSON.stringify(s)});if(!e)throw new Error('sem '+${JSON.stringify(s)});e.click()})()`);
  const pick = (s, v) => js(`(()=>{const e=document.querySelector(${JSON.stringify(s)});e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  const cap = async (w) => { for (let i = 0; ; i++) try { return await w.webContents.capturePage(undefined, { stayHidden: true }); } catch (e) { if (i > 8) throw e; await sleep(120); } };
  const shot = async (w, name) => { for (let i = 0; i < 7; i++) { await cap(w); await sleep(90); } fs.writeFileSync(path.join(out, name + '.png'), (await cap(w)).toPNG()); };
  const size = (w, h) => win.setContentSize(w + 48, h + 48); size(960, 760);
   await until(`document.querySelector('section.card [data-act=edit]')`, 'lista'); console.log('lista');
  // Priority
  await click('section.card [data-act=edit]'); await until(`document.querySelectorAll('#sheet .level').length===2`, 'uma prioridade por tipo ligado'); ok(await js(`[...document.querySelectorAll('#sheet .level')].every(e=>e.value==='')`), 'de fábrica: Normal');
  await shot(win, 'prioridade'); 
  await js(`document.querySelector('#sheet .level').showPicker()`).catch(() => {}); await shot(win, 'prioridade-aberta');
  await js(`document.querySelector('#sheet .level option').click()`).catch(() => {}); await sleep(200);
  await pick('#sheet .level[data-ev=video]', 'calma'); await pick('#sheet .level[data-ev=live]', 'alta'); await sleep(300);
  ok(await js(`document.querySelector('#sheet .level[data-ev=video] selectedcontent').innerText.trim()==='Só no histórico'&&document.querySelector('#sheet .level[data-ev=live] selectedcontent').innerText.trim()==='Urgente'`), 'o botão fechado mostra só o nome');
  await shot(win, 'prioridade-escolhida'); size(640, 520); await shot(win, 'prioridade-estreita'); size(960, 760);
  await click('[data-act=saveSource]'); await until(`!document.querySelector('#sheet').open&&S.sources[0].events.video.calm&&S.sources[0].events.live.through&&!S.sources[0].events.video.through`, 'salvou'); ok(true, 'prioridade salva');
  await click('section.card [data-act=edit]'); await until(`document.querySelector('#sheet .level[data-ev=video]')?.value==='calma'`, 'volta igual'); await pick('#sheet .level[data-ev=live]', 'calma'); await click('#sheet [data-act=wherePc]'); await click('[data-act=draftTest]'); await until(`document.querySelector('#toast').textContent.includes('histórico')`, 'teste explica'); ok(true, 'testar só com avisos calmos explica para onde vão');
  await click('[data-act=saveSource]'); await until(`!document.querySelector('#sheet').open`, 'salva sem lugar'); await sleep(300); ok(await js(`document.querySelector('section.card .where').textContent==='Só no histórico'&&!document.querySelector('section.card .err')`), 'só calmos: não pede lugar e o cartão diz onde ficam'); await shot(win, 'cartao-calmo');
  await click('section.card [data-act=edit]'); await until(`document.querySelector('#sheet .level')`, 'editar'); await click('#sheet [data-act=wherePc]'); await pick('#sheet .level[data-ev=live]', ''); await click('[data-act=saveSource]'); await until(`!document.querySelector('#sheet').open&&!S.sources[0].events.live.calm`, 'volta ao normal');
  await click('[data-page=quieto]'); await until(`document.querySelectorAll('[data-act=through]').length===1`, 'só o tipo não calmo'); ok(true, 'Não perturbe: tipo calmo não aparece em "Avisar mesmo assim"');
  // Away
  ok(await js(`document.querySelector('[data-chg=quietAway]').value==='sum'`), 'Longe do PC: resumo de fábrica'); await shot(win, 'nao-perturbe');
  const show = (n, o = {}) => global.__flareShow({ title: 'Aviso ' + n, label: 'X · Post novo', network: n % 3 ? 'x' : 'youtube', color: '#ffffff', url: 'https://example.com/' + n, ...o });
  const bw = () => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('banner.html'));
  const titles = async () => (bw() ? bw().webContents.executeJavaScript(`[...document.querySelectorAll('.slot:not(.out) .ban b')].map(x=>x.textContent)`) : []);
  const clean = async () => { if (bw()) await bw().webContents.executeJavaScript(`document.querySelectorAll('.slot .x:not(.later)').forEach(x=>x.click())`); await sleep(500); };
  global.__flareAway = true; show(1); show(2); await sleep(600); ok(!(await titles()).length, 'longe: nada aparece'); global.__flareAway = false; await sleep(900); ok((await titles()).length === 2 && !(await js(`!!S.away`)), 'voltou, poucos: um por um, sem resumo'); await clean();
  global.__flareAway = true; for (let i = 1; i <= 11; i++) show(i); show(12, { title: 'Comissão da Ana', network: 'vgen', label: 'VGen · Comissão nova', through: true }); await sleep(700); ok((await titles()).join() === 'Comissão da Ana', 'longe: só o urgente aparece na hora'); await clean();
  ok(JSON.parse(fs.readFileSync(path.join(data, 'avisante-estado.json'), 'utf8')).held?.length === 12, 'o que espera fica no disco');
  global.__flareAway = false; await sleep(1000); const t = await titles(); ok(t.length === 2 && t[0] === 'Enquanto você esteve fora' && t[1] === 'Comissão da Ana', 'voltou: um resumo e o urgente: ' + t); await shot(bw(), 'resumo-na-tela');
  ok((await bw().webContents.executeJavaScript(`document.querySelector('.slot:not(.out) .ban p').textContent`)) === '12 avisos: X 8, YouTube 3, VGen 1', 'conta por rede');
  await click('[data-page=avisos]'); await until(`document.querySelector('[data-key=fora]')`, 'cartão'); await shot(win, 'resumo-cartao');
  const c = await bw().webContents.executeJavaScript(`(()=>{const r=document.querySelector('.slot:not(.out) .ban').getBoundingClientRect();return [Math.round(r.x+90),Math.round(r.y+r.height/2)]})()`);
  for (const type of ['mouseDown', 'mouseUp']) bw().webContents.sendInputEvent({ type, x: c[0], y: c[1], button: 'left', clickCount: 1 });
  await until(`document.querySelector('#sheet').open&&document.querySelectorAll('#sheet .row').length===12`, 'clicar no resumo abre a lista'); ok(await js(`document.querySelector('#sheet h4').textContent==='X (Twitter) · 8'&&!S.away`), 'a lista vem por rede e já conta como vista'); await sleep(300); await shot(win, 'resumo-lista'); size(640, 520); await shot(win, 'resumo-lista-estreita'); size(960, 760);
  await click('#sheet .sf [data-act=close]'); await sleep(300); ok(await js(`!document.querySelector('[data-key=fora]')`), 'o cartão some'); await clean();
  global.__flareAway = true; for (let i = 1; i <= 5; i++) show(i); await sleep(300); global.__flareAway = false; await sleep(900); await until(`document.querySelector('[data-act=awaySeen]')`, 'cartão'); await click('[data-act=awaySeen]'); await until(`!S.away`, 'dispensa'); ok(true, 'dispensar o cartão'); await clean();
  global.__flareObs = true; global.__flareAway = true; show(1, { through: true }); await sleep(400); ok(!(await titles()).length, 'na live nem o urgente aparece'); global.__flareObs = false; global.__flareAway = false; await sleep(800); await clean();
  await click('[data-page=quieto]'); await pick('[data-chg=quietAway]', 'now'); await until(`S.settings.quiet.away===false`, 'desliga'); global.__flareAway = true; show(1); await sleep(600); ok((await titles()).length === 1, 'Avisar na hora: aparece mesmo longe'); await clean();
  await js(`call('settings',{lang:'en'})`); await until(`document.querySelector('[data-chg=quietAway]').getAttribute('aria-label')==='Away from the PC'`, 'inglês'); await shot(win, 'nao-perturbe-en');
  console.log(problems.length ? 'PROBLEMAS:\n' + problems.join('\n') : 'sem erros de console'); clearTimeout(timeout); app.exit(problems.length ? 1 : 0);
})().catch((e) => { console.log('FALHOU:', e.stack); app.exit(1); });
