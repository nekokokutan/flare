'use strict';
// Commissions page (VGen): what is new, in progress and delivered, who is waiting for an answer, and artists to catch open.
const deskStatus = () => (S.desk.reading ? T('Conferindo…') : S.desk.at ? T('Conferido {a}', { a: ago(S.desk.at) }) : '');
const VGEN_WORK = 'https://vgen.co/creator/commissions';
const dueText = (n, date) => (n < -1 ? T('Venceu há {n} dias', { n: -n }) : n === -1 ? T('Venceu ontem') : n === 0 ? T('Vence hoje') : n === 1 ? T('Vence amanhã') : n <= 14 ? T('Vence em {n} dias', { n })
  : T('Vence em {d}', { d: new Date(date + 'T12:00').toLocaleDateString(i18n.locale, { day: 'numeric', month: 'short' }) }));
view.comissoes = () => {
  const d = S.desk, src = S.sources.find((s) => s.network === 'vgen'), hoursAgo = (at) => { const h = Math.floor((Date.now() - at) / 3600000); return h < 48 ? T('há {n} h', { n: h }) : T('há {n} dias', { n: Math.floor(h / 24) }); };
  const work = (x) => {
    const name = x.what || T('Comissão'), label = x.who ? `${name}, ${x.who}` : name;
    const due = x.stage === 'done' ? '' : `<label class="btn date ${x.due && x.left < 0 ? 'late' : x.due && x.left <= d.lead ? 'soon' : ''}"><span>${x.due ? dueText(x.left, x.due) : T('Pôr prazo')}</span><input type="date" value="${x.due}" data-chg="deskDate" data-id="${esc(x.id)}" aria-label="${T('Prazo de {a}', { a: esc(label) })}"></label>${x.due ? `<button type="button" class="undo" data-act="deskClear" data-id="${esc(x.id)}" aria-label="${T('Tirar o prazo de {a}', { a: esc(label) })}" data-dica="${T('Tirar prazo')}">${ICONS.fechar}</button>` : ''}`;
    return `<div class="row work" data-key="c-${esc(x.id)}"><button class="inner" data-act="open" data-url="${VGEN_WORK}?commission=${encodeURIComponent(x.id)}" data-dica="${T('Abrir no VGen')}"><span class="grow"><span class="t one">${esc(name)}</span>${x.who ? `<span class="s one">${esc(x.who)}</span>` : ''}</span></button>${due}</div>`;
  };
  const order = (stage) => (stage === 'done' ? (a, b) => b.at - a.at : (a, b) => (a.due || '9').localeCompare(b.due || '9') || b.at - a.at); // closest deadline first
  const group = (stage, title, max) => { const all = d.items.filter((x) => x.stage === stage).sort(order(stage)); const more = all.length > max ? `<button class="row" data-key="mais" data-act="open" data-url="${VGEN_WORK}"><span class="grow s">${T('Mais {n} no VGen', { n: all.length - max })}</span></button>` : '';
    return all.length ? `<h2 data-key="t-${stage}">${title} <span class="n">${all.length}</span></h2><div class="card" data-key="g-${stage}">${all.slice(0, max).map(work).join('')}${more}</div>` : ''; };
  const say = (key, t, btn) => `<div class="card" data-key="${key}"><div class="row"><div class="grow s">${t}</div>${btn}</div></div>`, go = `<button class="btn" data-act="open" data-url="${VGEN_WORK}">${T('Abrir no VGen')}</button>`;
  const lists = group('new', T('Novas'), 50) + group('doing', T('Em andamento'), 100) + group('done', T('Entregues'), 5);
  const note = d.problem === 'shape' ? say('nota', T('Não entendi a lista de comissões. O VGen pode ter mudado.'), go) : d.problem ? say('nota', T('Não consegui ler as comissões agora. O Flare tenta de novo sozinho.'), go)
    : d.unknown ? say('nota', T(d.unknown === 1 ? 'Não entendi o estado de {n} comissão.' : 'Não entendi o estado de {n} comissões.', { n: d.unknown }), go)
    : d.partial ? say('nota', T('Não entendi parte da lista de comissões. Confira no VGen.'), go) : '';
  const waits = d.waits.length ? `<h2 data-key="t-espera">${T('Esperando resposta')} <span class="n">${d.waits.length}</span></h2><div class="card" data-key="espera">${d.waits.map((w) => `<div class="row" data-key="w-${esc(w.cid)}">${who('vgen', { avatar: w.avatar })}<div class="grow"><div class="t one">${esc(w.who || T('Alguém'))}</div><div class="s">${hoursAgo(w.at)}</div></div><button class="btn" data-act="open" data-url="https://vgen.co/?chat=${encodeURIComponent(w.user)}">${T('Responder')}</button></div>`).join('')}</div>` : '';
  const how = { open: T('Aberto'), waitlist: T('Fila de espera'), closed: T('Fechado') };
  const artists = `<h2 data-key="t-vagas">${T('Avisar quando abrir vaga')}</h2><div class="card" data-key="vagas"><div class="row" data-key="novo"><input id="artist" placeholder="${T('Link do artista no VGen')}" aria-label="${T('Link do artista no VGen')}" maxlength="200" autocomplete="off" spellcheck="false"><button class="btn" data-act="artistAdd">${T('Adicionar')}</button></div>${d.artists.map((a) => `<div class="row" data-key="a-${esc(a.id)}">${who('vgen', a)}<button class="inner" data-act="open" data-url="https://vgen.co/${encodeURIComponent(a.handle)}"><span class="grow t one">${esc(a.name)}</span></button><span class="state ${a.state === 'open' && !a.bad ? 'entregue' : ''}">${a.bad ? T('Não consegui ver') : a.state === 'open' ? ICONS.certo + how.open : how[a.state] || T('Conferindo…')}</span><button type="button" class="undo" data-act="artistRemove" data-id="${esc(a.id)}" aria-label="${T('Remover {a}', { a: esc(a.name) })}" data-dica="${T('Remover')}">${ICONS.fechar}</button></div>`).join('')}</div>`;
  const when = src ? `<h2 data-key="t-quando">${T('Quando avisar')}</h2><div class="card" data-key="quando">${row('lead', T('Prazo de entrega'), `<select data-chg="deskLead" aria-label="${T('Avisar do prazo')}">${opts(d.LEADS.map((n) => [n, n === 1 ? T('1 dia antes') : T('{n} dias antes', { n })]), d.lead)}</select>`)}${row('hours', T('Cliente sem resposta'), `<select data-chg="deskHours" aria-label="${T('Avisar do cliente sem resposta')}">${opts(d.HOURS.map((n) => [n, T('depois de {n} h', { n })]), d.hours)}</select>`)}</div>`
    : `<div class="card" data-key="semaviso"><div class="row"><div class="grow t">${T('Receber os avisos do VGen')}</div>${make(net('vgen'))}</div></div>`;
  return waits + note + (lists || (note ? '' : say('vazio', d.at ? T('Nenhuma comissão agora') : T('Lendo as suas comissões…'), ''))) + artists + when;
};
Object.assign(acts, {
  deskClear: (d) => call('deskDate', { id: d.id, date: '' }),
  async artistAdd(_d, el) {
    const i = $('#artist'), q = i.value.trim(); if (!q) return i.focus();
    el.disabled = true;
    try { const r = await call('artistAdd', { q }); i.value = ''; toast(r.state === 'open' ? T('{a} já está com vagas abertas', { a: r.name }) : T('Aviso adicionado')); } finally { el.disabled = false; }
  },
  artistRemove: (d) => call('artistRemove', { id: d.id }),
});
Object.assign(changes, {
  deskDate: (d, v) => call('deskDate', { id: d.id, date: v }),
  deskLead: (_d, v) => call('deskSet', { lead: +v }),
  deskHours: (_d, v) => call('deskSet', { hours: +v }),
});
// The whole button opens the calendar, not only the small icon.
document.addEventListener('click', (e) => { const i = e.target.closest('.btn.date')?.querySelector('input'); if (i) try { i.showPicker(); } catch {} });
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'artist') $('[data-act=artistAdd]').click(); });
