// Alert inside the stream: a local page to add as an OBS browser source, with the user's own art.
// Only this PC answers (127.0.0.1), the link carries a random code, and it starts off.
// Private messages, e-mails and DMs never go there: only public kinds of alert, and only their title.
const http = require('http'), crypto = require('crypto'), fs = require('fs'), path = require('path');
const { hideCodes } = require('./privacy');

// What the audience may see: things that happen in public. Anything else (dm, message, group, e-mail, a waiting client, a deadline, a shop sale, a watched page) stays off.
const PUBLIC = new Set(['follow', 'sub', 'bits', 'raid', 'live', 'video', 'short', 'post', 'comment', 'mention', 'like']);
// Each alert chooses whether it goes to the stream. Out of the box: the user's own followers, subs, bits and raids; everything else off.
const LIVE_DEF = new Set(['follow', 'sub', 'bits', 'raid']);
const liveOf = (key, ev) => PUBLIC.has(key) && (typeof ev?.live === 'boolean' ? ev.live : LIVE_DEF.has(key));
const ARTS = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
const ART_MAX = 8 * 1024 * 1024, CLIENTS = 8;
// The art is always one of these files in the data folder, wherever the setting came from (a hand-edited file, an old version).
const ART_NAME = /^arte-live\.(png|jpg|gif|webp)$/;
// Settings read from disk: anything odd goes back to the default, so a path never reaches the server.
function cleanLive(c) {
  const x = c && typeof c === 'object' ? c : {};
  const port = (v) => (Number.isInteger(v) && v >= 1024 && v <= 65535 ? v : 0);
  return { on: x.on === true, moved: port(x.moved), token: typeof x.token === 'string' && /^[\w-]{10,64}$/.test(x.token) ? x.token : '', port: port(x.port), art: typeof x.art === 'string' && ART_NAME.test(x.art) ? x.art : '' };
}
const newToken = () => crypto.randomBytes(18).toString('base64url');
const sameToken = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && y.length > 0 && crypto.timingSafeEqual(x, y); };
// The file really is the picture it says it is.
function artKind(buf) {
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (/^GIF8[79]a/.test(buf.subarray(0, 6).toString('latin1'))) return 'gif';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return '';
}
// Which alerts may appear, and how: title and network only, never the text.
// A comment or a mention only goes once reduced to who did it (named), never with what was said.
const NAME_ONLY = new Set(['comment', 'mention']);
function shareable(item, event) {
  if (!PUBLIC.has(event) || (NAME_ONLY.has(event) && item.named !== true)) return null;
  const title = hideCodes(String(item.title || ''), String(item.text || '')).slice(0, 140);
  return title ? { title, label: String(item.label || '').slice(0, 80), network: String(item.network || ''), color: /^#[0-9a-f]{6}$/i.test(item.color || '') ? item.color : '' } : null;
}

// cfg(): the live settings object ({ on, token, port, art }); save(): writes it; pagePath: the overlay page.
// onMoved(old, new): the saved port was taken and another one is in use, so the link in OBS stopped. Said until OBS opens the new link or the user dismisses it.
function createLive({ dir, cfg, save = () => {}, pagePath, log = () => {}, onViewers = () => {}, onMoved = () => {} }) {
  let server = null, port = 0;
  const clients = new Set();
  const hosts = () => [`127.0.0.1:${port}`, `localhost:${port}`];
  function handle(q, s) {
    const no = () => { s.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); s.end('Not found'); };
    // Only GET, only this PC's address (a site trying to reach it through another name gets nothing), only with the code.
    if (q.method !== 'GET' || !hosts().includes(String(q.headers.host || '').toLowerCase())) return no();
    const m = /^\/live\/([\w-]{10,64})(\/events|\/art)?\/?$/.exec(q.url.split('?')[0]);
    if (!m || !sameToken(m[1], cfg().token)) return no();
    const safe = { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' };
    if (!m[2]) {
      let html; try { html = fs.readFileSync(pagePath, 'utf8'); } catch { return no(); }
      s.writeHead(200, { ...safe, 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'" });
      return s.end(html);
    }
    if (m[2] === '/art') {
      const file = ART_NAME.test(cfg().art || '') && path.join(dir, cfg().art);
      if (!file || !fs.existsSync(file)) return no();
      s.writeHead(200, { ...safe, 'content-type': ARTS[path.extname(file).slice(1)] || 'application/octet-stream' });
      return fs.createReadStream(file).pipe(s);
    }
    if (clients.size >= CLIENTS) { s.writeHead(503, safe); return s.end(); }
    s.writeHead(200, { ...safe, 'content-type': 'text/event-stream; charset=utf-8', connection: 'keep-alive' });
    s.write(`retry: 3000\nevent: hello\ndata: ${JSON.stringify({ art: !!cfg().art })}\n\n`);
    const c = { s, token: cfg().token, beat: setInterval(() => s.write(': .\n\n'), 25000) };
    clients.add(c);
    if (cfg().moved) { cfg().moved = 0; save(); } // OBS has the new link
    onViewers(clients.size);
    q.on('close', () => { clearInterval(c.beat); if (clients.delete(c)) onViewers(clients.size); });
  }
  const drop = () => { for (const c of clients) { clearInterval(c.beat); c.s.end(); } clients.clear(); onViewers(0); };
  function listen(want) {
    return new Promise((resolve, reject) => {
      const srv = http.createServer(handle);
      srv.once('error', reject);
      srv.listen(want, '127.0.0.1', () => { srv.removeListener('error', reject); resolve(srv); });
    });
  }
  async function start() {
    const c = cfg();
    if (!c.token) { c.token = newToken(); save(); }
    if (server) return link();
    // The same port every time, so the link in OBS keeps working; if another program took it, a new one.
    try { server = await listen(c.port || 0); } catch (e) { if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') throw e; log('Porta do aviso na live ocupada, trocando:', c.port); server = await listen(0); }
    port = server.address().port;
    if (c.port !== port) { if (c.port) { c.moved = c.port; log('Aviso na live: porta', c.port, 'ocupada, agora', port); } c.port = port; save(); if (c.moved) onMoved(c.moved, port); }
    return link();
  }
  function stop() { drop(); if (server) { server.close(); server = null; } }
  // A new code: the old link stops working at once, also in a browser already open.
  function renew() { const c = cfg(); c.token = newToken(); c.moved = 0; save(); drop(); return link(); }
  const ack = () => { cfg().moved = 0; save(); };
  const link = () => (server ? `http://127.0.0.1:${port}/live/${cfg().token}` : '');
  // Sends to the open overlay pages. Returns how many received it.
  function send(item, event, { test = false } = {}) {
    if (!server || !cfg().on) return 0;
    const x = test ? item : shareable(item, event);
    if (!x) return 0;
    const line = `event: alert\ndata: ${JSON.stringify({ ...x, art: !!cfg().art })}\n\n`;
    let n = 0;
    for (const c of clients) if (sameToken(c.token, cfg().token)) { c.s.write(line); n++; }
    return n;
  }
  // Copies the picked picture into the data folder. Returns the file name.
  function setArt(file) {
    const st = fs.statSync(file);
    if (st.size > ART_MAX) throw Object.assign(new Error('Essa imagem é grande demais. Use uma de até 8 MB.'), { kind: 'input' });
    const buf = fs.readFileSync(file), kind = artKind(buf);
    if (!kind) throw Object.assign(new Error('Essa imagem não abriu. Use PNG, JPG, GIF ou WEBP.'), { kind: 'input' });
    const name = `arte-live.${kind}`;
    clearArt(name);
    fs.writeFileSync(path.join(dir, name), buf);
    cfg().art = name; save();
    return name;
  }
  function clearArt(keep = '') { for (const k of new Set(Object.keys(ARTS).map((e) => (e === 'jpeg' ? 'jpg' : e)))) { const f = `arte-live.${k}`; if (f !== keep) try { fs.unlinkSync(path.join(dir, f)); } catch {} } if (!keep) { cfg().art = ''; save(); } }
  return { start, stop, renew, ack, link, send, setArt, clearArt, get running() { return !!server; }, get viewers() { return clients.size; } };
}
module.exports = { createLive, shareable, artKind, cleanLive, liveOf, ART_NAME, PUBLIC, LIVE_DEF, newToken };
