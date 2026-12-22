// Where the alert appears: pure functions, no Electron, so they can be tested.
const POS = ['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right'], STAYS = [4, 6, 10, 20, 0]; // 0 = stays until dismissed
const isScale = (n) => Number.isInteger(n) && n >= 70 && n <= 200; // size, in %
const W = 464, H = 350; // with room for the glow around the alert
// Chosen monitor; if it was unplugged, the primary one.
function pickDisplay(screenCfg, { all, primary, cursor }) {
  if (screenCfg.monitor === 'cursor') return cursor || primary;
  return all.find((d) => String(d.id) === String(screenCfg.monitor)) || primary;
}
function box(area, pos, scale) {
  const k = scale / 100, w = Math.min(Math.round(W * k), area.width), h = Math.min(Math.round(H * k), area.height);
  const x = /left/.test(pos) ? area.x : /right/.test(pos) ? area.x + area.width - w : area.x + (area.width - w) / 2;
  return { x: Math.round(x), y: Math.round(/^bottom/.test(pos) ? area.y + area.height - h : /^top/.test(pos) ? area.y : area.y + (area.height - h) / 2), width: w, height: h };
}
module.exports = { POS, isScale, STAYS, pickDisplay, box };
