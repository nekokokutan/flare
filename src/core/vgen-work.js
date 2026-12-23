// VGen commissions: reads the list the site itself downloads, and decides when a delivery date deserves an alert.
// The list has no public documentation: anything that doesn't look as expected is counted as "unknown", never guessed.
const DAY = 86400000, MAX = 300;
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const text = (...v) => { const x = v.find((s) => typeof s === 'string' && s.trim()); return x ? x.trim().slice(0, 120) : ''; };
const idOf = (o) => (isObj(o) ? [o.commissionID, o.commissionId, o.commission_id].find((v) => (typeof v === 'string' && v) || typeof v === 'number') : undefined);
const userId = (u) => (isObj(u) ? text(u.userID, u.userId, u.id, u._id) : '');

// Exact names only: a new or custom status stays unknown.
const STAGES = {
  new: ['NEW', 'NEW_REQUEST', 'REQUEST', 'REQUESTED', 'SUBMITTED', 'SUBMITTED_REQUEST', 'PENDING', 'PENDING_PROPOSAL', 'PENDING_PAYMENT', 'AWAITING_PAYMENT', 'PROPOSAL', 'PROPOSAL_SENT', 'WAITLIST', 'WAITLISTED'],
  doing: ['IN_PROGRESS', 'WORK_IN_PROGRESS', 'WIP', 'ONGOING', 'STARTED', 'NOT_STARTED', 'ACCEPTED', 'QUEUED', 'IN_QUEUE'],
  done: ['COMPLETED', 'COMPLETE', 'DELIVERED', 'DONE', 'FINISHED'],
  gone: ['CANCELLED', 'CANCELED', 'DECLINED', 'REJECTED', 'EXPIRED', 'REFUNDED', 'ARCHIVED', 'WITHDRAWN', 'DRAFT'],
};
const stageOf = (s) => (typeof s !== 'string' ? null : Object.keys(STAGES).find((k) => STAGES[k].includes(s.trim().toUpperCase().replace(/[\s-]+/g, '_'))) || null);

// ---- dates: always 'YYYY-MM-DD' in the user's own calendar
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function dayOf(v, now = Date.now()) {
  if (typeof v !== 'string') return '';
  const only = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  const d = only ? new Date(+only[1], only[2] - 1, +only[3]) : /^\d{4}-\d{2}-\d{2}T/.test(v) ? new Date(v) : null;
  if (!d || !Number.isFinite(+d) || Math.abs(+d - now) > 1100 * DAY || (only && dayKey(d) !== v)) return '';
  return dayKey(d);
}
// Whole days until the date: today = 0. Compares calendar days, so clock changes don't matter.
const utc = (k) => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const daysLeft = (key, now = Date.now()) => Math.round((utc(key) - utc(dayKey(new Date(now)))) / DAY);
// Delivery dates only. A bare "deadline" may be the proposal's or the payment's: never read as the delivery.
const DATES = ['guaranteedDeliveryDate', 'deliveryDate', 'dueDate'];
const dateOf = (c, now) => { for (const o of [c, c.proposal, c.acceptedProposal]) if (isObj(o)) for (const k of DATES) { const d = dayOf(o[k], now); if (d) return d; } return ''; };

function toItem(c, myId, now) {
  const buyer = [c.client, c.clientUser, c.buyer, c.requester, c.customer].find(isObj);
  if (myId && buyer && userId(buyer) === myId) return null; // bought by the user: not their work
  // A bare "user" may be the artist: only taken as the client when it is surely someone else.
  const client = buyer || (myId && isObj(c.user) && userId(c.user) && userId(c.user) !== myId ? c.user : {});
  return { id: String(idOf(c)), who: text(client.displayName, client.username, c.clientName), what: text(isObj(c.service) ? c.service.serviceName : '', c.serviceName, c.commissionName, c.title),
    stage: stageOf(c.status ?? c.commissionStatus), due: dateOf(c, now), at: +new Date(c.modified || c.created || 0) || 0 };
}
// What the artist offers and how they work: downloaded by the same page, never holds a commission.
const SETUP = /\/commission\/(workflows|services?)(\/|\?|$)/i;
// bodies: [{ path, body }], every answer the page received. null = nothing there looks like a commission list.
function readWork(bodies, myId = '', now = Date.now()) {
  const found = new Map(); let empty = false, seen = 0; const unread = []; // answers about commissions that weren't understood
  const visit = (o, depth) => {
    if (depth > 6 || !o || typeof o !== 'object') return;
    if (Array.isArray(o)) {
      for (const x of o.slice(0, MAX)) if (idOf(x) !== undefined && ('status' in x || 'commissionStatus' in x)) { seen++; const it = toItem(x, myId, now); if (it) found.set(it.id, it); else empty = true; } else visit(x, depth + 1);
    } else for (const v of Object.values(o)) visit(v, depth + 1);
  };
  const filled = (o, depth = 0) => depth < 7 && !!o && typeof o === 'object' && (Array.isArray(o) ? o.length > 0 : Object.values(o).some((v) => filled(v, depth + 1)));
  for (const { path = '', body } of bodies) {
    if (/notification/i.test(path)) continue; // notifications carry old copies of the commission
    const before = seen; visit(body, 0);
    if (!/commissions?(\/|\?|$)/i.test(path) || SETUP.test(path)) continue;
    const list = Array.isArray(body) ? body : isObj(body) ? body.commissions : null;
    if (Array.isArray(list) && !list.length) empty = true;
    else if (seen === before && filled(body)) unread.push({ path, body }); // a commission answer with a list in it that wasn't understood
  }
  // "No commissions" only when nothing on the commission answers was left unread.
  if (!found.size) return empty && !unread.length ? { items: [], unknown: 0 } : null;
  const all = [...found.values()].filter((x) => x.stage !== 'gone').slice(0, MAX);
  return { items: all.filter((x) => x.stage), unknown: all.filter((x) => !x.stage).length, ...(unread.length ? { partial: true, unread } : {}) };
}
// Field names only, never values: lets a log say what changed on the site without carrying personal data.
function shapeOf(o, depth = 0) {
  if (Array.isArray(o)) return o.length ? [shapeOf(o[0], depth + 1)] : [];
  return isObj(o) ? (depth > 3 ? '{}' : Object.fromEntries(Object.entries(o).slice(0, 40).map(([k, v]) => [/^[A-Za-z_]{1,40}$/.test(k) ? k : '?', shapeOf(v, depth + 1)]))) : typeof o;
}

// The date the user set wins over VGen's. '-' = the user removed it.
const dueOf = (it, dates = {}) => (dates[it.id] === '-' ? '' : dates[it.id] || it.due || '');
// Which deadlines deserve an alert now. told: { [id]: { date, at: [marks] } }, changed only by markDue.
// One alert when the chosen number of days is reached and another on the day itself; late ones only show in the panel.
function dueNow(items, { dates = {}, told = {}, lead = 2, now = Date.now() } = {}) {
  if (new Date(now).getHours() < 9) return []; // not in the middle of the night
  const out = [];
  for (const it of items) {
    const date = dueOf(it, dates);
    if (!date || !(it.stage === 'doing' || (it.stage === 'new' && dates[it.id]))) continue;
    const left = daysLeft(date, now), mark = left === 0 ? 'day' : left > 0 && left <= lead ? 'lead' : '';
    if (!mark || (told[it.id]?.date === date && told[it.id].at.includes(mark))) continue;
    out.push({ it, date, left, mark });
  }
  return out;
}
const markDue = (told, { it, date, mark }) => { told[it.id] = told[it.id]?.date === date ? { date, at: [...told[it.id].at, mark] } : { date, at: [mark] }; };
function dueAlert({ it, left, date }, now = Date.now()) {
  const a = it.who, when = left === 0 ? 'vence hoje' : left === 1 ? 'vence amanhã' : `vence em ${left} dias`;
  return { event: 'due', id: `prazo-${it.id}-${date}-${left}`, title: a ? `A comissão de ${a} ${when}` : `Uma comissão ${when}`, text: it.what, author: a || undefined, url: 'https://vgen.co/creator/commissions?commission=' + encodeURIComponent(it.id), when: now };
}
module.exports = { readWork, stageOf, dayOf, dayKey, daysLeft, dueOf, dueNow, markDue, dueAlert, shapeOf };
