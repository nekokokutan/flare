// Uma página aberta e escondida com o login da própria pessoa (X, Instagram, Twitch, YouTube Studio).
// O site se atualiza sozinho; o app só olha o que está na tela, com a leitura genérica de scan.js.
// Um vigia cuida da guia: se ela travar, parar de dar sinal de vida ou crescer demais, recarrega sozinha,
// com espera cada vez maior entre tentativas, e só reclama se continuar quebrada.
const { app, BrowserWindow, session } = require('electron');
const { SourceError } = require('./core/http');
const { scanPage } = require('./sources/scan');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIN = 60000;

function createSite({ id, name, site, icon, onChange, onHint, log, now = Date.now }) {
  const fem = id === 'twitch', dname = (fem ? 'da ' : 'do ') + name, oname = (fem ? 'a ' : 'o ') + name; // "da Twitch", "do X"
  let win = null, quitting = false, hooked = false, timer = null, ticks = 0;
  let loadedAt = 0, loadedReal = 0, loadStarted = 0, lastNet = 0, lastLife = 0, lastSig = null, frozenSince = 0, nextReload = 0, lastHint = 0, fails = 0, wanted = null;
  const self = { loggedIn: null, user: null, health: { ok: true } };
  const ses = () => session.fromPartition('persist:' + id);
  const alive = () => !!(win && !win.isDestroyed());
  const setLogin = (v) => { if (self.loggedIn !== v) { self.loggedIn = v; onChange(); } };
  const cookie = async (n) => (await ses().cookies.get({ domain: site.domain, name: n }))[0];

  // Está logado? Basta o cookie de login existir; o valor não é lido. Na Twitch, o cookie "login" é só o nome de usuário.
  self.status = async () => {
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
    ses().webRequest.onBeforeRequest((d, cb) => cb({ cancel: (d.resourceType === 'image' || d.resourceType === 'media') && alive() && !win.isVisible() }));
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
    wc.setAudioMuted(true);
    win.on('close', (e) => { if (quitting) return; e.preventDefault(); win.hide(); self.status().then(() => load(home() || wanted)); });
    win.on('page-title-updated', (e) => e.preventDefault());
    wc.on('will-prevent-unload', (e) => e.preventDefault());
    wc.on('did-start-loading', () => { loadStarted = now(); });
    wc.on('did-finish-load', () => {
      loadedAt = lastLife = now(); loadedReal = Date.now();
      // Marca a hora de cada mudança na página: é o "sinal de vida" que o vigia confere.
      wc.executeJavaScript('window.__avm||(window.__avm=Date.now(),new MutationObserver(()=>{window.__avm=Date.now()}).observe(document,{subtree:true,childList:true,characterData:true}))', true).catch(() => {});
    });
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
  function drop() {
    clearInterval(timer); timer = null;
    if (alive()) win.destroy();
    win = null; loadedAt = 0; lastSig = null; frozenSince = 0;
  }
  function load(url = wanted || home()) { if (alive() && url) { loadedAt = 0; lastSig = null; wanted = url; win.loadURL(url).catch(() => {}); } }

  // Recarrega com calma: espera 1, 2, 4, 8… até 60 min entre tentativas. Depois de 3 sem melhora, mostra o problema.
  function heal(why) {
    if (now() < nextReload) return;
    fails++;
    nextReload = now() + Math.min(60, 2 ** (fails - 1)) * MIN;
    if (fails >= 3) { self.health = { ok: false, why }; onChange(); }
    log(`Vigia do ${name}: ${why}. Recarregando (tentativa ${fails}).`);
    if (frozenSince) return drop(); // travada de vez: fecha e abre do zero na próxima leitura
    load();
  }
  const healthy = () => { if (fails || !self.health.ok) { fails = 0; nextReload = 0; self.health = { ok: true }; onChange(); } };

  async function watch() {
    if (!alive()) return;
    // À mostra, a pessoa está usando: só confere o login a cada 2 s, para dizer "deu certo" sem ela clicar em nada.
    if (win.isVisible()) { self.status(); return; }
    if (++ticks % 7) return; // escondida, o vigia passa a cada 14 s
    const t = now();
    if (frozenSince && t - frozenSince > 20000) return heal('a página travou');
    if (!loadedAt) { if (loadStarted && t - loadStarted > 90000) heal('a página não terminou de abrir'); return; }
    const r = await win.webContents.executeJavaScript(`(${scanPage})()`, true).catch(() => null);
    if (!alive()) return;
    if (!r) return heal('a página não respondeu');
    lastLife = Math.max(lastLife, r.life || 0, lastNet);
    if (r.loggedOut) return setLogin(false);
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

  // list: só serve com a lista na tela (os números do menu aparecem antes dela).
  // maxAge: se a página foi aberta há mais tempo que isso, recarrega antes de ler.
  self.read = async (url = home(), { list = false, maxAge = 0 } = {}) => {
    if (!(await self.status()) || !url) throw new SourceError('auth', `Entre ${fem ? "na" : "no"} ${name} em Contas.`);
    if (!self.health.ok) throw new SourceError('api', `A página ${dname} parou de responder (${self.health.why}). O Vigia está tentando de novo sozinho.`);
    const fresh = !alive();
    ensure(url);
    if (win.isVisible()) throw new SourceError('network', `A janela ${dname} está aberta. Os avisos voltam quando você fechar.`);
    if (!fresh && (wanted !== url || (maxAge && loadedAt && Date.now() - loadedReal > maxAge))) load(url);
    const end = Date.now() + 30000; // espera em tempo real (o relógio do vigia pode ser outro nos testes)
    while (Date.now() < end) {
      const since = loadedAt ? Date.now() - loadedReal : 0;
      if (loadedAt && since > 2500) {
        const r = await win.webContents.executeJavaScript(`(${scanPage})()`, true).catch(() => null);
        if (r && r.loggedOut) { setLogin(false); throw new SourceError('auth', `${fem ? "A" : "O"} ${name} pediu para entrar de novo. Abra em Contas.`); }
        if (r && (r.items.length || r.locked || (!list && r.badges.length) || since > (list ? 20000 : 12000))) { if (r.items.length || r.badges.length) healthy(); return r; }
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
    win.show(); win.focus();
  };
  self.visible = () => alive() && win.isVisible();
  self.close = () => drop();
  self.logout = async () => { drop(); await ses().clearStorageData(); self.user = null; setLogin(false); };
  self.quit = () => { quitting = true; };
  self.testHooks = { heal, watch, state: () => ({ fails, loadedAt, nextReload }) };
  return self;
}
module.exports = { createSite };
