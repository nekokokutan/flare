// fetch com tempo limite e erros que a tela consegue explicar.
class SourceError extends Error {
  // kind: 'auth' (precisa reconectar), 'input' (perfil errado), 'network', 'limit', 'billing', 'api'
  constructor(kind, message) { super(message); this.kind = kind; }
}
const TIMEOUT = 20000;
const MAX_BODY = 6 * 1024 * 1024;

async function request(ctx, url, opts = {}) {
  let res;
  let text;
  try {
    res = await ctx.fetch(url, { ...opts, signal: AbortSignal.timeout(opts.timeout || TIMEOUT) });
    text = await res.text();
  } catch (e) {
    throw new SourceError('network', e.name === 'TimeoutError' ? 'O site demorou demais para responder.' : 'Sem conexão com o site.');
  }
  if (text.length > MAX_BODY) throw new SourceError('api', 'A resposta do site é grande demais.');
  return { status: res.status, ok: res.ok, text, headers: res.headers, url: res.url || url };
}
async function getJson(ctx, url, opts) {
  const r = await request(ctx, url, opts);
  let body = null;
  try { body = JSON.parse(r.text); } catch {}
  return { ...r, body };
}
const decode = (s) => String(s || '')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const stripHtml = (s) => decode(decode(s).replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/\n{3,}/g, '\n\n').trim();
module.exports = { SourceError, request, getJson, decode, stripHtml };
