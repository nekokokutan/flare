// Janela do VGen: guarda o login, lê as notificações e escuta o chat. Só existe se houver aviso do VGen.
const { BrowserWindow, session } = require('electron');
const { SourceError } = require('./core/http');
const { readChatFrame, readChannels } = require('./sources/vgen');
const URL_HOME = 'https://vgen.co/';
const API = 'https://api.vgen.co';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function createVgen({ store, icon, onMessage, onChange, onClosed = () => {}, log }) {
  let win = null, clientId = null, quitting = false, cookiesReady = false;
  const self = { loggedIn: store.state.vgen.loggedIn ?? (store.state.vgen.initialized ? true : null) };
  const setLogin = (v) => { if (self.loggedIn !== v) { self.loggedIn = v; store.state.vgen.loggedIn = v; store.saveState(); onChange(); } }; // lembrado: a página só abre na hora de conferir

  // O login do VGen vem num cookie "de sessão", que o Electron joga fora ao fechar o app.
  // Damos 30 dias de validade a ele, como o navegador faz em "continuar de onde parei".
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
    // Escondida, a página não precisa de fotos, vídeos nem fontes.
    ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: /^(image|media|font)$/.test(d.resourceType) && !!win && !win.isDestroyed() && !win.isVisible() }));
    ses.setUserAgent(ses.getUserAgent().replace(/\s?Electron\/\S+/, '').replace(/\s?(vgen-notifier|VGen Notifier|Avisante|Vigia|Flare)\/\S+/gi, ''));
    win = new BrowserWindow({ width: 1100, height: 800, show: false, title: 'VGen', icon, autoHideMenuBar: true, webPreferences: { partition: 'persist:vgen', backgroundThrottling: false, contextIsolation: true, sandbox: true } });
    const wc = win.webContents;
    wc.setAudioMuted(true);
    win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); self.status().then(() => { self.rest(); onClosed(); }); } });
    // Com a janela à mostra, confere o login a cada 2 s: quem entra vê o "deu certo" sem clicar em nada.
    let poll = null;
    win.on('show', () => { clearInterval(poll); poll = setInterval(() => { if (!win || win.isDestroyed() || !win.isVisible()) return clearInterval(poll); self.status(); }, 2000); });
    win.on('hide', () => clearInterval(poll));
    wc.on('did-navigate-in-page', () => self.status());
    wc.on('did-finish-load', () => self.status());
    win.on('page-title-updated', (e) => e.preventDefault());
    wc.on('will-prevent-unload', (e) => e.preventDefault());
    wc.on('render-process-gone', (_e, d) => { log('A página do VGen caiu:', d.reason); setTimeout(() => win && !win.isDestroyed() && win.loadURL(URL_HOME).catch(() => {}), 5000); });
    // Login por Google ou Discord abre em janela filha, e só com a janela à mostra.
    wc.setWindowOpenHandler(({ url }) => (win.isVisible() && /^https:/.test(url)
      ? { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { partition: 'persist:vgen', sandbox: true } } } : { action: 'deny' }));
    attach(wc);
    win.loadURL(URL_HOME).catch(() => {});
    return win;
  }
  // O que chegou com a página fechada: primeiro pelas conversas (com nome e texto); sem elas, vale o total de não lidas.
  let batch = null, bodies = [];
  const flush = () => { const b = batch; batch = null; bodies = []; if (b) (b.named.length ? b.named.slice(-10) : b.total ? [b.total] : []).forEach(onMessage); };
  function attach(wc) {
    const dbg = wc.debugger, lists = new Map();
    try { dbg.attach('1.3'); } catch (e) { return log('Não consegui escutar o chat do VGen:', e.message); }
    dbg.sendCommand('Network.enable').catch(() => {});
    dbg.on('message', (_e, method, p) => {
      if (method === 'Network.requestWillBeSent' && p.request.url.startsWith(API)) {
        for (const [k, v] of Object.entries(p.request.headers || {})) if (k.toLowerCase() === 'v-client-id' && v) clientId = v;
      } else if (method === 'Network.webSocketFrameReceived') {
        const raw = p.response?.payloadData;
        if (!raw || !raw.includes('"type"')) return;
        let ev; try { ev = JSON.parse(raw); } catch { return; }
        const item = readChatFrame(ev, store.state.vgen);
        if (ev.type === 'message.new' && ev.message?.created_at) store.state.vgen.chatAt = Math.max(store.state.vgen.chatAt || 0, +new Date(ev.message.created_at) || 0);
        store.saveState();
        if (item) { if (batch && /^lote-/.test(item.id)) batch.total = item; else onMessage(item); }
      } else if (method === 'Network.responseReceived' && /stream-io-api\.com\/channels\b/.test(p.response?.url || '')) lists.set(p.requestId, 1);
      else if (method === 'Network.loadingFinished' && lists.delete(p.requestId)) {
        bodies.push(dbg.sendCommand('Network.getResponseBody', { requestId: p.requestId }).then((r) => {
          const got = readChannels(JSON.parse(r.base64Encoded ? Buffer.from(r.body, 'base64').toString() : r.body), store.state.vgen);
          store.saveState();
          if (batch) batch.named.push(...got); else got.forEach(onMessage);
        }).catch(() => {}));
      }
    });
  }
  async function ask() {
    const js = `fetch(${JSON.stringify(API + '/user/notifications/latest?notificationCategory=ALL')},{credentials:'include',headers:${JSON.stringify(clientId ? { 'v-client-id': clientId } : {})}})
      .then(async r=>({status:r.status,body:await r.json().catch(()=>null)})).catch(e=>({status:-1}))`;
    return Promise.race([win.webContents.executeJavaScript(js, true).catch(() => ({ status: -1 })), sleep(20000).then(() => ({ status: -1 }))]);
  }
  self.notifications = async () => {
    const fresh = !win || win.isDestroyed();
    batch = { named: [], total: null };
    ensure();
    const inUse = win.isVisible(); // não recarrega enquanto a pessoa está usando
    if (!inUse) {
      const done = new Promise((res, rej) => {
        const wc = win.webContents;
        const t = setTimeout(() => end(rej), 45000);
        const ok = () => end(res);
        const bad = (_e, code, _d, _u, main) => { if (main && code !== -3) end(rej); };
        function end(fn) { clearTimeout(t); wc.off('did-finish-load', ok); wc.off('did-fail-load', bad); fn(new SourceError('network', 'Não consegui abrir o VGen.')); }
        wc.on('did-finish-load', ok); wc.on('did-fail-load', bad);
      });
      if (!fresh) win.loadURL(URL_HOME).catch(() => {});
      await done.catch((e) => { batch = null; throw e; });
      await sleep(6000); // o site abre o chat e faz as próprias chamadas
    }
    const r = await ask();
    await Promise.race([Promise.all(bodies), sleep(3000)]);
    flush();
    if (r.status === 401 || r.status === 403) { setLogin(false); throw new SourceError('auth', 'Você saiu do VGen. Entre de novo em Contas.'); }
    if (r.status === -1) throw new SourceError('network', 'Sem conexão com o VGen.');
    if (r.status !== 200 || !Array.isArray(r.body)) throw new SourceError('api', `O VGen respondeu com erro ${r.status}.`);
    setLogin(true);
    return r.body;
  };
  self.status = async () => {
    if (!win || win.isDestroyed() || win.webContents.isLoading()) return self.loggedIn;
    const r = await ask();
    if (r.status === 200) setLogin(true); else if (r.status === 401 || r.status === 403) setLogin(false);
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
