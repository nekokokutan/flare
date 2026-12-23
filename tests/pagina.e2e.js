// Watched page, end to end in the real app: paste a shop link, price drop, clock and ad changes, page down, text change, PT and EN, wide and narrow.
// Usage: electron tests/pagina.e2e.js <output-folder>. Hidden and muted; the only site is a fake shop on 127.0.0.1.
const { app, BrowserWindow } = require('electron');
process.on('uncaughtException', (e) => { console.log('ERRO', e.stack || String(e)); process.exit(1); });
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const out = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'flare-pagina-fotos-'));
fs.mkdirSync(out, { recursive: true });
process.env.AVISANTE_TEST = '1';
const data = process.env.VGEN_NOTIFIER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'flare-pagina-e2e-'));
process.on('exit', () => { try { fs.rmSync(data, { recursive: true, force: true }); } catch {} });
fs.writeFileSync(path.join(data, 'avisante.json'), JSON.stringify({ version: 2, started: true, autoUpdate: false, channels: [], sources: [], screen: { on: true, sound: '', stay: 0 } }));
require('../src/sources').page.again = 300; // the second read comes quickly in the test
app.commandLine.appendSwitch('mute-audio');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const timeout = setTimeout(() => { console.log('FALHOU: passou do tempo'); app.exit(1); }, 300000);

// ---- the fake shop
const site = { price: 'R$ 199', clock: 0, ad: 'Compre já', extra: '', status: 200 };
const shop = () => `<!doctype html><html><head><title>Caneca do dragão</title></head><body><nav>Carrinho (2)</nav><div class="ad-slot">${site.ad}</div>
<main><h1>Caneca do dragão</h1><p>Atualizado às 10:${String(site.clock).padStart(2, '0')}:00</p><p>De R$ 299 por ${site.price}</p><p>ou 12x de R$ 16,58</p><p>${1000 + site.clock} pessoas vendo</p>
<p>Caneca de cerâmica, 350 ml, pintada à mão. Cada peça é única, feita no ateliê com esmalte atóxico, pode ir ao micro-ondas e à lava-louças com cuidado. Acompanha caixa de presente.</p><p>Entrega para todo o Brasil.</p><p>Lavar à mão.</p><p>Cor: azul</p><p>Peso: 400 g</p><p>Feita no Brasil</p>${site.extra}</main></body></html>`;
const blog = `<html><head><title>Diário da Bia</title></head><body><main><h1>Diário</h1>${[1, 2, 3, 4, 5, 6].map((i) => `<p>Post ${i}: um texto do diário sem preço, só para ler com calma.</p>`).join('')}</main></body></html>`;
let hits = 0;
const srv = http.createServer((q, s) => { hits++; if (q.url.startsWith('/bloqueio')) { s.writeHead(200, { 'content-type': 'text/html' }); return s.end('<main><h1>Just a moment...</h1><p>Verify you are human by completing the action below.</p></main>'); }
  if (q.url.startsWith('/blog')) { s.writeHead(200, { 'content-type': 'text/html' }); return s.end(blog); } s.writeHead(site.status, { 'content-type': 'text/html; charset=utf-8' }); s.end(site.status === 200 ? shop() : '<p>Erro</p>'); });
// Nothing leaves the PC: only the fake shop answers.
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => { if (/^http:\/\/127\.0\.0\.1:\d+\//.test(String(u))) return realFetch(u, o); throw new TypeError('sem internet no teste'); };

(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  require('../src/main.js');
  await app.whenReady();
  let win; while (!(win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('index.html')) || null)) await sleep(50);
  const problems = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error') problems.push('console: ' + e.message); });
  if (win.webContents.isLoading()) await new Promise((r) => win.webContents.once('did-finish-load', r));
  const js = (c) => win.webContents.executeJavaScript(c, true);
  const until = async (c, what, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(`!!(${c})`)) return; await sleep(80); } throw new Error('não aconteceu: ' + what); };
  const click = (sel) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)throw new Error('sem '+${JSON.stringify(sel)});e.click()})()`);
  const cap = async (w = win) => { for (let i = 0; ; i++) try { return await w.webContents.capturePage(undefined, { stayHidden: true }); } catch (e) { if (i > 8) throw e; await sleep(120); } };
  const settle = async (w = win, n = 6) => { for (let i = 0; i < n; i++) { await cap(w); await sleep(90); } };
  let shot = 0; const pad = (x) => String(x).padStart(2, '0');
  const save = async (name, w = win) => { await settle(w); fs.writeFileSync(path.join(out, `${pad(++shot)}-${name}.png`), (await cap(w)).toPNG()); };
  const ok = (c, m) => { if (!c) throw new Error(m); console.log('ok', m); };
  const size = (w, h) => win.setContentSize(w + 48, h + 48);
  const typeIn = (sel, text) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.focus();e.value=${JSON.stringify(text)};e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  const history = () => js(`S.activity.filter(a=>!a.test).map(a=>a.title)`);
  const bw = () => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('banner.html'));
  const bannerText = async () => { const b = bw(); return b ? b.webContents.executeJavaScript(`[...document.querySelectorAll('.slot')].map(s=>s.innerText.replace(/\\s+/g,' ')).join(' | ')`) : ''; };
  const clearBanner = async () => { const b = bw(); if (b) { await b.webContents.executeJavaScript(`document.querySelectorAll('.slot .x:not(.later)').forEach(x=>x.click())`).catch(() => {}); await sleep(600); } };
  // One read of every alert, as "Check now" does, and wait until it ends.
  const check = async () => { const h = hits; await js(`call('checkNow')`); await sleep(200); await until(`!S.checking`, 'leitura terminou', 20000); if (hits === h) throw new Error('a leitura não buscou a página'); await sleep(400); };
  const layout = () => js(`(()=>{const o=[];for(const s of document.querySelectorAll('#sheet .sb, #main'))if(s.scrollWidth>s.clientWidth+1)o.push('rolagem de lado');return o})()`);

  // ---------------------------------------------------------------- PT, 960: paste a shop link (no RSS)
  size(960, 760);
  await until(`typeof S==='object' && S && document.querySelector('[data-act=add]')`, 'tela pronta');
  await save('lista-vazia-pt-960');
  await click('[data-act=add]');
  await until(`document.querySelector('#sheet form[data-form=link]')`, 'novo aviso');
  ok(await js(`!!document.querySelector('#sheet [data-act=pick][data-id=page]')`), 'a grade tem "Página da web"');
  await save('novo-aviso-pt-960');
  await typeIn('#sheet form[data-form=link] input[name=q]', base + '/caneca');
  await js(`document.querySelector('#sheet form[data-form=link]').requestSubmit()`);
  await until(`document.querySelector('#sheet [data-act=saveSource]')`, 'folha do aviso', 15000);
  ok(await js(`document.querySelector('#sheet-title').textContent==='Caneca do dragão'`), 'link sem RSS virou página vigiada, com o nome da página');
  ok(await js(`(()=>{const t=[...document.querySelectorAll('#sheet [data-key=oque] .ev .t')].map(e=>e.textContent);return t.join('|')==='Preço mudou|Texto mudou'})()`), 'tipos: Preço mudou e Texto mudou');
  ok(await js(`document.querySelector('#sheet [data-act=ev][data-ev=price]').getAttribute('aria-checked')==='true'&&document.querySelector('#sheet [data-act=ev][data-ev=change]').getAttribute('aria-checked')==='false'`), 'de fábrica: preço ligado, texto desligado');
  ok(await js(`document.querySelector('#sheet [data-key=dica-preco]').textContent==='Preço agora: R$ 199'`), 'a folha mostra o preço achado antes de criar');
  ok(await js(`document.querySelector('#sheet [data-chg=filterOnly]').placeholder==='ex.: esgotado'&&document.querySelector('#sheet [data-chg=filterNever]').placeholder==='ex.: subiu'`), 'exemplo do filtro serve para página: "ex.: esgotado"');
  ok(await js(`!document.querySelector('#sheet [data-key=juntar]')&&!!document.querySelector('#sheet [data-chg=filterOnly]')`), 'folha da página sem "Juntar avisos parecidos"');
  problems.push(...(await layout()));
  await save('folha-pagina-pt-960');
  await click('#sheet [data-act=saveSource]');
  await until(`!document.querySelector('#sheet').open`, 'salvou');
  await until(`S.sources[0]?.status?.ok===true`, 'primeira leitura', 15000);
  ok((await history()).length === 0, 'primeira leitura calada');
  await save('lista-com-pagina-pt-960');

  // ---------------------------------------------------------------- a blocked page is refused when creating
  await click('[data-act=add]');
  await until(`document.querySelector('#sheet form[data-form=link]')`, 'novo aviso (bloqueio)');
  await typeIn('#sheet form[data-form=link] input[name=q]', base + '/bloqueio');
  await js(`document.querySelector('#sheet form[data-form=link]').requestSubmit()`);
  await until(`document.querySelector('#sheet .err')?.textContent.includes('não deixa o Flare ler')`, 'recusou a página de verificação', 20000);
  ok(await js(`S.sources.length===1`), 'página de verificação: não criou o aviso e disse por quê');
  await save('bloqueio-recusado-pt-960');
  await js(`document.querySelector('#sheet').close()`); await sleep(300);
  // ---------------------------------------------------------------- clock, counter and ad change: nothing
  for (let i = 1; i <= 3; i++) { site.clock = i; site.ad = 'Oferta ' + i; await check(); }
  ok((await history()).length === 0, 'relógio, contador e anúncio mudando: nenhum aviso');

  // ---------------------------------------------------------------- price drop: one alert with before and after
  site.price = 'R$ 149'; await check();
  ok(JSON.stringify(await history()) === JSON.stringify(['Caneca do dragão — Preço caiu: R$ 199 → R$ 149']), 'preço caiu: um aviso, com o nome da página e "R$ 199 → R$ 149"');
  ok((await bannerText()).includes('Caneca do dragão') && (await bannerText()).includes('Preço caiu: R$ 199 → R$ 149'), 'o aviso apareceu na tela (janela escondida), com o nome da página');
  await save('aviso-preco-caiu', bw());
  await clearBanner();
  await check();
  ok((await history()).length === 1, 'não repete');

  // ---------------------------------------------------------------- page down: not a change
  site.status = 503; for (let i = 0; i < 3; i++) await check();
  ok((await history()).length === 1, 'página fora do ar: nenhum aviso');
  await until(`S.sources[0].status&&S.sources[0].status.ok===false`, 'erro na lista');
  ok(await js(`document.querySelector('section.card [data-key=erro]').textContent.includes('não conta como mudança')`), 'a lista diz que a página não abriu e que isso não é mudança');
  await save('pagina-fora-pt-960');
  site.status = 200; await check();
  ok((await history()).length === 1 && await js(`S.sources[0].status.ok===true`), 'voltou igual: nada, e o erro some');

  // ---------------------------------------------------------------- text: turn it on and add a line
  await click(`section.card [data-act=edit]`);
  await until(`document.querySelector('#sheet [data-act=ev][data-ev=change]')`, 'editar');
  await click('#sheet [data-act=ev][data-ev=change]');
  await click('#sheet [data-act=saveSource]');
  await until(`!document.querySelector('#sheet').open`, 'salvou texto');
  await sleep(800);
  site.extra = '<p>Últimas unidades da cor verde</p>'; await check();
  const h = await history();
  ok(h.length === 2 && h[0] === 'Caneca do dragão — O texto da página mudou', 'texto novo: "Caneca do dragão — O texto da página mudou"');
  ok((await bannerText()).includes('Últimas unidades da cor verde'), 'o aviso diz o que entrou');
  await save('aviso-texto-pt', bw());
  await clearBanner();
  await js(`document.querySelector('[data-act=go][data-page=atividade]')?.click()`);
  await sleep(500); await save('historico-pt-960');

  // ---------------------------------------------------------------- EN, 640: a page without price, through the tile
  await js(`call('settings',{lang:'en'})`); await until(`S.lang==='en'`, 'inglês');
  size(640, 520);
  await js(`document.querySelector('[data-act=go][data-page=avisos]')?.click()`); await sleep(300);
  await click('[data-act=add]');
  await until(`document.querySelector('#sheet [data-act=pick][data-id=page]')`, 'grade EN');
  ok(await js(`document.querySelector('#sheet [data-act=pick][data-id=page]').textContent.trim()==='Web page'`), 'EN: "Web page"');
  await click('#sheet [data-act=pick][data-id=page]');
  await until(`document.querySelector('#sheet form[data-form=find]')`, 'campo do link');
  ok(await js(`document.querySelector('#sheet form[data-form=find] input').placeholder==='https://shop.com/product'`), 'EN: exemplo do link');
  await save('pagina-link-en-640');
  await typeIn('#sheet form[data-form=find] input[name=q]', base + '/blog');
  await js(`document.querySelector('#sheet form[data-form=find]').requestSubmit()`);
  await until(`document.querySelector('#sheet [data-act=saveSource]')`, 'folha EN', 15000);
  ok(await js(`(()=>{const t=[...document.querySelectorAll('#sheet [data-key=oque] .ev .t')].map(e=>e.textContent);return t.join('|')==='Price changed|Text changed'})()`), 'EN: Price changed, Text changed');
  ok(await js(`document.querySelector('#sheet [data-key=dica-preco]').textContent==="Couldn't find a price on this page. Flare can only alert when the text changes."`), 'EN: sem preço, a folha avisa antes de criar');
  ok(await js(`document.querySelector('#sheet [data-act=ev][data-ev=price]').getAttribute('aria-checked')==='false'&&document.querySelector('#sheet [data-act=ev][data-ev=change]').getAttribute('aria-checked')==='true'`), 'EN: sem preço, começa com "Text changed" ligado');
  problems.push(...(await layout()));
  await save('folha-pagina-en-640');
  await click('#sheet [data-act=saveSource]');
  await until(`!document.querySelector('#sheet').open`, 'salvou EN');
  await until(`S.sources.find(s=>s.target.name==='Diário da Bia')?.status?.ok===true`, 'leu o blog', 15000);
  // The price alert switched on by hand on a page without price: the list says only the text counts.
  await js(`(()=>{const s=S.sources.find(s=>s.target.name==='Diário da Bia');return call('sourceSave',{id:s.id,events:{...s.events,price:{...s.events.price,on:true}}})})()`);
  await until(`S.sources.find(s=>s.target.name==='Diário da Bia')?.status?.note`, 'recado de sem preço', 15000);
  ok(await js(`document.querySelector('section.card [data-key=recado]').textContent.includes("Couldn't find a price on this page. Flare only alerts if the text changes.")&&!document.querySelector('section.card [data-key=recado] button')`), 'EN: página sem preço diz que só o texto é vigiado, sem botão inútil');
  await save('lista-en-640');
  site.price = 'R$ 99'; await check();
  ok((await bannerText()).includes('Price dropped: R$ 149 → R$ 99'), 'EN: "Price dropped: R$ 149 → R$ 99" na tela');
  await save('aviso-preco-en', bw());
  await clearBanner();
  const pt = await js(`(()=>{const t=document.querySelector('#main').innerText;return ['Preço','Página','não conta','Texto mudou'].filter(w=>t.includes(w))})()`);
  ok(!pt.length, 'EN: sem português sobrando na lista: ' + pt.join(','));

  ok(!problems.length, 'sem erros de console nem de layout: ' + problems.join(' / '));
  console.log('FIM OK');
  clearTimeout(timeout); srv.close(); app.exit(0);
})().catch((e) => { console.log('FALHOU', e.stack || String(e)); app.exit(1); });
