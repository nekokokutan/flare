// Pilha de até 3 avisos, o mais novo em cima. Passar o mouse segura; clicar abre; X ou arrastar para cima dispensa.
const MAX = 3;
let stay = 6500, down = false; // down: o aviso mora embaixo e sai por baixo
const stack = document.querySelector('#stack'), waiting = [];
let over = false, zoom = 1;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const live = () => [...stack.children].filter((s) => !s.classList.contains('out'));

function face(x) {
  const w = el('span', 'who plain');
  w.innerHTML = logo(x.network); // só o desenho da rede, nunca texto de fora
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
  setTimeout(() => { slot.remove(); if (waiting.length) add(waiting.shift()); else if (!stack.children.length) { hover(false); window.banner.empty(); } }, 270);
}
const arm = (slot, ms = stay) => { clearTimeout(slot._t); if (ms) slot._t = setTimeout(() => leave(slot), ms); };
function add(x) {
  const slot = el('div', 'slot'), clip = el('div'), card = el('div', 'ban' + (x.link ? ' go' : '')), body = el('div', 'grow'), close = el('button', 'x');
  close.setAttribute('aria-label', 'Dispensar');
  close.innerHTML = '<svg viewBox="0 0 10 10" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="m1.500 1.500 7 7m0-7-7 7"/></svg>';
  card.style.setProperty('--c', x.color);
  body.append(el('b', '', x.title));
  if (x.text || x.label) body.append(el('p', '', x.text || x.label));
  card.append(face(x), body, close); clip.append(card); slot.append(clip);
  slot._x = x;
  stack.prepend(slot);
  slot.getBoundingClientRect(); // garante que a entrada parta de fora da tela
  slot.classList.add('in');
  if (!over) arm(slot);
  let y0 = null, dy = 0;
  card.addEventListener('pointerdown', (e) => { if (e.target.closest('.x')) return; y0 = e.clientY; dy = 0; card.setPointerCapture(e.pointerId); });
  card.addEventListener('pointermove', (e) => { if (y0 === null) return; dy = (e.clientY - y0) / zoom; dy = down ? Math.max(0, dy) : Math.min(0, dy); card.style.transition = 'none'; card.style.transform = `translateY(${dy}px)`; });
  card.addEventListener('pointerup', () => {
    if (y0 === null) return;
    y0 = null; card.style.transition = card.style.transform = '';
    if (Math.abs(dy) > 24) leave(slot); else if (Math.abs(dy) < 4) { window.banner.open(x.id); leave(slot); }
  });
  close.addEventListener('click', () => leave(slot));
}
function hover(on) {
  if (over === on) return;
  over = on; window.banner.over(on);
  live().forEach((s) => (on ? clearTimeout(s._t) : arm(s, stay && 2500)));
}
document.addEventListener('mousemove', (e) => hover(!!e.target.closest?.('.ban')));
document.documentElement.addEventListener('mouseleave', () => hover(false));
window.banner.on((x) => {
  if (x.example) live().filter((s) => s._x.example).forEach(leave); // um exemplo por vez
  zoom = x.scale / 100; stack.style.zoom = zoom; const ms = x.stay * 1000 && x.stay * 1000 + 500, other = ms !== stay; stay = ms; down = x.pos.startsWith('bottom'); document.body.classList.toggle('down', down); document.body.classList.toggle('mid', !/^(top|bottom)/.test(x.pos));
  if (other && !over) live().forEach((s) => arm(s)); // a duração nova vale para o que já está na tela
  if (live().length >= MAX) { waiting.push(x); if (waiting.length > 10) waiting.shift(); if (!over) arm(live().at(-1), 400); } else add(x);
});
