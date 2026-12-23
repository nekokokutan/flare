// Alert theme: each one keeps its own border, so going back to a theme brings back the border it had.
const { THEMES, themeId } = require('../ui/temas');
const { isColor } = require('./colors');
const FXS = ['simples', 'fade', 'aura', 'raio', 'neve', 'fogo', 'nenhuma'];
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o), own = (o, k) => (isObj(o) && Object.hasOwn(o, k) ? o[k] : undefined);
const isTheme = (id) => typeof id === 'string' && Object.hasOwn(THEMES, id);

function cleanBorder(raw, base) {
  const int = (k, a, b) => { const v = own(raw, k); return Number.isInteger(v) && v >= a && v <= b ? v : base[k]; }, fx = own(raw, 'fx'), c = own(raw, 'color');
  return { fx: FXS.includes(fx) ? fx : base.fx, color: typeof c === 'string' && isColor(c) ? c.toLowerCase() : '', level: int('level', 25, 200), size: int('size', 50, 200), opacity: int('opacity', 10, 100) };
}
// Borders of the themes that are not in use.
function cleanBorders(raw, theme) {
  const out = {};
  for (const id of Object.keys(THEMES)) if (id !== theme && isObj(own(raw, id))) out[id] = cleanBorder(raw[id], THEMES[id].border);
  return out;
}
// { theme, borders? } from a file that may be old, damaged or tampered with.
function cleanTheme(screen) {
  const theme = themeId(own(screen, 'theme')), borders = cleanBorders(own(screen, 'borders'), theme);
  return { theme, ...(Object.keys(borders).length ? { borders } : {}) };
}
// Picked for the first time, a theme suggests its border and keeps the color already chosen.
function setTheme(screen, id) {
  if (!isTheme(id) || id === themeId(screen.theme)) return false;
  const { [id]: kept, ...rest } = screen.borders || {};
  screen.borders = { ...rest, [themeId(screen.theme)]: { ...screen.border } };
  screen.border = kept ? { ...kept } : { ...THEMES[id].border, color: screen.border.color };
  screen.theme = id;
  return true;
}
module.exports = { cleanTheme, setTheme };
