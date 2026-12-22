// "Account" row in Settings and the question shown when the account's settings reach this PC.
(() => {
  const TX = {
    pt: { h: 'Conta', copy: 'Cópia dos ajustes', same: 'Salva na conta', saving: 'Salvando…', later: 'Sem conexão. O Flare tenta de novo sozinho.', update: 'A cópia é de uma versão mais nova. Atualize o Flare.', choose: 'Escolha qual usar', pick: 'Escolher', again: 'Tentar agora', here: 'Mandar para o Discord neste PC',
      hereSub: 'Ligue em um PC só, para o aviso não chegar repetido.', arriveT: 'Trazer seus ajustes?', arriveP: 'Sua conta tem os avisos, canais e ajustes do Flare. Os logins das redes não vão na cópia: entre só nas que faltarem neste PC.', bring: 'Trazer', chooseT: 'Quais ajustes usar?', chooseP: 'Os deste PC e os da conta estão diferentes. Os que você não escolher são substituídos.', theirs: 'Usar os da conta', mine: 'Usar os deste PC', no: 'Agora não',
      pcT: 'Você usa o Flare em outro PC também?', pcP: 'Se os dois mandarem para o Discord, cada aviso chega repetido. Dá para mudar em Ajustes.', only: 'Não, só neste', two: 'Sim, o outro manda' },
    en: { h: 'Account', copy: 'Settings copy', same: 'Saved to your account', saving: 'Saving…', later: 'No connection. Flare will try again by itself.', update: 'The copy is from a newer version. Update Flare.', choose: 'Choose which one to use', pick: 'Choose', again: 'Try now', here: 'Send to Discord from this PC',
      hereSub: 'Turn it on for one PC only, so alerts don’t arrive twice.', arriveT: 'Bring your settings?', arriveP: 'Your account has your Flare alerts, channels and settings. Network sign-ins aren’t in the copy, so sign in to any that are missing on this PC.', bring: 'Bring them', chooseT: 'Which settings should Flare use?', chooseP: 'This PC and your account have different settings. The ones you don’t choose are replaced.', theirs: 'Use my account’s', mine: 'Use this PC’s', no: 'Not now',
      pcT: 'Do you also use Flare on another PC?', pcP: 'If both send to Discord, every alert arrives twice. You can change this in Settings.', only: 'No, only this one', two: 'Yes, the other one sends' },
  };
  let v = null, asked = false, keep = '', box = null; const t = () => TX[v?.lang === 'en' ? 'en' : 'pt'];
  const css = document.createElement('style');
  css.textContent = '#conta{flex:none;margin-top:8px;padding-top:6px;border-top:1px solid var(--line)}#conta button,#conta input{-webkit-app-region:no-drag}#conta-ask{width:min(300px,calc(100vw - 32px))}#conta-ask .in{padding:20px 16px 16px;text-align:center}#conta-ask img{display:block;margin:0 auto 12px}#conta-ask b{display:block;font-weight:600;margin:0 4px}#conta-ask p{font-size:12px;line-height:16px;color:var(--text-2);margin:6px 4px 16px}#conta-ask .acts{display:grid;gap:8px}#conta-ask .btn{width:100%;text-align:center;justify-content:center}@container win (max-width:859px){#conta .txt{display:none}#conta .conta{justify-content:center}}';
  document.head.append(css);
  window.contaAjustes = () => {
    if (!v || v.step === 'off') return ''; const x = t(), wait = v.step === 'choose' || v.step === 'arrive', b = wait ? ['ask', x.pick] : v.step === 'later' ? ['retry', x.again] : null;
    return `<h2>${x.h}</h2><div class="card"><div class="row" data-key="conta-copia"><div class="grow"><div class="t">${x.copy}</div><div class="s">${wait ? x.choose : x[v.step]}</div></div>${b ? `<button class="btn ${wait ? 'main' : ''}" data-conta="${b[0]}">${b[1]}</button>` : ''}</div>`
      + (v.several ? `<div class="row" data-key="conta-aqui"><div class="grow"><div class="t">${x.here}</div><div class="s">${x.hereSub}</div></div><button type="button" class="switch" role="switch" aria-checked="${v.here}" data-conta="here" aria-label="${x.here}"></button></div>` : '') + '</div>';
  };
  const busy = () => [...document.querySelectorAll('dialog')].some((d) => d.open && d !== box && d.id !== 'sheet');
  function show(kind) {
    const x = t(); if (!box) { box = document.createElement('dialog'); box.id = 'conta-ask'; box.setAttribute('aria-labelledby', 'conta-ask-t'); document.body.append(box); }
    const [title, text, acts] = kind === 'pc' ? [x.pcT, x.pcP, [['only', x.only], ['two', x.two]]] : kind === 'arrive' ? [x.arriveT, x.arriveP, [['there', x.bring, 1], ['no', x.no]]] : [x.chooseT, x.chooseP, [['there', x.theirs], ['here', x.mine], ['no', x.no]]];
    box.innerHTML = `<div class="in"><img src="../../build/icon-ui.png" alt="" width="52" height="52"><b id="conta-ask-t">${title}</b><p>${text}</p><div class="acts">${acts.map(([k, l, m]) => `<button class="btn ${m ? 'main' : ''}" data-conta="${k}">${l}</button>`).join('')}</div></div>`;
    if (!box.open) box.showModal();
  }
  async function send(second) { box?.close(); draw(await contaFlare.call('answer', { keep, ...(typeof second === 'boolean' ? { second } : {}) })); }
  document.addEventListener('click', async (e) => {
    const k = e.target.closest?.('[data-conta]')?.dataset.conta; if (!k) return;
    if (k === 'ask') show(v.step); else if (k === 'retry') draw(await contaFlare.call('retry')); else if (k === 'here' && !box?.open) draw(await contaFlare.call('here', !v.here));
    else if (k === 'no') box.close(); else if (k === 'there' || k === 'here') { keep = k; if (v.first || v.step === 'arrive') show('pc'); else send(); } else if (k === 'only' || k === 'two') send(k === 'two');
  });
  function draw(s) {
    if (!s) return; v = s; if (typeof render === 'function') render();
    if (v.step !== 'choose' && v.step !== 'arrive') { asked = false; return; }
    if (!asked && !busy()) { asked = true; if (!box?.open) show(v.step); }
  }
  contaFlare.on(draw); contaFlare.call('get').then(draw, () => {});
})();
