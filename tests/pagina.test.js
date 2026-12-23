// Watched page: a local fake site, the real engine. Never a false alert.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto');
const { createStore } = require('../src/core/store');
const { createEngine } = require('../src/core/engine');
const { group, NEVER } = require('../src/core/group');
const { passes } = require('../src/core/filter');
const { pack, unpack } = require('../src/core/transfer');
const gone = require('../src/core/away');
const nets = require('../src/sources');
const i18n = require('../src/ui/i18n');
const page = nets.page;
const crypt = { encrypt: (s) => Buffer.from(s).toString('base64'), decrypt: (s) => Buffer.from(s, 'base64').toString() };
const dirs = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'flare-pagina-')); dirs.push(d); return d; };

// The fake site: each request calls `answer`, which returns [status, html].
let answer = () => [200, ''], hits = 0, base = '', srv;
test.before(async () => {
  page.again = 0;
  srv = http.createServer((q, s) => { hits++; const [st, body, type] = answer(q.url, hits); s.writeHead(st, { 'content-type': type || 'text/html; charset=utf-8' }); s.end(body); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${srv.address().port}`;
});
test.after(() => { srv.close(); i18n.set('pt'); for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

const shop = ({ price = 'R$ 199', clock = '10:00:01', ad = 'Compre já!', extra = '', views = '1.234', meta = '' } = {}) => `<!doctype html><html><head><title>Caneca do dragão</title>${meta}<script>var t=Date.now()</script><style>p{}</style></head><body>
<nav>Menu Carrinho (2)</nav><div class="ad-slot">${ad}</div><div id="cookie-bar">Aceite os cookies</div>
<main><h1>Caneca do dragão</h1><p>Agora: <time>${clock}</time> · Atualizado às ${clock}</p><p class="preco">De R$ 299 por ${price}</p><p>ou 12x de R$ 16,58</p>
<p>${views} visualizações · ${views} pessoas vendo</p><p>Caneca de cerâmica, 350 ml, pintada à mão. Cada peça é única, feita no ateliê com esmalte atóxico, pode ir ao micro-ondas e à lava-louças com cuidado. Acompanha caixa de presente.</p><p>Entrega para todo o Brasil.</p><p>Lavar à mão.</p>
<p>Cor: azul</p><p>Peso: 400 g</p><p>Feita no Brasil</p>${extra}</main><footer>© 2026</footer></body></html>`;

function setup(events = { price: true, change: true }, more = {}) {
  const store = createStore(tmp(), crypt);
  store.config.screen.on = true;
  const shown = [];
  const src = { id: 'p', network: 'page', enabled: true, pc: true, target: { id: base + '/caneca', name: 'Caneca do dragão', url: base + '/caneca' }, group: true,
    events: Object.fromEntries(Object.entries(events).map(([k, v]) => [k, { on: !!v, channelId: '', mention: '', ...(typeof v === 'object' ? v : {}) }])), ...more };
  store.config.sources.push(src);
  const engine = createEngine({ store, fetch, onShow: (x) => { shown.push(x); } });
  return { store, engine, src, shown, read: () => engine.checkSource(src), titles: () => shown.map((s) => { assert.equal(s.title, 'Caneca do dragão', 'o título é o nome da página'); return /^[+−]/.test(s.text) ? 'O texto da página mudou' : s.text; }) };
}

test('página: lê só o conteúdo, sem script, anúncio, cookies, menu e relógio', () => {
  const p = page.read(shop());
  const all = p.lines.join('\n');
  assert.equal(p.title, 'Caneca do dragão');
  for (const no of ['Date.now', 'Compre já', 'cookies', 'Carrinho', '© 2026']) assert.ok(!all.includes(no), no);
  assert.ok(all.includes('Caneca de cerâmica'));
  assert.equal(page.steady('Atualizado às 10:00:01 · há 5 minutos · 1.234 visualizações · 23/12/2026'), 'Atualizado às · · ·');
});

test('preço: dados da loja primeiro; no texto, sem parcela; "De R$ 299 por R$ 199" é 199', () => {
  const lines = (h) => page.read(h).lines;
  const h1 = shop();
  assert.equal(page.priceOf(h1, lines(h1)).text, 'R$ 199');
  const h2 = shop({ meta: '<meta property="product:price:amount" content="149.90"><meta property="product:price:currency" content="BRL">' });
  assert.deepEqual(page.priceOf(h2, lines(h2)), { value: 149.9, currency: 'BRL', text: 'R$ 149,90', from: 'data' });
  const h3 = '<script type="application/ld+json">{"@type":"Product","offers":{"price":"59.00","priceCurrency":"USD"}}</script><p>x</p>';
  assert.equal(page.priceOf(h3, lines(h3)).text, 'US$ 59');
  const h4 = '<p>12x de R$ 10,00</p><p>Total R$ 1.299,90</p>';
  assert.equal(page.priceOf(h4, lines(h4)).value, 1299.9);
  assert.equal(page.priceOf('<p>Sem preço</p>', ['Sem preço']), null);
  // No currency in the page data: only the number, never a guessed R$.
  const h5 = '<meta property="product:price:amount" content="149.90"><p>x</p>';
  assert.deepEqual(page.priceOf(h5, lines(h5)), { value: 149.9, currency: '', text: '149.90', from: 'data' });
});

test('página: primeira leitura calada; preço que caiu avisa uma vez, com antes e depois', async () => {
  let price = 'R$ 199'; answer = () => [200, shop({ price })];
  const t = setup();
  await t.read(); assert.deepEqual(t.titles(), []);
  price = 'R$ 149'; await t.read();
  assert.deepEqual(t.titles(), ['Preço caiu: R$ 199 → R$ 149']);
  await t.read(); await t.read();
  assert.equal(t.shown.length, 1, 'não repete');
  price = 'R$ 179'; await t.read();
  assert.deepEqual(t.titles().at(-1), 'Preço subiu: R$ 149 → R$ 179');
  assert.equal(t.shown.length, 2, 'o preço sozinho não vira também "texto mudou"');
});

test('página: relógio, contador e anúncio mudando não avisam', async () => {
  let n = 0; answer = () => { n++; return [200, shop({ clock: `10:${String(n).padStart(2, '0')}:00`, ad: 'Oferta ' + n, views: String(1000 + n) })]; };
  const t = setup();
  for (let i = 0; i < 5; i++) await t.read();
  assert.deepEqual(t.titles(), []);
});

test('página: lê de novo antes de avisar (mudança que não se repete não avisa)', async () => {
  let flip = false; answer = () => [200, shop({ price: flip ? 'R$ 99' : 'R$ 199' })];
  const t = setup();
  await t.read();
  // Only the first of the next two requests shows the other price.
  let left = 1; answer = () => [200, shop({ price: left-- > 0 ? 'R$ 99' : 'R$ 199' })];
  await t.read();
  assert.deepEqual(t.titles(), [], 'preço que voltou na segunda leitura não é mudança');
  // A line that changes every request (random) never alerts, and stops costing a second read.
  let r = 0; answer = () => [200, shop({ extra: `<p>Sorteio ${Math.random().toString(36).slice(2, 8)} ${++r}</p>` })];
  for (let i = 0; i < 4; i++) await t.read();
  assert.deepEqual(t.titles(), []);
  flip = true; answer = () => [200, shop({ price: 'R$ 99' })];
  await t.read();
  assert.deepEqual(t.titles(), ['Preço caiu: R$ 199 → R$ 99']);
});

test('página que não abre não é mudança: erro, bloqueio, quase vazia, depois volta igual', async () => {
  answer = () => [200, shop()];
  const t = setup();
  await t.read();
  for (const bad of [() => [500, '<p>Erro interno</p>'], () => [404, '<p>Não encontrado</p>'], () => [200, '<p>Just a moment... verify you are human</p>'], () => [200, '<main><p>Oi</p></main>']]) {
    answer = bad; await t.read();
  }
  assert.deepEqual(t.titles(), []);
  assert.equal(t.engine.status.p.ok, false); assert.match(t.engine.status.p.error, /não conta como mudança/);
  answer = () => [200, shop()]; await t.read();
  assert.deepEqual(t.titles(), [], 'voltou igual: nada');
  assert.equal(t.engine.status.p.ok, true);
});

test('página: texto novo avisa com o que mudou; preço não vira texto', async () => {
  let extra = ''; answer = () => [200, shop({ extra })];
  const t = setup({ price: false, change: true });
  await t.read();
  extra = '<p>Esgotado</p>'; await t.read();
  assert.deepEqual(t.titles(), ['O texto da página mudou']);
  assert.equal(t.shown[0].text, '+ Esgotado');
  await t.read(); assert.equal(t.shown.length, 1);
  extra = ''; await t.read();
  assert.equal(t.shown[1].text, '− Esgotado');
});

test('página sem preço: a tela diz o que vale, com e sem "Texto mudou"', async () => {
  answer = () => [200, `<main><h1>Blog</h1>${[1, 2, 3, 4, 5, 6, 7, 8].map((i) => `<p>Parágrafo ${i} do blog, um texto comprido sem preço nenhum, só palavras.</p>`).join('')}</main>`];
  const t = setup({ price: true, change: false });
  await t.read();
  assert.equal(t.engine.status.p.note.text, 'Não achei preço nesta página. Ligue "Texto mudou" para ser avisado quando ela mudar.');
  const u = setup({ price: true, change: true });
  await u.read();
  assert.equal(u.engine.status.p.note.text, 'Não achei preço nesta página. O Flare avisa só se o texto mudar.');
});

test('página: mudança que a 2ª leitura não confirma não se perde', async () => {
  // Text: the first read sees the new line, the second still the old page (cache). No alert now; the next read alerts.
  let reads = [], extra = ''; answer = () => [200, shop({ extra: reads.length ? reads.shift() : extra })];
  const t = setup({ price: false, change: true });
  await t.read();
  reads = ['<p>Esgotado</p>', '']; await t.read();
  assert.deepEqual(t.titles(), [], 'sem confirmação, sem aviso');
  extra = '<p>Esgotado</p>'; await t.read();
  assert.deepEqual(t.titles(), ['O texto da página mudou'], 'e na leitura seguinte avisa');
  assert.equal(t.shown[0].text, '+ Esgotado');
  // Price that changes only in the second read: not alerted then (not seen twice), alerted on the next read.
  let prices = [], price = 'R$ 199'; answer = () => [200, shop({ price: prices.length ? prices.shift() : price, extra: prices.length ? '' : '<p>Novo</p>' })];
  const p = setup({ price: true, change: true });
  await p.read();
  prices = ['R$ 199', 'R$ 149']; price = 'R$ 149'; await p.read(); // the text change triggers the second read, which shows 149
  assert.ok(!p.titles().some((x) => x.startsWith('Preço')), 'preço visto só na 2ª leitura não avisa ainda');
  await p.read();
  assert.ok(p.titles().includes('Preço caiu: R$ 199 → R$ 149'), 'avisa na leitura seguinte');
  assert.equal(p.titles().filter((x) => x.startsWith('Preço')).length, 1);
});

test('página: ligar ou desligar o preço depois não vira "texto mudou"', async () => {
  answer = () => [200, shop()];
  const t = setup({ price: false, change: true });
  await t.read(); await t.read();
  t.src.events.price.on = true; await t.read(); await t.read();
  assert.deepEqual(t.titles(), []);
});

test('página: filtro, prioridade e "só no histórico" valem', async () => {
  let price = 'R$ 199'; answer = () => [200, shop({ price })];
  const t = setup({ price: { through: true }, change: false }, { filter: { only: [], never: ['subiu'] } });
  await t.read();
  price = 'R$ 249'; await t.read();
  assert.deepEqual(t.titles(), [], '"nunca avisar com: subiu"');
  price = 'R$ 149'; await t.read();
  assert.deepEqual(t.titles(), ['Preço caiu: R$ 249 → R$ 149']);
  assert.equal(t.shown[0].through, true, 'urgente');
  assert.equal(t.shown[0].network, 'page');
  const c = setup({ price: { calm: true }, change: false });
  price = 'R$ 199'; await c.read(); price = 'R$ 99'; await c.read();
  assert.deepEqual(c.titles(), []);
  assert.equal(c.store.state.activity[0].title, 'Caneca do dragão — Preço caiu: R$ 199 → R$ 99'); assert.equal(c.store.state.activity[0].calm, true);
  assert.ok(passes({ only: ['caiu'] }, { event: 'price', title: 'Preço caiu: R$ 2 → R$ 1', text: '' }, t.src));
});

test('página: juntar, resumo e inglês', () => {
  const it = (n) => ({ event: 'price', id: String(n), title: `Preço caiu: R$ ${200 - n} → R$ ${199 - n}`, text: '' });
  assert.equal(group([it(1), it(2), it(3)], { network: 'page' }).length, 3, 'a página nunca junta: cada aviso diz o nome da página');
  assert.ok(page.events.every((e) => NEVER.has(e.key)), 'sem "Juntar avisos parecidos" na folha da página');
  assert.deepEqual(gone.count([{ network: 'page' }, { network: 'page' }, { network: 'x' }]), [['page', 2], ['x', 1]]);
  i18n.set('en');
  try {
    assert.equal(i18n.TR('Preço caiu: R$ 199 → R$ 149'), 'Price dropped: R$ 199 → R$ 149');
    assert.equal(i18n.TR('Preço subiu: R$ 1 → R$ 2'), 'Price went up: R$ 1 → R$ 2');
    for (const k of [page.name, page.placeholder, ...page.events.map((e) => e.label), 'O texto da página mudou', 'Não achei preço nesta página. O Flare avisa só se o texto mudar.', 'A página veio quase vazia. Isso não conta como mudança.'])
      assert.ok(i18n.EN[k], k);
    for (const e of page.events) assert.notEqual(i18n.TR(e.sample), e.sample, e.sample);
    assert.match(i18n.TR('A página não abriu (erro 503). Isso não conta como mudança.'), /^The page didn't open \(error 503\)/);
  } finally { i18n.set('pt'); }
});

test('página: vai para outro PC; link estranho não entra', () => {
  const cfg = createStore(tmp(), crypt).config;
  cfg.sources.push({ id: 'p', network: 'page', enabled: true, pc: true, target: { id: 'https://loja.com/caneca', name: 'Caneca', url: 'https://loja.com/caneca' }, events: { price: { on: true, channelId: '', mention: '' }, change: { on: false, channelId: '', mention: '' } } });
  const back = unpack(JSON.parse(JSON.stringify(pack(cfg, '2.19.0'))), createStore(tmp(), crypt).config, '2.19.0').config.sources;
  assert.equal(back.length, 1); assert.equal(back[0].target.id, 'https://loja.com/caneca'); assert.equal(back[0].events.price.on, true);
  for (const id of ['javascript:alert(1)', 'file:///c:/x', 'https://a.com/"><img>']) {
    const c = createStore(tmp(), crypt).config; c.sources.push({ ...cfg.sources[0], target: { id, name: 'x' } });
    assert.equal(unpack(pack(c, '2.19.0'), createStore(tmp(), crypt).config, '2.19.0').config.sources.length, 0, id);
  }
});

test('página: buscar o link', async () => {
  answer = () => [200, shop({ meta: '<meta property="og:image" content="https://loja.com/c.png">' })];
  const ctx = { fetch };
  const t = await page.resolve(base + '/caneca', ctx);
  assert.deepEqual(t, { id: base + '/caneca', name: 'Caneca do dragão', url: base + '/caneca', avatar: 'https://loja.com/c.png', hint: { price: 'R$ 199' } });
  answer = () => [200, `<main>${[1, 2, 3, 4, 5, 6].map((i) => `<p>Parte ${i} da página, texto sem preço nenhum para vigiar aqui.</p>`).join('')}</main>`];
  assert.deepEqual((await page.resolve(base + '/b', ctx)).hint, { price: null });
  // A page that didn't really come is refused when creating (it would only give false alerts later).
  answer = () => [200, '<html><body><p>Ops</p><p>trace-id: a073e97a-1b2c-4d5e-8f90-123456789abc</p><p>Tente de novo</p><p>Ajuda</p></body></html>'];
  await assert.rejects(page.resolve(base + '/ml', ctx), /veio quase sem texto/);
  answer = () => [200, '<main><h1>Just a moment...</h1><p>Verify you are human by completing the action below.</p></main>'];
  await assert.rejects(page.resolve(base + '/cf', ctx), /não deixa o Flare ler/);
  answer = () => [404, 'x']; await assert.rejects(page.resolve(base + '/x', ctx), /não abriu/);
  answer = () => [200, '{}', 'application/json']; await assert.rejects(page.resolve(base + '/x', ctx), /não é uma página/);
  await assert.rejects(page.resolve('javascript:alert(1)', ctx), /não é válido/);
});

// ---- review: real pages showed these
test('revisão: código aleatório (trace-id, UUID, hex) e linha que troca de letras são ruído', async () => {
  let k = 0; const rnd = () => Math.random().toString(36).slice(2, 10);
  answer = () => [200, shop({ extra: `<p>trace-id: ${crypto.randomUUID()}</p><p>req ${rnd()}${++k}x9</p><p>hash ${'abcdef0123456789'.split('').sort(() => Math.random() - 0.5).join('')}</p><p>Sorteio da semana ${['azul', 'verde', 'roxo', 'rosa', 'preto'][k % 5]} ganhou</p>` })];
  const t = setup({ price: true, change: true });
  for (let i = 0; i < 6; i++) await t.read();
  assert.deepEqual(t.titles(), []);
  assert.ok(t.store.state.sources.p.data.noisy.some((x) => x === 'P:Sorteio da semana * ganhou'), 'aprendeu o padrão da linha que troca de letras');
  const h = hits; await t.read(); assert.equal(hits - h, 1, 'aprendido: não precisa mais da 2ª leitura');
});

test('revisão: leitura simples falha ou vem vazia → janela escondida; verificação → "o site não deixa"', async () => {
  const asked = [], slow = page.slow; page.slow = 0;
  answer = () => [403, 'Forbidden'];
  const full = shop();
  let win = () => ({ status: 200, html: full, url: base + '/caneca' });
  const ctx = { fetch, render: async (u) => { asked.push(u); return win(); } };
  const t = await page.resolve(base + '/caneca', ctx);
  assert.equal(t.name, 'Caneca do dragão'); assert.deepEqual(asked, [base + '/caneca']);
  // Poll: the window read is remembered, the simple one is skipped next time.
  const store = createStore(tmp(), crypt); store.config.screen.on = true;
  const src = { id: 'w', network: 'page', enabled: true, pc: true, target: { id: base + '/caneca', name: 'Caneca do dragão', url: base + '/caneca' }, events: { price: { on: true, channelId: '', mention: '' }, change: { on: false, channelId: '', mention: '' } } };
  store.config.sources.push(src);
  const shown = [], engine = createEngine({ store, fetch, onShow: (x) => shown.push(x), render: ctx.render });
  const h = hits; await engine.checkSource(src);
  assert.equal(store.state.sources.w.data.via, 'window');
  await engine.checkSource(src); assert.equal(hits - h, 1, 'a 2ª leitura foi direto pela janela');
  win = () => ({ status: 200, html: '<main><h1>Just a moment...</h1><p>Verify you are human</p></main>' });
  await engine.checkSource(src); await engine.checkSource(src); await engine.checkSource(src);
  assert.match(engine.status.w.error, /não deixa o Flare ler/); assert.equal(shown.length, 0);
  await assert.rejects(page.resolve(base + '/x', ctx), /não deixa o Flare ler esta página \(pede uma verificação\)\.$/);
  win = () => ({ status: 404, html: '' }); await assert.rejects(page.resolve(base + '/x', ctx), /não abriu/);
  page.slow = slow;
  assert.equal(t.window, true, 'a folha sabe que a página precisa da janela');
});

test('página que precisa da janela: no máximo a cada 30 min, também ao reabrir e com "Verificar agora"; pausado não lê', async () => {
  answer = () => [403, 'Forbidden'];
  let opened = 0; const full = shop();
  const render = async () => { opened++; return { status: 200, html: full, url: base + '/caneca' }; };
  const dir = tmp(), mk = () => { const store = createStore(dir, crypt); store.config.screen.on = true; return store; };
  const src = { id: 'j', network: 'page', enabled: true, pc: true, target: { id: base + '/caneca', name: 'Caneca do dragão', url: base + '/caneca', window: true }, events: { price: { on: true, channelId: '', mention: '' }, change: { on: false, channelId: '', mention: '' } } };
  let store = mk(); store.config.sources.push(src);
  let engine = createEngine({ store, fetch, onShow: () => {}, render });
  await engine.checkSource(src); assert.equal(opened, 1);
  await engine.tick({ force: true }); await engine.tick({ force: true }); assert.equal(opened, 1, '"Verificar agora" repetido não abre outra janela');
  store.config.sources.length && store.saveConfig(); store.saveState();
  // Reopening Flare: the time of the last window read is kept with the page's data.
  const at = store.state.sources.j.data.winAt; assert.ok(at > 0);
  store = mk();
  assert.equal(store.state.sources.j?.data?.winAt, at, 'gravado no disco'); assert.equal(store.config.sources.length, 1);
  engine = createEngine({ store, fetch, onShow: () => {}, render });
  await engine.checkSource(store.config.sources[0]); assert.equal(opened, 1, 'ao reabrir também espera');
  store.state.sources.j.data.winAt = Date.now() - 31 * 60000;
  store.config.paused = true; await engine.tick({ force: true }); assert.equal(opened, 1, 'pausado não lê');
  store.config.paused = false; await engine.checkSource(store.config.sources[0]); assert.equal(opened, 2, 'depois de 30 min lê de novo');
});

test('revisão: preço que muda de fonte ou de moeda não é mudança', async () => {
  let meta = '', price = 'R$ 199'; answer = () => [200, shop({ meta, price })];
  const t = setup({ price: true, change: false });
  await t.read();
  meta = '<meta property="product:price:amount" content="149"><meta property="product:price:currency" content="BRL">'; await t.read(); await t.read();
  assert.deepEqual(t.titles(), [], 'do texto (199) para os dados (149): recomeça calado');
  meta = '<meta property="product:price:amount" content="40"><meta property="product:price:currency" content="USD">'; await t.read(); await t.read();
  assert.deepEqual(t.titles(), [], 'R$ 149 → US$ 40 não é "caiu"');
  meta = '<meta property="product:price:amount" content="35"><meta property="product:price:currency" content="USD">'; await t.read();
  assert.deepEqual(t.titles(), ['Preço caiu: US$ 40 → US$ 35']);
});

test('revisão: o aviso diz o nome da página na tela, no histórico e no Discord', async () => {
  let price = 'R$ 199'; answer = () => [200, shop({ price })];
  const sent = [];
  const store = createStore(tmp(), crypt); store.config.screen.on = true;
  store.config.channels.push({ id: 'a', name: '#lojas', webhookUrl: 'https://discord.com/api/webhooks/1/aaa' });
  const src = { id: 'd', network: 'page', enabled: true, pc: true, target: { id: base + '/caneca', name: 'Caneca do dragão', url: base + '/caneca' }, filter: { only: ['caiu'], never: [] },
    events: { price: { on: true, channelId: 'a', mention: '' }, change: { on: false, channelId: '', mention: '' } } };
  store.config.sources.push(src);
  const shown = [], engine = createEngine({ store, fetch: async (u, o) => { if (String(u).startsWith('https://discord.com')) { sent.push(JSON.parse(o.body)); return new Response(null, { status: 204 }); } return fetch(u, o); }, onShow: (x) => shown.push(x) });
  await engine.checkSource(src);
  price = 'R$ 149'; await engine.checkSource(src); await engine.queue.drainAll();
  assert.equal(shown[0].title, 'Caneca do dragão'); assert.equal(shown[0].text, 'Preço caiu: R$ 199 → R$ 149');
  assert.equal(store.state.activity[0].title, 'Caneca do dragão — Preço caiu: R$ 199 → R$ 149');
  assert.equal(sent[0].embeds[0].title, 'Caneca do dragão'); assert.match(sent[0].embeds[0].description, /Preço caiu: R\$ 199 → R\$ 149/);
  price = 'R$ 179'; await engine.checkSource(src);
  assert.equal(shown.length, 1, '"Só avisar com: caiu" deixa passar a queda e segura a subida');
  i18n.set('en');
  try { assert.equal(i18n.TR(store.state.activity[0].title), 'Caneca do dragão — Price dropped: R$ 199 → R$ 149'); } finally { i18n.set('pt'); }
});

test('captcha ou página quase vazia na 1ª leitura nunca vira base: é erro, e tenta de novo depois', async () => {
  let now = () => [200, '<main><h1>Just a moment...</h1><p>Verify you are human</p></main>'];
  answer = () => now();
  const t = setup({ price: true, change: true });
  await t.read();
  assert.equal(t.engine.status.p.fails, 1); assert.equal(t.store.state.sources.p.data.lines, undefined, 'nada guardado');
  now = () => [200, '<main><p>Oi</p></main>']; await t.read();
  assert.equal(t.store.state.sources.p.data.lines, undefined);
  now = () => [200, shop()]; await t.read();
  now = () => [200, shop({ extra: '<p>Nova cor: verde</p>' })]; await t.read();
  assert.deepEqual(t.titles(), ['O texto da página mudou'], 'a página de verdade virou a base; só a mudança real avisa');
  assert.equal(t.shown[0].text, '+ Nova cor: verde');
});

test('produto de loja com RSS: vigia o preço da página; blog com RSS continua RSS', async () => {
  const feed = '<?xml version="1.0"?><rss><channel><title>Lojinha</title><link>https://loja.com</link><item><title>Post</title><guid>1</guid></item></channel></rss>';
  const product = shop({ meta: '<link rel="alternate" type="application/rss+xml" href="/feed"><script type="application/ld+json">{"@type":"Product","offers":{"price":"199.00","priceCurrency":"BRL"}}</script>' });
  const blogPage = '<html><head><title>Blog</title><link rel="alternate" type="application/rss+xml" href="/feed"></head><body><p>Post</p></body></html>';
  answer = (u) => (u.startsWith('/feed') ? [200, feed, 'application/rss+xml'] : u.startsWith('/produto') ? [200, product] : [200, blogPage]);
  const ctx = { fetch };
  await assert.rejects(nets.rss.resolve(base + '/produto', ctx), /não oferece RSS/, 'produto: o RSS recusa, e a busca cai para a página');
  assert.equal((await page.resolve(base + '/produto', ctx)).hint.price, 'R$ 199');
  assert.equal((await nets.rss.resolve(base + '/blog', ctx)).name, 'Lojinha', 'blog: continua RSS');
});

test('preço: cupom, "a partir de", frase no meio do texto e dúvida não viram preço', () => {
  const p = (body) => { const h = `<main>${body}</main>`; return page.priceOf(h, page.read(h).lines); };
  assert.equal(p('<p>Ganhe R$ 30 na primeira compra</p><p>Caneca</p><p>R$ 199</p>').text, 'R$ 199', 'cupom não é o preço');
  assert.equal(p('<p>Cupom de R$ 25 off</p><p>Por R$ 149,90</p>').text, 'R$ 149,90');
  assert.equal(p('<p>A partir de R$ 99</p>'), null, '"a partir de" não é o preço');
  assert.equal(p('<p>Nesta loja você encontra canecas lindas por R$ 49 e pratos fundos de cerâmica pintados à mão por R$ 89 cada um.</p>'), null, 'preço no meio de uma frase');
  assert.equal(p('<p>R$ 199</p><p>R$ 249</p>'), null, 'dois preços diferentes juntos: na dúvida, nenhum');
  assert.equal(p('<p>De R$ 299</p><p>Por R$ 199</p>').text, 'R$ 199', 'de/por em duas linhas');
  assert.equal(p('<p>R$ 199 ou R$ 179</p>'), null, 'dois preços na mesma linha sem "de... por"');
});

test('"¤" nunca aparece: com Preço e Texto ligados, a linha sai como na página', async () => {
  let extra = '<p>Frete fixo por R$ 20 para todo o Brasil</p>'; answer = () => [200, shop({ extra })];
  const t = setup({ price: true, change: true });
  await t.read();
  extra = '<p>Frete fixo por R$ 25 para todo o Brasil</p><p>Brinde por R$ 5 na compra</p>'; await t.read();
  assert.equal(t.shown.length, 1);
  assert.ok(!t.shown[0].text.includes('¤'), t.shown[0].text);
  assert.match(t.shown[0].text, /\+ Brinde por R\$ 5 na compra/);
  extra = '<p>Frete fixo por R$ 25 para todo o Brasil</p>'; await t.read();
  assert.equal(t.shown[1].text, '− Brinde por R$ 5 na compra', 'a linha que saiu também aparece como era');
});

test('página em latin-1: respeita o charset do cabeçalho ou do <meta>', async () => {
  const body = (extra) => Buffer.from(shop({ extra }), 'latin1');
  let mode = 'header', extra = '<p>Promoção de verão</p>';
  srv.removeAllListeners('request');
  srv.on('request', (q, s) => { hits++; if (mode === 'header') { s.writeHead(200, { 'content-type': 'text/html; charset=ISO-8859-1' }); s.end(body(extra)); } else { s.writeHead(200, { 'content-type': 'text/html' }); s.end(Buffer.concat([Buffer.from('<meta charset="windows-1252">'), body(extra)])); } });
  try {
    for (mode of ['header', 'meta']) {
      extra = '<p>Promoção de verão</p>';
      const t = setup({ price: false, change: true });
      await t.read();
      extra = '<p>Promoção de inverno</p>'; await t.read();
      assert.equal(t.shown[0].text, '+ Promoção de inverno\n− Promoção de verão', mode);
    }
  } finally { srv.removeAllListeners('request'); srv.on('request', (q, s) => { hits++; const [st, b, type] = answer(q.url, hits); s.writeHead(st, { 'content-type': type || 'text/html; charset=utf-8' }); s.end(b); }); }
});

test('<p>, <li>, <td>, <tr> e <option> sem fechar não engolem o resto', () => {
  const { read } = require('../src/sources/page');
  const html = (b) => `<html><body>${b}</body></html>`;
  assert.deepEqual(read(html('<p class="ad">Compre já<p>Texto um<p>Texto dois')).lines, ['Texto um', 'Texto dois']);
  assert.deepEqual(read(html('<ul><li class="sponsor">Patrocinado<li>Item A<li>Item B</ul><p>Depois')).lines, ['Item A', 'Item B', 'Depois']);
  assert.deepEqual(read(html('<table><tr><td class="ads">Anúncio<td>Célula<tr class="ad"><td>Linha ruim<tr><td>Linha boa</table><p>Fim')).lines, ['Célula', 'Linha boa', 'Fim']);
  assert.deepEqual(read(html('<datalist><option class="ad">Ruim<option>Boa</datalist><p>Fim')).lines, ['Boa', 'Fim']);
  assert.deepEqual(read(html('<div><p class="cookie">Aceite os cookies</div><p>Conteúdo')).lines, ['Conteúdo']);
  // a list of ads inside a skipped item stays out
  assert.deepEqual(read(html('<ul><li class="related">Veja também<ul><li>Outro</ul><li>Meu item</ul>')).lines, ['Meu item']);
});

test('filtro compara o texto em português e também na língua escolhida', async () => {
  let price = 'R$ 199'; answer = () => [200, shop({ price })];
  const it = (t) => ({ event: 'price', title: 'Caneca do dragão', text: t });
  i18n.set('en');
  try {
    assert.ok(passes({ only: ['dropped'] }, it('Preço caiu: R$ 2 → R$ 1'), { network: 'page', target: { name: 'Caneca do dragão' } }));
    assert.ok(passes({ only: ['caiu'] }, it('Preço caiu: R$ 2 → R$ 1'), { network: 'page', target: { name: 'Caneca do dragão' } }), 'português segue valendo');
    assert.ok(!passes({ never: ['went up'] }, it('Preço subiu: R$ 1 → R$ 2'), { network: 'page', target: { name: 'Caneca do dragão' } }));
    const t = setup({ price: true, change: false }, { filter: { only: [], never: ['went up'] } });
    await t.read(); price = 'R$ 249'; await t.read();
    assert.deepEqual(t.titles(), [], '"never: went up" in English');
    price = 'R$ 149'; await t.read();
    assert.equal(t.titles().length, 1);
  } finally { i18n.set('pt'); }
  assert.ok(!passes({ only: ['dropped'] }, it('Preço caiu: R$ 2 → R$ 1'), { network: 'page', target: { name: 'Caneca do dragão' } }), 'em português, só o português');
});

test('página grande: guarda 2000 linhas e diz na tela quando corta', async () => {
  const { read } = require('../src/sources/page');
  const big = (n) => `<html><body>${Array.from({ length: n }, (_, i) => `<p>Linha número ${i} da página</p>`).join('')}</body></html>`;
  assert.equal(read(big(1500)).lines.length, 1500); assert.equal(read(big(1500)).cut, false);
  assert.equal(read(big(2000)).cut, false);
  const r = read(big(3000)); assert.equal(r.lines.length, 2000); assert.equal(r.cut, true);
  let n = 3000; answer = () => [200, big(n)];
  const t = setup({ price: false, change: true });
  await t.read();
  assert.equal(t.engine.status.p.note?.text, 'Página muito grande: o Flare vigia só o começo dela.');
  n = 1000; await t.read();
  assert.equal(t.engine.status.p.note, undefined, 'sem corte, sem aviso');
  i18n.set('en'); try { assert.equal(i18n.TR('Página muito grande: o Flare vigia só o começo dela.'), 'Very big page: Flare only watches its beginning.'); } finally { i18n.set('pt'); }
});

test('contador que só troca o número (pontos, votos) não é mudança; preço e % no texto continuam', async () => {
  let pts = 93, pct = 80, stock = 'Em estoque';
  answer = () => [200, shop({ extra: `<p>${pts} points by bia | 2 comments</p><p>Economize ${pct}%</p><p>${stock}</p>` })];
  const t = setup({ price: true, change: true });
  await t.read();
  pts = 94; await t.read();
  assert.deepEqual(t.titles(), [], '93 → 94 points');
  pts = 120; await t.read();
  assert.deepEqual(t.titles(), [], 'aprendido, nem precisa confirmar');
  pct = 75; await t.read();
  assert.equal(t.shown.at(-1).text, '+ Economize 75%\n− Economize 80%', '% conta');
  stock = 'Esgotado'; await t.read();
  assert.equal(t.titles().length, 2, 'palavra conta');
});

test('vitrine com muitos preços não tem "o preço"; preço quebrado em pedaços é lido inteiro', () => {
  const { read, priceOf } = require('../src/sources/page');
  const card = (n, p) => `<div><h3>Conjunto ${n}</h3><span>( 2 )</span><p><span>R$</span> <span>${p[0]}</span><span>.</span><span>${p[1]}</span><span>,</span><span>99</span></p><p>Novo</p><p>Exclusivo</p><p>Idade mínima</p><p>Peças</p><p>Mais</p></div>`;
  const home = `<html><body><main><p>Frete grátis a partir de R$399,99</p>${card('A', ['5', '299'])}${card('B', ['4', '299'])}${card('C', ['3', '119'])}</main></body></html>`;
  const r = read(home);
  assert.ok(r.lines.includes('R$ 5.299,99'), JSON.stringify(r.lines));
  assert.equal(priceOf(home, r.lines), null);
  const one = `<html><body><main><h1>Conjunto A</h1>${card('A', ['5', '299'])}</main></body></html>`;
  assert.equal(priceOf(one, read(one).lines).text, 'R$ 5.299,99');
  const ld = (p) => `<script type="application/ld+json">{"@type":"Product","offers":{"price":"${p}","priceCurrency":"BRL"}}</script>`;
  assert.equal(priceOf(`<html><head>${ld('10')}${ld('20')}</head><body></body></html>`, []), null, 'dados com vários preços');
  assert.equal(priceOf(`<html><head>${ld('10')}</head><body></body></html>`, []).text, 'R$ 10');
});

test('itemprop="price" com vírgula ou ponto; vários diferentes = sem preço', () => {
  const { priceOf } = require('../src/sources/page');
  const html = (...p) => `<html><head></head><body><div itemprop="offers"><meta itemprop="priceCurrency" content="BRL">${p.map((x) => `<meta itemprop="price" content="${x}">`).join('')}</div></body></html>`;
  assert.deepEqual(priceOf(html('14,99'), []), { value: 14.99, currency: 'BRL', text: 'R$ 14,99', from: 'data' });
  assert.equal(priceOf(html('14.99'), []).value, 14.99);
  assert.equal(priceOf(html('1.299,90'), []).value, 1299.9);
  assert.equal(priceOf(html('14,99', '14,99'), []).value, 14.99, 'o mesmo preço duas vezes é um preço só');
  assert.equal(priceOf(html('14,99', '29,99'), []), null);
  assert.equal(priceOf(html('grátis'), []), null);
});
test('página pesada que falha também espera 30 minutos, com o erro na tela', async () => {
  const page = require('../src/sources/page'); let n = 0;
  const full = '<body>' + Array.from({ length: 20 }, (_, i) => `<p>Linha comum da loja inventada número ${'abcdefghijklmnopqrst'[i]}</p>`).join('') + '</body>';
  let html = full; const data = {}, ctx = { data, events: ['change'], note() {}, fetch: async () => new Response('', { status: 403 }), render: async () => { n++; return { status: html ? 200 : 403, html, url: 'https://a.invalid/' }; } };
  const src = { target: { id: 'https://a.invalid/', name: 'Loja', url: 'https://a.invalid/' } };
  await page.poll(src, ctx); assert.equal(n, 1); assert.equal(data.via, 'window');
  data.winAt -= 31 * 60000; html = '';
  await assert.rejects(page.poll(src, ctx)); assert.equal(n, 2);
  await assert.rejects(page.poll(src, ctx), /não/); assert.equal(n, 2, 'não abriu a janela de novo');
  data.winAt -= 31 * 60000; html = full;
  assert.deepEqual(await page.poll(src, ctx), []); assert.equal(n, 3); assert.equal(data.winErr, undefined);
});
