const test = require('node:test');
const assert = require('node:assert');
const { readWork, stageOf, dayOf, daysLeft, dueNow, markDue, dueAlert, shapeOf } = require('../src/core/vgen-work');
const { readWaits, clearWaits, waitingNow, unanswered, waitAlert } = require('../src/core/vgen-waits');
const { handleOf, readProfile, step } = require('../src/core/vgen-open');
const { createDesk } = require('../src/vgen-desk');
const i18n = require('../src/ui/i18n');

const H = 3600000, NOW = +new Date(2026, 11, 22, 14); // 22/12/2026, 14:00 local
const com = (id, status, x = {}) => ({ commissionID: id, status, client: { userID: 'c' + id, displayName: 'Cliente ' + id }, service: { serviceName: 'Retrato' }, ...x });
const list = (...c) => [{ path: '/creator/commissions?limit=20', body: { commissions: c } }];

// ---------------------------------------------------------------- commission list
test('lista: separa novas, em andamento e entregues; canceladas saem', () => {
  const r = readWork(list(com('1', 'NEW'), com('2', 'IN_PROGRESS'), com('3', 'Work in progress'), com('4', 'COMPLETED'), com('5', 'CANCELLED')), '', NOW);
  assert.deepEqual(r.items.map((x) => [x.id, x.stage]), [['1', 'new'], ['2', 'doing'], ['3', 'doing'], ['4', 'done']]);
  assert.equal(r.unknown, 0); assert.equal(r.items[0].who, 'Cliente 1'); assert.equal(r.items[0].what, 'Retrato');
});
test('lista: estado desconhecido é contado, nunca adivinhado', () => {
  const r = readWork(list(com('1', 'QUASE_PRONTO'), com('2', 7), com('3', 'NOT_COMPLETED'), com('4', 'WIP')), '', NOW);
  assert.equal(r.unknown, 3); assert.deepEqual(r.items.map((x) => x.id), ['4']);
  assert.equal(stageOf('constructor'), null); assert.equal(stageOf(null), null);
});
test('lista: formato estranho devolve null; vazia de verdade devolve vazia', () => {
  assert.equal(readWork([], '', NOW), null);
  assert.equal(readWork([{ path: '/user/me', body: { a: 1 } }, { path: '/x', body: null }, { path: '/services', body: [] }], '', NOW), null);
  assert.equal(readWork([{ path: '/commissions', body: { error: 'x' } }], '', NOW), null);
  assert.deepEqual(readWork(list(), '', NOW), { items: [], unknown: 0 });
});
test('lista: cópias dentro de notificações e compras do próprio usuário não entram', () => {
  assert.equal(readWork([{ path: '/user/notifications/latest', body: [{ commissions: [com('1', 'NEW')] }] }], '', NOW), null);
  assert.deepEqual(readWork(list(com('1', 'NEW', { client: { userID: 'eu' } })), 'eu', NOW), { items: [], unknown: 0 });
});
test('lista: a mesma comissão em duas respostas entra uma vez; o log leva só nomes de campos', () => {
  assert.equal(readWork([...list(com('1', 'NEW')), ...list(com('1', 'IN_PROGRESS'))], '', NOW).items.length, 1);
  const s = JSON.stringify(shapeOf({ nome: 'Segredo', itens: [{ valor: 5 }], 'id-do-cliente-123': 'x' }));
  assert.ok(!/Segredo|cliente|5/.test(s) && /nome/.test(s));
});
// ---------------------------------------------------------------- deadlines
test('datas: só aceita data de verdade, no calendário do usuário', () => {
  assert.equal(dayOf('2026-12-24', NOW), '2026-12-24');
  for (const v of ['', null, 5, '2026-02-31', '24/12/2026', 'amanhã', '1970-01-01', '9999-12-31', { days: 14 }]) assert.equal(dayOf(v, NOW), '');
  assert.equal(dayOf(new Date(2026, 11, 24, 23, 30).toISOString(), NOW), '2026-12-24');
  assert.equal(daysLeft('2026-12-24', +new Date(2026, 11, 22, 23, 59)), 2); assert.equal(daysLeft('2026-12-24', +new Date(2026, 11, 23, 0, 1)), 1);
});
test('prazo: avisa uma vez a 2 dias e uma no dia, nunca repete', () => {
  const items = readWork(list(com('1', 'IN_PROGRESS')), '', NOW).items, told = {}, dates = { 1: '2026-12-24' }, log = [];
  for (let h = 0; h < 24 * 6; h++) { const now = +new Date(2026, 11, 20, h); for (const d of dueNow(items, { dates, told, lead: 2, now })) { markDue(told, d); log.push([new Date(now).getDate(), new Date(now).getHours(), dueAlert(d).title]); } }
  assert.deepEqual(log, [[22, 9, 'A comissão de Cliente 1 vence em 2 dias'], [24, 9, 'A comissão de Cliente 1 vence hoje']]);
});
test('prazo: sem data, entregue, atrasada, longe ou só pedido novo não avisa', () => {
  const go = (c, dates = {}) => dueNow(readWork(list(c), '', NOW).items, { dates, now: NOW }).length;
  assert.equal(go(com('1', 'IN_PROGRESS')), 0);
  assert.equal(go(com('1', 'COMPLETED'), { 1: '2026-12-23' }), 0);
  assert.equal(go(com('1', 'IN_PROGRESS'), { 1: '2026-12-21' }), 0);
  assert.equal(go(com('1', 'IN_PROGRESS'), { 1: '2026-12-25' }), 0);
  assert.equal(go(com('1', 'NEW', { guaranteedDeliveryDate: '2026-12-23' })), 0);
  assert.equal(go(com('1', 'NEW'), { 1: '2026-12-23' }), 1);
  assert.equal(go(com('1', 'IN_PROGRESS', { guaranteedDeliveryDate: '2026-12-23' })), 1);
  assert.equal(go(com('1', 'IN_PROGRESS', { guaranteedDeliveryDate: '2026-12-23' }), { 1: '-' }), 0);
  assert.equal(go(com('1', 'IN_PROGRESS', { service: { serviceName: 'x', guaranteedDeliveryDateOffset: { days: 1 } } })), 0);
});
// ---------------------------------------------------------------- client without an answer
const msg = (id, user, at, x = {}) => ({ id, user: { id: user, name: user === 'eu' ? 'Eu' : 'João' }, created_at: new Date(at).toISOString(), text: 'oi', ...x });
const chat = (messages, read = NOW - 99 * H, x = {}) => ({ channels: [{ channel: { cid: 'messaging:1', member_count: 2 }, messages, read: read === null ? [] : [{ user: { id: 'eu' }, last_read: new Date(read).toISOString() }], ...x }] });
const waiting = (body, now = NOW, st = { myId: 'eu' }) => { readWaits(body, st, now); return waitingNow(st.waits, { now }); };
test('cliente sem resposta: avisa depois do tempo, uma vez por mensagem', () => {
  const st = { myId: 'eu' }, told = {};
  readWaits(chat([msg('a', 'joao', NOW - 5 * H)]), st, NOW);
  const [w] = unanswered(st.waits, told, { now: NOW });
  assert.equal(waitAlert(w, NOW).title, 'João mandou mensagem há 5 h e você não abriu');
  told[w.cid] = w.id;
  assert.equal(unanswered(st.waits, told, { now: NOW }).length, 0);
  readWaits(chat([msg('a', 'joao', NOW - 5 * H), msg('b', 'joao', NOW)]), st, NOW + 6 * H);
  assert.equal(unanswered(st.waits, told, { now: NOW + 6 * H })[0].id, 'b');
});
test('cliente sem resposta: conta da última mensagem dele', () => assert.equal(waiting(chat([msg('a', 'joao', NOW - 9 * H), msg('b', 'joao', NOW - 1 * H)])).length, 0));
test('cliente sem resposta: respondida, lida ou incerta nunca avisa', () => {
  const old = msg('a', 'joao', NOW - 6 * H);
  assert.equal(waiting(chat([old])).length, 1);
  assert.equal(waiting(chat([old, msg('b', 'eu', NOW - 5.5 * H)])).length, 0, 'respondida');
  assert.equal(waiting(chat([msg('b', 'eu', NOW - 5.5 * H), old])).length, 0, 'respondida, fora de ordem');
  assert.equal(waiting(chat([old], NOW - 5.9 * H)).length, 0, 'aberta em outro lugar');
  assert.equal(waiting(chat([old], null)).length, 0, 'sem marca de leitura');
  assert.equal(waiting(chat([{ ...old, type: 'system' }])).length, 0, 'mensagem do sistema');
  assert.equal(waiting(chat([{ ...old, type: 'deleted' }])).length, 0, 'apagada');
  assert.equal(waiting(chat([old], undefined, { hidden: true })).length, 0, 'escondida');
  assert.equal(waiting(chat([old], undefined, { channel: { cid: 'g', member_count: 5 } })).length, 0, 'grupo');
  assert.equal(waiting(chat([old]), NOW, {}).length, 0, 'não sei quem é o usuário');
  assert.equal(waiting(chat([msg('a', 'joao', NOW + 3 * H)])).length, 0, 'relógio errado');
  assert.equal(waiting({ erro: 1 }).length, 0);
});
test('cliente sem resposta: leitura velha não vale e mensagem de antes da função não avisa', () => {
  const st = { myId: 'eu' }; readWaits(chat([msg('a', 'joao', NOW - 4 * H)]), st, NOW);
  assert.equal(waitingNow(st.waits, { now: NOW + 2 * H }).length, 0);
  assert.equal(waitingNow(st.waits, { now: NOW + H, fresh: 2 * H }).length, 1);
  assert.equal(waitingNow(st.waits, { now: NOW + H, fresh: 2 * H, since: NOW }).length, 0);
});
test('cliente sem resposta: responder ou abrir em qualquer lugar tira na hora; o cliente ler não tira', () => {
  const fresh = () => { const st = { myId: 'eu' }; readWaits(chat([msg('a', 'joao', NOW - 6 * H)]), st, NOW); return st; }, left = (ev) => { const st = fresh(); clearWaits(ev, st); return Object.keys(st.waits).length; };
  assert.equal(left({ type: 'message.new', cid: 'messaging:1', message: { user: { id: 'eu' } } }), 0);
  assert.equal(left({ type: 'message.read', cid: 'messaging:1', user: { id: 'eu' } }), 0);
  assert.equal(left({ type: 'notification.mark_read', channel_type: 'messaging', channel_id: '1' }), 0);
  assert.equal(left({ type: 'notification.mark_read' }), 0);
  assert.equal(left({ type: 'message.read', cid: 'messaging:1', user: { id: 'joao' } }), 1);
  assert.equal(left({ type: 'message.new', cid: 'messaging:2', message: { user: { id: 'eu' } } }), 1);
  assert.equal(left({ type: 'typing.start', cid: 'messaging:1', user: { id: 'eu' } }), 1);
});
// ---------------------------------------------------------------- artists opening
const profile = (said, services, x = {}) => `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { user: { userID: 'u1', username: 'ana', displayName: 'Ana', servicesStatus: said, ...x }, services: services && services.map((status) => ({ status, marketplaceVisibility: 'VISIBLE' })) } } })}</script></html>`;
test('vagas: só vale quando o perfil e os serviços concordam', () => {
  const s = (...a) => readProfile(profile(...a))?.state;
  assert.equal(s('OPEN', ['CLOSED', 'OPEN']), 'open'); assert.equal(s('CLOSED', ['CLOSED']), 'closed'); assert.equal(s('WAITLIST', ['WAITLIST', 'CLOSED']), 'waitlist'); assert.equal(s('HIDDEN', []), 'closed');
  assert.equal(s('OPEN', []), null); assert.equal(s('OPEN', ['CLOSED']), null); assert.equal(s('CLOSED', ['OPEN']), null); assert.equal(s('NOVO', ['OPEN']), null); assert.equal(s('OPEN', null), null);
  assert.equal(readProfile('<html>Just a moment...</html>'), null); assert.equal(readProfile(''), null);
});
const run = (...states) => { const st = {}; return states.map((s) => step(st, s)); };
test('vagas: avisa só de fechado para aberto, com duas leituras seguidas', () => {
  assert.deepEqual(run('closed', 'open', 'open', 'open'), ['', 'confirm', 'opened', '']);
  assert.deepEqual(run('waitlist', 'open', 'open'), ['', 'confirm', 'opened']);
  assert.deepEqual(run('open', 'open'), ['', ''], 'já estava aberto');
  assert.ok(!run('closed', 'open', 'closed', 'open', 'closed').includes('opened'), 'piscou');
  assert.ok(!run('open', 'closed', 'open', 'open').includes('opened'), 'fechou só numa leitura');
  assert.ok(!run('open', null, 'open', null, null, 'open').includes('opened'), 'falhas');
  assert.ok(!run('closed', 'open', null, 'open').includes('opened'), 'falha no meio recomeça a conta');
  assert.ok(!run('closed', 'waitlist', 'waitlist').includes('opened'));
});
test('vagas: link ou @ do artista', () => {
  for (const q of ['https://vgen.co/Ana_1', 'vgen.co/Ana_1/portfolio', '@Ana_1', 'Ana_1', 'https://www.vgen.co/Ana_1?x=1']) assert.equal(handleOf(q), 'Ana_1');
  for (const q of ['', 'https://vgen.co/', 'vgen.co', 'https://vgen.co/creator/commissions', 'https://evil.com/ana', 'https://vgen.co.evil.com/ana', 'a b', '../x']) assert.throws(() => handleOf(q), /link do artista/);
});
// ---------------------------------------------------------------- timing
function desk({ web = () => profile('CLOSED', ['CLOSED']), bodies = () => list(), paused = false } = {}) {
  const sent = [], logs = [], t = { now: NOW };
  const store = { config: { paused, sources: [{ network: 'vgen' }], desk: { on: true, hours: 5, lead: 2, artists: [] } }, state: { vgen: { myId: 'eu' } }, saveConfig() {}, saveState() {} };
  const engine = { emit: (_s, i) => { if (store.config.paused) return null; sent.push(i.title); return Promise.resolve(); }, onePage: async (_n, job) => job() };
  const d = createDesk({ store, engine, vgen: { loggedIn: true, commissions: async () => bodies() }, fetch: async () => new Response(web(), { status: 200 }), changed() {}, log: (...a) => logs.push(a), now: () => t.now, gap: 0 });
  return { d, store, sent, logs, t };
}
test('painel: abriu vaga avisa uma vez; depois de pausar, começa do agora', async () => {
  let page = profile('CLOSED', ['CLOSED']);
  const { d, store, sent, t } = desk({ web: () => page });
  await d.actions.artistAdd({ q: '@ana' });
  await assert.rejects(async () => d.actions.artistAdd({ q: '@ana' }), /já está na lista/);
  const go = async (min) => { t.now += min * 60000; await d.readOpen(); };
  page = profile('OPEN', ['OPEN']); await go(15); assert.deepEqual(sent, []); await go(1); await go(15);
  assert.deepEqual(sent, ['Ana abriu vagas para comissão']);
  page = profile('CLOSED', ['CLOSED']); await go(15); await go(1); store.config.paused = true; page = profile('OPEN', ['OPEN']); await go(15); store.config.paused = false; await go(15); await go(15);
  assert.equal(sent.length, 1);
  page = 'erro'; for (let i = 0; i < 3; i++) await go(15);
  assert.equal(d.view().artists[0].bad, true); assert.equal(sent.length, 1);
});
test('painel: a data posta agora não vira aviso na hora; no dia, sim', async () => {
  const { d, sent, t } = desk({ bodies: () => list(com('1', 'IN_PROGRESS')) });
  await d.readList();
  d.actions.deskDate({ id: '1', date: '2026-12-23' }); await d.readList(); assert.deepEqual(sent, []);
  t.now += 24 * H; await d.readList(); await d.readList(); assert.deepEqual(sent, ['A comissão de Cliente 1 vence hoje']);
  assert.throws(() => d.actions.deskDate({ id: '9', date: '2026-12-23' }), /não está mais/); assert.throws(() => d.actions.deskDate({ id: '1', date: 'x' }), /não vale/);
});
test('painel: não entendeu a lista: diz no painel, guarda a anterior e não avisa', async () => {
  let b = list(com('1', 'IN_PROGRESS', { guaranteedDeliveryDate: '2026-12-26' }));
  const { d, sent, logs, t } = desk({ bodies: () => b });
  await d.readList(); b = [{ path: '/novo', body: { x: 'Segredo' } }]; t.now += 48 * H; await d.readList();
  assert.equal(d.view().problem, 'shape'); assert.equal(d.view().items.length, 1); assert.deepEqual(sent, []); assert.ok(!JSON.stringify(logs).includes('Segredo'));
});
test('painel: pausado nada sai e nada se perde; cliente esperando avisa uma vez', async () => {
  const { d, store, sent, t } = desk({ bodies: () => list(com('1', 'IN_PROGRESS', { guaranteedDeliveryDate: '2026-12-24' })), paused: true });
  await d.readList(); assert.deepEqual(sent, []); store.config.paused = false; await d.readList(); assert.equal(sent.length, 1);
  store.state.desk.since = 0; readWaits(chat([msg('a', 'joao', NOW - 6 * H)]), store.state.vgen, t.now); d.checkWaits(); d.checkWaits(); assert.equal(sent.length, 2);
});
test('avisos em inglês', () => {
  i18n.set('en');
  try {
    assert.equal(i18n.TR('A comissão de Ana vence em 2 dias'), "Ana's commission is due in 2 days"); assert.equal(i18n.TR('João mandou mensagem há 5 h e você não abriu'), "João messaged you 5 h ago and you haven't opened it");
    assert.equal(i18n.TR('João mandou mensagem há 3 dias e você não abriu'), "João messaged you 3 days ago and you haven't opened it"); assert.equal(i18n.TR('Ana abriu vagas para comissão'), 'Ana opened commissions');
  } finally { i18n.set('pt'); }
});

// ---------------------------------------------------------------- never a false alert
test('lista: resposta de comissões que não entendi não vira "nenhuma comissão"', () => {
  const odd = { path: '/creator/commissions?tab=active', body: { data: [{ orderRef: 'x1', state: 'ACTIVE' }] } };
  assert.equal(readWork([...list(), odd], '', NOW), null);
  assert.deepEqual(readWork([...list(), { path: '/creator/commissions/count', body: { count: 0 } }], '', NOW), { items: [], unknown: 0 });
  const r = readWork([...list(com('1', 'IN_PROGRESS')), odd], '', NOW);
  assert.equal(r.items.length, 1); assert.equal(r.partial, true);
  assert.equal(readWork(list(com('1', 'IN_PROGRESS')), '', NOW).partial, undefined);
});
test('lista: "user" sozinho pode ser o próprio artista; "deadline" solto não é prazo de entrega', () => {
  const mine = (x) => readWork(list({ commissionID: '1', status: 'IN_PROGRESS', user: { userID: 'eu', displayName: 'Eu mesma' }, ...x }), 'eu', NOW);
  assert.equal(mine().items.length, 1); assert.equal(mine().items[0].who, '');
  assert.equal(readWork(list({ commissionID: '1', status: 'NEW', user: { userID: 'c9', displayName: 'Bia' } }), 'eu', NOW).items[0].who, 'Bia');
  assert.equal(readWork(list({ commissionID: '1', status: 'NEW', user: { userID: 'c9', displayName: 'Bia' } }), '', NOW).items[0].who, '');
  assert.equal(mine({ deadline: '2026-12-23' }).items[0].due, '');
  assert.equal(mine({ deliveryDate: '2026-12-23' }).items[0].due, '2026-12-23');
});
test('painel: outra conta entra, as datas da anterior somem; pausado ainda lê ao abrir a página', async () => {
  const { d, store, sent } = desk({ bodies: () => list(com('1', 'IN_PROGRESS')), paused: true });
  d.actions.deskOpen(); await new Promise((r) => setTimeout(r, 10));
  assert.equal(d.view().items.length, 1); assert.deepEqual(sent, []);
  d.actions.deskDate({ id: '1', date: '2026-12-30' }); assert.equal(d.view().items[0].due, '2026-12-30');
  d.forget(); assert.equal(d.view().items.length, 0);
  await d.readList(); assert.equal(d.view().items[0].due, '2026-12-30', 'a mesma conta de volta mantém as datas');
  store.state.vgen.myId = 'outra'; await d.readList();
  assert.equal(d.view().items[0].due, ''); assert.deepEqual(store.state.desk.dates, {});
});
test('painel: sem conta do VGen não há página', () => {
  const { d } = desk(); d.forget();
  const off = createDesk({ store: { config: { sources: [], desk: { hours: 5, lead: 2, artists: [] } }, state: { vgen: {} }, saveConfig() {}, saveState() {} }, engine: {}, vgen: { loggedIn: false }, fetch, changed() {}, log() {} });
  assert.equal(off.view(), null); assert.notEqual(d.view(), null);
});
test('todo texto da página Comissões tem inglês', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../src/ui/comissoes.js'), 'utf8');
  const keys = [...src.matchAll(/T\(\s*(?:[^'()]*\?\s*)?'((?:[^'\\]|\\.)+)'(?:\s*:\s*'((?:[^'\\]|\\.)+)')?/g)].flatMap((m) => [m[1], m[2]]).filter(Boolean);
  assert.ok(keys.length > 30, String(keys.length));
  for (const k of keys) assert.ok(i18n.EN[k], k);
  i18n.set('en');
  try {
    for (const t of ['Uma comissão vence amanhã', 'A comissão de Ana vence hoje', 'Alguém mandou mensagem há 2 dias e você não abriu', 'Cole o link do artista no VGen ou o @ dele.', 'Não achei esse artista no VGen.', 'Este artista já está na lista.', 'A lista de artistas está cheia.', 'Esta comissão não está mais na lista.', 'Essa data não vale. Escolha outra.', 'Não entendi a página do artista. O VGen pode ter mudado.']) assert.notEqual(i18n.TR(t), t, t);
  } finally { i18n.set('pt'); }
});
// ---------------------------------------------------------------- another PC
test('outro PC: tempos e artistas do VGen vão junto, conferidos', () => {
  const { pack, unpack } = require('../src/core/transfer');
  const cur = { channels: [], sources: [], colors: {}, screen: { border: {}, glow: {} }, quiet: { times: [], apps: [] }, marks: [], loginAlert: {}, discord: {}, desk: { hours: 5, lead: 2, artists: [] } };
  const mine = { ...structuredClone(cur), desk: { on: true, hours: 12, lead: 7, artists: [{ id: 'u1', name: 'Ana', handle: 'ana', avatar: 'https://cdn.vgen.co/a.png' }] } };
  const file = JSON.parse(JSON.stringify(pack(mine, '2.19.0')));
  assert.deepEqual(unpack(file, cur, '2.19.0').config.desk, mine.desk);
  file.desk = { hours: 4, lead: '7', artists: [{ id: 'u1', handle: 'creator' }, { id: '../x', handle: 'bia' }, { id: 'u2', handle: 'bia', avatar: 'javascript:x', name: { a: 1 } }, { id: 'u2', handle: 'bia2' }, null] };
  assert.deepEqual(unpack(file, cur, '2.19.0').config.desk, { on: false, hours: 5, lead: 2, artists: [{ id: 'u2', name: 'bia', handle: 'bia', avatar: '' }] });
  delete file.desk; assert.deepEqual(unpack(file, mine, '2.19.0').config.desk, mine.desk, 'arquivo antigo mantém o que já havia');
});
test('página desligada: não lê, não avisa e não aparece; ligar começa do agora', async () => {
  const { DEFAULT_CONFIG } = require('../src/core/store'); if (DEFAULT_CONFIG) assert.equal(DEFAULT_CONFIG.desk.on, false);
  let reads = 0; const { d, store, sent, t } = desk({ bodies: () => { reads++; return list(com('1', 'IN_PROGRESS')); } });
  store.config.desk.on = false; t.now += 60 * 60000; d.tick(); await d.readList(); assert.equal(reads, 0); assert.equal(d.view(), null);
  readWaits(chat([msg('a', 'joao', NOW - 6 * H)]), store.state.vgen, t.now); d.checkWaits(); assert.deepEqual(sent, []);
  d.actions.deskOn({ on: true }); await d.readList(); assert.equal(reads, 1); assert.equal(d.view().items.length, 1);
  d.checkWaits(); assert.deepEqual(sent, [], 'a espera de antes de ligar não vira aviso');
  d.actions.deskOn({ on: false }); assert.equal(d.view(), null); assert.equal(store.state.desk.list, null);
});
test('parte não entendida: o registro leva só nomes de campos', async () => {
  const { d, store, logs } = desk({ bodies: () => [...list(com('1', 'IN_PROGRESS')), { path: '/commissions/resumo?x=1', body: { colunas: [{ nome: 'Segredo' }] } }] });
  await d.readList(); await d.readList(); assert.equal(d.view().partial, true); assert.equal(logs.length, 1);
  assert.ok(JSON.stringify(logs).includes('colunas') && !JSON.stringify(logs).includes('Segredo')); assert.ok(!('unread' in store.state.desk.list));
});
test('serviços, etapas e políticas do artista não contam como comissão não entendida', () => {
  const { readWork } = require('../src/core/vgen-work');
  const setup = [{ path: '/commission/workflows', body: { workflows: [{ workflowID: 'w1', phases: [{ name: 'Sketch' }] }] } }, { path: '/commission/services/u1', body: [{ serviceID: 's1', status: 'OPEN' }] },
    { path: '/commission/service/categories/u1', body: { categories: [{ categoryID: 'c1' }] } }, { path: '/commission/service/policies', body: [{ policyID: 'p1' }] }];
  const r = readWork([...list(com('1', 'IN_PROGRESS')), ...setup], 'eu', NOW); assert.equal(r.items.length, 1); assert.ok(!r.partial);
  assert.deepEqual(readWork([...list(), ...setup], 'eu', NOW), { items: [], unknown: 0 });
  assert.equal(readWork(setup, 'eu', NOW), null, 'só isso não prova que não há comissão');
  assert.equal(readWork([...list(com('1', 'IN_PROGRESS')), { path: '/commissions/outra', body: { x: [{ y: 1 }] } }], 'eu', NOW).partial, true);
});
