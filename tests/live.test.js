// Alert inside the stream (OBS): only this PC, a random code, off by default, never private messages.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), net = require('net');
const { createLive, shareable, artKind, cleanLive } = require('../src/core/live');
const { createStore } = require('../src/core/store');
const { createEngine } = require('../src/core/engine');
const { pack, unpack } = require('../src/core/transfer');
const { toAccount } = require('../src/conta/copia');
const nets = require('../src/sources');
const crypt = { encrypt: (s) => Buffer.from(s).toString('base64'), decrypt: (s) => Buffer.from(s, 'base64').toString() };
const dirs = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'flare-live-')); dirs.push(d); return d; };
test.after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const PAGE = path.join(__dirname, '..', 'src', 'ui', 'live.html');
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4c40000000049454e44ae426082', 'hex');

// Raw request, so the Host header can be anything.
function get(port, pathname, { host = `127.0.0.1:${port}`, method = 'GET' } = {}) {
  return new Promise((resolve, reject) => {
    const q = http.request({ host: '127.0.0.1', port, path: pathname, method, headers: { host } }, (s) => { let b = ''; s.on('data', (c) => (b += c)); s.on('end', () => resolve({ status: s.statusCode, headers: s.headers, body: b })); });
    q.on('error', reject); q.end();
  });
}
// Opens the event stream and collects what arrives.
function stream(port, pathname) {
  return new Promise((resolve, reject) => {
    const got = [];
    const q = http.get({ host: '127.0.0.1', port, path: pathname }, (s) => {
      let buf = '';
      s.on('data', (c) => { buf += c; let i; while ((i = buf.indexOf('\n\n')) >= 0) { const block = buf.slice(0, i); buf = buf.slice(i + 2); const ev = /^event: (\w+)/m.exec(block)?.[1], data = /^data: (.*)$/m.exec(block)?.[1]; if (ev) got.push({ ev, data: data && JSON.parse(data) }); } });
      s.on('end', () => { got.ended = true; });
      resolve({ got, status: s.statusCode, close: () => q.destroy() });
    });
    q.on('error', reject);
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function make(more = {}) {
  const dir = tmp(), cfg = { on: true, token: '', port: 0, art: '', ...more };
  return { dir, cfg, live: createLive({ dir, cfg: () => cfg, pagePath: PAGE }) };
}

test('na live: só tipos públicos, só o título; mensagem privada, DM, e-mail e página vigiada nunca', () => {
  for (const ev of ['dm', 'message', 'group', 'waiting', 'due', 'commission', 'other', 'activity', 'shop', 'open', 'price', 'change', 'email', 'mail', '']) assert.equal(shareable({ title: 'Ana', text: 'oi' }, ev), null, ev);
  assert.deepEqual(shareable({ title: 'Ana começou a seguir você', text: 'segredo', label: 'Twitch · Seguidor', network: 'twitch', color: '#9146ff' }, 'follow'), { title: 'Ana começou a seguir você', label: 'Twitch · Seguidor', network: 'twitch', color: '#9146ff' });
  assert.equal(shareable({ title: 'Seu código de login é 482913', text: '', named: true }, 'mention').title, 'Seu código de login é ••••');
  for (const e of nets.vgen.events.concat(nets.telegram.events, nets.instagram.events)) if (/^(dm|message|group|waiting|commission|other|activity)$/.test(e.key)) assert.equal(shareable({ title: 'x' }, e.key), null, e.key);
});

test('na live: desligado de fábrica; o link e o código não vão para outro PC', () => {
  const store = createStore(tmp(), crypt);
  assert.deepEqual(store.config.live, { on: false, moved: 0, token: '', port: 0, art: '' });
  store.config.live = { on: true, token: 'segredo-do-pc-1234567', port: 4567, art: '' };
  assert.ok(!JSON.stringify(pack(store.config, '2.19.0')).includes('segredo-do-pc'));
});

test('na live: a arte só pode ser arte-live.png|jpg|gif|webp, venha de onde vier', async () => {
  for (const art of ['../avisante.json', '..\\segredos.json', 'C:\\Windows\\win.ini', '/etc/passwd', 'arte-live.svg', 'arte-live.png/../x', 'arte-live.jpeg', 'ARTE-LIVE.PNG', 'x/arte-live.png', 5, null]) assert.equal(cleanLive({ art }).art, '', String(art));
  for (const art of ['arte-live.png', 'arte-live.jpg', 'arte-live.gif', 'arte-live.webp']) assert.equal(cleanLive({ art }).art, art);
  assert.deepEqual(cleanLive({ on: 'sim', token: '../../x', port: 80 }), { on: false, moved: 0, token: '', port: 0, art: '' });
  // From the settings file on disk.
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'avisante.json'), JSON.stringify({ version: 2, sources: [], channels: [], live: { on: true, token: 'abcdefghij1234567890ab', port: 4567, art: '../avisante.json' } }));
  const store = createStore(dir, crypt);
  assert.deepEqual(store.config.live, { on: true, moved: 0, token: 'abcdefghij1234567890ab', port: 4567, art: '' });
  // And the server never serves a file outside the list, even if the setting is changed while running.
  const { live, cfg, dir: d2 } = make();
  fs.writeFileSync(path.join(d2, 'segredo.txt'), 'não');
  const u = new URL(await live.start());
  try { cfg.art = 'segredo.txt'; assert.equal((await get(+u.port, u.pathname + '/art')).status, 404); } finally { live.stop(); }
});

test('na live: código, porta e arte não vão no arquivo de mudar de PC nem na conta, e um arquivo de fora não muda a live', () => {
  const store = createStore(tmp(), crypt);
  store.config.live = { on: true, token: 'segredo-do-pc-1234567', port: 45678, art: 'arte-live.gif' };
  store.config.sources.push({ id: 's1', network: 'twitch', enabled: true, pc: true, target: { id: 'ana', name: 'Ana', handle: 'ana', url: 'https://www.twitch.tv/ana' }, events: { follow: { on: true, channelId: '', mention: '', live: true } } });
  for (const [name, o] of [['arquivo', pack(store.config, '2.19.0')], ['conta', toAccount(store.config)]]) {
    const text = JSON.stringify(o);
    assert.ok(!('live' in o), name + ': sem a seção live');
    for (const bit of ['segredo-do-pc', '45678', 'arte-live']) assert.ok(!text.includes(bit), `${name}: ${bit} não vai`);
  }
  const incoming = { ...pack(store.config, '2.19.0'), live: { on: true, token: 'de-outro-pc-1234567890', port: 9999, art: '../avisante.json' } };
  const here = { ...structuredClone(store.config), live: { on: false, token: 'deste-pc-12345678901', port: 5555, art: '' } };
  assert.deepEqual(unpack(incoming, here, '2.19.0').config.live, here.live, 'o arquivo de outro PC não troca a live deste');
});

test('na live: só 127.0.0.1, com código; endereço, nome ou método errado não abre', async () => {
  const { live, cfg } = make();
  const link = await live.start();
  try {
    const u = new URL(link), port = +u.port;
    assert.equal(u.hostname, '127.0.0.1');
    assert.ok(cfg.token.length >= 24 && /^[\w-]+$/.test(cfg.token), 'código aleatório');
    const ok = await get(port, u.pathname);
    assert.equal(ok.status, 200); assert.match(ok.headers['content-security-policy'], /default-src 'none'/); assert.match(ok.body, /EventSource/);
    assert.equal((await get(port, '/live/' + 'x'.repeat(24))).status, 404, 'código errado');
    assert.equal((await get(port, '/')).status, 404);
    assert.equal((await get(port, u.pathname, { host: `evil.com:${port}` })).status, 404, 'outro nome (DNS rebinding)');
    assert.equal((await get(port, u.pathname, { method: 'POST' })).status, 404);
    assert.equal((await get(port, u.pathname + '/art')).status, 404, 'sem arte ainda');
    // Bound to the loopback only.
    const others = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
    for (const ip of others.slice(0, 2)) await assert.rejects(new Promise((resolve, reject) => { const s = net.connect(port, ip, () => { s.destroy(); resolve(); }); s.on('error', reject); s.setTimeout(1500, () => { s.destroy(); reject(new Error('timeout')); }); }), undefined, ip);
  } finally { live.stop(); }
});

test('na live: o aviso chega na página aberta; código novo derruba o link velho; mesma porta ao reabrir', async () => {
  const { live, cfg, dir } = make();
  const link = await live.start(), u = new URL(link), port = +u.port;
  const s1 = await stream(port, u.pathname + '/events');
  await sleep(100);
  assert.equal(live.send({ title: 'Bia mandou: oi amor', text: 'oi' }, 'dm'), 0, 'DM não vai');
  assert.equal(live.send({ title: 'Caio deu raid com 30', label: 'Twitch · Raid', network: 'twitch' }, 'raid'), 1);
  await sleep(100);
  assert.deepEqual(s1.got.map((g) => g.ev), ['hello', 'alert']);
  assert.equal(s1.got[1].data.title, 'Caio deu raid com 30'); assert.equal(s1.got[1].data.text, undefined);
  // Art: only real pictures.
  const png = path.join(dir, 'a.png'); fs.writeFileSync(png, PNG);
  const fake = path.join(dir, 'b.png'); fs.writeFileSync(fake, 'não sou imagem');
  assert.throws(() => live.setArt(fake), /não abriu/);
  assert.equal(live.setArt(png), 'arte-live.png'); assert.equal(cfg.art, 'arte-live.png');
  const art = await get(port, u.pathname + '/art'); assert.equal(art.status, 200); assert.equal(art.headers['content-type'], 'image/png');
  assert.equal(artKind(Buffer.from('GIF89a......')), 'gif');
  // New code: the old link and the open stream stop.
  const old = u.pathname, link2 = live.renew();
  await sleep(100);
  assert.ok(s1.got.ended, 'a página velha foi desligada');
  assert.equal((await get(port, old)).status, 404);
  assert.equal((await get(port, new URL(link2).pathname)).status, 200);
  live.stop(); s1.close();
  assert.equal(live.send({ title: 'x' }, 'follow'), 0, 'desligado não manda');
  const again = createLive({ dir, cfg: () => cfg, pagePath: PAGE });
  assert.equal(new URL(await again.start()).port, String(port), 'mesma porta: o link no OBS continua valendo');
  again.stop();
  // Port taken by another program: a new one.
  const busy = net.createServer().listen(port, '127.0.0.1'); await new Promise((r) => busy.once('listening', r));
  const told = [];
  const third = createLive({ dir, cfg: () => cfg, pagePath: PAGE, onMoved: (from, to) => told.push([from, to]) });
  try {
    const u3 = new URL(await third.start());
    assert.notEqual(u3.port, String(port));
    assert.deepEqual(told, [[port, +u3.port]], 'a tela fica sabendo que o link mudou');
    assert.equal(cfg.moved, port, 'guardado até o OBS abrir o link novo');
    const s3 = await stream(+u3.port, u3.pathname + '/events'); await sleep(100);
    assert.equal(cfg.moved, 0, 'o OBS abriu o link novo: o aviso sai'); s3.close();
  } finally { third.stop(); busy.close(); }
  cfg.moved = 4000; third.ack(); assert.equal(cfg.moved, 0, '"Entendi" também tira');
  live.clearArt(); assert.equal(cfg.art, ''); assert.ok(!fs.existsSync(path.join(dir, 'arte-live.png')));
  // WEBP too: accepted by its bytes, and Remove deletes the file.
  const webp = path.join(dir, 'c.webp'); fs.writeFileSync(webp, Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64'));
  assert.equal(live.setArt(webp), 'arte-live.webp'); assert.ok(fs.existsSync(path.join(dir, 'arte-live.webp')));
  live.clearArt(); assert.equal(cfg.art, ''); assert.ok(!fs.readdirSync(dir).some((f) => f.startsWith('arte-live.')), 'Tirar apaga o arquivo');
});

test('na live pelo motor: filtro, juntar e "só no histórico" valem; teste não vai', async () => {
  const store = createStore(tmp(), crypt);
  const sent = [];
  let list = [];
  const real = nets.twitch.poll;
  nets.twitch.poll = async () => list;
  try {
    const src = { id: 't', network: 'twitch', enabled: true, pc: true, group: true, target: { id: 'ana', name: 'Ana', handle: 'ana', url: 'https://www.twitch.tv/ana' }, filter: { only: [], never: ['@robo'] },
      events: { live: { on: true, channelId: '', mention: '' }, follow: { on: true, channelId: '', mention: '' }, raid: { on: true, channelId: '', mention: '', calm: true }, sub: { on: false, channelId: '', mention: '' }, bits: { on: false, channelId: '', mention: '' } } };
    store.config.screen.on = true; store.config.live.on = true; store.config.sources.push(src);
    const engine = createEngine({ store, fetch: async () => { throw new TypeError('offline'); }, onShow: () => {}, onLive: (x, ev) => sent.push([ev, x.title, x.text]) });
    await engine.checkSource(src);
    let n = 0; const f = (who) => ({ event: 'follow', id: 'f' + ++n, title: `${who} seguiu`, handle: who.toLowerCase() });
    list = [f('robo'), f('Bia'), f('Caio'), f('Duda'), { event: 'raid', id: 'r1', title: 'Eva deu raid' }];
    await engine.checkSource(src);
    assert.deepEqual(sent.map((s) => s[1]), ['3 seguidores novos'], 'filtro tira @robo, os 3 viram um, raid "só no histórico" não vai');
    engine.sendTest(src, 'follow');
    assert.equal(sent.length, 1, 'teste do aviso não vai para a live');
  } finally { nets.twitch.poll = real; }
});

test('na live: cada aviso escolhe; de fábrica só seguidores, inscrições, bits e raids; funciona sem tela e sem Discord', async () => {
  const { liveOf } = require('../src/core/live');
  for (const k of ['follow', 'sub', 'bits', 'raid']) assert.equal(liveOf(k, { on: true }), true, k);
  for (const k of ['live', 'video', 'short', 'post', 'comment', 'mention', 'like']) assert.equal(liveOf(k, { on: true }), false, k);
  assert.equal(liveOf('dm', { live: true }), false, 'DM nunca, nem marcada');
  assert.equal(liveOf('follow', { live: false }), false); assert.equal(liveOf('video', { live: true }), true);
  const store = createStore(tmp(), crypt);
  const sent = [], shown = [];
  let list = [];
  const real = nets.twitch.poll;
  nets.twitch.poll = async (src, ctx) => list.filter((it) => ctx.events.includes(it.event));
  try {
    // Screen off for this alert and no Discord channel: only the stream.
    const src = { id: 't', network: 'twitch', enabled: true, pc: false, group: false, target: { id: 'ana', name: 'Ana', handle: 'ana', url: 'https://www.twitch.tv/ana' },
      events: { live: { on: true, channelId: '', mention: '' }, follow: { on: true, channelId: '', mention: '' }, raid: { on: true, channelId: '', mention: '', live: false }, sub: { on: true, channelId: '', mention: '' }, bits: { on: false, channelId: '', mention: '' } } };
    store.config.screen.on = true; store.config.sources.push(src);
    const engine = createEngine({ store, fetch: async () => { throw new TypeError('offline'); }, onShow: (x) => shown.push(x.title), onLive: (x, ev) => sent.push([ev, x.title]) });
    let n = 0; const it = (event, title) => ({ event, id: 'i' + ++n, title });
    // Function off: nothing is read for the stream, nothing goes.
    await engine.checkSource(src);
    list = [it('follow', 'Bia seguiu')];
    await engine.checkSource(src);
    assert.equal(sent.length, 0, 'com a função desligada nada vai para a live');
    // On: the default types go, even with the screen and Discord off.
    store.config.live.on = true; engine.srcState('t').ready = {};
    await engine.checkSource(src);
    list = [it('follow', 'Caio seguiu'), it('sub', 'Duda se inscreveu'), it('raid', 'Eva deu raid'), it('live', 'Ana está ao vivo')];
    await engine.checkSource(src);
    assert.deepEqual(sent.map((s) => s[0]).sort(), ['follow', 'sub'], 'seguidor e inscrição vão; raid desmarcada e "entrou ao vivo" (desligado de fábrica) não');
    assert.equal(shown.length, 0, 'nada na tela do PC');
    // Only followers: the user turns off subs and turns on nothing else.
    src.events.sub.live = false; sent.length = 0;
    list = [it('follow', 'Fábio seguiu'), it('sub', 'Gabi se inscreveu')];
    await engine.checkSource(src);
    assert.deepEqual(sent, [['follow', 'Fábio seguiu']], 'só os seguidores');
    // "Only in the history" never goes, even marked.
    src.events.follow.calm = true; sent.length = 0;
    list = [it('follow', 'Hugo seguiu')];
    await engine.checkSource(src);
    assert.equal(sent.length, 0, '"só no histórico" não vai');
  } finally { nets.twitch.poll = real; }
});

test('na live: comentário e menção levam só o nome de quem fez, nunca o texto', async () => {
  assert.equal(shareable({ title: 'Bia: que live linda' }, 'comment'), null, 'sem passar pelo motor, comentário não vai');
  assert.equal(shareable({ title: 'Bia' }, 'mention'), null);
  const store = createStore(tmp(), crypt);
  store.config.live.on = true;
  const sent = [];
  const realY = nets.youtube.poll, realX = nets.x.poll;
  let yl = [], xl = [];
  nets.youtube.poll = async () => yl; nets.x.poll = async () => xl;
  try {
    const y = { id: 'y', network: 'youtube', enabled: true, pc: false, group: false, target: { id: 'UC' + 'a'.repeat(22), name: 'Canal', url: 'https://www.youtube.com/channel/UC' + 'a'.repeat(22) }, events: { video: { on: false, channelId: '', mention: '' }, short: { on: false, channelId: '', mention: '' }, live: { on: false, channelId: '', mention: '' }, comment: { on: true, channelId: '', mention: '', live: true } } };
    const x = { id: 'x', network: 'x', enabled: true, pc: false, group: false, target: { id: 'me', name: 'Minha conta', url: 'https://x.com/notifications' }, events: { dm: { on: true, channelId: '', mention: '' }, mention: { on: true, channelId: '', mention: '', live: true }, follow: { on: false, channelId: '', mention: '' }, like: { on: false, channelId: '', mention: '' }, other: { on: false, channelId: '', mention: '' } } };
    store.config.sources.push(y, x);
    const engine = createEngine({ store, fetch: async () => { throw new TypeError('offline'); }, onShow: () => {}, onLive: (it, ev) => sent.push(shareable(it, ev)) });
    await engine.checkSource(y); await engine.checkSource(x);
    yl = [{ event: 'comment', id: 'c1', title: 'Bia comentou', text: 'meu telefone é 11 99999-0000, me chama' }, { event: 'comment', id: 'c2', title: 'oi gente tudo bem com vocês hoje? que live boa demais', text: '' }];
    xl = [{ event: 'mention', id: 'm1', title: 'Caio', text: 'segredo: a senha do wifi é batata', url: 'https://x.com/caio_art/status/123' }, { event: 'mention', id: 'm2', title: 'olha isso aqui que eu achei muito engraçado kkk', text: '' }, { event: 'dm', id: 'd1', title: 'Duda mandou uma mensagem', text: 'oi' }];
    await engine.checkSource(y); await engine.checkSource(x);
    assert.deepEqual(sent.map((s) => s && s.title), ['Bia comentou', 'Novo comentário', '@caio_art respondeu ou mencionou você', 'Nova resposta ou menção']);
    const all = JSON.stringify(sent);
    for (const bit of ['99999', 'telefone', 'oi gente', 'senha', 'batata', 'engraçado', 'Duda']) assert.ok(!all.includes(bit), bit + ' não vai');
  } finally { nets.youtube.poll = realY; nets.x.poll = realX; }
});
