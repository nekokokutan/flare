const q = new URLSearchParams(location.search);
i18n.set(q.get('lang')); document.documentElement.lang = i18n.locale;
for (const b of document.querySelectorAll('.ub button')) b.textContent = T(b.textContent); // the buttons are in Portuguese in the HTML
document.querySelector('#t').textContent = `Flare ${q.get('para')}`;
document.querySelector('#v').textContent = T('Versão nova. Você está na {v}.', { v: q.get('de') });
const list = JSON.parse(q.get('changes') || '[]'), n = document.querySelector('#n');
if (list.length) { const h = document.createElement('h4'), u = document.createElement('ul'); h.textContent = T('O que mudou'); for (const c of list) { const li = document.createElement('li'); li.textContent = c; u.append(li); } n.append(h, u); }
const $ = (q) => document.querySelector(q);
// Updating: same window, with progress, and it can be hidden to keep working.
const going = () => {
  document.body.classList.add('going'); $('#v').textContent = T('Pode continuar usando. A gente avisa quando terminar.');
  $('.bar').hidden = false; $('[data-v=hide]').hidden = false; document.querySelectorAll('[data-v=skip],[data-v=later],[data-v=install]').forEach((b) => b.remove());
};
window.update.onPct((p) => { $('.bar').style.setProperty('--p', p + '%'); $('.bar span').textContent = p + '%'; });
const pick = async (v) => {
  if (v === 'install') { going(); return window.update.choose(v); }
  document.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  document.body.classList.add('out'); await new Promise((r) => setTimeout(r, 170));
  window.update.choose(v === 'hide' ? 'hide' : v);
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) pick(b.dataset.v); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') pick(document.body.classList.contains('going') ? 'hide' : 'later'); });
