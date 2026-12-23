const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { createStore, writeJson } = require('../src/core/store');
const { createEngine } = require('../src/core/engine');
const nets = require('../src/sources');
const crypt = { encrypt: (s) => Buffer.from(s).toString('base64'), decrypt: (s) => Buffer.from(s, 'base64').toString() };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'avisante-'));
const H1 = 'https://discord.com/api/webhooks/1/aaa', H2 = 'https://discord.com/api/webhooks/2/bbb';

// Fake Discord over real HTTP: records what reached each webhook.
async function discord() {
  const got = []; const script = [];
  const srv = http.createServer((q, s) => { let b = ''; q.on('data', (c) => (b += c)); q.on('end', () => { const r = script.shift() || [204]; got.push({ url: q.url, status: r[0], body: JSON.parse(b || 'null') }); s.writeHead(r[0], { 'content-type': 'application/json' }); s.end(r[0] === 204 ? undefined : JSON.stringify(r[1] || {})); }); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  srv.unref(); // a failing test doesn't keep the process open
  const base = 'http://127.0.0.1:' + srv.address().port;
  return { got, script, close: () => srv.close(), ok: () => got.filter((g) => g.status === 204), fetch: (routes) => async (u, o) => {
    if (u.startsWith('https://discord.com')) return fetch(base + new URL(u).pathname, o);
    for (const [k, v] of routes) if (u.includes(k)) { const x = typeof v === 'function' ? v(u, o) : v; const [st, body] = Array.isArray(x) && typeof x[0] === 'number' ? x : [200, x]; return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: st }); }
    throw new TypeError('sem rota ' + u);
  } };
}
const ev = (channelId, mention = '', on = true) => ({ on, channelId, mention });
function setup(d, routes, source) {
  const store = createStore(tmp(), crypt);
  store.config.channels.push({ id: 'a', name: '#videos', webhookUrl: H1 }, { id: 'b', name: '#lives', webhookUrl: H2 });
  const src = { id: 's', enabled: true, ...source };
  store.config.sources.push(src);
  const engine = createEngine({ store, fetch: d.fetch(routes), log: () => {} });
  return { store, engine, src, run: async () => { await engine.checkSource(src); await engine.queue.drainAll(); } };
}
const now = () => new Date().toISOString();
const yt = (list) => `<?xml version="1.0"?><feed xmlns:yt="y" xmlns:media="m"><title>C</title>${list.map((v) => `<entry><yt:videoId>${v.id}</yt:videoId><title>${v.t || v.id}</title><link rel="alternate" href="https://www.youtube.com/${v.short ? 'shorts/' : 'watch?v='}${v.id}"/><published>${v.when || now()}</published></entry>`).join('')}</feed>`;

test('YouTube: primeira leitura calada, depois cada tipo no seu canal', async () => {
  const d = await discord(); let list = [{ id: 'v1' }, { id: 's1', short: 1 }];
  const t = setup(d, [['feeds/videos.xml', () => yt(list)]], { network: 'youtube', target: { id: 'UC1', name: 'Canal' }, events: { video: ev('a'), short: ev('b', 'everyone') } });
  await t.run(); assert.equal(d.got.length, 0);
  list = [{ id: 'v2', t: 'Tom &amp; Jerry' }, { id: 's2', short: 1 }, { id: 'velho', when: '2020-01-01T00:00:00Z' }, ...list];
  await t.run(); await t.run();
  assert.equal(d.got.length, 2);
  const v = d.got.find((g) => g.url.endsWith('/1/aaa')), s = d.got.find((g) => g.url.endsWith('/2/bbb'));
  assert.equal(v.body.embeds[0].title, 'Tom & Jerry'); assert.equal(v.body.content, undefined);
  assert.equal(s.body.content, '@everyone'); assert.deepEqual(s.body.allowed_mentions, { parse: ['everyone'] });
  d.close();
});
test('YouTube sem chave: live pela página /live, live no RSS não vira vídeo, vídeo normal avisa', async () => {
  const d = await discord(); let list = [{ id: 'v1' }], liveNow = false;
  const livePage = () => (liveNow ? '<link rel="canonical" href="https://www.youtube.com/watch?v=LLLLLLLLLLL"><meta property="og:title" content="Live!">"isLive":true' : '<link rel="canonical" href="https://www.youtube.com/channel/UC1">');
  const watch = (u) => (u.includes('LLLLLLLLLLL') ? '"isLiveContent":true' : '"isLiveContent":false');
  const t = setup(d, [['feeds/videos.xml', () => yt(list)], ['/live', livePage], ['watch?v=', watch]], { network: 'youtube', target: { id: 'UC1', name: 'Canal' }, events: { video: ev('a'), live: ev('b') } });
  await t.run(); assert.equal(d.got.length, 0);
  liveNow = true; list = [{ id: 'LLLLLLLLLLL' }, ...list]; await t.run(); await t.run();
  assert.equal(d.got.length, 1, 'uma live, um aviso'); assert.ok(d.got[0].url.endsWith('/2/bbb')); assert.equal(d.got[0].body.embeds[0].title, 'Live!');
  liveNow = false; list = [{ id: 'v9' }, ...list]; await t.run();
  assert.equal(d.got.length, 2); assert.equal(d.got[1].body.embeds[0].title, 'v9'); d.close();
});
test('Discord: 429 reenvia, webhook apagado marca o canal e não trava o outro', async () => {
  const d = await discord(); let list = [];
  const t = setup(d, [['feeds/videos.xml', () => yt(list)]], { network: 'youtube', target: { id: 'U', name: 'C' }, events: { video: ev('a'), short: ev('b') } });
  await t.run(); d.script.push([429, { retry_after: 0.05 }]); list = [{ id: 'x' }]; await t.run();
  await new Promise((r) => setTimeout(r, 300)); assert.equal(d.ok().length, 1);
  d.script.push([404, {}]); list = [{ id: 'y' }]; await t.run();
  assert.equal(t.store.state.activity[0].status, 'falhou'); assert.match(t.store.config.channels[0].error, /apagado/);
  list = [{ id: 'z', short: 1 }]; await t.run(); assert.equal(d.ok().length, 2);
  d.close();
});
test('sem internet: avisos ficam na fila e saem depois, mesmo reabrindo o app', async () => {
  const d = await discord(); let list = [], off = false; const base = d.fetch([['feeds/videos.xml', () => yt(list)]]);
  const t = setup(d, [], { network: 'youtube', target: { id: 'U', name: 'C' }, events: { video: ev('a') } });
  const f = (u, o) => (off && u.includes('discord') ? Promise.reject(new TypeError('x')) : base(u, o));
  const e1 = createEngine({ store: t.store, fetch: f }); await e1.checkSource(t.src);
  off = true; list = [{ id: 'n' }]; await e1.checkSource(t.src); await new Promise((r) => setTimeout(r, 50));
  assert.equal(t.store.state.queue.length, 1);
  off = false; const s2 = createStore(t.store.dir, crypt); s2.config.channels = t.store.config.channels;
  await createEngine({ store: s2, fetch: f }).queue.drainAll();
  assert.equal(d.ok().length, 1); assert.equal(s2.state.queue.length, 0); d.close();
});
test('pausa não despeja o atraso; ligar um evento depois também não', async () => {
  const d = await discord(); let list = [{ id: '1' }];
  const t = setup(d, [['feeds/videos.xml', () => yt(list)]], { network: 'youtube', target: { id: 'U', name: 'C' }, events: { video: ev('a'), short: ev('b', '', false) } });
  await t.run(); t.engine.setPaused(true); list = [{ id: '2' }, { id: 's', short: 1 }]; await t.engine.tick(); t.engine.setPaused(false); await t.engine.tick();
  t.src.events.short.on = true; await t.run(); assert.equal(d.got.length, 0);
  list = [{ id: 's3', short: 1 }]; await t.run(); assert.equal(d.got.length, 1); d.close();
});
test('Twitch sem Client ID e Kick: live avisa uma vez por transmissão', async () => {
  const d = await discord(); let start = '';
  const page = () => `<meta property="og:title" content="C - Twitch"><script type="application/ld+json">{"@graph":[{"@type":"ProfilePage"},{"@type":"VideoObject","description":"Oi","thumbnailUrl":["https://x/1.jpg"],"publication":{"@type":"BroadcastEvent","startDate":"${start}","isLiveBroadcast":${!!start}}}]}</script>`;
  const t = setup(d, [['twitch.tv/c', page]], { network: 'twitch', target: { id: 'c', handle: 'c', name: 'C', url: 'https://www.twitch.tv/c' }, events: { live: ev('b', '123456789012345678') } });
  await t.run(); start = now(); await t.run(); await t.run();
  assert.equal(d.got.length, 1); assert.equal(d.got[0].body.content, '<@&123456789012345678>'); assert.equal(d.got[0].body.embeds[0].title, 'Oi');
  start = ''; await t.run(); start = new Date(Date.now() + 1000).toISOString(); await t.run(); assert.equal(d.got.length, 2, 'outra transmissão, outro aviso');
  assert.deepEqual(await nets.twitch.resolve('https://www.twitch.tv/c', { fetch: d.fetch([['twitch.tv/c', page]]) }).then((x) => [x.id, x.name]), ['c', 'C']);
  let on = false; const k = setup(d, [['id.kick.com', { access_token: 'a', expires_in: 100 }], ['kick.com/public', () => ({ data: [{ slug: 'c', stream_title: 'K', stream: { is_live: on, start_time: on ? now().slice(0, 10) : '' } }] })]], { network: 'kick', target: { id: 'c', name: 'c' }, events: { live: ev('a') } });
  k.store.secrets.kick = { id: 'i', secret: 's' };
  await k.run(); on = true; await k.run(); await k.run(); assert.equal(d.got.length, 3); d.close();
});
test('Twitch pelo feed de atividades: cada tipo no seu canal, só no canal de quem entrou', async () => {
  const d = await discord(); const it = (key, title) => ({ key, title, text: '' });
  let items = [it('1', 'Ana seguiu você')];
  const t = setup(d, [['twitch.tv/c', '<meta property="og:title" content="C - Twitch">']], { network: 'twitch', target: { id: 'c', handle: 'c', name: 'C', url: 'https://www.twitch.tv/c' }, events: { live: ev('a'), follow: ev('a'), sub: ev('b'), raid: ev('b') } });
  t.engine.ctx.sites.twitch = { user: 'c', status: async () => true, read: async () => ({ items }) };
  await t.run(); assert.equal(d.got.length, 0);
  items = [it('4', 'Duda fez uma raid com 30 espectadores'), it('3', 'Bia se inscreveu no nível 1'), it('2', 'Caio seguiu você'), ...items];
  await t.run(); await t.run();
  assert.equal(d.got.length, 3); assert.equal(d.got.filter((g) => g.url.endsWith('/2/bbb')).length, 2);
  t.engine.ctx.sites.twitch.user = 'outra'; items = [it('5', 'Eva seguiu você'), ...items]; await t.run();
  assert.equal(d.got.length, 3); assert.match(t.engine.status.s.error, /outra/); d.close();
});
test('X pela leitura genérica: primeira leitura calada, cada tipo no seu canal, troca de visual não inunda', async () => {
  const d = await discord(); const n = (key, title, url) => ({ key, title, text: '', url });
  let items = [n('a', 'Ana curtiu seu post'), n('z1', 'Zé', 'https://x.com/z/status/1')];
  const t = setup(d, [], { network: 'x', target: { id: 'me', name: 'Minha conta' }, events: { mention: ev('a'), follow: ev('b'), like: ev('a', '', false), other: ev('a') } });
  t.engine.ctx.sites.x = { read: async () => ({ items }) };
  await t.run(); assert.equal(d.got.length, 0);
  items = [n('z2', 'Zé respondeu', 'https://x.com/z/status/2'), n('b', 'Bia seguiu você'), n('c', 'Caio curtiu seu post'), ...items];
  await t.run(); await t.run();
  assert.equal(d.got.length, 2);
  const m = d.got.find((g) => g.url.endsWith('/1/aaa')), f = d.got.find((g) => g.url.endsWith('/2/bbb'));
  assert.equal(m.body.embeds[0].url, 'https://x.com/z/status/2'); assert.equal(f.body.embeds[0].title, 'Bia seguiu você');
  items = Array.from({ length: 12 }, (_, i) => n('novo-visual-' + i, 'Fulano seguiu você ' + i)); await t.run(); await t.run();
  assert.equal(d.got.length, 2, 'site mudou o visual: marca sem avisar'); d.close();
});
test('Instagram pela página: avisa só quando o número sobe', async () => {
  const d = await discord(); const b = (m, o) => ({ badges: [{ n: m, label: 'Direct /direct/inbox/' }, { n: o, label: 'Notificações' }].filter((x) => x.n), title: 0 });
  let r = b(2, 0);
  const t = setup(d, [], { network: 'instagram', target: { id: 'me', name: 'Minha conta' }, events: { message: ev('a'), activity: ev('b') } });
  t.engine.ctx.sites.instagram = { read: async (u) => (u ? { items: [], badges: [] } : r) };
  await t.run(); assert.equal(d.got.length, 0);
  r = b(3, 0); await t.run(); await t.run(); assert.equal(d.got.length, 1);
  r = b(0, 0); await t.run(); r = b(1, 1); await t.run(); assert.equal(d.got.length, 3); d.close();
});
test('marcar uma pessoa: só ela é chamada', () => {
  const { buildPayload } = require('../src/core/discord');
  const p = buildPayload({ name: 'X', color: 0 }, { title: 't', label: 'l' }, 'u:123456789012345678');
  assert.equal(p.content, '<@123456789012345678>'); assert.deepEqual(p.allowed_mentions, { parse: [], users: ['123456789012345678'] });
  assert.equal(buildPayload({ name: 'X' }, { title: 't' }, 'u:12').content, undefined, 'ID errado não marca ninguém');
});
test('marcar várias: pessoas, cargo e @here juntos; lixo não passa', () => {
  const { buildPayload } = require('../src/core/discord'); const a = '123456789012345678', b = '223456789012345678', c = '323456789012345678';
  const p = buildPayload({ name: 'X' }, { title: 't' }, `u:${a},u:${b},${c},here,abc,u:${a}`);
  assert.equal(p.content, `<@${a}> <@${b}> <@&${c}> @here`); assert.deepEqual(p.allowed_mentions, { parse: ['everyone'], users: [a, b], roles: [c] });
});
test('VGen: quadro sem remetente nem texto não vira "Alguém mandou uma mensagem"', () => {
  const { readChatFrame } = require('../src/sources/vgen'); const st = {};
  assert.equal(readChatFrame({ type: 'notification.message_new', total_unread_count: 1, message: { id: 'm0' } }, st), null);
  assert.equal(readChatFrame({ type: 'message.new', message: { id: 'm0', text: 'oi', user: { id: 'u', name: 'Neko' } } }, st).title, 'Neko mandou uma mensagem', 'a de verdade, com o mesmo id, ainda avisa');
});
test('DM no X e no Instagram: diz quem mandou, não avisa o que eu mandei', async () => {
  const d = await discord(); const c = (key, title, text) => ({ key, title, text });
  let box = [c('a1', 'Ana', 'oi')];
  const x = setup(d, [], { network: 'x', target: { id: 'me', name: 'eu' }, events: { dm: ev('a') } });
  x.engine.ctx.sites.x = { read: async (u) => (u ? (assert.equal(u, 'https://x.com/messages'), { items: box }) : { items: [], badges: [] }) };
  await x.run(); assert.equal(d.got.length, 0);
  box = [c('a2', 'Ana', 'tudo bem? · 2 min'), c('b1', 'Bia', 'Você: valeu')]; await x.run(); await x.run();
  assert.equal(d.got.length, 1); assert.equal(d.got[0].body.embeds[0].title, 'Ana mandou uma mensagem'); assert.equal(d.got[0].body.embeds[0].description, 'tudo bem?');
  assert.equal(d.got[0].body.components[0].components[0].url, 'https://x.com/messages', 'Ver mais abre as mensagens');
  let ig = [c('z1', 'Zé', 'eae')];
  const i = setup(d, [], { network: 'instagram', target: { id: 'me', name: 'eu' }, events: { message: ev('b') } });
  i.engine.ctx.sites.instagram = { read: async (u) => (u ? { items: ig, badges: [] } : { items: [], badges: [] }) };
  await i.run(); ig = [c('z2', 'Zé', 'bora jogar?'), ...ig.slice(1)]; await i.run(); await i.run();
  assert.equal(d.got.length, 2); assert.equal(d.got[1].body.embeds[0].title, 'Zé mandou uma mensagem'); assert.ok(d.got[1].url.endsWith('/2/bbb')); d.close();
});
test('migra o VGen 1.x sem repetir avisos antigos', async () => {
  const dir = tmp(); writeJson(path.join(dir, 'config.json'), { webhookUrl: H1, intervalMinutes: 30, notifyAllNotifications: false }); writeJson(path.join(dir, 'state.json'), { initialized: true, seenNotificationIds: ['o1'], seenMessageIds: ['m1'], lastChatUnread: 2 });
  const store = createStore(dir, crypt); const s = store.config.sources[0]; const d = await discord();
  assert.equal(store.config.vgenMinutes, 30); assert.equal(s.events.other.on, false); assert.equal(s.events.commission.on, true);
  const list = [{ _id: 'o1', notificationCategory: 'ARTIST' }, { _id: 'o2', notificationCategory: 'ARTIST', users: [{ displayName: 'Ana' }], created: now() }];
  const e = createEngine({ store, fetch: d.fetch([]), vgen: { notifications: async () => list } });
  await e.checkSource(s); await e.queue.drainAll(); assert.equal(d.got.length, 1); assert.match(d.got[0].body.embeds[0].title, /Ana/);
  assert.ok(fs.existsSync(path.join(dir, 'config.json'))); d.close();
});
test('VGen chat: mensagem minha não avisa, repetida não avisa', () => {
  const st = {}; const r = nets.vgen.readChatFrame;
  r({ type: 'health.check', me: { id: 'eu', total_unread_count: 0 } }, st);
  assert.equal(r({ type: 'message.new', message: { id: '1', user: { id: 'eu' } } }, st), null);
  const m = { type: 'message.new', message: { id: '2', text: 'oi', user: { id: 'z', name: 'Zé' } } };
  assert.equal(r(m, st).title, 'Zé mandou uma mensagem'); assert.equal(r(m, st), null);
});
test('RSS: RSS 2, Atom, CDATA e entidades', () => {
  const f = nets.rss.parseFeed('<rss><channel><title>B</title><link>https://b.com</link><item><title><![CDATA[Oi & tchau]]></title><guid isPermaLink="false">g</guid><link>/p</link><description>&lt;p&gt;Um &amp;amp; dois&lt;/p&gt;&lt;img src="/i.png"&gt;</description></item></channel></rss>', 'https://b.com/feed');
  assert.deepEqual([f.items[0].title, f.items[0].id, f.items[0].url, f.items[0].text, f.items[0].image], ['Oi & tchau', 'g', 'https://b.com/p', 'Um & dois', 'https://b.com/i.png']);
  assert.equal(nets.rss.parseFeed('<feed><title type="text">A</title><entry><id>1</id><title type="html">x</title><link rel="self" href="/s"/><link rel="alternate" href="/a"/></entry></feed>', 'https://a.com').items[0].url, 'https://a.com/a');
  assert.equal(nets.rss.parseFeed('<html><body>x</body></html>', 'https://a.com'), null);
});

test('DM no X com o chat trancado: avisa pelo número e pede o código na tela', async () => {
  const d = await discord(); let n = 1, locked = true;
  const t = setup(d, [], { network: 'x', target: { id: 'me', name: 'eu' }, events: { dm: ev('a') } });
  t.engine.ctx.sites.x = { read: async (u) => (u ? { items: [], badges: [], locked } : { items: [], badges: n ? [{ n, label: 'Direct Messages /i/chat' }] : [] }) };
  await t.run(); assert.equal(d.got.length, 0); assert.match(t.engine.status.s.note.text, /código/); assert.equal(t.engine.status.s.ok, true);
  n = 2; await t.run(); await t.run();
  assert.equal(d.got.length, 1); assert.equal(d.got[0].body.embeds[0].title, 'Nova mensagem no X');
  n = 0; await t.run(); n = 2; await t.run(); assert.equal(d.got[1].body.embeds[0].title, '2 mensagens novas no X');
  locked = false; await t.run(); assert.equal(t.engine.status.s.note, undefined); d.close();
});
test('DM no X: abrir a caixa zera o número, e mesmo assim avisa; a mesma frase de novo também', async () => {
  const d = await discord(); let n = 0, box = [];
  const t = setup(d, [], { network: 'x', target: { id: 'me', name: 'eu' }, events: { dm: ev('a') } });
  t.engine.ctx.sites.x = { read: async (u) => { if (u) { n = 0; return { items: box, badges: [] }; } return { items: [], badges: n ? [{ n, label: 'Chat /i/chat' }] : [] }; } };
  await t.run(); n = 1; await t.run(); await t.run();
  assert.equal(d.got.length, 1, 'lista ilegível, número zerado ao abrir: avisa uma vez'); assert.equal(d.got[0].body.embeds[0].title, 'Nova mensagem no X');
  const talk = (m) => [{ key: '7zone ' + m, title: '7zone', text: '@7zone\n' + m, url: 'https://x.com/i/chat/1-2' }];
  box = talk('oi'); n = 1; await t.run(); await t.run(); assert.equal(d.got.length, 2, 'com a lista, diz quem foi e não repete pelo número'); assert.equal(d.got[1].body.embeds[0].title, '7zone mandou uma mensagem');
  box = talk('teste'); await t.run(); box = talk('oi'); await t.run(); await t.run(); assert.equal(d.got.length, 4, 'o mesmo "oi" de novo é outra mensagem');
  n = 1; await t.run(); assert.equal(d.got.length, 5, 'igual e seguida: o número avisa'); d.close();
});
test('DM do X: o @ não vira o texto, e "Você:" depois do @ não avisa', () => {
  const { directs } = require('../src/sources/scan');
  const o = directs([{ key: '1', title: 'Ana', text: '@ana\noi, tudo bem?' }, { key: '2', title: 'Bia', text: '@bia\nVocê: valeu' }], () => false, 'xdm:');
  assert.equal(o.length, 1); assert.equal(o[0].text, 'oi, tudo bem?');
});
test('curtidas do X vêm ligadas, e quem já usava ganha uma vez só', () => {
  const dir = tmp(); const src = { id: 's', network: 'x', enabled: true, target: { id: 'me' }, events: { mention: { on: true, channelId: 'a', mention: '' }, like: { on: false, channelId: 'a', mention: '' } } };
  writeJson(path.join(dir, 'avisante.json'), { version: 2, channels: [{ id: 'a' }], sources: [src] });
  const crypt = { encrypt: (s) => s, decrypt: (s) => s };
  const s = createStore(dir, crypt); assert.equal(s.config.sources[0].events.like.on, true);
  s.config.sources[0].events.like.on = false; s.saveConfig();
  assert.equal(createStore(dir, crypt).config.sources[0].events.like.on, false, 'desligou depois: fica desligado');
});
test('conta desconectada: um aviso por queda, no canal e com a marcação escolhidos', async () => {
  const d = await discord(); let ok = true;
  const t = setup(d, [], { network: 'x', target: { id: 'me', name: 'zé' }, events: { other: ev('a') } });
  const s2 = { id: 's2', enabled: true, network: 'x', target: { id: 'me2', name: 'bia' }, events: { other: ev('a') } };
  t.store.config.sources.push(s2);
  t.engine.ctx.sites.x = { read: async () => { if (!ok) throw Object.assign(new Error('O X pediu para entrar de novo.'), { kind: 'auth' }); return { items: [] }; } };
  const round = async () => { await t.run(); await t.engine.checkSource(s2); await t.engine.queue.drainAll(); };
  await round(); assert.equal(d.got.length, 0);
  ok = false; await round(); await round();
  assert.equal(d.got.length, 1, 'duas fontes, uma mensagem'); assert.ok(d.got[0].url.endsWith('/1/aaa'), 'sem escolha, vai no canal dos avisos'); assert.equal(d.got[0].body.content, undefined);
  assert.match(d.got[0].body.embeds[0].title, /X \(Twitter\): conta desconectada/);
  Object.assign(t.store.config.loginAlert, { channelId: 'b', mention: 'everyone' });
  ok = true; await round(); ok = false; await round();
  assert.equal(d.got.length, 2, 'voltou e caiu de novo: avisa de novo'); assert.ok(d.got[1].url.endsWith('/2/bbb')); assert.equal(d.got[1].body.content, '@everyone');
  ok = true; await round(); t.store.config.loginAlert.on = false; ok = false; await round(); assert.equal(d.got.length, 2, 'desligado não manda');
  t.store.config.loginAlert.on = true; t.store.config.paused = true; await round(); assert.equal(d.got.length, 2, 'pausado não manda');
  t.store.config.paused = false; await round(); assert.equal(d.got.length, 3, 'religado, avisa da conta que segue fora');
  ok = true; await round(); ok = false; t.engine.loginQuiet('x'); await round(); assert.equal(d.got.length, 3, 'quem desconectou fui eu: silêncio');
  d.close();
});
test('conta desconectada: duas fontes que percebem a queda não avisam em dobro', async () => {
  const d = await discord();
  const t = setup(d, [], { network: 'x', target: { id: 'me', name: 'zé' }, events: { other: ev('a') } });
  t.engine.ctx.sites.x = { read: async () => { throw Object.assign(new Error('fora'), { kind: 'auth' }); } };
  t.engine.loginLost('x', 'tempo-real', 'caiu'); await t.run(); assert.equal(d.got.length, 1);
  t.engine.loginOk('x', 'tempo-real'); await t.run(); assert.equal(d.got.length, 1, 'ainda está fora pela leitura');
  d.close();
});
test('código de verificação não sai do PC; preço e data passam', async () => {
  const { hideCodes } = require('../src/core/privacy');
  for (const t of ['Login code: 12345. Do not give', 'Seu código é 123 456', 'G-839201 is your verification code', 'senha nova: Ab3xK9q', 'Entre: https://t.me/login/48213']) assert.doesNotMatch(hideCodes(t, 'código'), /\d{3}|Ab3x/);
  assert.equal(hideCodes('Oi, custa 1500 reais, dia 21/12'), 'Oi, custa 1500 reais, dia 21/12');
  const d = await discord(); const t = setup(d, [], { network: 'telegram', target: { id: 'me', name: 'eu' }, events: { dm: ev('a') } });
  t.engine.emit(t.src, { event: 'dm', id: '1', title: 'Banco', text: 'Seu código: 998877' }); await t.engine.queue.drainAll();
  assert.equal(d.got.length, 1); assert.doesNotMatch(JSON.stringify(d.got[0].body.embeds), /998877/); d.close();
});
test('VGen com a página fechada: ao abrir, diz quem mandou o quê, uma vez só', () => {
  const { readChannels } = nets.vgen, st = { myId: 'eu' };
  const msg = (id, from, text, at) => ({ id, text, user: { id: from, name: from }, created_at: new Date(at).toISOString() });
  const body = (...m) => ({ channels: [{ read: [{ user: { id: 'eu' }, last_read: new Date(500).toISOString() }], messages: m }] });
  assert.equal(readChannels(body(msg('1', 'Ana', 'antiga', 1000)), st, 2000).length, 0, 'primeira vez só marca');
  const b = body(msg('1', 'Ana', 'antiga', 1000), msg('2', 'Ana', 'oi', 3000), msg('3', 'eu', 'olá', 4000));
  const o = readChannels(b, st); assert.deepEqual(o.map((x) => x.title + '|' + x.text), ['Ana mandou uma mensagem|oi']);
  assert.equal(readChannels(b, st).length, 0);
});
test('redes lidas por página: uma por vez, e a página fecha depois', async () => {
  const d = await discord(); let open = 0, most = 0, closed = 0;
  const t = setup(d, [], { network: 'x', target: { id: 'me', name: 'eu' }, events: { like: ev('a') } });
  const other = { id: 't', enabled: true, network: 'telegram', target: { id: 'me', name: 'eu' }, events: { dm: ev('a') } }; t.store.config.sources.push(other);
  const site = () => ({ read: async () => { most = Math.max(most, ++open); await new Promise((r) => setTimeout(r, 40)); open--; return { items: [], badges: [] }; }, rest: () => { closed++; } });
  Object.assign(t.engine.ctx.sites, { x: site(), telegram: site() });
  await t.engine.tick({ force: true }); assert.equal(most, 1); assert.equal(closed, 2); d.close();
});
test('Pinterest: perfil e pasta pelo RSS do próprio site', async () => {
  const feed = `<rss version="2.0"><channel><title>NASA</title><link>https://www.pinterest.com/nasa/</link><item><title> </title><link>https://br.pinterest.com/pin/123/</link><description>&lt;a&gt;&lt;img src="https://i.pinimg.com/236x/a.jpg"&gt;&lt;/a&gt; Lua</description></item></channel></rss>`;
  const asked = []; const ctx = { fetch: async (u) => { asked.push(u); return new Response(feed); } };
  const p = nets.pinterest, a = await p.resolve('https://br.pinterest.com/nasa/', ctx), b = await p.resolve('https://pin.pinterest.com/nasa/lua/', ctx);
  assert.deepEqual(asked, ['https://www.pinterest.com/nasa/feed.rss', 'https://www.pinterest.com/nasa/lua.rss']); assert.equal(b.name, 'NASA');
  const [i] = await p.poll({ target: a }, ctx); assert.equal(i.id, '123'); assert.equal(i.title, 'NASA: novo pin'); assert.equal(i.text, 'Lua'); assert.match(i.image, /736x/);
});
test('modo de jogo: tela cheia conta; maximizada ou coberta por outra janela não', () => {
  const { covers } = require('../src/fullscreen'), m = { left: 0, top: 0, right: 1920, bottom: 1080 }, full = { r: m, caption: false };
  assert.equal(covers([full], m), true);
  assert.equal(covers([{ r: { left: -8, top: -8, right: 1928, bottom: 1088 }, caption: true }], m), false);
  assert.equal(covers([{ r: { left: 100, top: 50, right: 1800, bottom: 1000 }, caption: true }, full], m), false);
  assert.equal(covers([{ r: { left: 800, top: 0, right: 1100, bottom: 60 }, caption: false }, full], m), true, 'enfeite pequeno por cima não atrapalha');
  assert.equal(covers([{ r: { left: 1920, top: 0, right: 3840, bottom: 1080 }, caption: false }], m), false, 'outro monitor');
});
test('cor por rede: padrão combina, a escolhida vale no Discord e no aviso da tela', async () => {
  const { defaultColor } = require('../src/core/colors');
  assert.equal(defaultColor('twitch'), '#9146ff'); assert.equal(new Set(Object.keys(nets).map(defaultColor)).size, Object.keys(nets).length, 'nenhuma rede repete cor');
  const d = await discord(), t = setup(d, [], { network: 'youtube', target: { id: 'UC1', name: 'Canal' }, events: { video: ev('a') } });
  t.engine.emit(t.src, { event: 'video', id: '1', title: 'a' }); t.store.config.colors.youtube = '#12ab34'; t.engine.emit(t.src, { event: 'video', id: '2', title: 'b' });
  t.store.config.colors.youtube = '#000000'; t.engine.emit(t.src, { event: 'video', id: '3', title: 'c' });
  await t.engine.queue.drainAll(); assert.deepEqual(d.got.map((g) => g.body.embeds[0].color), [0xff0000, 0x12ab34, 0x010101]); d.close();
});
test('lugar do aviso: monitor escolhido, canto, tamanho e monitor desligado', () => {
  const { pickDisplay, box } = require('../src/core/place'), a = { id: 1 }, b = { id: 2 }, d = { all: [a, b], primary: a, cursor: b };
  assert.equal(pickDisplay({ monitor: '' }, d), a); assert.equal(pickDisplay({ monitor: '2' }, d), b); assert.equal(pickDisplay({ monitor: '9' }, d), a, 'monitor desligado: principal'); assert.equal(pickDisplay({ monitor: 'cursor' }, d), b);
  const w = { x: 1920, y: 0, width: 1920, height: 1040 };
  assert.deepEqual(box(w, 'top', 100), { x: 2648, y: 0, width: 464, height: 350 }); assert.deepEqual(box(w, 'bottom-right', 150), { x: 3144, y: 515, width: 696, height: 525 }); assert.deepEqual(box(w, 'center', 100), { x: 2648, y: 345, width: 464, height: 350 }); assert.deepEqual(box(w, 'right', 200), { x: 2912, y: 170, width: 928, height: 700 }); assert.deepEqual(box(w, 'top-left', 80), { x: 1920, y: 0, width: 371, height: 280 });
});
test('onde avisar: só na tela, só no Discord, nos dois, e conta caída sem Discord', async () => {
  const d = await discord(), shown = []; let list = [{ id: 'v1' }];
  const store = createStore(tmp(), crypt); store.config.channels.push({ id: 'a', name: 'x', webhookUrl: H1 });
  const src = { id: 's', enabled: true, pc: true, network: 'youtube', target: { id: 'UC1', name: 'Canal' }, events: { video: ev('') } }; store.config.sources.push(src);
  const e = createEngine({ store, fetch: d.fetch([['feeds/videos.xml', () => yt(list)]]), onShow: (x) => shown.push(x.title) });
  const next = async (id) => { list = [{ id }, ...list]; await e.checkSource(src); await e.queue.drainAll(); };
  store.config.screen.on = true; await e.checkSource(src); assert.equal(shown.length, 0);
  await next('v2'); assert.deepEqual([shown.length, d.got.length], [1, 0]); assert.equal(store.state.activity[0].status, 'entregue');
  src.events.video.channelId = 'a'; await next('v3'); assert.deepEqual([shown.length, d.got.length], [2, 1]);
  src.pc = false; await next('v4'); assert.deepEqual([shown.length, d.got.length], [2, 2]);
  src.pc = true; src.events.video.channelId = ''; e.loginLost('youtube', 's', 'Caiu.'); assert.equal(shown.length, 3); d.close();
});
test('quem já usava: avisos na tela continuam como estavam', () => {
  for (const on of [true, false]) { const dir = tmp(); writeJson(path.join(dir, 'avisante.json'), { screen: { on }, channels: [], sources: [{ id: 's', network: 'rss', events: {} }] }); assert.equal(createStore(dir, crypt).config.sources[0].pc, on); }
});

// ---------------------------------------------------------------- state file locked by another program
test('state file locked: the alert still goes out and the state is written once it is free', async (t) => {
  const dir = tmp(), store = createStore(dir, crypt), real = fs.renameSync; let locked = true, told = 0;
  t.after(() => { fs.renameSync = real; });
  store.onFail = () => told++;
  fs.renameSync = (a, b) => { if (locked && b.endsWith('estado.json')) throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); return real(a, b); };
  store.state.x = 1; assert.doesNotThrow(() => store.saveState()); assert.equal(told, 1);
  locked = false; await new Promise((r) => setTimeout(r, 2300));
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'avisante-estado.json'), 'utf8')).x, 1);
  let n = 0; fs.renameSync = (a, b) => { if (n++ < 3) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); return real(a, b); };
  store.state.x = 2; store.saveState(); assert.equal(told, 1, 'a short lock is not even noticed'); assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'avisante-estado.json'), 'utf8')).x, 2);
});
