// Hidden and muted: export, import and the sample alert, in both languages. electron tests/levar.e2e.js <photos folder> pt|en
const { app, BrowserWindow, session, nativeImage } = require('electron'), fs = require('fs'), os = require('os'), path = require('path');
const [out, lang] = process.argv.slice(-2), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flare-levar-'));
process.on('uncaughtException', (e) => { console.log('ERRO', e.stack); process.exit(1); });
Object.assign(process.env, { AVISANTE_TEST: '1', VGEN_NOTIFIER_DATA: dir }); app.commandLine.appendSwitch('mute-audio');
const L = (pt, en) => (lang === 'en' ? en : pt), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), HOOK = 'https://discord.com/api/webhooks/123456789012345678/exemplo';
const ev = (ch, ...k) => Object.fromEntries(k.map((x) => [x, { on: true, channelId: ch, mention: '' }])), file = path.join(dir, 'exemplo.flare');
const src = (id, network, name, avatar, events) => ({ id, network, enabled: true, pc: true, target: { id: network === 'youtube' ? 'UC' + 'a'.repeat(22) : 'me', name, ...(avatar ? { avatar } : {}), url: 'https://example.com' }, events });
fs.writeFileSync(path.join(dir, 'avisante.json'), JSON.stringify({ version: 2, lang, started: true, paused: true, channels: [{ id: 'aaaaaaaaaaaa', name: 'geral', webhookUrl: HOOK }],
  sources: [src('s1', 'x', 'Minha conta', '', ev('aaaaaaaaaaaa', 'dm')), src('s2', 'youtube', 'Canal da Bia', 'https://example.com/bia.png', ev('aaaaaaaaaaaa', 'video'))] }));
let bad = 0; const ok = (v, m) => { if (!v) bad++; console.log(v ? 'ok' : 'FALHOU', m); };
setTimeout(() => { console.log('ERRO tempo'); app.exit(1); }, 90000);
require('../src/main.js');
(async () => {
  await app.whenReady();
  // Invented photo, served from here: a flat circle color, no network.
  const px = Buffer.alloc(80 * 80 * 4); for (let i = 0; i < px.length; i += 4) { const y = (i / 320 | 0), t = y / 80; px[i] = 200 - 90 * t; px[i + 1] = 120 + 60 * t; px[i + 2] = 240; px[i + 3] = 255; }
  const png = nativeImage.createFromBitmap(px, { width: 80, height: 80 }).toPNG();
  session.defaultSession.protocol.handle('https', () => new Response(png, { headers: { 'content-type': 'image/png' } }));
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await sleep(50);
  w.webContents.on('console-message', (e) => { if (e.level === 'error') ok(false, 'console: ' + e.message); });
  if (w.webContents.isLoading()) await new Promise((r) => w.webContents.once('did-finish-load', r));
  const js = (c) => w.webContents.executeJavaScript(c, true), cap = () => w.webContents.capturePage(undefined, { stayHidden: true }); await sleep(900);
  const until = async (c, ms = 5000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await js(`!!(${c})`)) return true; await cap(); await sleep(60); } return false; };
  const click = async (q) => { await js(`document.querySelector(${JSON.stringify(q)}).click()`); await sleep(350); };
  const shot = async (name) => { for (const [s, W, H] of [['normal', 988, 728], ['pequena', 688, 568]]) { w.setContentSize(W, H); await sleep(300); await js(`document.querySelector('[data-key=levar]')?.scrollIntoView({block:'center'})`); for (let i = 0; i < 8; i++) { await cap(); await sleep(70); }
    ok(await js(`document.documentElement.scrollWidth<=innerWidth&&![...document.querySelectorAll('.btn,.demo .grow,#toast')].some(e=>e.getClientRects().length&&(e.scrollWidth>e.clientWidth+1||e.getBoundingClientRect().right>innerWidth))`), `${name} ${s}: nada cortado`); fs.writeFileSync(path.join(out, `${lang}-${name}-${s}.png`), (await cap()).toPNG()); } };
  // sample alert
  await click('[data-page=naTela]');
  ok(await js(`document.querySelector('.demo b').textContent==='Canal da Bia'&&document.querySelector('.demo p').textContent===${JSON.stringify(L('Novo vídeo', 'New video'))}`), 'prévia com o nome do perfil');
  ok(await until(`(()=>{const i=document.querySelector('.demo .who img');return i&&i.naturalWidth===80&&Math.round(i.getBoundingClientRect().width)===40})()`), 'prévia com a foto do perfil'); await shot('previa');
  await js(`call('screenTest',{network:demoOf()})`); let b; for (let i = 0; i < 60 && !(b = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('banner.html'))); i++) await sleep(50);
  await sleep(900); ok(await b.webContents.executeJavaScript(`document.querySelector('.ban b').textContent==='Canal da Bia'&&!!document.querySelector('.ban .who img')`), 'Testar mostra o mesmo perfil no aviso');
  await js(`demoNet='x';repaintLive()`); ok(await js(`document.querySelector('.demo b').textContent===T('Ana mandou uma mensagem')`), 'conta própria sem aviso ainda: exemplo');
  // export: the button asks first
  await click('[data-page=ajustes]'); await shot('ajustes'); await click('[data-act=exportFile]'); ok(await js(`document.querySelector('#alert').open&&/Discord/.test(document.querySelector('#alert p').textContent)`), 'exportar avisa dos links'); await shot('exportar'); await click('#alert [value=n]');
  await js(`call('exportFile',{file:${JSON.stringify(file)}})`); const o = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(o.app === 'flare' && o.sources.length === 2 && o.channels[0].webhookUrl === HOOK && !/cookie|token"|secret/i.test(JSON.stringify(o)), 'arquivo com avisos e canais, sem logins');
  // import: replace with another file
  o.sources = o.sources.slice(1); o.sources[0].target.name = 'Canal do Leo'; o.channels.push({ id: 'bbbbbbbbbbbb', name: 'lives', webhookUrl: HOOK.replace('exemplo', 'outro') }, { id: 'c', name: 'ruim', webhookUrl: 'https://mau.example/x' }); fs.writeFileSync(file, '\ufeff' + JSON.stringify(o));
  const sum = await js(`call('importFile',{file:${JSON.stringify(file)}})`); ok(sum.alerts === 1 && sum.channels === 2 && sum.skipped === 1, 'resumo do arquivo ' + JSON.stringify(sum)); ok(await js(`S.sources.length===2`), 'ler o arquivo ainda não muda nada');
  // Same path as the button, with the file already chosen.
  await js(`(()=>{const d=${JSON.stringify(sum)};window.__done=ask(T('Trocar pelos do arquivo?'),T('{a} e {b}. Os seus avisos, canais e ajustes de agora saem.',{a:plural(d.alerts,T('perfil'),T('perfis')),b:plural(d.channels,T('canal'),T('canais'))}),T('Trocar'));})()`); await sleep(400); await shot('importar'); await click('#alert [value=y]');
  await js(`call('importApply').then(()=>toast(T('Importado. {n} não entraram.',{n:1})))`); ok(await until(`S.sources.length===1&&S.sources[0].target.name==='Canal do Leo'&&S.channels.length===2`), 'importar troca avisos e canais');
  const disk = fs.readFileSync(path.join(dir, 'avisante.json'), 'utf8'); ok(!disk.includes('api/webhooks'), 'no disco os links continuam cifrados');
  ok((await js(`call('importApply').then(()=>'',e=>e.message)`)).length > 0, 'não aplica duas vezes');
  fs.writeFileSync(file, '{"a":1}'); ok((await js(`call('importFile',{file:${JSON.stringify(file)}}).then(()=>'',e=>e.message)`)) === L('Este arquivo não é do Flare.', 'This is not a Flare file.'), 'arquivo estranho é recusado'); ok(await js(`S.sources.length===1`), 'e nada muda');
  console.log(bad ? 'COM FALHA' : 'TUDO ok'); app.exit(bad ? 1 : 0);
})().catch((e) => { console.log('ERRO', e.stack); app.exit(1); });
