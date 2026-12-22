// What's new in 2.15, end to end: guided first use, Discord page, footer and history,
// login reset and beta badge. Opens the real app, hidden and muted, in PT and EN.
// Usage: electron tests/novidades.e2e.js [output-folder] [pt|en] [inicio|reinicio|canais]
// Without a language: runs everything, one Flare at a time (pt and en; "reinicio" reopens the same folder as "inicio").
// Discord is a local server. Never touches %APPDATA%\VGen Notifier: each step uses a temporary folder.
const { app, BrowserWindow } = require('electron');
process.on('uncaughtException', (e) => { console.log('ERRO', e.stack || e); process.exit(1); }); // test error: console only, never a window on screen
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const out = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'flare-novidades-'));
fs.mkdirSync(out, { recursive: true });
const lang = process.argv[3], phase = process.argv[4];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const safeDir = (d) => { const bad = path.join(process.env.APPDATA || '', 'VGen Notifier').toLowerCase(); if (!d || path.resolve(d).toLowerCase().startsWith(bad)) { console.log('ERRO pasta de dados proibida:', d); process.exit(1); } return d; };

if (!lang) {
  // ---------------------------------------------------------------- runner: one step at a time, each in a new Flare
  app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'flare-novidades-maestro-')));
  app.disableHardwareAcceleration();
  const { spawn } = require('child_process');
  const run = (lg, ph, env) => new Promise((res) => {
    const p = spawn(process.execPath, [__filename, out, lg, ph], { env: Object.fromEntries(Object.entries({ ...process.env, ...env }).filter(([k]) => k !== 'ELECTRON_RUN_AS_NODE')), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let buf = '', okN = 0, bad = 0, fim = false;
    const line = (l) => { if (!l.trim()) return; if (/^ok /.test(l)) okN++; if (/^(FALHOU|ERRO|TEMPO)/.test(l)) bad++; if (l === 'FIM') fim = true; else console.log(l); };
    p.stdout.on('data', (c) => { buf += c; const ls = buf.split(/\r?\n/); buf = ls.pop(); ls.forEach(line); });
    p.stderr.on('data', (c) => { const s = String(c); if (/error/i.test(s) && !/(GPU|gpu_|cache|DevTools|Autofill|dxgi|disk_cache|ssl_client_socket|net_error|handshake)/.test(s)) process.stderr.write(s); });
    const kill = setTimeout(() => { console.log(`FALHOU [${lg}/${ph}] passou de 95 s`); p.kill(); }, 95000);
    p.on('exit', (code) => { clearTimeout(kill); line(buf); res(code === 0 && fim && okN > 0 && !bad); });
  });
  setTimeout(() => { console.log('TEMPO: o conjunto passou de 9 min'); app.exit(1); }, 540000);
  (async () => {
    let all = true;
    for (const lg of ['pt', 'en']) {
      const d = safeDir(fs.mkdtempSync(path.join(os.tmpdir(), `flare-novidades-${lg}-`))), d2 = safeDir(fs.mkdtempSync(path.join(os.tmpdir(), `flare-novidades-${lg}-canais-`)));
      for (const [ph, env] of [['inicio', { FLARE_E2E_DIR: d }], ['reinicio', { FLARE_E2E_DIR: d }], ['canais', { FLARE_E2E_DIR: d2 }]]) {
        const t = Date.now(), good = await run(lg, ph, env);
        console.log(`${good ? 'ETAPA ok' : 'ETAPA FALHOU'} ${lg}/${ph} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
        all = all && good;
      }
      for (const x of [d, d2]) try { fs.rmSync(x, { recursive: true, force: true }); } catch {} // only this test's temporary folders
    }
    console.log(all ? 'TUDO ok' : 'ALGO FALHOU', '| fotos em', out);
    app.exit(all ? 0 : 1);
  })().catch((e) => { console.log('ERRO', e.stack || e); app.exit(1); });
} else {
  // ---------------------------------------------------------------- one step, in a real Flare
  const dir = safeDir(process.env.FLARE_E2E_DIR || fs.mkdtempSync(path.join(os.tmpdir(), `flare-novidades-${lang}-${phase}-`)));
  process.env.AVISANTE_TEST = '1';
  process.env.VGEN_NOTIFIER_DATA = dir;
  app.commandLine.appendSwitch('mute-audio');
  const L = (pt, en) => (lang === 'en' ? en : pt);
  const tag = `[${lang}/${phase}]`;
  let fails = 0;
  const ok = (v, name) => { console.log(v ? 'ok' : 'FALHOU', tag, name); if (!v) fails++; return !!v; };
  const timeout = setTimeout(() => { console.log('TEMPO', tag, 'passou de 90 s'); app.exit(1); }, 90000);
  const cfgFile = path.join(dir, 'avisante.json'), stateFile = path.join(dir, 'avisante-estado.json');
  const disk = () => JSON.parse(fs.readFileSync(cfgFile, 'utf8'));

  // Fake Discord: GET returns the webhook name, POST counts what arrived.
  const got = [];
  const srv = http.createServer((q, s) => {
    let b = '';
    q.on('data', (c) => (b += c));
    q.on('end', () => {
      if (q.method === 'GET') { s.writeHead(200, { 'content-type': 'application/json' }); return s.end('{"name":"Gancho"}'); }
      if (q.method === 'PATCH') { s.writeHead(200, { 'content-type': 'application/json' }); return s.end('{}'); }
      let body = {}; try { body = JSON.parse(b); } catch {}
      got.push({ url: q.url.split('?')[0], body }); s.writeHead(204); s.end();
    });
  });

  (async () => {
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${srv.address().port}`;
    if (phase === 'inicio') {
      global.__flareStart = true;
      fs.writeFileSync(cfgFile, JSON.stringify({ version: 2, lang }));
    } else if (phase === 'reinicio') {
      global.__flareStart = true; // even when asked for, the first use doesn't return: the folder already says started
    } else if (phase === 'canais') {
      const ev = (ch, ...k) => Object.fromEntries(k.map((x) => [x, { on: true, channelId: ch, mention: '' }]));
      fs.writeFileSync(cfgFile, JSON.stringify({ version: 2, lang, paused: true, started: true,
        channels: [{ id: 'c1', name: 'avisos', webhookUrl: base + '/a' }, { id: 'c2', name: 'lives', webhookUrl: base + '/b', error: 'Este webhook foi apagado no Discord.' }, { id: 'c3', name: 'geral', webhookUrl: base + '/c' }],
        sources: [
          { id: 'a', network: 'vgen', enabled: true, pc: false, target: { id: 'me', name: 'Minha conta' }, events: ev('c1', 'commission', 'message') },
          { id: 'b', network: 'youtube', enabled: true, pc: false, target: { id: 'UC1', name: 'Canal da Bia', url: 'https://youtube.com/@x' }, events: ev('c2', 'video', 'live') },
          { id: 'c', network: 'youtube', enabled: true, pc: false, target: { id: 'UC2', name: 'Canal do Leo', url: 'https://youtube.com/@y' }, events: ev('c1', 'video') },
        ] }));
      fs.writeFileSync(stateFile, JSON.stringify({ trayTold: true, activity: [
        { id: 'h1', at: Date.now() - 60000, channelId: 'c3', channelName: 'geral', network: 'vgen', title: 'VGen: conta desconectada', label: 'Login', status: 'entregue' },
        { id: 'h2', at: Date.now() - 120000, channelId: 'c1', channelName: 'avisos', network: 'youtube', title: 'Canal da Bia ao vivo', label: 'Lives', status: 'entregue' },
      ] }));
    } else throw new Error('etapa desconhecida: ' + phase);

    require('../src/main.js');
    await app.whenReady();
    let win;
    for (let i = 0; i < 200 && !(win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('index.html'))); i++) await sleep(50);
    if (!win) throw new Error('a janela do Flare não abriu');
    const problems = [];
    win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 3) { problems.push(e.message); console.log('CONSOLE', tag, e.message); } });
    if (win.webContents.isLoading()) await new Promise((r) => win.webContents.once('did-finish-load', r));
    const js = (c) => win.webContents.executeJavaScript(c, true);
    const until = async (c, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await js(`!!(${c})`)) return true; } catch {} await sleep(60); } return false; };
    const waitNode = async (f, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (f()) return true; } catch {} await sleep(60); } return false; };
    const click = (sel) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)throw new Error('sem '+${JSON.stringify(sel)});e.click()})()`);
    const type = (sel, v) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    const text = (sel) => js(`document.querySelector(${JSON.stringify(sel)})?.textContent.trim()??null`);
    let n = 0;
    const cap = async () => { for (let i = 0; ; i++) try { return await win.webContents.capturePage(undefined, { stayHidden: true }); } catch (e) { if (i > 8) throw e; await sleep(120); } };
    const shot = async (name) => { await sleep(120); for (let i = 0; i < 5; i++) { await cap(); await sleep(110); } fs.writeFileSync(path.join(out, `${lang}-${phase}-${String(++n).padStart(2, '0')}-${name}.png`), (await cap()).toPNG()); };
    // Each part runs alone: if one breaks, the others still count.
    const part = async (name, fn) => { try { await fn(); } catch (e) { ok(false, `${name}: ${e.message}`); } try { await js(`document.querySelector('#alert').open&&document.querySelector('#alert').close();document.querySelector('#sheet').open&&close()`); } catch {} await sleep(250); };
    await until(`S&&S.networks&&S.settings`, 10000);

    if (phase === 'inicio') {
      await part('primeiro uso', async () => {
        ok(await until(`document.querySelector('#sheet').open&&document.querySelector('[data-act=startGo]')`, 8000), 'primeiro uso: abre sozinho com a pasta vazia');
        ok((await text('[data-act=startGo]')) === L('Começar', 'Get started') && (await text('[data-act=startSkip]')) === L('Agora não', 'Not now'), 'boas-vindas com Começar e Agora não no idioma certo');
        await shot('boas-vindas');
        await click('[data-act=startSkip]');
        ok(await until(`!document.querySelector('#sheet').open`), '"Agora não" fecha');
        ok(await waitNode(() => disk().started === true, 4000), '"Agora não" grava started na configuração');
        await sleep(1200); ok(await js(`!document.querySelector('#sheet').open`), 'depois de "Agora não", não reabre sozinho');
      });
      const toWhere = async () => { await js(`open({kind:'start'})`); await until(`document.querySelector('[data-act=startGo]')`); await click('[data-act=startGo]'); return until(`document.querySelectorAll('.pickwhere').length===3`); };
      // Chosen network and found profile: what findTarget opens (without the internet).
      const newAlert = `open({kind:'events',net:'youtube',target:{id:'UC_teste',name:'Canal Teste'},q:'',...blank(net('youtube'))})`;
      const where = async () => js(`[document.querySelector('[data-act=wherePc]')?.getAttribute('aria-checked'),document.querySelector('[data-act=whereDc]')?.getAttribute('aria-checked')].join()`);
      await part('Na tela do PC', async () => {
        ok(await toWhere(), 'Começar: três escolhas');
        ok(JSON.stringify(await js(`[...document.querySelectorAll('.pickwhere b')].map(b=>b.textContent)`)) === JSON.stringify(L(['Na tela do PC', 'No Discord', 'Os dois'], ['On this PC', 'On Discord', 'Both'])), 'as três escolhas no idioma certo');
        await shot('onde');
        await click('.pickwhere[data-v=pc]');
        ok(await until(`sheet&&sheet.kind==='add'&&document.querySelector('#sheet [data-act=pick][data-id=youtube]')`), 'Na tela do PC: vai direto para escolher a rede');
        await shot('redes');
        await js(newAlert); await until(`document.querySelector('[data-act=wherePc]')`);
        ok((await where()) === 'true,false', 'Na tela do PC: aviso novo com tela ligada e Discord desligado');
        await shot('aviso-na-tela');
      });
      await part('No Discord', async () => {
        ok(await toWhere(), 'de novo: três escolhas');
        await click('.pickwhere[data-v=dc]');
        ok(await until(`sheet&&sheet.kind==='channel'&&sheet.prev?.kind==='add'&&document.querySelector('#sheet [name=url]')`), 'No Discord sem canal: abre o canal novo primeiro');
        await shot('dc-canal');
      });
      await part('Os dois', async () => {
        ok(await toWhere(), 'mais uma vez: três escolhas');
        await click('.pickwhere[data-v=both]');
        ok(await until(`sheet&&sheet.kind==='channel'&&sheet.prev?.kind==='add'&&document.querySelector('#sheet [name=url]')`), 'Os dois sem canal: abre o canal novo primeiro');
        await type('#sheet [name=url]', base + '/novo'); await type('#sheet [name=name]', 'avisos'); await click('#sheet .sf .main');
        ok(await until(`S.channels.length===1&&sheet&&sheet.kind==='add'`, 8000), 'Os dois: depois do canal, segue para escolher a rede');
        await js(newAlert); await until(`document.querySelector('[data-act=whereDc]')`);
        ok((await where()) === 'true,true' && (await js(`document.querySelector('[data-chg=dcChannel]')?.selectedOptions[0]?.textContent`)) === 'avisos', 'Os dois: aviso novo com tela e Discord, no canal criado');
        await shot('dois');
      });
      ok(disk().started === true, 'started continua gravado no fim');
    }

    if (phase === 'reinicio') {
      await part('reinício', async () => {
        ok(disk().started === true && !(disk().sources || []).length, 'a pasta reaberta tem started e nenhum aviso (só o started segura o primeiro uso)');
        await sleep(3000); // the first use opens on the first snapshot the app sends
        ok(await js(`!document.querySelector('#sheet').open&&!document.querySelector('[data-act=startGo]')`), 'depois de reiniciar, o primeiro uso não aparece de novo');
        ok((await js(`call('snapshot').then(s=>s.start)`)) === false, 'o app diz que o primeiro uso já foi feito');
        await shot('reaberto');
      });
    }

    if (phase === 'canais') {
      await until(`S.channels.length===3&&S.sources.length===3`, 8000);
      // 5. Beta badge
      await part('beta', async () => {
        ok(await until(`document.querySelector('#brand .beta')?.offsetWidth>0`, 15000), 'selo beta visível na barra lateral'); // only arrives in the first snapshot the app pushes (onState), not in the initial one
        await click('[data-page=ajustes]');
        ok(await until(`document.querySelector('.about .beta')?.offsetWidth>0&&document.querySelector('.about .beta').textContent.trim()==='beta'`), 'selo beta visível em Sobre');
        await js(`document.querySelector('.about').scrollIntoView({block:'center'})`); await shot('beta');
      });
      // 3. Footer and history: disconnected and reconnected account (the engine would set this status; simulated here)
      await part('rodapé', async () => {
        await js(`(()=>{window.__r0=render;window.__mode='lost';render=()=>{if(window.__mode){S.accounts.vgen={label:'Minha conta'};const s=S.sources.find(x=>x.network==='vgen');s.status=window.__mode==='lost'?{ok:false,kind:'auth',error:'O acesso venceu.'}:null}window.__r0()};render()})()`);
        ok(await until(`document.querySelector('#low .last.bad[data-id=vgen]')`), 'conta caída: rodapé mostra o cartão');
        { const b = await text('#low .last.bad b'); ok((await text('#low .last.bad small')) === L('Reconectar', 'Reconnect') && b.includes('VGen') && L(/desconect/, /signed out|disconnected/).test(b), `cartão diz que o VGen caiu e Reconectar, no idioma certo ("${b}")`); }
        await shot('rodape-caida');
        await click('#low .last.bad'); ok(await until(`sheet&&sheet.kind==='account'&&sheet.net==='vgen'&&document.querySelector('#sheet').open`), 'Reconectar abre a conta do VGen'); await js('close()'); await sleep(300);
        await click('[data-page=atividade]'); await until(`document.querySelector('[data-key=h1]')`);
        ok(!(await text('[data-key=h1] .state')).includes(L('Reconectada', 'Reconnected')), 'histórico: com a conta caída, o Login não diz Reconectada');
        await js(`window.__mode='fine';render()`);
        ok(await until(`!document.querySelector('#low .last.bad')&&document.querySelector('#low .last[data-key=ultimo]')`), 'conta de volta: o cartão some (fica o último aviso)');
        ok(await until(`document.querySelector('[data-key=h1] .state')?.textContent.includes(${JSON.stringify(L('Reconectada', 'Reconnected'))})`), 'histórico: Login marcado como Reconectada');
        await shot('historico-reconectada');
        await js(`window.__mode='';render()`); await sleep(300); // the account stays simulated (disconnected) for the login reset
      });
      // 4. VGen login reset: asks, calls accountReset and leaves alerts, channels and settings alone
      await part('resetar login', async () => {
        const keep = (c) => JSON.stringify({ lang: c.lang, paused: c.paused, channels: c.channels, sources: c.sources.map((s) => ({ id: s.id, network: s.network, enabled: s.enabled, pc: s.pc, target: s.target, events: s.events })), screen: c.screen, quiet: c.quiet, loginAlert: c.loginAlert, colors: c.colors });
        const before = keep(disk());
        await js(`(()=>{window.__calls=[];const c0=call;window.__c0=c0;call=async(n,a)=>{try{const r=await c0(n,a);__calls.push({n,ok:true});return r}catch(e){__calls.push({n,ok:false,e:e.message});throw e}}})()`);
        await js(`window.__mode='lost';render()`); // Reset appears with the account connected or not; here, disconnected (the real use case)
        await click('[data-page=contas]'); await until(`document.querySelector('[data-act=account][data-id=vgen]')`);
        await click('[data-act=account][data-id=vgen]');
        ok(await until(`document.querySelector('#sheet [data-act=resetLogin]')`) && (await text('#sheet [data-act=resetLogin]')) === L('Resetar login…', 'Reset login…'), 'conta do VGen tem "Resetar login…"');
        await shot('conta-vgen');
        await click('#sheet [data-act=resetLogin]');
        ok(await until(`document.querySelector('#alert').open&&document.querySelector('#alert-title').textContent.includes(${JSON.stringify(L('Resetar o login', 'Reset the'))})`), 'Resetar pergunta antes');
        await shot('resetar-pergunta');
        await click('#alert [value=n]'); await sleep(500);
        ok(await js(`!document.querySelector('#alert').open&&!__calls.some(c=>c.n==='accountReset')`), 'Cancelar não reseta');
        await click('#sheet [data-act=resetLogin]'); await until(`document.querySelector('#alert').open`); await click('#alert [value=y]');
        ok(await until(`__calls.some(c=>c.n==='accountReset')`, 25000) && await js(`__calls.find(c=>c.n==='accountReset').ok`), 'Resetar chama accountReset sem erro');
        ok(await until(`document.querySelector('#toast').textContent===${JSON.stringify(L('Login resetado', 'Login reset'))}`), 'a tela diz "Login resetado"');
        await sleep(800);
        ok(keep(disk()) === before, 'avisos, canais e ajustes iguais no avisante.json');
        await js(`call=window.__c0;window.__mode='';render=window.__r0;call('snapshot').then(s=>{S=s;render()})`); await sleep(300);
      });
      // 2. Discord page
      await part('página Discord', async () => {
        await click('[data-page=canais]');
        ok(await until(`document.querySelectorAll('#page .row.chan').length===3`), 'lista os 3 canais');
        const btns = await js(`['c1','c3'].map(id=>{const r=document.querySelector('[data-key='+id+']');return [r.querySelector('[data-act=testChannel]')?.textContent,r.querySelector('[data-act=channel]')?.textContent,r.querySelector('[data-act=chanDel]')?.dataset.dica].join('|')})`);
        ok(btns.every((b) => b === L('Testar|Editar|Excluir', 'Test|Edit|Delete')), 'cada canal com Testar, Editar e Excluir');
        ok(await js(`!!document.querySelector('[data-key=c2] .err')&&!document.querySelector('[data-key=c2] [data-act=testChannel]')&&document.querySelector('[data-key=c2] .btn.main[data-act=channel]')?.textContent===${JSON.stringify(L('Trocar link', 'Change link'))}`), 'canal com erro mostra Trocar link');
        await shot('canais');
      });
      await part('testar canal', async () => {
        const g0 = got.length;
        await click('[data-key=c1] [data-act=testChannel]');
        ok(await waitNode(() => got.slice(g0).some((g) => g.url === '/a'), 8000), 'Testar manda para o Discord (de mentira) do canal');
        ok(await until(`document.querySelector('#toast').textContent===${JSON.stringify(L('Teste entregue em avisos', 'Test delivered to avisos'))}`), 'a tela diz que o teste chegou');
        ok(await until(`S.activity[0]&&S.activity[0].test&&S.activity[0].channelId==='c1'&&S.activity[0].status==='entregue'`), 'o teste entra no histórico como entregue');
        await click('[data-page=atividade]');
        ok(await until(`(()=>{const r=document.querySelector('[data-key="'+S.activity[0].id+'"]');return r&&r.querySelector('.state.entregue')&&r.textContent.includes(${JSON.stringify(L('Teste para avisos', 'Test to avisos'))})})()`), 'histórico mostra o teste para avisos');
        await shot('historico-teste');
      });
      await part('excluir e mover', async () => {
        await click('[data-page=canais]'); await until(`document.querySelector('[data-key=c1] [data-act=chanDel]')`);
        await click('[data-key=c1] [data-act=chanDel]');
        ok(await until(`sheet&&sheet.kind==='chanDel'&&document.querySelector('[data-chg=delTo]')`), 'Excluir abre a folha com "Mover para"');
        ok((await js(`document.querySelector('#sheet').textContent`)).includes('avisos'), 'a folha mostra qual canal vai ser excluído');
        const listed = await js(`[...document.querySelector('[data-chg=delTo]').closest('.card').querySelectorAll('.row .t.one')].map(e=>e.textContent)`);
        ok(listed.length === 2 && JSON.stringify(listed) === JSON.stringify(await js(`usesOf('c1')`)), `lista os 2 avisos que usam o canal (${listed.join(', ')})`);
        ok(await js(`document.querySelector('[data-chg=delTo]').value==='c3'`), 'sugere um canal que funciona');
        await js(`(()=>{const e=document.querySelector('[data-chg=delTo]');e.value='c2';e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
        await shot('excluir');
        await click('[data-act=chanDelGo]');
        ok(await until(`!document.querySelector('#sheet').open&&!S.channels.some(c=>c.id==='c1')`), 'Excluir fecha e o canal sai da lista');
        ok(await waitNode(() => { const c = disk(), s = Object.fromEntries(c.sources.map((x) => [x.id, x])); return !c.channels.some((x) => x.id === 'c1') && s.a.events.commission.channelId === 'c2' && s.a.events.message.channelId === 'c2' && s.c.events.video.channelId === 'c2' && s.b.events.video.channelId === 'c2'; }), 'avisante.json: canal apagado e avisos movidos para o canal escolhido');
        ok(await until(`document.querySelector('#toast').textContent===${JSON.stringify(L('Canal excluído', 'Channel deleted'))}`), 'a tela diz "Canal excluído"');
      });
      await part('último canal', async () => {
        for (const [id, to] of [['c2', 'c3'], ['c3', '']]) {
          await until(`document.querySelector('[data-key=${id}] [data-act=chanDel]')`); await click(`[data-key=${id}] [data-act=chanDel]`); await until(`document.querySelector('[data-act=chanDelGo]')`);
          if (await js(`!!document.querySelector('[data-chg=delTo]')`)) await js(`(()=>{const e=document.querySelector('[data-chg=delTo]');e.value='${to}';e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
          await click('[data-act=chanDelGo]'); await until(`!document.querySelector('#sheet').open&&!S.channels.some(c=>c.id==='${id}')`);
        }
        ok(await until(`!S.channels.length&&document.querySelector('#page .empty')`), 'sem canais: mostra a tela vazia');
        ok((await js(`document.querySelector('#page .empty').textContent`)).includes(L('Nenhum canal ainda', 'No channels yet')) && L(['Novo canal', 'Adicionar canal'], ['New channel', 'Add channel']).includes(await text('#page .empty [data-act=channel]')), 'tela vazia com "Nenhum canal ainda" e o botão de criar canal');
        ok(await waitNode(() => { const c = disk(); return !c.channels.length && c.sources.every((s) => Object.values(s.events).every((e) => !e.channelId)); }), 'avisante.json: nenhum canal e nenhum aviso apontando para canal apagado');
        await shot('vazio');
      });
    }

    ok(!problems.length, 'sem erros no console' + (problems.length ? ': ' + [...new Set(problems)].join(' | ') : ''));
    clearTimeout(timeout);
    console.log('FIM');
    app.exit(fails ? 1 : 0);
  })().catch((e) => { console.log('ERRO', tag, e.stack || e); app.exit(1); });
}
