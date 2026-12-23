const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { passes, cleanFilter, parseTerms, people } = require('../src/core/filter');
const { group, PLURAL, NEVER } = require('../src/core/group');
const { search, keep } = require('../src/core/history');
const { pack, parse, unpack } = require('../src/core/transfer');
const { createStore } = require('../src/core/store');
const x = require('../src/sources/x'), nets = require('../src/sources');
const { directs, chats } = require('../src/sources/scan');
const { describe: vgen, readChatFrame } = require('../src/sources/vgen');

const dm = (text, who = 'Ana') => ({ event: 'dm', title: `${who} mandou uma mensagem`, text });
const only = (...t) => ({ only: t, never: [] }), never = (...t) => ({ only: [], never: t });

// ---------------------------------------------------------------- filter
test('filtro: palavra inteira, sem acento nem maiúscula', () => {
  assert.ok(passes(only('arte'), dm('Quero uma ARTE!')));
  assert.ok(!passes(only('arte'), dm('faz parte')));
  assert.ok(!passes(only('arte'), dm('artes')));
  assert.ok(passes(only('comissao'), dm('Comissão aberta?')) && passes(only('COMISSÃO'), dm('comissao')));
  assert.ok(passes(only('arte'), dm('olha #arte aqui')) && passes(only('#arte'), dm('olha #Arte')));
  assert.ok(!passes(only('#arte'), dm('arte')) && !passes(only('#arte'), dm('#artes')));
  assert.ok(passes(only('arte'), dm('𝓐𝓻𝓽𝓮')));
});
test('filtro: frase com espaço, emoji e sinais', () => {
  assert.ok(passes(only('vaga aberta'), dm('tem  vaga\naberta?')));
  assert.ok(!passes(only('vaga aberta'), dm('vaga está aberta')));
  assert.ok(passes(only('🔥'), dm('top🔥demais')) && passes(only('❤️'), dm('amei ❤')));
  assert.ok(passes(only('👍'), dm('👍🏽')) && !passes(only('❤️'), dm('❤️\u200d🔥')));
  for (const t of ['c++', '(a|b)', '$5', 'a-b', '[x]', '\\d', 'a/b', '.*']) { assert.ok(passes(only(t), dm(`oi ${t} oi`)), t); assert.ok(!passes(only(t), dm('nada 123')), t); }
});
test('filtro: nunca vence só; vazio deixa tudo', () => {
  assert.ok(!passes({ only: ['arte'], never: ['sorteio'] }, dm('sorteio de arte')));
  assert.ok(passes({ only: ['arte'], never: ['sorteio'] }, dm('arte')));
  for (const f of [undefined, null, {}, { only: 'x' }, { only: [1, null] }]) assert.ok(passes(f, dm('oi')));
});
test('filtro: a frase pronta e o nome de quem mandou não contam como palavra', () => {
  assert.ok(!passes(only('mensagem'), dm('oi')));
  assert.ok(!passes(only('arte'), dm('oi', 'Bia Arte')));
  assert.ok(passes(never('mensagem'), dm('oi')));
});
test('filtro: pessoa pelo nome ou pelo @, nunca por quem é só citado', () => {
  assert.ok(passes(only('@ana'), dm('oi')) && !passes(only('@ana'), dm('oi', 'Ana Souza')));
  assert.ok(passes(only('@anasouza'), dm('oi', 'Ana ✨ Souza')) && passes(only('@Ana Souza'), dm('oi', 'Ana Souza')));
  const m = x.toItem({ key: '1', title: 'Bia Lima', text: '@bia_l\nEm resposta a\n@dono\nchama o @caio', url: 'https://x.com/bia_l/status/123' });
  assert.equal(m.event, 'mention');
  assert.ok(passes(only('@bia_l'), m) && passes(only('@Bia Lima'), m));
  assert.ok(!passes(only('@caio'), m) && !passes(only('@dono'), m) && !passes(only('@bial'), m));
  const like = x.toItem({ key: '2', title: 'Ana, Bia e Caio curtiram seu post', text: 'minha arte', url: 'https://x.com/dono/status/9' });
  assert.deepEqual(people(like).names, ['Ana', 'Bia', 'Caio']);
  assert.ok(!passes(never('@bia'), like) && passes(never('@dono'), like) && passes(only('arte'), like));
  assert.deepEqual(people({ event: 'like', title: 'Ana e mais 3 pessoas curtiram seu post' }).names, ['Ana']);
  assert.deepEqual(people({ event: 'follow', title: 'Pão, o gato seguiu você' }).names, ['Pão, o gato']);
  assert.ok(passes(only('@ana'), { event: 'comment', title: '@ana comentou', text: 'oi' }));
});
test('filtro: com o que as fontes devolvem de verdade', () => {
  const [d] = directs([{ key: 'k', title: 'Bia', text: '@bia\nquero uma arte', url: 'https://x.com/messages/1-2' }], () => false, 'xdm:');
  assert.ok(passes({ only: ['arte'], never: ['@ana'] }, d) && !passes(never('@bia'), d));
  const memo = { a: 1 }, [t] = chats([{ url: 'u', title: 'Grupo da Arte', text: 'Bia: vem', unread: true, age: 'agora' }], memo);
  const g = { ...t, event: 'group', title: 'Grupo da Arte' };
  assert.ok(passes(only('@bia'), g) && passes(only('@Grupo da Arte'), g) && !passes(only('arte'), g));
  const c = vgen({ notificationCategory: 'ARTIST', users: [{ displayName: 'Caio' }], text: 'Pagou' });
  assert.ok(passes(only('@caio'), c) && !passes(never('pagou'), c));
  const chat = readChatFrame({ type: 'message.new', message: { id: '1', text: 'oi', user: { id: 'z', name: 'Duda' } } }, {});
  assert.ok(passes(only('@duda'), chat) && !passes(only('arte'), chat));
});
test('filtro: sem texto, palavra não barra, mas a pessoa vale', () => {
  const src = { network: 'twitch', target: { id: 'ana', handle: 'ana', name: 'Ana TV' } };
  const live = { event: 'live', title: 'jogando', text: 'Está ao vivo agora.' }, follow = { event: 'follow', title: 'Bia seguiu você', text: '' };
  assert.ok(passes(only('arte'), live, src) && passes(only('arte'), follow, src));
  assert.ok(passes(only('arte', '@ana'), live, src) && passes(only('@ana tv'), live, src) && !passes(only('@bia'), live, src));
  assert.ok(!passes(never('@bia'), follow, src) && passes(never('@ana'), follow, src) && !passes(only('arte', '@ana'), follow, src));
  assert.ok(!passes(never('jogando'), live, src));
  assert.ok(passes(only('arte'), dm('')) && passes(only('arte'), dm('2 anexo(s)')) && passes(only('arte'), { event: 'activity', title: '3 novidades no Instagram' }));
  const rss = { event: 'post', title: 'Curso de arte', text: '' };
  assert.ok(passes(only('arte'), rss) && !passes(only('gato'), rss));
});
test('filtro: limpeza e leitura do que a pessoa digita', () => {
  assert.deepEqual(parseTerms(' arte, Bia  Lima ,,@@bia; ARTE\n@ ana, @, '), ['arte', 'Bia Lima', '@bia', '@ana']);
  assert.deepEqual(cleanFilter({ only: ['Ação', 'acao', 3, null, '  '], never: 'x', outro: 1 }), { only: ['Ação'], never: [] });
  const big = cleanFilter({ only: Array.from({ length: 99 }, (_, i) => 'p' + i), never: ['🔥'.repeat(99)] });
  assert.equal(big.only.length, 30); assert.equal([...big.never[0]].length, 60); assert.ok(big.never[0].isWellFormed());
});

// ---------------------------------------------------------------- grouping
const like = (n, extra = {}) => ({ event: 'like', id: n, title: `${n} curtiu seu post`, text: 'post', url: 'https://x.com/d/status/1', ...extra });
test('juntar: 12 curtidas viram um aviso', () => {
  const list = ['Ana', 'Bia', ...Array.from({ length: 10 }, (_, i) => 'P' + i)].map((n) => like(n));
  const [g, ...rest] = group(list, { network: 'x' });
  assert.equal(rest.length, 0); assert.equal(g.title, '12 curtidas novas'); assert.equal(g.text, 'Ana, Bia e mais 10');
  assert.equal(g.url, 'https://x.com/d/status/1'); assert.equal(g.items.length, 12); assert.equal(g.count, 12); assert.equal(g.event, 'like');
  assert.equal(group(list.slice(0, 3), { network: 'x' })[0].text, 'Ana, Bia e P0');
  assert.equal(group(list.slice(0, 2), { network: 'x' }).length, 2);
  assert.equal(group([list[0], list[0], list[0]], { network: 'x' })[0].text, 'Ana');
  assert.equal(group([...list.slice(0, 3), like('Z', { title: 'Z repostou' })], { network: 'x' })[0].title, '4 curtidas e reposts');
  assert.equal(group(list, { labelOf: () => 'corações' })[0].title, '12 corações');
  assert.equal(group(list)[0].title, '12 avisos novos');
});
test('juntar: nunca comissão, mensagem, live nem vídeo; ordem e links', () => {
  for (const event of ['commission', 'message', 'dm', 'group', 'live', 'video', 'short']) assert.equal(group([1, 2, 3, 4].map((id) => ({ event, id, title: 't' }))).length, 4, event);
  const f = (n) => ({ event: 'follow', id: n, title: `${n} seguiu você`, url: 'https://x.com/' + n, when: n === 'c' ? 5 : 1 });
  const out = group([f('a'), dm('1'), f('b'), f('c'), dm('2')], { network: 'x' });
  assert.deepEqual(out.map((i) => i.event), ['dm', 'follow', 'dm']);
  assert.equal(out[1].url, 'https://x.com/notifications'); assert.equal(out[1].when, 5); assert.equal(out[1].title, '3 seguidores novos');
  assert.equal(group([f('a'), { ...f('b'), sourceId: 's2' }, f('c')], { network: 'x' }).length, 3);
});
test('juntar: publicações mostram os títulos; código de verificação some', () => {
  const p = (t, text = '') => ({ event: 'post', id: t, title: t, text });
  assert.equal(group(['Um', 'Dois', 'Três', 'Quatro'].map((t) => p(t)), { network: 'rss' })[0].text, 'Um\nDois\nTrês\ne mais 1');
  assert.equal(group([1, 2, 3].map((n) => p('Ana publicou', 'texto ' + n)), { network: 'bluesky' })[0].text, 'texto 1\ntexto 2\ntexto 3');
  const o = { event: 'other', id: 1, title: 'Seu código é 482913', text: 'senha 482913' };
  assert.ok(!JSON.stringify(group([o, o, o], { network: 'x' })).includes('482913'));
});
test('juntar: todo aviso de toda rede está na tabela', () => {
  for (const n of Object.values(nets)) assert.deepEqual(Object.keys(PLURAL[n.id]).sort(), n.events.map((e) => e.key).sort(), n.id);
  for (const t of Object.values(PLURAL)) for (const [k, v] of Object.entries(t)) assert.equal(v === null, NEVER.has(k), k);
});

// ---------------------------------------------------------------- history
test('histórico: busca em tudo, sem acento, todas as palavras', () => {
  const list = [{ id: 1, network: 'vgen', title: 'Comissão de Ana', label: 'Comissões e pedidos', channelName: '#pedidos' }, { id: 2, network: 'x', title: '3 seguidores novos', items: [{ title: 'Bia seguiu você' }] }, { id: 3, network: null, title: 'Teste', text: 'Olá, Ção' }];
  const ids = (q) => search(list, q).map((a) => a.id);
  assert.deepEqual(ids(''), [1, 2, 3]); assert.deepEqual(ids('COMISSAO ana'), [1]); assert.deepEqual(ids('ana bia'), []);
  assert.deepEqual(ids('twitter'), [2]); assert.deepEqual(ids('@bia'), [2]); assert.deepEqual(ids('#pedidos vgen'), [1]); assert.deepEqual(ids('ola cao'), [3]);
});
test('histórico: 30 dias ou 1000 itens', () => {
  const now = 1e12, day = 864e5;
  assert.deepEqual(keep([{ at: now }, { at: now - 30 * day }, { at: now - 31 * day }, { at: now - 40 * day, status: 'fila' }, null, { at: 'x' }], now).map((a) => (now - a.at) / day), [0, 30, 40]);
  assert.equal(keep(Array.from({ length: 1200 }, () => ({ at: now })), now).length, 1000);
  assert.deepEqual(keep(undefined, now), []);
});

// ---------------------------------------------------------------- another PC
const crypt = { encrypt: (s) => s, decrypt: (s) => s };
const fresh = () => createStore(fs.mkdtempSync(path.join(os.tmpdir(), 'flare-t-')), crypt).config;
const H = 'https://discord.com/api/webhooks/1/aaa', V = '2.14.0';
function full() {
  const c = fresh();
  c.channels.push({ id: 'aaaaaaaaaaaa', name: '#a', webhookUrl: H, error: 'e', photoSet: 'foto-1.png', discord: { name: 'Bot', photo: 'foto-1.png' } });
  c.sources.push(
    { id: 'bbbbbbbbbbbb', network: 'twitch', enabled: true, pc: true, sound: 'own', group: false, filter: { only: ['arte'], never: [] }, target: { id: 'ana', handle: 'ana', name: 'Ana', url: 'https://www.twitch.tv/ana', avatar: 'https://a.b/c.png' }, events: { live: { on: true, channelId: 'aaaaaaaaaaaa', mention: 'everyone', through: true } } },
    { id: 'cccccccccccc', network: 'x', enabled: false, pc: false, sound: 'gota', target: { id: 'me', name: 'Minha conta', url: 'https://x.com/notifications' }, events: { dm: { on: true, channelId: '', mention: '' } } });
  c.colors.twitch = '#112233'; c.marks.push({ key: 'u:123456789012345', name: 'Ana' });
  c.loginAlert.channelId = 'aaaaaaaaaaaa'; c.discord = { name: 'Flare', photo: 'foto-2.png' };
  Object.assign(c.screen, { on: true, monitor: '77', pos: 'left', sound: 'own', soundName: 'meu' }); c.quiet.apps.push({ exe: 'photoshop.exe', name: 'Photoshop', icon: 'data:image/png;base64,AAAA' });
  return c;
}
const trip = (c) => parse(JSON.stringify(pack(c, V)));
test('outro PC: ida e volta traz avisos, canais e ajustes; fotos e som próprio ficam', () => {
  const c = full(), file = trip(c), text = JSON.stringify(file);
  assert.ok(text.includes(H) && !/foto-|photoSet|soundName|secrets/.test(text));
  const cur = fresh(), before = structuredClone(cur), { config: n, skipped } = unpack(file, cur, V);
  assert.deepEqual(cur, before); assert.equal(skipped, 0);
  const [a, b] = n.sources;
  assert.equal(n.loginAlert.channelId, n.channels[0].id);
  assert.deepEqual(a.events.live, { on: true, channelId: n.channels[0].id, mention: 'everyone', through: true });
  assert.deepEqual(a.filter, { only: ['arte'], never: [] }); assert.equal(a.group, false); assert.equal(a.sound, undefined); assert.equal(b.sound, 'gota'); assert.equal(b.enabled, false);
  assert.deepEqual(a.target, c.sources[0].target); assert.equal(n.screen.sound, 'sino'); assert.equal(n.screen.pos, 'left'); assert.equal(n.screen.monitor, '');
  assert.deepEqual([n.colors, n.marks, n.quiet], [c.colors, c.marks, c.quiet]); assert.equal(n.discord.photo, ''); assert.equal(n.channels[0].discord.name, 'Bot');
  assert.equal(unpack(file, cur, V, ['77']).config.screen.monitor, '77');
});
test('outro PC: no mesmo PC, os ids e as fotos continuam', () => {
  const c = full(), n = unpack(trip(c), c, V).config;
  assert.equal(n.sources[0].id, 'bbbbbbbbbbbb'); assert.equal(n.channels[0].id, 'aaaaaaaaaaaa'); assert.equal(n.channels[0].photoSet, 'foto-1.png'); assert.equal(n.discord.photo, 'foto-2.png');
});
test('outro PC: versão mais nova ou arquivo estranho é recusado', () => {
  const file = trip(full()), cur = fresh(), go = (o, v = V) => unpack({ ...file, ...o }, cur, v);
  for (const version of ['2.15.0', '3.0.0']) assert.throws(() => go({ version }), (e) => e.kind === 'input' && /Atualize o Flare primeiro/.test(e.message));
  for (const version of ['2.14.9', '2.9.0', '1.99.0']) go({ version });
  for (const o of [{ app: 'x' }, { version: 'abc' }, { version: undefined }, { channels: {} }, { sources: null }]) assert.throws(() => go(o), /não é do Flare/);
  for (const o of [null, 1, 'x', [], {}]) assert.throws(() => unpack(o, cur, V), /não é do Flare/);
  for (const t of ['', '{', null, 'x'.repeat(5e6)]) assert.throws(() => parse(t), /não é do Flare/);
});
test('outro PC: nada do arquivo entra sem conferir', () => {
  const cur = fresh(), src = (network, target, more = {}) => ({ id: 'q', network, target, events: {}, ...more });
  const file = parse('{"app":"flare","version":"2.14.0","__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}},"channels":[],"sources":[],"colors":{"__proto__":{"polluted":1},"x":"red;}","kick":"#ABCDEF"}}');
  file.channels = [{ id: '__proto__', name: 'a\u0000<b>'.padEnd(500, 'z'), webhookUrl: H }, { id: 'e', name: 'fora', webhookUrl: 'https://evil.com/api/webhooks/1/a' }, { id: 'l', webhookUrl: [H] }, null, 7, { id: 'n', name: 'discord', webhookUrl: H.replace('/1/', '/2/'), discord: { name: 'Clyde' } }];
  file.sources = [
    src('__proto__', { id: 'a' }), src('constructor', { id: 'a' }), src('nada', { id: 'a' }), src(['x'], {}), null,
    src('youtube', { id: '../../x' }), src('twitch', { id: 'a/b' }), src('rss', { id: 'file:///c:/x' }), src('rss', { id: 'javascript:alert(1)' }), src('pinterest', { id: 'https://evil.com/a.rss' }), src('kick', 'x'),
    src('x', { id: 'outro', url: 'https://evil.com' }, { events: JSON.parse('{"__proto__":{"on":true},"dm":{"on":1,"channelId":"sumiu","mention":"everyone,<@1>,abc"},"inventado":{"on":true}}'), sound: '../../x', extra: 1, filter: { only: { a: 1 }, never: ['ok', 5] } }),
    src('x', { id: 'me' }),
    src('twitch', { id: 'ana', name: { a: 1 }, url: 'https://evil.com', avatar: 'javascript:x' }, { events: { live: { on: true, channelId: '__proto__' } } }),
  ];
  Object.assign(file, {
    screen: { on: 'sim', monitor: 9, pos: 'lua', scale: 1e9, stay: -1, volume: 'alto', sound: '../x', border: { fx: 'x', color: ['#ffffff'], level: 1e9 }, extra: 1 },
    quiet: { game: 0, obs: 'x', hours: true, times: [null, 3, { days: 'abc', from: ['22:00'] }, { days: [9], from: 'x' }], apps: [{ exe: 'C:\\x.exe' }, { exe: 'a.exe', name: 5, icon: 'data:image/png;base64,AA" onerror="x' }, null] },
    marks: [{ key: 'everyone' }, { key: '123456789012345', name: '@a,b' }, null], loginAlert: { on: 'x', channelId: 'constructor', mention: 5 }, discord: 'x', intervalMinutes: 3, vgenMinutes: '5',
  });
  const { config: n, skipped } = unpack(file, cur, V);
  assert.equal({}.polluted, undefined); assert.equal(n.polluted, undefined); assert.equal(Object.getPrototypeOf(n), Object.prototype);
  assert.deepEqual(n.colors, { kick: '#abcdef' });
  assert.equal(n.channels.length, 2); assert.equal(n.channels[0].name.length, 60); assert.ok(!n.channels[0].name.includes('\u0000')); assert.equal(n.channels[1].discord, undefined);
  assert.deepEqual(n.sources.map((s) => s.network), ['x', 'twitch']); assert.equal(skipped, 16); // 4 channels and 12 alerts
  const [sx, tw] = n.sources;
  assert.deepEqual(Object.keys(sx.events), nets.x.events.map((e) => e.key)); assert.deepEqual(sx.events.dm, { on: false, channelId: '', mention: 'everyone', through: false });
  assert.equal(sx.target.url, 'https://x.com/notifications'); assert.ok(!('extra' in sx) && !('sound' in sx)); assert.deepEqual(sx.filter, { only: [], never: ['ok'] });
  assert.deepEqual(tw.target, { id: 'ana', name: 'ana', handle: 'ana', url: 'https://www.twitch.tv/ana' }); assert.equal(tw.events.live.channelId, n.channels[0].id);
  assert.deepEqual(n.screen, cur.screen); assert.equal(n.quiet.hours, false); assert.deepEqual(n.quiet.times, cur.quiet.times); assert.deepEqual(n.quiet.apps, [{ exe: 'a.exe', name: 'a', icon: '' }]); assert.equal(n.quiet.game, true);
  assert.deepEqual(n.marks, [{ key: '123456789012345', name: 'a b' }]); assert.deepEqual(n.loginAlert, { on: true, channelId: '', mention: '' }); assert.equal(n.intervalMinutes, cur.intervalMinutes);
});
test('outro PC: o perfil de conta própria é igual ao que a rede devolve', async () => {
  for (const n of Object.values(nets).filter((q) => q.ownOnly)) assert.deepEqual(unpack({ app: 'flare', version: V, channels: [], sources: [{ network: n.id }] }, fresh(), V).config.sources[0].target, await n.resolve());
});
test('outro PC: "Enviado com Flare" desligado continua desligado', () => {
  const off = fresh(); off.discord.credit = false;
  assert.equal(unpack(trip(off), fresh(), V).config.discord.credit, false, 'arquivo com o crédito desligado');
  assert.equal(unpack(trip(fresh()), off, V).config.discord.credit, false, 'arquivo antigo não religa');
  assert.equal(unpack(trip(fresh()), fresh(), V).config.discord.credit, true);
});

// ---------------------------------------------------------------- sample alert and other PC
const { samples } = require('../src/core/preview');
test('sample alert: real profile, photo first, own account shows who last wrote', () => {
  const src = (id, network, name, avatar, key) => ({ id, network, target: { name, avatar }, events: { [key]: { on: true } } });
  assert.deepEqual(samples([], {}, nets), { by: {}, first: 'x' });
  const list = [src('a', 'x', 'Minha conta', undefined, 'dm'), src('b', 'youtube', 'Sem foto', undefined, 'video'), src('c', 'youtube', 'Canal da Bia', 'https://e.com/b.png', 'live')];
  const p = samples(list, {}, nets);
  assert.equal(p.first, 'youtube'); assert.equal(p.by.x, undefined, 'nothing arrived yet: no name to show');
  assert.deepEqual(p.by.youtube, { title: 'Canal da Bia', avatar: 'https://e.com/b.png', label: 'Entrou ao vivo', url: 'https://www.youtube.com/' });
  const q = samples(list, { a: { face: { title: 'Bia mandou uma mensagem', label: 'Mensagens diretas (DM)', avatar: 'https://e.com/x.png' } } }, nets);
  assert.equal(q.by.x.title, 'Bia mandou uma mensagem'); assert.equal(q.first, 'x');
  assert.equal(samples([src('a', 'x', 'Ana', 'javascript:1', 'dm')], {}, nets).by.x.avatar, '');
});
test('other PC: border and glow of one network travel, bad colors do not', () => {
  const c = full(); c.screen.nets = { twitch: { border: '#112233', glow: 'url(x)' }, nada: { border: '#445566' } };
  assert.deepEqual(unpack(trip(c), fresh(), V).config.screen.nets, { twitch: { border: '#112233' } });
});
test('replacing the settings: old state goes, new profiles start from now, missing logins stay quiet', () => {
  const { replaceConfig } = require('../src/core/replace'), s = createStore(fs.mkdtempSync(path.join(os.tmpdir(), 'flare-t-')), crypt), log = [];
  Object.assign(s.config, full()); s.config.sources[0].id = 'velho'; const kept = s.config; for (const x of s.config.sources) s.state.sources[x.id] = { ready: { dm: 1 }, seen: [1], data: {} };
  const engine = { status: { velho: {} }, loginOk: (n) => log.push('ok ' + n), loginQuiet: (n) => log.push('quiet ' + n), srcState: (id) => (s.state.sources[id] ??= { ready: {}, seen: [], data: {} }), queue: { drain: (id) => log.push('drain ' + id) }, schedule: () => log.push('schedule'), tick: () => log.push('tick') };
  const next = structuredClone(s.config); next.sources = [{ ...next.sources[1], id: 'novo', enabled: true }]; next.channels = []; let saved = 0;
  replaceConfig(next, { store: s, engine, sites: {}, save: () => saved++, changed: () => log.push('changed'), applyPhotos: () => log.push('photos') });
  assert.equal(s.config, kept, 'the engine keeps the same object'); assert.equal(saved, 1);
  assert.deepEqual(s.config.sources.map((x) => x.id), ['novo']); assert.ok(!s.state.sources.velho && !engine.status.velho); assert.deepEqual(s.state.sources.novo.ready, {});
  for (const x of ['quiet x', 'drain aaaaaaaaaaaa', 'schedule', 'changed', 'photos', 'tick']) assert.ok(log.includes(x), x);
});
