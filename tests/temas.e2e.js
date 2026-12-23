// Alert themes, end to end: picking one, the sample, the real alert, every size and position, contrast and photos.
// Usage: electron tests/temas.e2e.js <output-folder>. Opens the real app, hidden and muted; no outside address is reached.
const { app, BrowserWindow, session, screen } = require('electron');
process.on('uncaughtException', (e) => { console.log('ERRO', e.stack || String(e)); process.exit(1); }); // console only, never a window on screen
const fs = require('fs'), os = require('os'), path = require('path');
const out = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'flare-temas-fotos-'));
fs.mkdirSync(out, { recursive: true });
process.env.AVISANTE_TEST = '1';
const data = process.env.VGEN_NOTIFIER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'flare-temas-e2e-'));
const FACE = 'https://foto.teste/rosto.svg', SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" width="80" height="80"><rect width="80" height="80" fill="#8fc7d8"/><circle cx="40" cy="36" r="17" fill="#f3cfb3"/><path d="M20 38C16 12 64 10 60 38C54 30 46 26 40 26S26 30 20 38Z" fill="#5b3a57"/><path d="M12 80C14 60 28 56 40 56S66 60 68 80Z" fill="#e8737f"/><circle cx="34" cy="38" r="2" fill="#33202f"/><circle cx="46" cy="38" r="2" fill="#33202f"/></svg>';
const OLD = { fx: 'fade', color: '', level: 120, size: 90, opacity: 80 };
fs.writeFileSync(path.join(data, 'avisante.json'), JSON.stringify({ version: 2, started: true, paused: true, xLikes: true, autoUpdate: false, channels: [], screen: { on: true, sound: '', stay: 0, pos: 'top', scale: 100, border: OLD },
  sources: [{ id: 'aaaaaaaaaaaa', network: 'youtube', enabled: false, pc: true, target: { id: 'UC' + 'a'.repeat(22), name: 'Estúdio Coração de Maçã', avatar: FACE, url: 'https://www.youtube.com/' }, events: { video: { on: true, channelId: '', mention: '' } } }] }));
app.commandLine.appendSwitch('mute-audio');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const timeout = setTimeout(() => { console.log('FALHOU: passou do tempo'); app.exit(1); }, 780000);
const IDS = ['', 'mini', 'neon', 'fofo', 'pixel'], NAME = { '': 'padrao', mini: 'minimalista', neon: 'neon', fofo: 'fofo', pixel: 'pixel' };

(async () => {
  app.whenReady().then(() => session.defaultSession.protocol.handle('https', (q) => (q.url === FACE ? new Response(SVG, { headers: { 'content-type': 'image/svg+xml' } }) : new Response('', { status: 404 }))));
  require('../src/main.js');
  await app.whenReady();
  let win; while (!(win = BrowserWindow.getAllWindows()[0])) await sleep(50);
  const problems = [], listen = (w, who) => w.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') problems.push(who + ': ' + e.message); });
  listen(win, 'tela');
  if (win.webContents.isLoading()) await new Promise((r) => win.webContents.once('did-finish-load', r));
  const js = (c) => win.webContents.executeJavaScript(c, true);
  const until = async (c, what, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(`!!(${c})`)) return; await sleep(60); } throw new Error('não aconteceu: ' + what); };
  const click = (sel) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)throw new Error('sem '+${JSON.stringify(sel)});e.click()})()`);
  const cap = async (w) => { for (let i = 0; ; i++) try { return await w.webContents.capturePage(undefined, { stayHidden: true }); } catch (e) { if (i > 8) throw e; await sleep(120); } };
  const settle = async (w, n = 7) => { for (let i = 0; i < n; i++) { await cap(w); await sleep(90); } }; // a hidden window only animates when captured
  const save = async (w, name) => fs.writeFileSync(path.join(out, name + '.png'), (await cap(w)).toPNG());
  const ok = (c, m) => { if (!c) throw new Error(m); console.log('ok', m); };
  const size = (w, h) => win.setContentSize(w + 48, h + 48);
  const tile = (id) => `.tema[data-theme="${id}"]`;

  // ---------------------------------------------------------------- the page
  size(960, 760);
  await until(`document.querySelector('[data-page=naTela]')`, 'menu'); await click('[data-page=naTela]');
  await until(`document.querySelectorAll('.tema').length===5`, 'cinco temas');
  ok(await js(`document.querySelector('${tile('')}').getAttribute('aria-checked')==='true'&&document.querySelector('.stage .demo').className.trim()==='demo'&&S.settings.screen.border.fx==='fade'&&S.settings.screen.border.level===120`), 'quem já usa: Padrão marcado, borda como estava');
  ok(await js(`(()=>{const h=[...document.querySelectorAll('.looks > *')];return h[0].textContent==='Aparência'&&h[1].classList.contains('temas')})()`), 'temas são a primeira coisa em Aparência');
  ok(await js(`document.querySelector('.temas').getAttribute('role')==='radiogroup'&&[...document.querySelectorAll('.tema')].map(e=>e.textContent.replace('Ana','').replace('Oi!','')).join()==='Padrão,Minimalista,Neon,Fofo,Pixel'`), 'nome embaixo de cada miniatura');
  const net = await js(`demoOf()`);
  for (const [w, h] of [[960, 760], [640, 520]]) {
    size(w, h); await sleep(300);
    for (const id of IDS) {
      await click(tile(id)); await until(`S.settings.screen.theme==='${id}'&&document.querySelector('${tile(id)}').getAttribute('aria-checked')==='true'&&document.querySelectorAll('.tema[aria-checked=true]').length===1`, 'tema ' + id);
      await js(`document.querySelector('.temas').scrollIntoView({block:'start'});document.querySelector('#main').scrollTop-=52`);
      await sleep(150); await settle(win);
      const bad = await js(`(()=>{const o=[];for(const t of document.querySelectorAll('.tema')){const m=t.querySelector('.mostra').getBoundingClientRect(),d=t.querySelector('.demo').getBoundingClientRect(),n=t.querySelector('.nome');if(d.left<m.left+3||d.right>m.right-3||d.top<m.top+3||d.bottom>m.bottom-3)o.push('miniatura '+t.dataset.theme);if(n.scrollWidth>n.clientWidth)o.push('nome '+t.dataset.theme);const b=t.querySelector('b');if(b.scrollWidth>b.clientWidth)o.push('Ana '+t.dataset.theme)}const s=document.querySelector('.stage').getBoundingClientRect(),d=document.querySelector('.stage .demo').getBoundingClientRect();if(d.top<s.top+8||d.bottom>s.bottom-8||d.left<s.left)o.push('amostra');if(document.querySelector('#main').scrollWidth>document.querySelector('#main').clientWidth)o.push('página larga');return o})()`);
      if (bad.length) problems.push(`${w}px ${NAME[id]}: ${bad.join(', ')}`);
      await save(win, `pagina-${w}-${NAME[id]}`);
    }
  }
  size(960, 760);
  ok(await js(`document.fonts.check('500 16px "Pixelify Flare"','ção')&&document.fonts.check('800 15px "Nunito Flare"','ção')&&[...document.fonts].every(f=>f.status==='loaded')`), 'as duas fontes carregam na tela');
  // Going back: the border the user had returns; each theme remembers a change of its own
  await click(tile('')); await until(`S.settings.screen.theme===''`, 'volta');
  ok(await js(`JSON.stringify(S.settings.screen.border)===${JSON.stringify(JSON.stringify(OLD))}`), 'voltar ao Padrão devolve a borda de antes');
  await click(tile('neon')); await until(`S.settings.screen.theme==='neon'`, 'neon'); await js(`call('settings',{screen:{border:{fx:'raio'}}})`); await click(tile('pixel')); await until(`S.settings.screen.theme==='pixel'`, 'pixel'); await click(tile('neon')); await until(`S.settings.screen.border.fx==='raio'`, 'raio'); ok(true, 'cada tema lembra a borda trocada nele');
  await js(`call('settings',{screen:{border:{fx:'simples'}}})`);
  for (const bad of ['"zzz"', '"__proto__"', '7', 'null', '{}']) await js(`call('settings',{screen:{theme:${bad}}}).catch(()=>0)`);
  ok(await js(`call('snapshot').then(s=>s.settings.screen.theme==='neon')`), 'tema desconhecido é recusado');
  // Keyboard: one stop, arrows move and pick
  await js(`document.querySelector('${tile('neon')}').focus();document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}))`); await until(`S.settings.screen.theme==='fofo'&&document.activeElement.dataset.theme==='fofo'&&document.querySelectorAll('.tema[tabindex="0"]').length===1`, 'seta'); ok(true, 'setas do teclado trocam de tema');
  // Color: the sample and the miniatures follow while dragging, before saving
  ok(await js(`(()=>{live('border',{color:'#12ab34'});return [...document.querySelectorAll('.demo')].every(e=>e.style.getPropertyValue('--c').trim()==='#12ab34')})()`), 'a cor muda na amostra e nas miniaturas enquanto arrasta'); await js(`repaint();drawSheet&&0`);
  await js(`call('settings',{color:{id:'${net}',value:'#12ab34'}})`); await until(`document.querySelector('.stage .demo').style.getPropertyValue('--c').trim()==='#12ab34'`, 'cor da rede'); ok(true, 'a cor da rede entra no tema'); await js(`call('settings',{color:{id:'${net}',value:''}})`);
  // English
  await js(`call('settings',{lang:'en'})`); await until(`[...document.querySelectorAll('.tema .nome')].map(e=>e.textContent).join()==='Default,Minimal,Neon,Cute,Pixel'`, 'inglês'); ok(true, 'nomes em inglês'); await js(`call('settings',{lang:'pt'})`); await until(`document.querySelector('.tema .nome').textContent==='Padrão'`, 'português');
  // Inside an alert, under "Adjust…"
  await click('[data-page=avisos]'); await until(`document.querySelector('section.card [data-act=edit]')`, 'lista'); await click('section.card [data-act=edit]'); await until(`document.querySelector('[data-act=screenPage]')`, 'editar'); await click('[data-act=screenPage]'); await until(`document.querySelectorAll('#sheet .tema').length===5`, 'temas no Ajustar');
  await click('#sheet ' + tile('pixel')); await until(`S.settings.screen.theme==='pixel'&&document.querySelector('#sheet .stage .demo').classList.contains('t-pixel')&&document.querySelector('#sheet ${tile('pixel')}').getAttribute('aria-checked')==='true'`, 'pixel no Ajustar'); ok(true, 'o mesmo bloco funciona dentro do aviso');
  for (const [w, h] of [[960, 760], [640, 520]]) for (const id of ['fofo', 'pixel']) { size(w, h); await click('#sheet ' + tile(id)); await until(`S.settings.screen.theme==='${id}'`, id); await js(`document.querySelector('#sheet .temas').scrollIntoView({block:'center'})`); await sleep(400); await settle(win); await save(win, `ajustar-${w}-${NAME[id]}`); }
  await click('[data-act=back]'); await sleep(200); await click('[data-act=close]'); size(960, 760); await sleep(300);

  // ---------------------------------------------------------------- the real alert
  const nets = await js(`S.networks.map(n=>({id:n.id,color:n.color}))`), colorOf = (id) => nets.find((n) => n.id === id).color;
  const TEXTS = {
    curto: { title: 'Ana mandou uma mensagem', text: 'Oi! Vi seu trabalho e adorei. Ainda tem vaga?', network: 'x', avatar: FACE, url: 'https://x.com/ana' },
    longo: { title: 'Estúdio Coração de Maçã & Companhia das Ilustrações Fantásticas', text: 'Atenção: três comissões novas de ilustração já estão à espera! É só responder até amanhã, às 18h, para não perder a vaga da próxima semana.', network: 'twitch', avatar: FACE, url: 'https://twitch.tv/estudio' },
    semfoto: { title: 'Transmissão começou: açaí & pão', text: 'João está ao vivo', network: 'youtube', url: 'https://youtube.com/' },
  };
  const bw = () => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('banner.html'));
  const show = async (k) => { global.__flareShow({ ...TEXTS[k], color: colorOf(TEXTS[k].network) }); await sleep(120); };
  const set = (s) => js(`call('settings',{screen:${JSON.stringify(s)}})`);
  await show('curto'); while (!bw() || bw().webContents.isLoading()) await sleep(50); const b = bw(); listen(b, 'aviso');
  const bj = (c) => b.webContents.executeJavaScript(c), clean = async () => { b.webContents.sendInputEvent({ type: 'mouseMove', x: 1, y: 1 }); for (let i = 0; i < 4; i++) { await bj(`document.querySelectorAll('.slot:not(.out) .x:not(.later)').forEach(x=>x.click())`); await sleep(330); } if (await bj(`!!document.querySelector('.slot')`)) throw new Error('aviso não saiu'); };
  await clean(); await b.webContents.insertCSS('html{background:linear-gradient(120deg,#33475b,#6d7f86)}'); // stands for the desktop behind it
  const shape = `(e)=>{const c=getComputedStyle(e),p=getComputedStyle(e,'::after'),b=getComputedStyle(e.querySelector('b')),t=getComputedStyle(e.querySelector('p'));return JSON.stringify([c.width,c.borderRadius,c.paddingLeft,c.paddingRight,c.paddingTop,c.minHeight,c.gap,c.fontFamily,c.getPropertyValue('--c').trim(),p.background,p.boxShadow,p.clipPath,b.font,b.color,b.textShadow,t.font,t.color])}`;
  for (const id of IDS) {
    await set({ theme: id, pos: 'top', scale: 100 }); await clean();
    // Sample and alert, side by side: same text, same computed look
    await click('[data-page=naTela]'); await until(`document.querySelector('.stage .demo')`, 'amostra'); await js(`call('screenTest',{network:'${net}'})`); await sleep(300); await settle(b); await settle(win); // the sample's color transition also needs drawing
    const [a, z] = [await js(`(${shape})(document.querySelector('.stage .demo'))`), await bj(`(${shape})(document.querySelector('.slot.in .ban'))`)];
    if (a !== z) { const [p, q] = [JSON.parse(a), JSON.parse(z)]; p.forEach((v, i) => { if (v !== q[i]) console.log('  difere', i, v, '|', q[i]); }); }
    const boxes = [await js(`(()=>{const r=document.querySelector('.stage .demo').getBoundingClientRect();return [r.width,r.height]})()`), await bj(`(()=>{const r=document.querySelector('.slot.in .ban').getBoundingClientRect();return [r.width,r.height]})()`)];
    ok(a === z && Math.abs(boxes[0][0] - boxes[1][0]) < 1 && Math.abs(boxes[0][1] - boxes[1][1]) < 1, `${NAME[id]}: o aviso de verdade é igual ao exemplo (${boxes[1].map(Math.round).join(' x ')})`); await clean();
    for (const k of ['curto', 'longo', 'semfoto']) { await show(k); await sleep(250); await settle(b); await save(b, `aviso-${NAME[id]}-${k}`); await clean(); }
    // Mouse over: both buttons visible, inside the card and off the text
    await show('longo'); await sleep(250); await settle(b);
    const [mx, my] = await bj(`(()=>{const r=document.querySelector('.slot.in .ban').getBoundingClientRect();return [Math.round(r.x+r.width/2),Math.round(r.y+r.height/2)]})()`);
    b.webContents.sendInputEvent({ type: 'mouseMove', x: mx, y: my }); await sleep(200); await settle(b);
    const hov = await bj(`(()=>{const c=document.querySelector('.slot.in .ban'),r=c.getBoundingClientRect(),o=[];for(const x of c.querySelectorAll('.x')){const q=x.getBoundingClientRect();if(getComputedStyle(x).opacity<.99)o.push('escondido');if(q.right>r.right-4||q.top<r.top+4||q.bottom>r.bottom-4)o.push('fora');for(const t of c.querySelectorAll('b,p')){const g=document.createRange();g.selectNodeContents(t);const s=getComputedStyle(t),e=t.getBoundingClientRect(),right=e.right-parseFloat(s.paddingRight);if(q.left<right-1&&q.top<e.bottom-1&&q.bottom>e.top+1)o.push('em cima do texto '+t.tagName)}}return o})()`);
    if (hov.length) problems.push(`${NAME[id]} com o mouse: ${[...new Set(hov)].join(', ')}`);
    await save(b, `aviso-${NAME[id]}-mouse`); await clean();
    // Three at once, in every position and at the extreme sizes
    for (const scale of [70, 100, 200]) for (const pos of scale === 100 ? ['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right'] : ['top', 'center', 'bottom-right']) {
      await set({ pos, scale }); await clean(); const before = b.getBounds().width; for (const k of ['curto', 'longo', 'semfoto']) await show(k);
      await sleep(200); await settle(b, 6);
      const bad = await bj(`(()=>{const o=[],s=[...document.querySelectorAll('.slot.in .ban')];if(s.length!==3)o.push(s.length+' avisos');const R=s.map(e=>e.getBoundingClientRect()).sort((a,b)=>a.top-b.top);R.forEach((r,i)=>{if(r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight)o.push('fora da janela '+Math.round(r.top)+'..'+Math.round(r.bottom)+' de '+innerHeight);if(i&&r.top<R[i-1].bottom+4)o.push('encostados')});if(document.documentElement.scrollWidth>innerWidth)o.push('larga');for(const e of s){const r=e.getBoundingClientRect();for(const t of e.querySelectorAll('b,p,.who')){const q=t.getBoundingClientRect();if(q.top<r.top+3||q.bottom>r.bottom-3||q.left<r.left+3||q.right>r.right-3)o.push('corta '+t.tagName)}}return [...new Set(o)]})()`);
      if (bad.length) problems.push(`${NAME[id]} ${scale}% ${pos}: ${bad.join(', ')}`);
      if (pos === 'top' || (scale === 100 && pos === 'bottom-right')) await save(b, `tres-${NAME[id]}-${scale}-${pos}`);
      await clean();
    }
    console.log('ok', `${NAME[id]}: três juntos, 15 combinações de lugar e tamanho conferidas`);
    // Contrast of the text over the card, for every network color and the extremes
    await set({ pos: 'top', scale: 100 }); await clean(); await show('curto'); await settle(b, 3);
    const worst = await bj(`(()=>{const e=document.querySelector('.slot.in .ban'),cv=document.createElement('canvas').getContext('2d',{willReadFrequently:true});cv.canvas.width=cv.canvas.height=1;
      const px=(...l)=>{cv.clearRect(0,0,1,1);for(const c of l){cv.fillStyle=c;cv.fillRect(0,0,1,1)}return [...cv.getImageData(0,0,1,1).data]},lum=(p)=>{const [r,g,b]=p.map(v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b};
      let w=99,at='';for(const c of ${JSON.stringify([...nets.map((n) => n.color), '#000000', '#ffffff', '#0000ff', '#ffff00'])}){e.style.setProperty('--c',c);const bg=getComputedStyle(e,'::after').backgroundColor;for(const t of ['b','p','.x']){const a=lum(px(bg)),z=lum(px(bg,getComputedStyle(e.querySelector(t)).color)),k=(Math.max(a,z)+.05)/(Math.min(a,z)+.05);if(k<w){w=k;at=c+' '+t}}}return [w,at]})()`);
    ok(worst[0] >= 4.5, `${NAME[id]}: contraste mínimo ${worst[0].toFixed(2)}:1 (${worst[1]})`); await clean();
  }
  ok(await bj(`[...document.fonts].every(f=>f.status==='loaded')`), 'as fontes carregam no aviso');
  // Every network color, in the two themes that depend on it the most
  for (const id of ['neon', 'fofo', 'pixel']) { await set({ theme: id, pos: 'top', scale: 100 }); await clean(); for (const n of ['vgen', 'bluesky', 'pinterest']) { if (!nets.some((x) => x.id === n)) continue; global.__flareShow({ ...TEXTS.semfoto, network: n, color: colorOf(n) }); await sleep(120); } await sleep(200); await settle(b); await save(b, `cores-${NAME[id]}`); await clean(); }
  // Border and glow remain adjustable in every theme
  for (const id of ['neon', 'fofo', 'pixel', 'mini']) for (const fx of ['raio', 'neve', 'fogo', 'nenhuma']) { await set({ theme: id, border: { fx } }); await clean(); await show('curto'); await sleep(200); await settle(b, 5); if ((await bj(`document.querySelectorAll('.ban canvas.fx').length>0`)) !== (fx !== 'nenhuma')) problems.push(`${id} com ${fx}`); await save(b, `borda-${NAME[id]}-${fx}`); await clean(); }
  console.log('ok bordas trocadas em cima dos temas');
  // Less motion and more contrast
  b.webContents.debugger.attach(); await b.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-contrast', value: 'more' }] });
  for (const id of IDS) { await set({ theme: id }); await clean(); await show('curto'); await sleep(250); await settle(b, 3); if (!(await bj(`matchMedia('(prefers-reduced-motion: reduce)').matches&&getComputedStyle(document.querySelector('.ban')).transform==='none'&&+getComputedStyle(document.querySelector('.ban')).opacity===1`))) problems.push('movimento reduzido ' + id); await save(b, `calmo-${NAME[id]}`); await clean(); }
  console.log('ok movimento reduzido e mais contraste');
  const kept = JSON.parse(fs.readFileSync(path.join(data, 'avisante.json'), 'utf8')).screen; ok(kept.theme === 'pixel' && kept.borders[''].fx === 'fade', 'tema e borda antiga gravados no disco');
  console.log(problems.length ? 'PROBLEMAS:\n' + [...new Set(problems)].join('\n') : 'sem erros de console nem de layout');
  clearTimeout(timeout); app.exit(problems.length ? 1 : 0);
})().catch((e) => { console.log('FALHOU:', e.stack); app.exit(1); });
