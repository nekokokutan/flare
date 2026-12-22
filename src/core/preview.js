// What the sample alert shows: a profile the user already added, with its real name and photo.
const OWN = 'Minha conta';
const web = (u) => (/^https:\/\//.test(u || '') ? u : '');

// { title, label, avatar } or null when there is nothing real to show yet.
function one(source, face) {
  const t = source.target;
  // Own account: the user is not in the alert, someone else is. The last alert that arrived shows who.
  if (t.name === OWN) return face?.title ? { title: face.title, label: face.label, avatar: web(face.avatar) } : null;
  return { title: t.name, avatar: web(t.avatar), label: '' };
}
// By network: the profile with a photo comes first. `first` is the network the sample starts on.
function samples(sources, faces, networks) {
  const by = {};
  for (const s of sources) {
    const p = one(s, faces[s.id]?.face), events = networks[s.network]?.events || [];
    if (!p || (by[s.network] && (by[s.network].avatar || !p.avatar))) continue;
    by[s.network] = { ...p, label: p.label || (events.find((e) => s.events[e.key]?.on) || events[0])?.label || '' };
  }
  const ids = Object.keys(by);
  return { by, first: ids.find((id) => by[id].avatar) || ids[0] || sources[0]?.network || 'x' };
}
module.exports = { samples };
