// A hidden page opened with the user's own login (X, Instagram, Twitch, YouTube Studio).
// The site updates itself; the app only looks at what is on the page, with the generic reader in scan.js.
// A watchdog looks after the page: if it freezes, stops showing signs of life or grows too much, it reloads,
// waiting longer between attempts, and only complains if it stays broken.
const { app, BrowserWindow, session } = require('electron');
const { SourceError } = require('./core/http');
const { scanPage } = require('./sources/scan');
const { T } = require('./ui/i18n');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIN = 60000;

const PIN_TIP = 'Digite o código do chat. Sem ele, os avisos de DM ficam parados.';

function createSite({ id, name, site, icon, onChange, onHint, onPin = () => {}, onClosed = () => {}, log, now = Date.now, ghost = false }) {
  const fem = id === 'twitch', dname = (fem ? 'da ' : 'do ') + name, oname = (fem ? 'a ' : 'o ') + name; // Portuguese contraction: "da Twitch", "do X"
  let win = null, quitting = false, hooked = false, timer = null, ticks = 0;
  let loadedAt = 0, loadedReal = 0, loadStarted = 0, lastNet = 0, lastLife = 0, lastSig = null, frozenSince = 0, nextReload = 0, lastHint = 0, fails = 0, wanted = null, pin = null;
  let domAt = 0;
  const lists = {}; // address -> { miss, probes }: the last list read there, in memory only
  const self = { loggedIn: null, user: null, health: { ok: true } };
  const ses = () => session.fromPartition('persist:' + id);
  const alive = () => !!(win && !win.isDestroyed());
  // Runs in the page without waiting for its slow parts, and gives up after 15 s: a frozen page can't hold up the others.
  const run = (code) => { let t; return Promise.race([(async () => win.webContents.mainFrame.executeJavaScript(code, true))().catch(() => null), new Promise((r) => { t = setTimeout(r, 15000, null); })]).finally(() => clearTimeout(t)); };
  const scan = () => run(`(${scanPage})()`);
  const setLogin = (v) => { if (self.loggedIn !== v) { self.loggedIn = v; onChange(); } };
  const out = async () => { if (site.probe) await ses().cookies.remove(`https://${site.domain}/`, site.cookie).catch(() => {}); setLogin(false); };
  const cookie = async (n) => (await ses().cookies.get({ domain: site.domain, name: n }))[0];

  // Site without a login cookie (Telegram): checks the page and leaves our own mark in place of the cookie.
  async function probe() {
    if (!site.probe || !alive() || !loadedAt) return;
    const inside = await run(site.probe);
    if (inside && !(await cookie(site.cookie))) await ses().cookies.set({ url: `https://${site.domain}/`, name: site.cookie, value: '1', secure: true, expirationDate: Date.now() / 1000 + 390 * 86400 }).catch(() => {});
  }
  // Signed in? The login cookie only has to exist; its value is never read. On Twitch, the "login" cookie is just the user name.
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
    // While hidden, the page doesn't need to download pictures or videos.
    ses().webRequest.onBeforeRequest((d, cb) => cb({ cancel: (d.resourceType === 'image' || d.resourceType === 'media' || d.resourceType === 'font') && alive() && !win.isVisible() }));
    ses().webRequest.onCompleted(() => { lastNet = now(); });
    ses().cookies.on('changed', (_e, c, _cause, removed) => {
      if (c.name !== site.cookie) return;
      if (removed) setTimeout(() => self.status(), 1000); // replacing the cookie also goes through here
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
    // Records the time of each page change: the "sign of life" the watchdog checks.
    run('window.__avm||(window.__avm=Date.now(),new MutationObserver(()=>{window.__avm=Date.now()}).observe(document,{subtree:true,childList:true,characterData:true}))');
  }
  // The list seen here before is gone. Really empty, or did the site change? Only complains with proof, 3 reads in a row:
  // the previous items are still written on the page (unreadable now) or the page opened blank.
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

  // Reloads calmly: waits 1, 2, 4, 8… up to 60 min between attempts. After 3 without improvement, shows the problem.
  function heal(why) {
    if (now() < nextReload) return;
    fails++;
    nextReload = now() + Math.min(60, 2 ** (fails - 1)) * MIN;
    if (fails >= 3) { self.health = { ok: false, why }; onChange(); }
    log(`Guia do ${name}: ${why}. Recarregando (tentativa ${fails}).`);
    if (frozenSince) return drop(); // frozen for good: close and open from scratch on the next read
    load();
  }
  const healthy = () => { if (fails || !self.health.ok) { fails = 0; nextReload = 0; self.health = { ok: true }; onChange(); } };

  async function watch() {
    if (!alive()) return;
    // While visible, the user is using it: only checks the login every 2 s, to confirm it without any click.
    if (win.isVisible()) { self.status(); return pin ? pinWatch() : undefined; }
    if (++ticks % 7) return; // while hidden, the watchdog runs every 14 s
    const t = now();
    if (frozenSince && t - frozenSince > 20000) return heal('a página travou');
    if (!loadedAt) { if (loadStarted && t - loadStarted > 90000) heal('a página não terminou de abrir'); return; }
    const r = await scan();
    if (!alive()) return;
    if (!r) return heal('a página não respondeu');
    lastLife = Math.max(lastLife, r.life || 0, lastNet);
    if (r.loggedOut) return out();
    const sig = `${r.title}|${r.badges.map((b) => b.n).join()}|${r.items.slice(0, 3).map((i) => i.key).join('|')}`;
    // Something changed: check now, without waiting for the round. At most every 45 s, so a restless page doesn't become hammering.
    if (lastSig === null) lastSig = sig;
    else if (sig !== lastSig && t - lastHint > 45000) { lastHint = t; lastSig = sig; onHint(); }
    if (r.items.length || r.badges.length) healthy();
    if (t - lastLife > (site.staleMinutes || 30) * MIN) return heal('a página parou de dar sinal de vida');
    if (t - loadedAt > 6 * 60 * MIN) return load(); // every 6 h, a routine reload
    if (ticks % 98 === 0) { // memory, every ~3 min
      const pid = win.webContents.getOSProcessId();
      const m = app.getAppMetrics().find((x) => x.pid === pid);
      if (m && m.memory.workingSetSize > 900 * 1024) heal('a página estava usando memória demais');
    }
  }

  // Banner at the top of the page, made with CSS only: changes nothing on the site.
  const tip = () => win.webContents.insertCSS(`html::before{content:"${T(PIN_TIP)}";position:fixed;z-index:2147483647;top:0;left:0;right:0;padding:12px 16px;text-align:center;font:600 14px/20px "Segoe UI",sans-serif;color:#231300;background:#f7a02b}`).catch(() => {});
  // Chat code screen: opens, waits for the user to type and closes by itself. If forgotten, closes after 5 min so other alerts resume.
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

  // list: only valid with the list on the page (the menu numbers appear before it).
  // maxAge: if the page was opened longer ago than this, reload before reading.
  self.read = async (url = home(), { list = false, maxAge = 0 } = {}) => {
    if (!(await self.status()) || !url) throw new SourceError('auth', `Entre ${fem ? "na" : "no"} ${name} em Contas.`);
    if (!self.health.ok) throw new SourceError('api', `A página ${dname} parou de responder (${self.health.why}). O Flare está tentando de novo sozinho.`);
    const fresh = !alive();
    ensure(url);
    if (win.isVisible()) throw new SourceError('network', `A janela ${dname} está aberta. Os avisos voltam quando você fechar.`);
    if (!fresh && (wanted !== url || (maxAge && loadedAt && Date.now() - loadedReal > maxAge))) load(url);
    let last = '', steady = Date.now();
    const end = Date.now() + (list ? 45000 : 30000); // real-time wait (the watchdog clock may differ in tests)
    while (Date.now() < end) {
      if (!loadedAt && domAt && Date.now() - domAt > 12000) landed(); // the content is already there; a slow part (ad, counter) doesn't hold up the read
      const since = loadedAt ? Date.now() - loadedReal : 0;
      if (loadedAt && since > 2500) {
        const r = await scan();
        if (r && r.loggedOut) { await out(); throw new SourceError('auth', `${fem ? "A" : "O"} ${name} pediu para entrar de novo. Abra em Contas.`); }
        // Conversations: wait until the list stops changing, since it arrives in pieces.
        const keys = r && r.items[0]?.dm ? r.items.map((i) => i.key).join('|') : '', same = !keys || keys === last;
        if (!same) steady = Date.now();
        last = keys;
        // The chat shows the saved list first and only then fetches what arrived: allow time for that.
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
  // Read done: close the page and release the memory. While visible, it stays.
  self.rest = () => { if (alive() && !win.isVisible() && !pin) drop(); };
  self.finish = () => { if (self.visible()) { win.hide(); self.rest(); } }; // signed in: the window gets out of the way
  self.visible = () => alive() && win.isVisible();
  self.close = () => drop();
  self.logout = async () => { drop(); await ses().clearStorageData(); self.user = null; setLogin(false); };
  self.quit = () => { quitting = true; };
  self.testHooks = { heal, watch, state: () => ({ fails, loadedAt, nextReload }) };
  return self;
}
module.exports = { createSite };
