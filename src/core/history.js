// History: accent-insensitive search and how long to keep it.
const networks = require('../sources');
const { fold } = require('./filter');
const DAYS = 30, MAX = 1000;
const hayOf = (a) => fold([a.title, a.text, a.label, networks[a.network]?.name, a.channelName, ...(Array.isArray(a.items) ? a.items : []).flatMap((i) => [i?.title, i?.text])].filter(Boolean).join('\n'));
// Every word must appear, in any order. Partial words count: "com" finds "commission".
function search(list, query) {
  const words = fold(String(query ?? '').slice(0, 200)).split(' ').filter(Boolean);
  if (!words.length) return [...list];
  return list.filter((a) => { const hay = hayOf(a); return words.every((w) => hay.includes(w) || (/^@./.test(w) && hay.includes(w.slice(1)))); });
}
// The list goes from newest to oldest. Items still in the queue stay, so their delivery can be followed.
const keep = (list, now = Date.now()) => (Array.isArray(list) ? list : []).filter((a) => a && typeof a === 'object' && Number.isFinite(a.at) && (a.status === 'fila' || now - a.at <= DAYS * 864e5)).slice(0, MAX);
module.exports = { search, keep, DAYS, MAX };
