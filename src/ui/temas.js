// Themes of the on-screen alert. Used by the screen and by the alert (plain script), and by the main process (require).
// radius: corner the border effect follows. border: the one suggested the first time the theme is picked.
const THEMES = {
  '': { name: 'Padrão', radius: 20, border: { fx: 'simples', level: 100, size: 100, opacity: 100 } },
  mini: { name: 'Minimalista', radius: 14, border: { fx: 'nenhuma', level: 100, size: 100, opacity: 100 } },
  neon: { name: 'Neon', radius: 12, border: { fx: 'simples', level: 170, size: 150, opacity: 100 } },
  fofo: { name: 'Fofo', radius: 26, border: { fx: 'aura', level: 80, size: 100, opacity: 90 } },
  pixel: { name: 'Pixel', radius: 8, border: { fx: 'simples', level: 60, size: 60, opacity: 80 } },
};
const themeId = (id) => (typeof id === 'string' && Object.hasOwn(THEMES, id) ? id : '');
const themeCls = (id) => (themeId(id) ? ' t-' + id : '');
const themeR = (id) => THEMES[themeId(id)].radius;

// Row of miniatures: the alert itself, drawn small in each theme. color: the network shown in the sample.
const themeTiles = (cur, { network, color }) => `<div class="card temas" data-key="temas" role="radiogroup" aria-label="${T('Tema do aviso')}">${Object.entries(THEMES).map(([id, t]) => {
  const on = id === themeId(cur), fx = t.border.fx === 'nenhuma' ? '' : `data-fx='${JSON.stringify({ fx: 'simples', color, level: 100, size: 45, radius: t.radius })}'`;
  return `<button type="button" role="radio" class="tema" data-act="theme" data-theme="${id}" aria-checked="${on}" tabindex="${on ? 0 : -1}"><span class="mostra" aria-hidden="true"><span class="demo${themeCls(id)}" style="--c:${color}" ${fx}><span class="who plain">${logo(network)}</span><span class="grow"><b>Ana</b><p>${T('Oi!')}</p></span></span></span><span class="nome">${T(t.name)}</span></button>`;
}).join('')}</div>`;
if (typeof document !== 'undefined') document.addEventListener('keydown', (e) => {
  const el = e.target.closest?.('.tema'), step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!el || !step) return;
  e.preventDefault();
  const all = [...el.parentNode.querySelectorAll('.tema')], to = all[(all.indexOf(el) + step + all.length) % all.length];
  to.focus(); to.click();
});
if (typeof module !== 'undefined') module.exports = { THEMES, themeId };
