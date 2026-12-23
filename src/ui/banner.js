// Stack of up to 3 alerts, newest on top. Hovering holds it; clicking opens; X or dragging up dismisses.
const MAX = 3;
let stay = 6500, down = false; // down: the alert sits at the bottom and leaves from there
const stack = document.querySelector('#stack'), waiting = [];
let over = false, zoom = 1, held = false; // held: the mouse button is down on an alert
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const live = () => [...stack.children].filter((s) => !s.classList.contains('out'));

function face(x) {
  const w = el('span', 'who plain');
  w.innerHTML = logo(x.network); // only the network's drawing, never outside text
  if (x.avatar) {
    const img = new Image();
    img.referrerPolicy = 'no-referrer'; img.alt = '';
    img.onload = () => { w.classList.remove('plain'); w.prepend(img); };
    img.src = x.avatar;
  }
  return w;
}
function leave(slot) {
  if (slot.classList.contains('out')) return;
  clearTimeout(slot._t);
  slot.classList.add('out'); slot.classList.remove('in');
  setTimeout(() => { slot._fx?.(); slot.remove(); if (waiting.length) add(waiting.shift()); else if (!stack.children.length) { hover(false); window.banner.empty(); } }, 270);
}
// long: the summary has more to read.
const arm = (slot, ms = slot._x.long && stay ? Math.max(stay, 20000) : stay) => { clearTimeout(slot._t); if (ms) slot._t = setTimeout(() => leave(slot), ms); };
function add(x) {
  const slot = el('div', 'slot'), clip = el('div'), card = el('div', 'ban' + (x.link ? ' go' : '') + themeCls(x.theme)), body = el('div', 'grow'), close = el('button', 'x'), later = el('button', 'x later');
  close.setAttribute('aria-label', T('Dispensar'));
  close.innerHTML = '<svg viewBox="0 0 10 10" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="m1.500 1.500 7 7m0-7-7 7"/></svg>';
  later.setAttribute('aria-label', T('Lembrar em 10 minutos')); later.title = T('Lembrar em 10 min');
  later.innerHTML = '<svg viewBox="0 0 14 14" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="7.500" r="5"/><path d="M7 4.800v2.900l1.800 1.100M1.600 3.200 3.300 1.700M12.400 3.200l-1.700-1.500"/></svg>';
  const b = x.border; card.style.setProperty('--c', (b.fx !== 'nenhuma' && b.color) || x.color); if (b.fx === 'nenhuma') card.classList.add('bare');
  body.append(el('b', '', x.title));
  if (x.text || x.label) body.append(el('p', '', x.text || x.label));
  card.append(face(x), body, later, close); clip.append(card); slot.append(clip);
  slot._x = x; slot._fx = flareFx(card, { ...b, color: b.color || x.color, rest: 30, radius: themeR(x.theme) });
  stack.prepend(slot);
  slot.getBoundingClientRect(); // ensures the entrance starts outside the screen
  slot.classList.add('in');
  if (!over) arm(slot);
  let y0 = null, dy = 0;
  card.addEventListener('pointerdown', (e) => { if (e.target.closest('.x')) return; y0 = e.clientY; dy = 0; held = true; card.setPointerCapture(e.pointerId); });
  card.addEventListener('pointermove', (e) => { if (y0 === null) return; dy = (e.clientY - y0) / zoom; dy = down ? Math.max(0, dy) : Math.min(0, dy); card.style.transition = 'none'; card.style.transform = `translateY(${dy}px)`; });
  card.addEventListener('pointercancel', () => { y0 = null; held = false; card.style.transition = card.style.transform = ''; });
  card.addEventListener('pointerup', () => {
    if (y0 === null) return;
    y0 = null; held = false; card.style.transition = card.style.transform = '';
    if (Math.abs(dy) > 24) leave(slot); else if (Math.abs(dy) < 12) { window.banner.open(x.id); leave(slot); }
  });
  close.addEventListener('click', () => leave(slot));
  later.addEventListener('click', () => { window.banner.later(x.id); leave(slot); });
}
function hover(on) {
  if (over === on) return;
  over = on; window.banner.over(on);
  live().forEach((s) => (on ? clearTimeout(s._t) : arm(s, stay && 2500)));
}
document.addEventListener('mousemove', (e) => hover(!!e.target.closest?.('.ban')));
// Where the mouse is, told by the app many times a second: also works while clicks go through the window. A drag holds the alert.
window.banner.aim((at) => { if (!held) hover(!!at && !!document.elementFromPoint(at.x, at.y)?.closest('.ban')); });
document.documentElement.addEventListener('mouseleave', () => hover(false));
window.banner.sound(alertSound);
// Game in front: hides the buttons and doesn't pause on hover.
window.banner.game((on) => { document.body.classList.toggle('game', on); if (on && over) hover(false); });
window.banner.on((x) => {
  if (x.example) live().filter((s) => s._x.example).forEach(leave); // one sample at a time
  zoom = x.scale / 100; stack.style.zoom = zoom; const ms = x.stay * 1000 && x.stay * 1000 + 500, other = ms !== stay; stay = ms; down = x.pos.startsWith('bottom'); document.body.classList.toggle('down', down); document.body.classList.toggle('mid', !/^(top|bottom)/.test(x.pos));
  if (other && !over) live().forEach((s) => arm(s)); // the new duration also applies to what is already on screen
  if (live().length >= MAX) { waiting.push(x); if (waiting.length > 10) waiting.shift(); if (!over) arm(live().at(-1), 400); } else add(x);
});
