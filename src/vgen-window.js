// VGen window: keeps the login, reads the notifications and listens to the chat. Only exists if there is a VGen alert.
const { BrowserWindow, session } = require('electron');
const { SourceError } = require('./core/http');
const { readChatFrame, readChannels, listOf } = require('./sources/vgen');
const { readWaits, clearWaits } = require('./core/vgen-waits');
const URL_HOME = 'https://vgen.co/', URL_WORK = 'https://vgen.co/creator/commissions';
const API = 'https://api.vgen.co';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function createVgen({ store, icon, onMessage, onChange, onClosed = () => {}, onChats = () => {}, log }) {
  let win = null, clientId = null, quitting = false, cookiesReady = false, reading = false;
  let page = {}; // what already happened on the open page: { loaded, api, chat, list } (times) and lists (conversations downloading)
  const alive = () => !!(win && !win.isDestroyed());
  const until = async (test, ms) => { const end = Date.now() + ms; while (alive() && !test() && Date.now() < end) await sleep(250); };
  const self = { loggedIn: store.state.vgen.loggedIn ?? (store.state.vgen.initialized ? true : null) };
  const setLogin = (v) => { if (self.loggedIn !== v) { self.loggedIn = v; store.state.vgen.loggedIn = v; store.saveState(); onChange(); } }; // remembered: the page only opens when it is time to check

  // VGen's login is a session cookie, which Electron discards when the app closes.
  // It gets a 30-day expiry, as browsers do in "continue where you left off".
  function keepLogin(ses) {
    if (cookiesReady) return;
    cookiesReady = true;
    ses.cookies.on('changed', (_e, c, _cause, removed) => {
      if (removed || !c.session || !/(^|\.)vgen\.co$/.test(c.domain)) return;
      ses.cookies.set({
        url: `https://${c.domain.replace(/^\./, '')}${c.path}`, name: c.name, value: c.value, path: c.path,
        ...(c.hostOnly ? {} : { domain: c.domain }), secure: c.secure, httpOnly: c.httpOnly, sameSite: c.sameSite,
        expirationDate: Date.now() / 1000 + 30 * 86400,
      }).then(() => ses.cookies.flushStore()).catch((e) => log('Não consegui guardar um cookie do VGen:', e.message));
    });
  }

  function ensure() {
    if (win && !win.isDestroyed()) return win;
    const ses = session.fromPartition('persist:vgen');
    keepLogin(ses);
    // While hidden, the page doesn't need pictures, videos or fonts.
    ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: /^(image|media|font)$/.test(d.resourceType) && !!win && !win.isDestroyed() && !win.isVisible() }));
    ses.setUserAgent(ses.getUserAgent().replace(/\s?Electron\/\S+/, '').replace(/\s?(vgen-notifier|VGen Notifier|Avisante|Vigia|Flare)\/\S+/gi, ''));
    win = new BrowserWindow({ width: 1100, height: 800, show: false, title: 'VGen', icon, autoHideMenuBar: true, webPreferences: { partition: 'persist:vgen', backgroundThrottling: false, contextIsolation: true, sandbox: true } });
    const wc = win.webContents;
    wc.setAudioMuted(true);
    win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); self.status().then(() => { self.rest(); onClosed(); }); } });
    // With the window visible, checks the login every 2 s: signing in is confirmed without any click.
    let poll = null;
    win.on('show', () => { clearInterval(poll); poll = setInterval(() => { if (!win || win.isDestroyed() || !win.isVisible()) return clearInterval(poll); self.status(); }, 2000); });
    win.on('hide', () => clearInterval(poll));
    wc.on('did-navigate-in-page', () => self.status());
    wc.on('did-navigate', () => { page = {}; });
    wc.on('did-finish-load', () => { page.loaded = Date.now(); self.status(); });
    win.on('page-title-updated', (e) => e.preventDefault());
    wc.on('will-prevent-unload', (e) => e.preventDefault());
    wc.on('render-process-gone', (_e, d) => { log('A página do VGen caiu:', d.reason); setTimeout(() => win && !win.isDestroyed() && win.loadURL(URL_HOME).catch(() => {}), 5000); });
    // Google or Discord login opens in a child window, and only with the window visible.
    wc.setWindowOpenHandler(({ url }) => (win.isVisible() && /^https:/.test(url)
      ? { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { partition: 'persist:vgen', sandbox: true } } } : { action: 'deny' }));
    attach(wc);
    win.loadURL(URL_HOME).catch(() => {});
    return win;
  }
  // What arrived while the page was closed: first from the conversations (with name and text); without them, the unread total.
  let batch = null, bodies = [], work = null; // work: answers collected while the commissions page is open
  const flush = () => { const b = batch; batch = null; bodies = []; if (b) (b.named.length ? b.named.slice(-10) : b.total ? [b.total] : []).forEach(onMessage); };
  function attach(wc) {
    const dbg = wc.debugger, lists = new Map();
    try { dbg.attach('1.3'); } catch (e) { return log('Não consegui escutar o chat do VGen:', e.message); }
    dbg.sendCommand('Network.enable').catch(() => {});
    dbg.on('message', (_e, method, p) => {
      if (work && method === 'Network.loadingFailed') work.ids.delete(p.requestId);
      if (method === 'Network.requestWillBeSent' && p.request.url.startsWith(API)) {
        for (const [k, v] of Object.entries(p.request.headers || {})) if (k.toLowerCase() === 'v-client-id' && v) { clientId = v; page.api ||= Date.now(); }
      } else if (method === 'Network.webSocketFrameReceived') {
        const raw = p.response?.payloadData;
        if (!raw || !raw.includes('"type"')) return;
        let ev; try { ev = JSON.parse(raw); } catch { return; }
        page.chat ||= Date.now();
        clearWaits(ev, store.state.vgen);
        const item = readChatFrame(ev, store.state.vgen);
        if (ev.type === 'message.new' && ev.message?.created_at) store.state.vgen.chatAt = Math.max(store.state.vgen.chatAt || 0, +new Date(ev.message.created_at) || 0);
        store.saveState();
        if (item) { if (batch && /^lote-/.test(item.id)) batch.total = item; else onMessage(item); }
      } else if (method === 'Network.responseReceived' && /stream-io-api\.com\/channels\b/.test(p.response?.url || '')) { lists.set(p.requestId, page); page.lists = (page.lists || 0) + 1; }
      else if (work && method === 'Network.responseReceived' && p.response?.url.startsWith(API) && p.response.status === 200 && /json/.test(p.response.mimeType || '')) work.ids.set(p.requestId, p.response.url.slice(API.length));
      else if (work && method === 'Network.loadingFinished' && work.ids.has(p.requestId)) {
        const to = work, path = to.ids.get(p.requestId); to.ids.delete(p.requestId); to.pending++;
        dbg.sendCommand('Network.getResponseBody', { requestId: p.requestId }).then((r) => { if (r.body.length < 8e6) to.got.push({ path, body: JSON.parse(r.base64Encoded ? Buffer.from(r.body, 'base64').toString() : r.body) }); }).catch(() => {}).finally(() => { to.pending--; to.last = Date.now(); });
      }
      else if (method === 'Network.loadingFailed' && lists.has(p.requestId)) { lists.get(p.requestId).lists--; lists.delete(p.requestId); }
      else if (method === 'Network.loadingFinished' && lists.has(p.requestId)) {
        const from = lists.get(p.requestId); lists.delete(p.requestId); from.lists--; from.list ||= Date.now();
        bodies.push(dbg.sendCommand('Network.getResponseBody', { requestId: p.requestId }).then((r) => {
          const chats = JSON.parse(r.base64Encoded ? Buffer.from(r.body, 'base64').toString() : r.body), got = readChannels(chats, store.state.vgen), waits = readWaits(chats, store.state.vgen);
          store.saveState(); if (waits) onChats();
          if (batch) batch.named.push(...got); else got.forEach(onMessage);
        }).catch(() => {}));
      }
    });
  }
  async function ask() {
    const js = `fetch(${JSON.stringify(API + '/user/notifications/latest?notificationCategory=ALL')},{credentials:'include',headers:${JSON.stringify(clientId ? { 'v-client-id': clientId } : {})}})
      .then(async r=>({status:r.status,body:await r.json().catch(()=>null)})).catch(e=>({status:-1}))`;
    // Through the page frame: the other way waits for the whole page to finish loading.
    return Promise.race([(async () => win.webContents.mainFrame.executeJavaScript(js, true))().catch(() => ({ status: -1 })), sleep(30000).then(() => ({ status: -1 }))]);
  }
  self.notifications = async () => { reading = true; try { return await read(); } finally { reading = false; } };
  // VGen is slow to open: up to 90 s for the HTML, 45 s for the site to start working and 20 s for the chat. Each wait ends as soon as possible.
  async function read() {
    const fresh = !alive();
    batch = { named: [], total: null }; bodies = [];
    ensure();
    const inUse = win.isVisible(); // no reload while the user is using it
    if (!inUse) {
      const done = new Promise((res, rej) => {
        const wc = win.webContents;
        const t = setTimeout(() => end(rej), 90000);
        const ok = () => end(res);
        const bad = (_e, code, _d, _u, main) => { if (main && code !== -3) end(rej); };
        function end(fn) { clearTimeout(t); wc.off('dom-ready', ok); wc.off('did-fail-load', bad); fn(new SourceError('network', 'Não consegui abrir o VGen.')); }
        wc.on('dom-ready', ok); wc.on('did-fail-load', bad);
      });
      if (!fresh) win.loadURL(URL_HOME).catch(() => {});
      await done.catch((e) => { batch = null; throw e; });
      // Ready = the site made its first call, or everything loaded and 6 s passed.
      await until(() => page.api || (page.loaded && Date.now() - page.loaded > 6000), 45000);
    }
    let r = await ask();
    // A bad answer right at the start may just be the site renewing the login: insist before calling it signed out.
    for (let i = 0; i < 2 && r.status !== 200 && !inUse && alive(); i++) { await sleep(r.status === -1 ? 3000 : 6000); if (alive()) r = await ask(); }
    if (r.status === 200 && !inUse) {
      await until(() => (page.chat && page.list && !page.lists) || (!page.lists && Math.min(page.chat || Infinity, page.list || Infinity) < Date.now() - 6000), 20000);
      await sleep(1500);
    }
    await Promise.race([Promise.all(bodies), sleep(3000)]);
    flush();
    if (r.status === 401 || r.status === 403) { setLogin(false); throw new SourceError('auth', 'Você saiu do VGen.'); }
    if (r.status === -1) throw new SourceError('network', 'Sem conexão com o VGen.');
    if (r.status !== 200) throw new SourceError('api', `O VGen respondeu com erro ${r.status}.`);
    setLogin(true);
    const list = listOf(r.body);
    if (!list) throw new SourceError('api', 'Não entendi as notificações do VGen. O site pode ter mudado.');
    return list;
  }
  // The artist's commissions: opens the site's own page and keeps the answers it receives. Nothing is clicked or sent.
  // null = the user is using the window.
  self.commissions = async () => {
    ensure();
    if (win.isVisible()) return null;
    const mine = work = { ids: new Map(), got: [], pending: 0, last: 0 };
    reading = true;
    try {
      let failed = false; win.loadURL(URL_WORK).catch((e) => { if (e.code !== 'ERR_ABORTED') failed = true; });
      const has = () => mine.got.some((b) => /commission/i.test(b.path));
      await until(() => failed || (has() && !mine.pending && !mine.ids.size && Date.now() - mine.last > 2500), 60000);
      if (failed || !mine.got.length) throw new SourceError('network', 'Não consegui abrir o VGen.');
      return mine.got;
    } finally { if (work === mine) work = null; reading = false; }
  };
  self.status = async () => {
    if (!alive() || !win.webContents.mainFrame.url.startsWith('http') || (win.webContents.isLoading() && !win.isVisible())) return self.loggedIn;
    const r = await ask();
    // "No" only counts with the page idle and outside a read: while opening, the login may still be renewing.
    if (r.status === 200) setLogin(true); else if ((r.status === 401 || r.status === 403) && !reading && alive() && !win.webContents.isLoading()) setLogin(false);
    return self.loggedIn;
  };
  self.finish = () => { if (self.visible()) { win.hide(); self.rest(); } };
  self.visible = () => !!(win && !win.isDestroyed() && win.isVisible());
  self.open = () => { ensure(); win.show(); win.focus(); };
  self.logout = async () => { self.close(); await session.fromPartition('persist:vgen').clearStorageData(); setLogin(false); };
  self.close = () => { if (win && !win.isDestroyed()) win.destroy(); win = null; };
  self.rest = () => { if (win && !win.isDestroyed() && !win.isVisible()) self.close(); };
  self.ensureForTest = ensure;
  self.quit = () => { quitting = true; };
  return self;
}
module.exports = { createVgen };
