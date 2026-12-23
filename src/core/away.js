// What arrived while nobody was at the PC: waits, survives a restart and becomes a single summary. Pure functions, no Electron.
const MAX = 200;
const KEEP = ['id', 'title', 'label', 'network', 'color', 'avatar', 'url', 'go', 'through', 'sound'];
const slim = (x) => Object.fromEntries(KEEP.filter((k) => x[k] !== undefined).map((k) => [k, x[k]])); // on disk, never the text of a message
const pack = (held) => held.slice(-MAX).map((h) => ({ at: h.at, away: !!h.away, x: slim(h.x) }));
const unpack = (list) => (Array.isArray(list) ? list : []).filter((h) => h && Number.isFinite(h.at) && h.x && typeof h.x === 'object' && h.x.title).slice(-MAX).map((h) => ({ at: h.at, away: !!h.away, x: slim(h.x) }));
// How many of each network, the busiest first.
function count(items) {
  const by = new Map();
  for (const { network = '' } of items) by.set(network || '', (by.get(network || '') || 0) + 1);
  return [...by].sort((a, b) => b[1] - a[1]);
}
// Up to 3 show one by one. More than that: the 2 latest urgent ones and one summary of everything.
function plan(list) {
  if (list.length <= 3) return { show: list, sum: null };
  return { show: list.filter((h) => h.x.through).slice(-2), sum: list, away: list.some((h) => h.away) };
}
// The list kept for the user to read: newest first, together with the previous one if it was not seen yet.
const merge = (old, list) => [...list.map((h) => ({ at: h.at, title: h.x.title, label: h.x.label || '', network: h.x.network || '', url: h.x.url || '' })).reverse(), ...(Array.isArray(old) ? old : [])].slice(0, MAX);
module.exports = { MAX, pack, unpack, count, plan, merge };
