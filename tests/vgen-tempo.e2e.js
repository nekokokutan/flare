// Slow reads. Slow VGen: the read waits until the site is ready, without needing the whole page, and doesn't wrongly report "signed out".
// Usage: electron tests/vgen-tempo.e2e.js
const { app, session } = require('electron');
process.on('uncaughtException', (e) => { console.log('ERRO', e.stack || String(e)); process.exit(1); }); // test error: console only, never a window on screen
const fs = require('fs'), os = require('os'), path = require('path');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'avisante-vgen-')));
app.commandLine.appendSwitch('mute-audio');
app.on('window-all-closed', () => {});
const { createVgen } = require('../src/vgen-window');
const { createSite } = require('../src/site-window');
const { listOf } = require('../src/sources/vgen');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { if (!c) throw new Error(m); console.log('ok', m); };
setTimeout(() => { console.log('FALHOU: demorou demais'); app.exit(1); }, 280000);
const nav = '<nav><a href="/home">Início</a><a href="/notifications">Notificações <span>4</span></a><a href="/messages" aria-label="Mensagens">Mensagens <span>2</span></a></nav>';
const xCell = (i, t) => `<div class="css-1dbjc4n r-${i % 3}"><article><img src="https://pbs.twimg.com/p/${i}.jpg"><a href="https://x.com/ana">Ana</a> ${t} <a href="https://x.com/ana/status/17${i}000000"><time datetime="2026-12-20T20:00:00Z">${i} h</time></a></article></div>`;
const X = `<title>(4) Notificações / X</title>${nav}<main><section><div>${[1, 2, 3, 4].map((i) => xCell(i, i === 1 ? 'respondeu: que legal!' : 'seguiu você')).join('')}</div></section></main>`;

// The list that vanished, and the part of the page that never finishes loading
async function lists() {
  let body = X; const py = session.fromPartition('persist:lista'), url = 'https://exemplo.test/lista';
  py.protocol.handle('https', async (rq) => { if (rq.url.endsWith('/lento')) { await sleep(60000); return new Response(''); } return new Response('<meta charset=utf-8>' + body, { headers: { 'content-type': 'text/html' } }); });
  await py.cookies.set({ url, name: 'dentro', value: '1', expirationDate: Date.now() / 1000 + 9999 });
  const s = createSite({ id: 'lista', name: 'Lista', site: { home: url, domain: 'exemplo.test', cookie: 'dentro' }, onChange() {}, onHint() {}, log() {}, ghost: true });
  const read = () => s.read(undefined, { list: true }).then((r) => r.items.length, (e) => e.message).finally(() => s.rest());
  const t0 = Date.now(); body = X + '<iframe src="/lento"></iframe>';
  ok(await read() === 4 && Date.now() - t0 < 25000, `pedaço lento não segura a leitura (${Math.round((Date.now() - t0) / 1000)} s)`);
  body = `${nav}<main><p>Nada por aqui ainda</p></main>`;
  ok([await read(), await read(), await read()].join() === '0,0,0', 'lista vazia de verdade nunca vira erro');
  body = '<main><p>Ana respondeu: que legal! 1 h</p><p>Ana seguiu você 2 h</p></main>';
  const got = [await read(), await read(), await read()];
  ok(got[0] === 0 && got[1] === 0 && /O site pode ter mudado/.test(got[2]), 'itens na tela que não sei mais ler: erro visível na 3ª vez');
  body = X; ok(await read() === 4, 'voltou: lê de novo');
  s.quit(); s.close();
}
async function slowVgen() {
  const ses = session.fromPartition('persist:vgen'), cors = { 'access-control-allow-origin': 'https://vgen.co', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'v-client-id', 'content-type': 'application/json' };
  let html = 0, first = 2000, hang = true, replies = [], asks = 0, noId = 0, channels = null, down = false, chatDelay = 0;
  ses.protocol.handle('https', async (rq) => {
    const u = new URL(rq.url);
    if (down) return Response.error();
    if (u.hostname === 'chat.stream-io-api.com') { await sleep(chatDelay); return new Response(JSON.stringify(channels), { headers: cors }); }
    if (u.hostname === 'api.vgen.co') {
      if (rq.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
      if (!u.pathname.includes('notifications')) return new Response('{}', { headers: cors });
      asks++; if (rq.headers.get('v-client-id') !== 'c1') noId++;
      const r = replies.shift() || 200;
      return new Response(r === 200 ? '[{"id":"n1"}]' : '{}', { status: r, headers: cors });
    }
    if (u.pathname === '/lento') { await sleep(120000); return new Response(''); }
    await sleep(html);
    return new Response(`<meta charset=utf-8>${hang ? '<iframe src="/lento"></iframe>' : ''}<script>${first ? `setTimeout(()=>{fetch("https://api.vgen.co/eu",{credentials:"include",headers:{"v-client-id":"c1"}});${channels ? 'fetch("https://chat.stream-io-api.com/channels",{credentials:"include"})' : ''}},${first})` : ''}</script>`, { headers: { 'content-type': 'text/html' } });
  });
  const store = { state: { vgen: { myId: 'eu', chatAt: 1000 } }, saveState() {} }, msgs = [], logins = [];
  const v = createVgen({ store, onMessage: (m) => msgs.push(m.title), onChange: () => logins.push(v.loggedIn), log: console.log });
  const read = async () => { asks = noId = 0; const t = Date.now(), r = await v.notifications().catch((e) => e); v.rest(); return { r, s: Math.round((Date.now() - t) / 1000) }; };

  let x = await read();
  ok(x.r[0]?.id === 'n1' && x.s < 40 && noId === 0, `pedaço que nunca carrega não segura a leitura, e o app espera o número do site (${x.s} s)`);
  html = 50000; hang = false;
  channels = { channels: [{ messages: [{ id: 'm1', text: 'oi', created_at: new Date().toISOString(), user: { id: 'z', name: 'Zé' } }] }] }; chatDelay = 9000;
  x = await read();
  ok(x.r.length === 1 && x.s > 50, `site que leva 50 s para responder ainda é lido (${x.s} s)`);
  ok(msgs.join() === 'Zé mandou uma mensagem', 'chat que demora 9 s para baixar ainda entra na leitura');
  html = 0; channels = null; replies = [401, 200]; logins.length = 0;
  x = await read();
  ok(Array.isArray(x.r) && !logins.includes(false), '"não autorizado" só na abertura não vira conta desconectada');
  replies = [401, 401, 401, 401, 401]; x = await read(); replies = [];
  ok(x.r.kind === 'auth' && v.loggedIn === false, 'saiu da conta de verdade: avisa');
  down = true; x = await read(); down = false;
  ok(x.r.kind === 'network' && x.s < 15, `sem internet falha logo (${x.s} s)`);
  const p = v.notifications().catch((e) => e); await sleep(1500); v.close();
  ok((await Promise.race([p, sleep(95000)]))?.kind === 'network', 'fechar no meio da leitura termina com erro limpo');
  ok(listOf([1]).length === 1 && listOf({ data: [1] }).length === 1 && listOf({ erro: 'x' }) === null, 'lista dentro de outro campo ainda é lida');
  v.quit();
}
app.whenReady().then(() => Promise.all([lists(), slowVgen()])).then(() => app.exit(0)).catch((e) => { console.log('FALHOU:', e.message); app.exit(1); });
