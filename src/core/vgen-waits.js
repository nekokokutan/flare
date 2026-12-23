// VGen chat: who wrote and is still waiting. Only the conversation list just downloaded from the site counts;
// what was read or answered on another device is already in it.
const HOUR = 3600000;
const time = (v) => +new Date(v || 0) || 0;
const plain = (m) => !!m && !!m.id && time(m.created_at) > 0 && !/^(system|deleted|ephemeral|error)$/.test(m.type || '') && !m.deleted_at && !m.silent && !(m.parent_id && !m.show_in_channel);

// st.waits: { [cid]: { who, user, avatar, id, at } } — the conversation's last message, when it is from the other person and still unopened.
function readWaits(body, st, now = Date.now()) {
  const list = body && Array.isArray(body.channels) ? body.channels : null;
  if (!list || !st.myId) return false;
  const waits = (st.waits ??= {});
  for (const c of list) {
    const cid = c.channel?.cid || c.channel?.id;
    if (!cid) continue;
    delete waits[cid];
    const read = (c.read || []).find((r) => r.user?.id === st.myId), last = (c.messages || []).filter(plain).sort((a, b) => time(a.created_at) - time(b.created_at)).at(-1);
    // Without the user's own read mark there is no way to know; groups and muted or hidden conversations aren't a client waiting.
    if (!read || !last || !last.user?.id || last.user.id === st.myId || c.hidden || c.channel?.frozen || c.membership?.banned || (c.channel?.member_count || 2) > 2) continue;
    const at = time(last.created_at);
    if (at > now || at <= time(read.last_read) || read.unread_messages === 0) continue;
    waits[cid] = { who: last.user.name || last.user.username || '', user: last.user.id, avatar: last.user.image || '', id: last.id, at, seen: now };
  }
  return true;
}
// Live frames only take conversations off the list: answered, or opened anywhere.
function clearWaits(ev, st) {
  if (!ev || !st.waits || !st.myId) return;
  const cid = ev.cid || (ev.channel_type && ev.channel_id && `${ev.channel_type}:${ev.channel_id}`), who = ev.user?.id || ev.message?.user?.id;
  const mine = /^(message\.new|notification\.message_new)$/.test(ev.type) ? ev.message?.user?.id === st.myId : /^(message\.read|notification\.mark_read)$/.test(ev.type) && (who === st.myId || (!who && ev.type === 'notification.mark_read'));
  if (mine && cid) delete st.waits[cid]; else if (mine && ev.type === 'notification.mark_read') st.waits = {};
}
// told: { [cid]: id of the message already alerted }. since: messages from before the feature existed never alert.
const waitingNow = (waits = {}, { hours = 5, since = 0, now = Date.now(), fresh = 10 * 60000 } = {}) => Object.entries(waits).map(([cid, w]) => ({ cid, ...w }))
  .filter((w) => w.at > since && now - w.at >= hours * HOUR && now - w.seen <= fresh).sort((a, b) => a.at - b.at);
const unanswered = (waits, told = {}, opt) => waitingNow(waits, opt).filter((w) => told[w.cid] !== w.id);
function waitAlert(w, now = Date.now()) {
  const h = Math.floor((now - w.at) / HOUR), d = Math.floor(h / 24), who = w.who || 'Alguém';
  return { event: 'waiting', id: `espera-${w.id}`, title: `${who} mandou mensagem ${d > 1 ? `há ${d} dias` : `há ${h} h`} e você não abriu`, text: '', author: w.who || undefined, avatar: w.avatar || undefined, url: `https://vgen.co/?chat=${encodeURIComponent(w.user)}`, when: now };
}
module.exports = { readWaits, clearWaits, waitingNow, unanswered, waitAlert };
