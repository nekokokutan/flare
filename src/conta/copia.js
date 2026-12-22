// Flare's settings ready for the account, and back.
const crypto = require('crypto');
const { pack, unpack } = require('../core/transfer');
const FORMAT = '2.15.0'; // format version of the copy: only goes up when what travels changes

// What travels: the same as the "move to another PC" file, without what belongs to this PC (chosen screen, own sound, icons) and without logins.
// Channel ids come from the link, so two PCs reach the same text.
function toAccount(config) {
  const o = pack(config, FORMAT), ids = new Map(o.channels.map((c) => [c.id, crypto.createHash('sha256').update(c.webhookUrl).digest('hex').slice(0, 12)])), id = (x) => ids.get(x) || '';
  const seen = new Set(); o.channels = o.channels.filter((c) => c.webhookUrl).map((c) => ({ ...c, id: id(c.id) })).filter((c) => !seen.has(c.id) && seen.add(c.id));
  for (const s of o.sources) { delete s.id; for (const e of Object.values(s.events)) e.channelId = id(e.channelId); }
  o.loginAlert.channelId = id(o.loginAlert.channelId); delete o.screen.monitor; delete o.screen.soundName; for (const a of o.quiet.apps) delete a.icon;
  delete o.discord.credit; o.credit = config.discord.credit !== false;
  return o;
}
function fromAccount(data, current, version) {
  const { config, skipped } = unpack(data, current, version), was = current.screen, credit = typeof data.credit === 'boolean' ? data.credit : current.discord.credit;
  config.screen.monitor = was.monitor; if (was.sound === 'own' && data.screen?.sound === 'sino') config.screen.sound = 'own';
  if (typeof credit === 'boolean') config.discord.credit = credit;
  for (const a of config.quiet.apps) a.icon = current.quiet.apps.find((x) => x.exe === a.exe)?.icon || '';
  return { config, skipped };
}
const newer = (v, than) => { const a = String(v).split('.').map(Number), b = than.split('.').map(Number); return a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]); };

module.exports = { toAccount, fromAccount, newer, FORMAT };
