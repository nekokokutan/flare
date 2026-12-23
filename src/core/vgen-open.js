// Artists whose commissions the user wants to catch open. Reads the public profile page, without any login.
const { SourceError, request } = require('./http');
// Order documented by VGen: the profile follows its most open service.
const OPEN = ['OPEN'], SHUT = ['WAITLIST', 'CLOSED', 'HIDDEN'];
const bad = (m) => new SourceError('input', m);
const RESERVED = /^(account|artists|artswap|authorize|booth-pal|cart|catalogue|category|challenge|commission|creator|for-artists|genies-gallery|login|my-orders|my-requests|portfolio|profile|redirect|saved|search|settings|shop|signup|timelapse|vsona)$/i;

function handleOf(input) {
  const s = String(input || '').trim(), m = /^(?:https?:\/\/)?(?:www\.)?vgen\.co\/@?([\w.-]{1,60})(?:[/?#].*)?$/i.exec(s) || /^@?([\w.-]{1,60})$/.exec(s);
  if (!m || RESERVED.test(m[1]) || /^(www\.)?vgen\.co$/i.test(m[1])) throw bad('Cole o link do artista no VGen ou o @ dele.');
  return m[1];
}
// { id, name, handle, avatar, state: 'open' | 'waitlist' | 'closed' | null }. null = the page doesn't say it clearly.
function readProfile(html) {
  const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html || '');
  let p; try { p = JSON.parse(m[1]).props.pageProps; } catch { return null; }
  const u = p?.user;
  if (!u || typeof u.userID !== 'string' || typeof u.username !== 'string') return null;
  const services = Array.isArray(p.services) ? p.services : null, seen = services && services.filter((s) => s && s.marketplaceVisibility !== 'HIDDEN').map((s) => s.status);
  const said = u.servicesStatus, any = !!seen && seen.some((s) => OPEN.includes(s));
  // Two places say it: the profile and its services. Only counts when they agree.
  const state = OPEN.includes(said) && any ? 'open' : SHUT.includes(said) && seen && !any ? (said === 'WAITLIST' ? 'waitlist' : 'closed') : null;
  return { id: u.userID, name: (typeof u.displayName === 'string' && u.displayName.trim()) || u.username, handle: u.username, avatar: /^https:/.test(u.avatarURL || '') ? u.avatarURL : '', state };
}
async function fetchProfile(ctx, handle) {
  const r = await request(ctx, 'https://vgen.co/' + encodeURIComponent(handle), { headers: { accept: 'text/html' } });
  if (r.status === 404) throw bad('Não achei esse artista no VGen.');
  if (!r.ok) throw new SourceError('api', `O VGen respondeu com erro ${r.status}.`);
  const p = readProfile(r.text);
  if (!p) throw new SourceError('api', 'Não entendi a página do artista. O VGen pode ter mudado.');
  return p;
}
// st: { state, maybe }. A change only counts when two reads in a row say the same. Returns 'opened', 'confirm' (read again soon) or ''.
function step(st, state) {
  if (!state) { delete st.maybe; return ''; }
  if (!st.state) { st.state = state; return ''; } // first read: only records
  if (st.state === state) { delete st.maybe; return ''; }
  if (st.maybe !== state) { st.maybe = state; return 'confirm'; }
  delete st.maybe; st.state = state;
  return state === 'open' ? 'opened' : '';
}
const openAlert = (a) => ({ event: 'open', id: `vaga-${a.id}-${Date.now()}`, title: `${a.name} abriu vagas para comissão`, text: '', author: a.name, avatar: a.avatar || undefined, url: 'https://vgen.co/' + encodeURIComponent(a.handle), when: Date.now() });
module.exports = { handleOf, readProfile, fetchProfile, step, openAlert };
