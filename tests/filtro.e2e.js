// Word filter and "group similar alerts" on the alert sheet, end to end: create, save, reopen, clear, PT and EN, wide and narrow.
// Usage: electron tests/filtro.e2e.js <output-folder>. Opens the real app, hidden and muted; no outside address is reached.
const { app, BrowserWindow } = require('electron');
process.on('uncaughtException', (e) => { console.log('ERRO', e.stack || String(e)); process.exit(1); }); // console only, never a window on screen
const fs = require('fs'), os = require('os'), path = require('path');
const out = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'flare-filtro-fotos-'));
fs.mkdirSync(out, { recursive: true });
process.env.AVISANTE_TEST = '1';
const data = process.env.VGEN_NOTIFIER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'flare-filtro-e2e-'));
// An existing user from before grouping: no "grouping" flag, sources without "group".
const ev = { on: true, channelId: '', mention: '' };
fs.writeFileSync(path.join(data, 'avisante.json'), JSON.stringify({ version: 2, started: true, paused: true, xLikes: true, autoUpdate: false, channels: [], screen: { on: true, sound: '', stay: 0 },
  sources: [
    { id: 'bbbbbbbbbbbb', network: 'bluesky', enabled: true, pc: true, target: { id: 'did:plc:lumalua', name: 'Luma Lua', handle: '@lumalua.bsky.social', url: 'https://bsky.app/profile/lumalua.bsky.social' }, events: { post: ev } },
    { id: 'yyyyyyyyyyyy', network: 'youtube', enabled: true, pc: true, target: { id: 'UC' + 'q'.repeat(22), name: 'Estúdio Quindim', url: 'https://www.youtube.com/' }, events: { video: ev } },
  ] }));
// Nothing leaves the PC: the only answer is a made-up Bluesky profile for the "new alert" step.
globalThis.fetch = async (u) => {
  if (String(u).includes('app.bsky.actor.getProfile')) return new Response(JSON.stringify({ did: 'did:plc:pipocadoce', handle: 'pipocadoce.bsky.social', displayName: 'Pipoca Doce' }), { status: 200, headers: { 'content-type': 'application/json' } });
  throw new TypeError('sem internet no teste');
};
app.commandLine.appendSwitch('mute-audio');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const timeout = setTimeout(() => { console.log('FALHOU: passou do tempo'); app.exit(1); }, 240000);

(async () => {
  require('../src/main.js');
  await app.whenReady();
  let win; while (!(win = BrowserWindow.getAllWindows()[0])) await sleep(50);
  const problems = []; let typedByScript = 0;
  win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') problems.push('console: ' + e.message); });
  if (win.webContents.isLoading()) await new Promise((r) => win.webContents.once('did-finish-load', r));
  const js = (c) => win.webContents.executeJavaScript(c, true);
  const until = async (c, what, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(`!!(${c})`)) return; await sleep(60); } throw new Error('não aconteceu: ' + what); };
  const click = (sel) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)throw new Error('sem '+${JSON.stringify(sel)});e.click()})()`);
  const cap = async () => { for (let i = 0; ; i++) try { return await win.webContents.capturePage(undefined, { stayHidden: true }); } catch (e) { if (i > 8) throw e; await sleep(120); } };
  const settle = async (n = 6) => { for (let i = 0; i < n; i++) { await cap(); await sleep(90); } }; // a hidden window only animates when captured
  const save = async (name) => { await settle(); fs.writeFileSync(path.join(out, name + '.png'), (await cap()).toPNG()); };
  const ok = (c, m) => { if (!c) throw new Error(m); console.log('ok', m); };
  const size = (w, h) => win.setContentSize(w + 48, h + 48);
  // Types like a person: focus the field, select what is there, then type (an empty text clears it).
  const type = async (sel, text) => {
    await js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.focus();e.select()})()`);
    if (text) await win.webContents.insertText(text); else win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Backspace' });
    await sleep(120);
    const got = await js(`document.querySelector(${JSON.stringify(sel)}).value`);
    if (got !== text) { typedByScript++; await js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.value=${JSON.stringify(text)};e.dispatchEvent(new Event('input',{bubbles:true}))})()`); }
    await js(`document.querySelector(${JSON.stringify(sel)}).blur()`); // "change" fires on leaving the field, as with Tab
  };
  const disk = () => JSON.parse(fs.readFileSync(path.join(data, 'avisante.json'), 'utf8')).sources;
  const srcOf = (id) => disk().find((s) => s.id === id);
  const edit = async (id) => { await click(`section.card[data-key="${id}"] [data-act=edit]`); await until(`document.querySelector('#sheet .card.filtro')`, 'folha aberta'); await sleep(250); };
  const showFilter = () => js(`document.querySelector('#sheet .card.filtro').scrollIntoView({block:'center'})`);
  // Nothing sticks out: no field wider than its card, no sideways scroll.
  const layout = (where) => js(`(()=>{const o=[],c=document.querySelector('#sheet .card.filtro').getBoundingClientRect();for(const e of document.querySelectorAll('#sheet .card.filtro input, #sheet .card.filtro .t, #sheet .card.filtro .s, #sheet .card.filtro .switch')){const r=e.getBoundingClientRect();if(r.left<c.left-1||r.right>c.right+1)o.push('fora do cartão: '+(e.dataset.chg||e.textContent))}for(const s of document.querySelectorAll('#sheet .sb, #main'))if(s.scrollWidth>s.clientWidth+1)o.push('rolagem de lado');for(const e of document.querySelectorAll('#sheet .card.filtro .t'))if(e.scrollWidth>e.clientWidth+1)o.push('texto cortado: '+e.textContent);return o.map(x=>${JSON.stringify(where)}+': '+x)})()`);

  // ---------------------------------------------------------------- existing user: nothing changes by itself
  size(960, 760);
  await until(`document.querySelector('section.card[data-key=bbbbbbbbbbbb]')`, 'lista');
  ok(srcOf('bbbbbbbbbbbb').group === false && srcOf('yyyyyyyyyyyy').group === false, 'quem já usa: juntar fica desligado no disco');
  ok(await js(`!document.querySelector('section.card [data-key=filtro]')`), 'sem filtro, o cartão da lista não mostra sinal');
  await save('01-lista-antes-960');
  await edit('bbbbbbbbbbbb');
  ok(await js(`(()=>{const h=[...document.querySelectorAll('#sheet .sb > *')],i=h.findIndex(e=>e.dataset.key==='oque');return h[i+1].textContent==='Filtro'&&h[i+2].classList.contains('filtro')})()`), 'o cartão fica logo embaixo de "O que avisar"');
  ok(await js(`document.querySelector('#sheet [data-chg=filterOnly]').placeholder==='ex.: arte, @bia'&&document.querySelector('#sheet [data-chg=filterNever]').placeholder==='ex.: spoiler, @bot'&&document.querySelector('#sheet [data-chg=filterOnly]').value===''`), 'campos vazios, com exemplo dentro');
  ok(await js(`document.querySelector('#sheet [data-act=groupFlip]').getAttribute('aria-checked')==='false'&&document.querySelector('#sheet [data-key=juntar] .s').textContent==='12 publicações viram um aviso só'`), 'juntar aparece desligado para quem já usa, com a explicação');
  await showFilter(); problems.push(...(await layout('960 PT'))); await save('02-folha-vazia-960');

  // ---------------------------------------------------------------- create the filter and save
  await type('#sheet [data-chg=filterOnly]', 'Arte, @bia ,  arte');
  await type('#sheet [data-chg=filterNever]', 'spoiler; @robo');
  await click('#sheet [data-act=groupFlip]');
  await until(`document.querySelector('#sheet [data-act=groupFlip]').getAttribute('aria-checked')==='true'`, 'liga juntar');
  ok(await js(`document.querySelector('#sheet [data-chg=filterOnly]').value==='Arte, @bia ,  arte'`), 'ligar o interruptor não apaga o que foi digitado');
  await showFilter(); await save('03-folha-preenchida-960');
  await click('#sheet [data-act=saveSource]');
  await until(`!document.querySelector('#sheet').open`, 'salvou e fechou');
  await sleep(300);
  const b = srcOf('bbbbbbbbbbbb');
  ok(JSON.stringify(b.filter) === JSON.stringify({ only: ['Arte', '@bia'], never: ['spoiler', '@robo'] }) && b.group === true, 'gravado no disco: só Arte e @bia, nunca spoiler e @robo, juntar ligado');
  await until(`document.querySelector('section.card[data-key=bbbbbbbbbbbb] .where [data-key=filtro]')`, 'sinal na lista');
  ok(await js(`(()=>{const e=document.querySelector('section.card[data-key=bbbbbbbbbbbb] .where [data-key=filtro]');return e.textContent==='Com filtro'&&e.dataset.dica.includes('Só avisar com: Arte, @bia')&&e.dataset.dica.includes('Nunca avisar com: spoiler, @robo')})()`), 'cartão da lista: "Com filtro", e o detalhe ao passar o mouse');
  ok(await js(`!document.querySelector('section.card[data-key=yyyyyyyyyyyy] [data-key=filtro]')`), 'o outro aviso continua sem sinal');
  await save('04-lista-com-filtro-960');

  // ---------------------------------------------------------------- reopen: same as saved
  await edit('bbbbbbbbbbbb');
  ok(await js(`document.querySelector('#sheet [data-chg=filterOnly]').value==='Arte, @bia'&&document.querySelector('#sheet [data-chg=filterNever]').value==='spoiler, @robo'&&document.querySelector('#sheet [data-act=groupFlip]').getAttribute('aria-checked')==='true'`), 'reabrir mostra igual ao que foi salvo');
  await showFilter(); await save('05-reaberto-960');
  // Cancel keeps what was saved
  await type('#sheet [data-chg=filterOnly]', 'outra coisa');
  await click('#sheet [data-act=close]'); await until(`!document.querySelector('#sheet').open`, 'cancelou'); await sleep(200);
  ok(JSON.stringify(srcOf('bbbbbbbbbbbb').filter.only) === '["Arte","@bia"]', 'cancelar não grava');
  await edit('bbbbbbbbbbbb');
  ok(await js(`document.querySelector('#sheet [data-chg=filterOnly]').value==='Arte, @bia'`), 'reabrir depois de cancelar mostra o salvo, não o que foi digitado');
  await click('#sheet [data-act=close]'); await until(`!document.querySelector('#sheet').open`, 'fechou');

  // ---------------------------------------------------------------- network with nothing to group
  await edit('yyyyyyyyyyyy');
  ok(await js(`!document.querySelector('#sheet [data-key=juntar]')&&!!document.querySelector('#sheet [data-chg=filterOnly]')`), 'YouTube só com vídeos: filtro sim, juntar não aparece');
  await showFilter(); await save('06-youtube-sem-juntar-960');
  await click('#sheet [data-act=close]'); await until(`!document.querySelector('#sheet').open`, 'fechou');

  // ---------------------------------------------------------------- narrow window
  size(640, 520); await sleep(300);
  await save('07-lista-com-filtro-640');
  await edit('bbbbbbbbbbbb'); await showFilter();
  problems.push(...(await layout('640 PT'))); await save('08-folha-640');
  await click('#sheet [data-act=close]'); await until(`!document.querySelector('#sheet').open`, 'fechou');

  // ---------------------------------------------------------------- English
  await js(`call('settings',{lang:'en'})`); await until(`document.querySelector('section.card[data-key=bbbbbbbbbbbb] .where [data-key=filtro]')?.textContent==='Filtered'`, 'inglês na lista');
  ok(true, 'cartão da lista em inglês: "Filtered"');
  await save('09-lista-640-en');
  await edit('bbbbbbbbbbbb'); await showFilter();
  ok(await js(`(()=>{const t=[...document.querySelectorAll('#sheet .card.filtro .t')].map(e=>e.textContent).join('|');return t==='Only alert with|Never alert with|Group similar alerts'&&document.querySelector('#sheet [data-key=juntar] .s').textContent==='12 posts become a single alert'&&document.querySelector('#sheet [data-chg=filterOnly]').placeholder==='e.g. art, @bia'})()`), 'folha em inglês');
  problems.push(...(await layout('640 EN'))); await save('10-folha-640-en');
  await click('#sheet [data-act=close]'); await until(`!document.querySelector('#sheet').open`, 'fechou');
  size(960, 760); await sleep(300);
  await edit('bbbbbbbbbbbb'); await showFilter();
  problems.push(...(await layout('960 EN'))); await save('11-folha-960-en');
  await click('#sheet [data-act=close]'); await until(`!document.querySelector('#sheet').open`, 'fechou');
  await js(`call('settings',{lang:'pt'})`); await until(`document.querySelector('section.card[data-key=bbbbbbbbbbbb] .where [data-key=filtro]')?.textContent==='Com filtro'`, 'português');

  // ---------------------------------------------------------------- clear it
  await edit('bbbbbbbbbbbb');
  await type('#sheet [data-chg=filterOnly]', '');
  await type('#sheet [data-chg=filterNever]', '');
  await click('#sheet [data-act=saveSource]'); await until(`!document.querySelector('#sheet').open`, 'salvou'); await sleep(300);
  ok(!('filter' in srcOf('bbbbbbbbbbbb')) && srcOf('bbbbbbbbbbbb').group === true, 'apagar os campos tira o filtro; juntar continua como estava');
  await until(`!document.querySelector('section.card[data-key=bbbbbbbbbbbb] [data-key=filtro]')`, 'sinal some');
  ok(true, 'o sinal some da lista'); await save('12-lista-sem-filtro-960');

  // ---------------------------------------------------------------- new alert: grouping on from the start
  await js(`acts.add()`); await until(`document.querySelector('#sheet [data-act=pick][data-id=bluesky]')`, 'novo aviso');
  await click('#sheet [data-act=pick][data-id=bluesky]'); await until(`document.querySelector('#sheet form[data-form=find] [name=q]')`, 'perfil');
  await type('#sheet [name=q]', 'pipocadoce');
  await js(`document.querySelector('#sheet form[data-form=find]').requestSubmit()`);
  await until(`document.querySelector('#sheet .card.filtro')`, 'folha do aviso novo');
  ok(await js(`document.querySelector('#sheet [data-act=groupFlip]').getAttribute('aria-checked')==='true'`), 'aviso novo: juntar já vem ligado');
  await type('#sheet [data-chg=filterNever]', '@spam');
  await showFilter(); await save('13-aviso-novo-960');
  await click('#sheet [data-act=saveSource]'); await until(`!document.querySelector('#sheet').open`, 'adicionou'); await sleep(300);
  const n = disk().find((s) => s.target.id === 'did:plc:pipocadoce');
  ok(n && n.group === true && JSON.stringify(n.filter) === JSON.stringify({ only: [], never: ['@spam'] }), 'aviso novo gravado com juntar ligado e o filtro');
  await save('14-lista-final-960');

  console.log(typedByScript ? `aviso: ${typedByScript} campo(s) preenchido(s) por script, o teclado da janela escondida não pegou` : 'ok todos os campos foram digitados pelo teclado');
  console.log(problems.length ? 'PROBLEMAS:\n' + [...new Set(problems)].join('\n') : 'sem erros de console nem de layout');
  clearTimeout(timeout); app.exit(problems.length ? 1 : 0);
})().catch((e) => { console.log('FALHOU:', e.stack); app.exit(1); });
