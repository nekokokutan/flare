// Flare color picker: ready colors, free adjustment, HEX code and the reset button, always visible.
const SWATCHES = ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#00c7be', '#30b0ff', '#5e5ce6', '#bf5af2', '#ff2d92', '#f7941d', '#b8ff26', '#7ee8fa', '#9146ff', '#ffffff', '#8e8e93', '#000000'];
const hsvHex = (h, s, v) => { const f = (n) => { const k = (n + h / 60) % 6; return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, '0'); }; return '#' + f(5) + f(3) + f(1); };
const hexHsv = (c) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255), v = Math.max(r, g, b), d = v - Math.min(r, g, b); return [!d ? 0 : (v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60, v ? d / v : 0, v]; };
// value: current color; base: the default color; onMove on every change, onSave(color, or '' for the default) on release.
function openColor(anchor, { value, base, isBase, label = T('Padrão'), onMove, onSave }) {
  document.querySelector('#color')?.remove();
  const p = document.createElement('div');
  p.id = 'color'; p.popover = 'auto'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', T('Cor'));
  p.innerHTML = `<div class="sws">${SWATCHES.map((c) => `<button type="button" class="sq" data-c="${c}" style="--c:${c}" aria-label="${c}"></button>`).join('')}</div><div class="sv" tabindex="0" role="slider" aria-label="${T('Tom')}"><i></i></div><input class="hue" type="range" min="0" max="359" aria-label="${T('Matiz')}"><div class="hexrow"><span class="dot"></span><input class="hex" maxlength="7" spellcheck="false" autocomplete="off" aria-label="${T('Código da cor')}"><button type="button" class="btn base"><span class="dot" style="--c:${base}"></span>${label}</button></div>`;
  const q = (s) => p.querySelector(s), sv = q('.sv'), hue = q('.hue'), hex = q('.hex');
  let [h, s, v] = hexHsv(value), cur = value, std = isBase;
  const paint = () => {
    sv.style.setProperty('--h', h); q('.sv i').style.cssText = `left:${s * 100}%;top:${(1 - v) * 100}%;--c:${cur}`; sv.setAttribute('aria-valuetext', cur);
    hue.value = h; if (document.activeElement !== hex) hex.value = cur.toUpperCase(); q('.hexrow > .dot').style.setProperty('--c', cur);
    p.querySelectorAll('.sq').forEach((b) => b.setAttribute('aria-pressed', b.dataset.c === cur)); q('.base').setAttribute('aria-pressed', std);
  };
  const set = (c, keep) => { cur = c; std = false; if (!keep) { const [a, b, d] = hexHsv(c); if (b && d) h = a; s = b; v = d; } paint(); onMove(cur); };
  const save = () => onSave(std ? '' : cur);
  const clamp = (n) => Math.max(0, Math.min(1, n));
  const drag = (e) => { const r = sv.getBoundingClientRect(); s = clamp((e.clientX - r.left) / r.width); v = 1 - clamp((e.clientY - r.top) / r.height); set(hsvHex(h, s, v), true); };
  sv.addEventListener('pointerdown', (e) => { sv.setPointerCapture(e.pointerId); drag(e); sv.onpointermove = drag; });
  sv.addEventListener('pointerup', () => { sv.onpointermove = null; save(); });
  sv.addEventListener('keydown', (e) => {
    const m = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, 0.02], ArrowDown: [0, -0.02] }[e.key];
    if (!m) return;
    e.preventDefault(); s = clamp(s + m[0]); v = clamp(v + m[1]); set(hsvHex(h, s, v), true); save();
  });
  hue.addEventListener('input', () => { h = +hue.value; if (!s) s = 1; if (!v) v = 1; set(hsvHex(h, s, v), true); });
  hue.addEventListener('change', save);
  hex.addEventListener('input', () => {
    const t = hex.value.trim().replace(/^#?/, '#').toLowerCase(), c = /^#[0-9a-f]{3}$/.test(t) ? '#' + [...t.slice(1)].map((x) => x + x).join('') : t;
    if (/^#[0-9a-f]{6}$/.test(c)) { set(c); save(); }
  });
  hex.addEventListener('blur', paint);
  hex.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); p.hidePopover(); } });
  p.addEventListener('click', (e) => { const b = e.target.closest('.sq'); if (b) { set(b.dataset.c); save(); } else if (e.target.closest('.base')) { set(base); std = true; paint(); save(); } });
  p.addEventListener('toggle', (e) => { if (e.newState === 'closed') setTimeout(() => p.remove(), 250); });
  (anchor.closest('dialog') || document.body).append(p); // inside the sheet: outside it, nothing responds
  p.showPopover(); paint();
  const a = anchor.getBoundingClientRect(), w = p.offsetWidth, t = p.offsetHeight;
  p.style.left = Math.max(10, Math.min(innerWidth - w - 10, a.right - w)) + 'px';
  p.style.top = Math.max(8, Math.min(innerHeight - t - 8, a.bottom + 8 + t < innerHeight - 8 ? a.bottom + 8 : a.top - t - 8)) + 'px';
}
