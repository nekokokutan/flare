// Uma página aberta e escondida com o login da própria pessoa (X, Instagram, Twitch, YouTube Studio).
// O site se atualiza sozinho; o app só olha o que está na tela, com a leitura genérica de scan.js.
// Um vigia cuida da guia: se ela travar, parar de dar sinal de vida ou crescer demais, recarrega sozinha,
// com espera cada vez maior entre tentativas, e só reclama se continuar quebrada.
const { app, BrowserWindow, session } = require('electron');
const { SourceError } = require('./core/http');
const { scanPage } = require('./sources/scan');
const { T } = require('./ui/i18n');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIN = 60000;

const PIN_TIP = 'Digite o código do chat. Sem ele, os avisos de DM ficam parados.';

function createSite({ id, name, site, icon, onChange, onHint, onPin = () => {}, onClosed = () => {}, log, now = Date.now, ghost = false }) {
  const fem = id === 'twitch', dname = (fem ? 'da ' : 'do ') + name, oname = (fem ? 'a ' : 'o ') + name; // "da Twitch", "do X"
  let win = null, quitting = false, hooked = false, timer = null, ticks = 0;
  let loadedAt = 0, loadedReal = 0, loadStarted = 0, lastNet = 0, lastLife = 0, lastSig = null, frozenSince = 0, nextReload = 0, lastHint = 0, fails = 0, wanted = null, pin = null;
  let domAt = 0;
  const lists = {}; // endereço -> { miss, probes }: a última lista lida ali, só na memória
  const self = { loggedIn: null, user: null, health: { ok: true } };
  const ses = () => session.fromPartition('persist:' + id);
  const alive = () => !!(win && !win.isDestroyed());
  // Roda na página sem esperar os pedaços lentos dela, e desiste em 15 s: página travada não pode segurar a fila das outras.
  const run = (code) => { let t; return Promise.race([(async () => win.webContents.mainFrame.executeJavaScript(code, true))().catch(() => null), new Promise((r) => { t = setTimeout(r, 15000, null); })]).finally(() => clearTimeout(t)); };
  const scan = () => run(`(${scanPage})()`);
  const setLogin = (v) => { if (self.loggedIn !== v) { self.loggedIn = v; onChange(); } };
  const out = async () => { if (site.probe) await ses().cookies.remove(`https://${site.domain}/`, site.cookie).catch(() => {}); setLogin(false); };
  const cookie = async (n) => (await ses().cookies.get({ domain: site.domain, name: n }))[0];

  // Site que não usa cookie de login (Telegram): olha a página e deixa uma marca nossa no lugar do cookie.
  async function probe() {
    if (!site.probe || !alive() || !loadedAt) return;
    const inside = await run(site.probe);
    if (inside && !(await cookie(site.cookie))) await ses().cookies.set({ url: `https://${site.domain}/`, name: site.cookie, value: '1', secure: true, expirationDate: Date.now() / 1000 + 390 * 86400 }).catch(() => {});
  }
  // Está logado? Basta o cookie de login existir; o valor não é lido. Na Twitch, o cookie "login" é só o nome de usuário.
  self.status = async () => {
    await probe();
    const has = !!(await cookie(site.cookie));
    if (has && site.userCookie) self.user = decodeURIComponent((await cookie(site.userCookie))?.value || '') || null;
    setLogin(has);
    return self.loggedIn;
  };
  const home = () => (typeof site.home === 'function' ? site.home(self) : site.home);

  function hook() {
    if (hooked) return;
    hooked = true;
    // Escondida, a página não precisa baixar fotos nem vídeos.
    ses().webRequest.onBeforeRequest((d, cb) => cb({ cancel: (d.resourceType === 'image' || d.resourceType === 'media' || d.resourceType === 'font') && alive() && !win.isVisible() }));
    ses().webRequest.onCompleted(() => { lastNet = now(); });
    ses().cookies.on('changed', (_e, c, _cause, removed) => {
      if (c.name !== site.cookie) return;
      if (removed) setTimeout(() => self.status(), 1000); // trocar o cookie também passa por aqui
      else self.status();
    });
  }
  function ensure(url) {
    if (alive()) return win;
    hook();
    win = new BrowserWindow({ width: 1000, height: 820, show: false, title: name, icon, autoHideMenuBar: true, webPreferences: { partition: 'persist:' + id, backgroundThrottling: false, contextIsolation: true, sandbox: true } });
    const wc = win.webContents;
    wc.on('before-input-event', () => { if (pin) pin.at = now(); });
    wc.on('dom-ready', () => { domAt = Date.now(); if (pin) tip(); });
    wc.setAudioMuted(true);
    win.on('close', (e) => { if (quitting) return; e.preventDefault(); pin = null; win.hide(); self.status().then(() => { self.rest(); onClosed(); }); });
    win.on('page-title-updated', (e) => e.preventDefault());
    wc.on('will-prevent-unload', (e) => e.preventDefault());
    wc.on('did-start-loading', () => { loadStarted = now(); });
    wc.on('did-finish-load', landed);
    wc.on('unresponsive', () => { frozenSince = frozenSince || now(); });
    wc.on('responsive', () => { frozenSince = 0; });
    wc.on('render-process-gone', (_e, d) => { log(`A página ${dname} caiu (${d.reason}). Abre de novo na próxima leitura.`); drop(); });
    wc.setWindowOpenHandler(({ url: u }) => (win.isVisible() && /^https:/.test(u)
      ? { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { partition: 'persist:' + id, sandbox: true } } } : { action: 'deny' }));
    win.on('show', () => self.status());
    wanted = url;
    win.loadURL(url).catch(() => {});
    clearInterval(timer);
    timer = setInterval(watch, 2000);
    return win;
  }
  function landed() {
    loadedAt = lastLife = now(); loadedReal = Date.now();
    // Marca a hora de cada mudança na página: é o "sinal de vida" que o vigia confere.
    run('window.__avm||(window.__avm=Date.now(),new MutationObserver(()=>{window.__avm=Date.now()}).observe(document,{subtree:true,childList:true,characterData:true}))');
  }
  // A lista que já apareceu aqui sumiu. Está vazia de verdade ou o site mudou? Só reclama com prova, 3 leituras seguidas:
  // os itens de antes continuam escritos na tela (não sei mais lê-los) ou a página abriu em branco.
  async function lost(url, r) {
    const k = url.split(/[?#]/)[0], was = lists[k];
    if (r.items.length) { lists[k] = { miss: 0, probes: r.items.slice(0, 8).map((i) => `${i.title}\n${i.text}`.split('\n').map((s) => s.trim()).sort((a, b) => b.length - a.length)[0].slice(0, 80)).filter((s) => s.length >= 8) }; return; }
    if (!was || r.locked || r.inbox) return;
    const why = await run(`((probes)=>{const all=[document.body];for(let i=0;i<all.length&&all.length<200;i++)for(const e of all[i].querySelectorAll('*'))if(e.shadowRoot)all.push(e.shadowRoot);
      const t=all.map((r)=>r.innerText??[...r.children].map((c)=>c.innerText||'').join(' ')).join(' ').replace(/\\s+/g,' ').trim(),n=probes.filter((p)=>t.includes(p.replace(/\\s+/g,' '))).length;
      return !t?'branco':n&&n>=Math.min(2,probes.length)?'mudou':''})(${JSON.stringify(was.probes)})`);
    if (!why) { was.miss = 0; return; }
    if (++was.miss >= 3) throw new SourceError('api', why === 'branco' ? `A página ${dname} está abrindo em branco.` : `Não achei a lista ${dname}. O site pode ter mudado.`);
  }
  function drop() {
    clearInterval(timer); timer = null;
    if (alive()) win.destroy();
    win = null; loadedAt = domAt = 0; lastSig = null; frozenSince = 0; pin = null;
  }
  function load(url = wanted || home()) { if (alive() && url) { loadedAt = domAt = 0; lastSig = null; wanted = url; win.loadURL(url).catch(() => {}); } }

  // Recarrega com calma: espera 1, 2, 4, 8… até 60 min entre tentativas. Depois de 3 sem melhora, mostra o problema.
  function heal(why) {
    if (now() < nextReload) return;
    fails++;
    nextReload = now() + Math.min(60, 2 ** (fails - 1)) * MIN;
    if (fails >= 3) { self.health = { ok: false, why }; onChange(); }
    log(`Guia do ${name}: ${why}. Recarregando (tentativa ${fails}).`);
    if (frozenSince) return drop(); // travada de vez: fecha e abre do zero na próxima leitura
    load();
  }
  const healthy = () => { if (fails || !self.health.ok) { fails = 0; nextReload = 0; self.health = { ok: true }; onChange(); } };

  async function watch() {
    if (!alive()) return;
    // À mostra, a pessoa está usando: só confere o login a cada 2 s, para dizer "deu certo" sem ela clicar em nada.
    if (win.isVisible()) { self.status(); return pin ? pinWatch() : undefined; }
    if (++ticks % 7) return; // escondida, o vigia passa a cada 14 s
    const t = now();
    if (frozenSince && t - frozenSince > 20000) return heal('a página travou');
    if (!loadedAt) { if (loadStarted && t - loadStarted > 90000) heal('a página não terminou de abrir'); return; }
    const r = await scan();
    if (!alive()) return;
    if (!r) return heal('a página não respondeu');
    lastLife = Math.max(lastLife, r.life || 0, lastNet);
    if (r.loggedOut) return out();
    const sig = `${r.title}|${r.badges.map((b) => b.n).join()}|${r.items.slice(0, 3).map((i) => i.key).join('|')}`;
    // Mudou alguma coisa: confere agora, sem esperar a rodada. No máximo a cada 45 s, para uma página inquieta não virar martelada.
    if (lastSig === null) lastSig = sig;
    else if (sig !== lastSig && t - lastHint > 45000) { lastHint = t; lastSig = sig; onHint(); }
    if (r.items.length || r.badges.length) healthy();
    if (t - lastLife > (site.staleMinutes || 30) * MIN) return heal('a página parou de dar sinal de vida');
    if (t - loadedAt > 6 * 60 * MIN) return load(); // a cada 6 h, uma recarga de rotina
    if (ticks % 98 === 0) { // memória, a cada ~3 min
      const pid = win.webContents.getOSProcessId();
      const m = app.getAppMetrics().find((x) => x.pid === pid);
      if (m && m.memory.workingSetSize > 900 * 1024) heal('a página estava usando memória demais');
    }
  }

  // Faixa no topo da página, feita só com CSS: não mexe em nada do site.
  const tip = () => win.webContents.insertCSS(`html::before{content:"${T(PIN_TIP)}";position:fixed;z-index:2147483647;top:0;left:0;right:0;padding:12px 16px;text-align:center;font:600 14px/20px "Segoe UI",sans-serif;color:#231300;background:#f7a02b}`).catch(() => {});
  // Tela do código do chat: abre, espera a pessoa digitar e se fecha sozinha. Esquecida, some depois de 5 min para os outros avisos voltarem.
  self.askPin = async (page) => {
    if (self.visible()) return;
    pin = { at: now() };
    if (!alive()) ensure(page); else load(page);
    if (ghost) win.setOpacity(0);
    if (ghost) win.showInactive(); else { win.show(); win.focus(); }
    onPin(false);
  };
  async function pinWatch() {
    const p = pin, r = loadedAt ? await scan() : null;
    if (!alive() || pin !== p) return;
    const done = !!(r && !r.locked && !r.loggedOut && r.inbox);
    if (!done && now() - p.at < 5 * MIN) return;
    pin = null; win.hide(); self.rest();
    if (done) { onPin(true); onHint(); }
  }

  // list: só serve com a lista na tela (os números do menu aparecem antes dela).
  // maxAge: se a página foi aberta há mais tempo que isso, recarrega antes de ler.
  self.read = async (url = home(), { list = false, maxAge = 0 } = {}) => {
    if (!(await self.status()) || !url) throw new SourceError('auth', `Entre ${fem ? "na" : "no"} ${name} em Contas.`);
    if (!self.health.ok) throw new SourceError('api', `A página ${dname} parou de responder (${self.health.why}). O Flare está tentando de novo sozinho.`);
    const fresh = !alive();
    ensure(url);
    if (win.isVisible()) throw new SourceError('network', `A janela ${dname} está aberta. Os avisos voltam quando você fechar.`);
    if (!fresh && (wanted !== url || (maxAge && loadedAt && Date.now() - loadedReal > maxAge))) load(url);
    let last = '', steady = Date.now();
    const end = Date.now() + (list ? 45000 : 30000); // espera em tempo real (o relógio do vigia pode ser outro nos testes)
    while (Date.now() < end) {
      if (!loadedAt && domAt && Date.now() - domAt > 12000) landed(); // o conteúdo já está aí; um pedaço lento (anúncio, contador) não segura a leitura
      const since = loadedAt ? Date.now() - loadedReal : 0;
      if (loadedAt && since > 2500) {
        const r = await scan();
        if (r && r.loggedOut) { await out(); throw new SourceError('auth', `${fem ? "A" : "O"} ${name} pediu para entrar de novo. Abra em Contas.`); }
        // Conversas: espera a lista parar de mudar, porque ela chega aos poucos.
        const keys = r && r.items[0]?.dm ? r.items.map((i) => i.key).join('|') : '', same = !keys || keys === last;
        if (!same) steady = Date.now();
        last = keys;
        // O chat mostra primeiro a lista guardada e só depois busca o que chegou: dá tempo para isso.
        const calm = !keys || (same && since > 7000 && Date.now() - steady > 1500);
        if (r && calm && (r.items.length || r.locked || (!list && r.badges.length) || since > (!list || r.inbox ? 12000 : r.shape ? 35000 : 20000))) {
          if (r.items.length || r.badges.length) healthy();
          if (list) await lost(url, r);
          return r;
        }
      }
      await sleep(600);
      if (!alive()) break;
    }
    throw new SourceError(loadedAt ? 'api' : 'network', loadedAt ? `Não consegui ler a página ${dname}.` : `Não consegui abrir ${oname}.`);
  };
  self.open = async (page) => {
    const inside = await self.status();
    const url = (inside && (page || home())) || site.login;
    if (!alive()) ensure(url); else load(url);
    if (ghost) { win.setOpacity(0); win.showInactive(); } else { win.show(); win.focus(); }
  };
  // Leitura feita: fecha a página e devolve a memória. À mostra, fica como está.
  self.rest = () => { if (alive() && !win.isVisible() && !pin) drop(); };
  self.finish = () => { if (self.visible()) { win.hide(); self.rest(); } }; // entrou: a janela sai da frente
  self.visible = () => alive() && win.isVisible();
  self.close = () => drop();
  self.logout = async () => { drop(); await ses().clearStorageData(); self.user = null; setLogin(false); };
  self.quit = () => { quitting = true; };
  self.testHooks = { heal, watch, state: () => ({ fails, loadedAt, nextReload }) };
  return self;
}
module.exports = { createSite };
