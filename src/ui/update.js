const q = new URLSearchParams(location.search);
document.querySelector('#v').textContent = `${q.get('de')} para ${q.get('para')}`;
const pick = async (v) => {
  document.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  if (v === 'install') document.querySelector('[data-v=install]').textContent = 'Atualizando…';
  else { document.body.classList.add('out'); await new Promise((r) => setTimeout(r, 170)); }
  window.update.choose(v);
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) pick(b.dataset.v); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') pick('later'); });
