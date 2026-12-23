// VGen desk: commissions, deadlines, clients waiting and artists to catch open. Holds the timing; the rules are in src/core/vgen-*.js.
const { readWork, dueOf, dayOf, daysLeft, dueNow, markDue, dueAlert, shapeOf } = require('./core/vgen-work');
const { waitingNow, unanswered, waitAlert } = require('./core/vgen-waits');
const { handleOf, fetchProfile, step, openAlert } = require('./core/vgen-open');
const HOURS = [1, 2, 3, 5, 8, 12, 24], LEADS = [1, 2, 3, 5, 7], MAX_ARTISTS = 30;
const MIN = 60000, WORK_EVERY = 30 * MIN, OPEN_EVERY = 15 * MIN, CONFIRM = MIN;

function createDesk({ store, engine, vgen, fetch, changed, log, now = Date.now, gap = 3000 }) {
  const { config, state } = store, fail = (m) => { throw Object.assign(new Error(m), { kind: 'input' }); };
  const st = (state.desk = { dates: {}, due: {}, waits: {}, open: {}, list: null, since: now(), ...(state.desk || {}) });
  const cfg = () => config.desk;
  let reading = null, opening = null, timer = null, problem = '', triedAt = 0;
  const on = () => cfg().on === true && !!vgen.loggedIn; // off until the user turns it on in Settings
  const shapes = (list) => list.map((b) => ({ path: b.path.split('?')[0].replace(/[\w-]{16,}/g, '*'), shape: shapeOf(b.body) })).slice(0, 12); // field names only
  const send = (item) => config.sources.filter((s) => s.network === 'vgen').map((s) => engine.emit(s, item)).some(Boolean);

  function checkDue() {
    if (config.paused || !st.list) return;
    for (const d of dueNow(st.list.items, { dates: st.dates, told: st.due, lead: cfg().lead, now: now() })) if (send(dueAlert(d, now()))) markDue(st.due, d);
    store.saveState();
  }
  // Called right after the site's conversation list is read.
  function checkWaits() {
    if (config.paused || !on()) return;
    for (const w of unanswered(state.vgen.waits, st.waits, { hours: cfg().hours, since: st.since, now: now() })) if (send(waitAlert(w, now()))) st.waits[w.cid] = w.id;
    const known = Object.entries(st.waits); if (known.length > 500) st.waits = Object.fromEntries(known.slice(-500));
    store.saveState(); changed();
  }
  // One page at a time, together with the other VGen reads.
  function readList() {
    if (reading || !on()) return reading;
    triedAt = now();
    reading = engine.onePage('vgen', () => vgen.commissions()).then((bodies) => {
      if (!bodies) return; // the user is using the window
      const r = readWork(bodies, state.vgen.myId, now());
      if (!r) { problem = 'shape'; log('Lista de comissões do VGen não reconhecida:', shapes(bodies)); return; }
      const { unread, ...list } = r;
      if (unread && !st.list?.partial) log('Parte das comissões do VGen não reconhecida:', shapes(unread));
      // Another account signed in: the dates and marks of the previous one go away.
      const me = state.vgen.myId || '';
      if (me && st.owner && st.owner !== me) Object.assign(st, { dates: {}, due: {}, waits: {} });
      if (me) st.owner = me;
      problem = ''; st.list = { at: now(), ...list };
      const ids = new Set(r.items.map((x) => x.id));
      for (const k of ['dates', 'due']) if (Object.keys(st[k]).length > 500) st[k] = Object.fromEntries(Object.entries(st[k]).filter(([id]) => ids.has(id)));
      checkDue();
    }).catch((e) => { problem = 'network'; if (!e.kind) log('Comissões do VGen:', e.stack || String(e)); }).finally(() => { reading = null; store.saveState(); changed(); });
    changed();
    return reading;
  }
  // Artists: one public page each, spaced out. A change is read again a minute later before it counts.
  function readOpen() {
    if (opening) return opening;
    if (config.paused) { for (const o of Object.values(st.open)) { delete o.state; delete o.maybe; } return null; } // after a pause, start from now
    const due = cfg().artists.filter((a) => now() - (st.open[a.id]?.at || 0) >= (st.open[a.id]?.maybe ? CONFIRM : OPEN_EVERY) - 5000);
    if (!due.length || !on()) return null;
    opening = (async () => {
      for (const a of due) {
        const o = (st.open[a.id] ??= {});
        try {
          const p = await fetchProfile({ fetch }, a.handle);
          if (!cfg().artists.includes(a)) { delete st.open[a.id]; continue; } // removed meanwhile
          if (p.id !== a.id) throw new Error('other profile'); // the @ now belongs to someone else
          Object.assign(a, { name: p.name, avatar: p.avatar }); o.bad = p.state ? 0 : (o.bad || 0) + 1;
          if (step(o, p.state) === 'opened') send(openAlert(a));
        } catch { o.bad = (o.bad || 0) + 1; delete o.maybe; }
        o.at = now();
        if (gap) await new Promise((r) => setTimeout(r, gap));
      }
    })().finally(() => { opening = null; store.saveConfig(); store.saveState(); changed(); });
    return opening;
  }
  function tick() {
    if (!on()) return;
    readOpen();
    if (!config.paused && now() - triedAt >= WORK_EVERY) readList();
  }

  const actions = {
    deskOpen() { if (now() - triedAt > 2 * MIN) readList(); readOpen(); }, // reading while paused is fine: nothing is sent
    deskDate({ id, date }) {
      if (!st.list?.items.some((x) => x.id === id)) fail('Esta comissão não está mais na lista.');
      const d = date ? dayOf(date, now()) : '-';
      if (!d) fail('Essa data não vale. Escolha outra.');
      st.dates[id] = d;
      const left = date ? daysLeft(d, now()) : -1; // a date already close was just typed by the user: no alert about it right away
      if (left >= 0 && left <= cfg().lead) markDue(st.due, { it: { id }, date: d, mark: left ? 'lead' : 'day' });
      store.saveState(); changed();
    },
    deskSet({ hours, lead }) { if (HOURS.includes(hours)) cfg().hours = hours; if (LEADS.includes(lead)) cfg().lead = lead; store.saveConfig(); changed(); },
    deskOn({ on: yes }) {
      cfg().on = yes === true;
      // Start from now: nothing old becomes an alert, and what was off isn't kept as if it were current.
      if (cfg().on) { st.since = now(); for (const o of Object.values(st.open)) { delete o.state; delete o.maybe; } triedAt = 0; }
      st.list = null;
      store.saveConfig(); store.saveState(); changed();
      if (cfg().on) readList();
    },
    async artistAdd({ q }) {
      const handle = handleOf(q);
      if (cfg().artists.length >= MAX_ARTISTS) fail('A lista de artistas está cheia.');
      const p = await fetchProfile({ fetch }, handle);
      if (cfg().artists.some((a) => a.id === p.id)) fail('Este artista já está na lista.');
      cfg().artists.push({ id: p.id, name: p.name, handle: p.handle, avatar: p.avatar }); st.open[p.id] = { at: now(), bad: p.state ? 0 : 1 }; step(st.open[p.id], p.state);
      store.saveConfig(); store.saveState(); changed();
      return { name: p.name, state: p.state };
    },
    artistRemove({ id }) { cfg().artists = cfg().artists.filter((a) => a.id !== id); delete st.open[id]; store.saveConfig(); store.saveState(); changed(); },
  };
  return {
    actions, tick, readList, readOpen, checkWaits,
    start() { timer = setInterval(tick, MIN); }, stop() { clearInterval(timer); },
    // Another account may sign in next: what belongs to this one goes away. What was already alerted stays known.
    forget() { st.list = null; state.vgen.waits = {}; triedAt = 0; problem = ''; store.saveState(); },
    view() {
      if (!on()) return null;
      const n = now();
      return { reading: !!reading, problem, at: st.list?.at || 0, unknown: st.list?.unknown || 0, partial: !!st.list?.partial, hours: cfg().hours, lead: cfg().lead, HOURS, LEADS,
        items: (st.list?.items || []).map((x) => { const due = dueOf(x, st.dates); return { ...x, due, left: due ? daysLeft(due, n) : null }; }),
        waits: waitingNow(state.vgen.waits, { hours: cfg().hours, now: n, fresh: 45 * MIN }).map(({ cid, who, at, user, avatar }) => ({ cid, who, at, user, avatar })),
        artists: cfg().artists.map((a) => ({ ...a, state: st.open[a.id]?.state || '', bad: (st.open[a.id]?.bad || 0) >= 3 })) };
    },
  };
}
module.exports = { createDesk, HOURS, LEADS, MAX_ARTISTS };
