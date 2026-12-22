// Histórico: busca sem acentos e quanto tempo guardar.
const networks = require('../sources');
const { fold } = require('./filter');
const DAYS = 30, MAX = 1000;
const hayOf = (a) => fold([a.title, a.text, a.label, networks[a.network]?.name, a.channelName, ...(Array.isArray(a.items) ? a.items : []).flatMap((i) => [i?.title, i?.text])].filter(Boolean).join('\n'));
// Todas as palavras precisam aparecer, em qualquer ordem. Pedaço de palavra vale: "com" acha "comissão".
function search(list, query) {
  const words = fold(String(query ?? '').slice(0, 200)).split(' ').filter(Boolean);
  if (!words.length) return [...list];
  return list.filter((a) => { const hay = hayOf(a); return words.every((w) => hay.includes(w) || (/^@./.test(w) && hay.includes(w.slice(1)))); });
}
// A lista vem do mais novo para o mais velho. O que ainda está na fila fica, para dar para ver se chegou.
const keep = (list, now = Date.now()) => (Array.isArray(list) ? list : []).filter((a) => a && typeof a === 'object' && Number.isFinite(a.at) && (a.status === 'fila' || now - a.at <= DAYS * 864e5)).slice(0, MAX);
module.exports = { search, keep, DAYS, MAX };
