// Word filter and grouping inside the real engine: what reaches the screen, Discord and the history.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { createStore, writeJson } = require('../src/core/store');
const { createEngine } = require('../src/core/engine');
const nets = require('../src/sources');
const i18n = require('../src/ui/i18n');
const crypt = { encrypt: (s) => Buffer.from(s).toString('base64'), decrypt: (s) => Buffer.from(s, 'base64').toString() };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'flare-filtro-'));

// X read by a fake page: each test says what the "site" returns.
let list = [];
const realPoll = nets.x.poll;
test.before(() => { nets.x.poll = async () => list; });
test.after(() => { nets.x.poll = realPoll; i18n.set('pt'); });

const ev = (extra = {}) => ({ on: true, channelId: '', mention: '', ...extra });
function setup(source = {}, store = createStore(tmp(), crypt)) {
  const shown = [];
  store.config.screen.on = true;
  const src = store.config.sources.includes(source) ? source : { id: 's', network: 'x', enabled: true, pc: true, target: { id: 'me', name: 'Minha conta' }, events: { dm: ev(), mention: ev(), follow: ev(), like: ev(), other: ev() }, ...source };
  if (src !== source) store.config.sources.push(src);
  const engine = createEngine({ store, fetch: async () => { throw new TypeError('offline'); }, onShow: (x) => shown.push(x) });
  // First read only marks what already exists.
  const read = async (items) => { list = items; await engine.checkSource(src); };
  return { store, engine, src, shown, read, titles: () => shown.map((s) => s.title) };
}
let n = 0;
const mention = (who, text) => ({ event: 'mention', id: 'm' + ++n, key: 'x:m' + n, title: `${who} respondeu`, text, url: `https://x.com/${who}/status/${n}` });
const like = (who) => ({ event: 'like', id: 'l' + ++n, key: 'x:l' + n, title: `${who} curtiu seu post`, text: 'meu desenho', url: 'https://x.com/eu/status/1' });
const follow = (who) => ({ event: 'follow', id: 'f' + ++n, key: 'x:f' + n, title: `${who} seguiu você`, url: `https://x.com/${who}` });
const dm = (who, text) => ({ event: 'dm', id: 'd' + ++n, key: 'x:d' + n, title: `${who} mandou uma mensagem`, text });

test('filtro: passa, não passa, e o que foi barrado não volta', async () => {
  const t = setup({ filter: { only: ['arte'], never: [] }, group: false });
  await t.read([]);
  const ok = mention('bia', 'Que arte linda!'), no = mention('caio', 'bom dia');
  await t.read([ok, no]);
  assert.deepEqual(t.titles(), ['bia respondeu']);
  assert.equal(t.store.state.activity.length, 1, 'o barrado não vai para o histórico');
  assert.ok(t.store.state.sources.s.seen.includes(no.key), 'o barrado conta como visto');
  await t.read([ok, no]); await t.read([no]);
  assert.equal(t.shown.length, 1, 'na leitura seguinte o barrado não volta');
});

test('filtro: "nunca" ganha do "só"; acento e maiúscula não importam', async () => {
  const t = setup({ filter: { only: ['ARTE'], never: ['Spoiler'] }, group: false });
  await t.read([]);
  await t.read([mention('ana', 'arte com spoiler'), mention('bia', 'Árte nova'), mention('caio', 'ÁRTE!'), mention('davi', 'SPÓILER da arte')]);
  assert.deepEqual(t.titles(), ['bia respondeu', 'caio respondeu']);
});

test('filtro: @pessoa no "só" e no "nunca"', async () => {
  const a = setup({ filter: { only: ['@Bia'], never: [] }, group: false });
  await a.read([]); await a.read([mention('bia', 'oi'), mention('caio', 'oi'), follow('bia'), follow('zeca')]);
  assert.deepEqual(a.titles(), ['bia respondeu', 'bia seguiu você']);
  const b = setup({ filter: { only: [], never: ['@robo'] }, group: false });
  await b.read([]); await b.read([mention('robo', 'arte'), mention('ana', 'arte'), dm('Robo', 'oi')]);
  assert.deepEqual(b.titles(), ['ana respondeu'], 'o nome no título também conta como a pessoa');
});

test('filtro: aviso sem texto não é barrado por palavra, só por pessoa', async () => {
  const t = setup({ filter: { only: ['arte'], never: [] }, group: false });
  await t.read([]); await t.read([follow('ana'), mention('bia', 'bom dia')]);
  assert.deepEqual(t.titles(), ['ana seguiu você']);
});

test('filtro: o botão Testar nunca é barrado', async () => {
  const t = setup({ filter: { only: ['nada-a-ver'], never: ['exemplo'] } });
  await t.engine.sendTest(t.src, 'mention');
  assert.equal(t.shown.length, 1);
});

test('filtro: vale também para o que chega por fora da leitura (chat do VGen, por exemplo)', () => {
  const t = setup({ filter: { only: [], never: ['promo'] } });
  t.engine.emit(t.src, { event: 'dm', id: 'v1', title: 'Ana mandou uma mensagem', text: 'promo imperdível' });
  t.engine.emit(t.src, { event: 'dm', id: 'v2', title: 'Bia mandou uma mensagem', text: 'oi' });
  assert.deepEqual(t.titles(), ['Bia mandou uma mensagem']);
});

test('juntar: 2 não juntam, 3 juntam, e o histórico guarda cada um', async () => {
  const t = setup({ group: true });
  await t.read([]);
  await t.read([like('Ana'), like('Bia')]);
  assert.equal(t.shown.length, 2);
  await t.read([like('Caio'), like('Davi'), like('Edu')]);
  assert.equal(t.shown.length, 3);
  assert.equal(t.shown[2].title, '3 curtidas novas'); assert.equal(t.shown[2].text, 'Caio, Davi e Edu');
  assert.equal(t.store.state.activity[0].title, '3 curtidas novas'); assert.equal(t.store.state.activity[0].items.length, 3);
});

test('juntar: sem "group" na fonte de um aviso novo, junta (ligado de fábrica)', async () => {
  const t = setup({});
  assert.equal(t.src.group, undefined);
  await t.read([]); await t.read([like('A'), like('B'), like('C'), like('D')]);
  assert.deepEqual(t.titles(), ['4 curtidas novas']);
});

test('juntar: filtra antes de juntar', async () => {
  const t = setup({ filter: { only: [], never: ['@spam'] }, group: true });
  await t.read([]); await t.read([follow('ana'), follow('spam'), follow('bia')]);
  assert.deepEqual(t.titles(), ['ana seguiu você', 'bia seguiu você'], 'sobram 2: não junta');
  await t.read([follow('caio'), follow('davi'), follow('spam'), follow('edu')]);
  assert.equal(t.shown.at(-1).title, '3 seguidores novos'); assert.ok(!t.shown.at(-1).text.includes('spam'));
});

test('juntar: DM nunca junta; desligado, chega um por um', async () => {
  const t = setup({ group: true });
  await t.read([]); await t.read([dm('Ana', 'a'), dm('Bia', 'b'), dm('Caio', 'c'), dm('Davi', 'd')]);
  assert.equal(t.shown.length, 4);
  const off = setup({ group: false });
  await off.read([]); await off.read([like('A'), like('B'), like('C')]);
  assert.equal(off.shown.length, 3);
});

test('juntar: comissão, mensagem e live também nunca juntam (VGen e Twitch)', async () => {
  const { NEVER } = require('../src/core/group');
  for (const k of ['commission', 'message', 'dm', 'live']) assert.ok(NEVER.has(k), k);
});

test('juntar: quem já usa continua um por um até ligar', async () => {
  const dir = tmp();
  writeJson(path.join(dir, 'avisante.json'), { screen: { on: true }, channels: [], sources: [{ id: 's', network: 'x', enabled: true, pc: true, target: { id: 'me', name: 'eu' }, events: { like: ev() } }] });
  const store = createStore(dir, crypt), src = store.config.sources[0];
  assert.equal(src.group, false);
  assert.equal(createStore(dir, crypt).config.sources[0].group, false, 'reabrir não muda');
  const t = setup(src, store);
  await t.read([]); await t.read([like('A'), like('B'), like('C')]);
  assert.equal(t.shown.length, 3);
  src.group = true; await t.read([like('D'), like('E'), like('F')]);
  assert.equal(t.shown.length, 4);
  // Turned on later and reopened: stays on.
  store.saveConfig(); assert.equal(createStore(dir, crypt).config.sources[0].group, true);
});

test('prioridade continua valendo: "Só no histórico" e "Urgente" depois de filtrar e juntar', async () => {
  const t = setup({ group: true, filter: { only: [], never: ['@zeca'] }, events: { like: ev({ calm: true }), follow: ev({ through: true }) } });
  await t.read([]);
  await t.read([like('A'), like('B'), like('C'), like('zeca'), follow('ana'), follow('bia'), follow('caio')]);
  assert.equal(t.shown.length, 1);
  assert.equal(t.shown[0].title, '3 seguidores novos'); assert.equal(t.shown[0].through, true);
  const calm = t.store.state.activity.find((a) => a.calm);
  assert.equal(calm.title, '3 curtidas novas'); assert.equal(calm.items.length, 3);
});

test('juntar em inglês: número fica, o resto traduz, nomes não', async () => {
  i18n.set('en');
  try {
    const t = setup({ group: true });
    await t.read([]); await t.read([like('Ana'), like('Bia'), ...Array.from({ length: 3 }, (_, i) => like('P' + i))]);
    assert.equal(t.shown[0].title, '5 new likes'); assert.equal(t.shown[0].text, 'Ana, Bia and 3 more');
    assert.equal(t.store.state.activity[0].title, '5 curtidas novas', 'o histórico guarda o original');
    await t.read([like('Ana e Bia'), like('Zé'), like('Lu')]);
    assert.equal(t.shown[1].text, 'Ana e Bia, Zé and Lu');
  } finally { i18n.set('pt'); }
});
