// Copy of an app's settings in the account: sends what changes here, brings what changed on another PC and asks when both changed.
// read(): settings that travel. check(data): '' or why it can't be used here ('update'). apply(data, options): saves in the app.
// empty(): nothing set up yet. hurt(): part of the settings is missing here, so it asks before sending. step: off, same, saving, later, update, hold (new settings there, used on the next opening), choose (both sides have settings), arrive (only the account has).
const { stable } = require('./conta');
function createSettings({ client, read, check = () => '', apply, empty = () => false, hurt = () => false, hold = () => false, onChange = () => {}, log = () => {}, delay = 4000, every = 30 * 60000 }) {
  let step = 'off', first = false, at = 0, running = null, again = false, timer = null, loop = null, lastSent = '';
  let lost = empty() || hurt(); // opened with nothing: never sends that over a copy without asking
  const set = (s, f = false) => { if (s === step && f === first) return; step = s; first = f; onChange(state()); };
  const state = () => ({ step, first, at });
  async function once(keep, extra) {
    const now = read(), sent = stable(now); if (hurt()) lost = true; else if (!empty()) lost = false;
    if (client.status().state !== 'in') return set('off');
    const waiting = step === 'choose' || step === 'arrive'; if (!waiting) set('saving');
    const r = await client.sync(now, { keep, careful: lost, bare: empty() && !hurt() });
    if (r.action === 'off') return set('off');
    if (r.action === 'later') { if (r.error !== 'net') log('Cópia na conta:', r.error); if (!waiting) set('later'); return undefined; }
    if (r.action === 'same' || r.action === 'pushed') { lastSent = sent; at = Date.now(); if (r.action === 'pushed') extra?.pushed?.(); return set('same'); }
    if (check(r.data)) return set(check(r.data)); // a copy from a newer version: neither used nor replaced
    if (r.action === 'conflict' || (r.first && keep !== 'there')) return set(empty() ? 'arrive' : 'choose', !!r.first);
    if (keep !== 'there' && hold()) return set('hold'); // can't change settings now, such as during a live
    if (stable(read()) !== sent && keep !== 'there') { again = true; return undefined; } // changed while it was downloading
    apply(r.data, extra || {}); const mine = read(); r.applied(mine, empty() && !hurt()); lastSent = stable(mine); lost = false; at = Date.now(); return set('same');
  }
  function run(keep = '', extra) {
    if (running) { again = true; return keep ? running.then(() => run(keep, extra)) : running; }
    clearTimeout(timer); timer = null;
    running = once(keep, extra).catch((e) => { log('Cópia na conta falhou:', e.stack || String(e)); if (step === 'saving') set('later'); }).finally(() => { running = null; if (again) { again = false; run(); } });
    return running;
  }
  return {
    state, run,
    changed() { if (client.status().state !== 'in' || stable(read()) === lastSent) return; clearTimeout(timer); timer = setTimeout(run, delay); timer.unref?.(); },
    answer: (keep, extra) => (['here', 'there'].includes(keep) ? run(keep, extra) : Promise.resolve()),
    start() { loop = setInterval(run, every); loop.unref?.(); return run(); },
    stop() { clearInterval(loop); clearTimeout(timer); },
  };
}
module.exports = { createSettings };
