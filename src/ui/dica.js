/* Tooltip on demand (no dependencies). Same look and behavior as Nowbar's.
   Resting the mouse, focusing with the keyboard or holding a click/touch for ~0.5 s shows the data-dica text.
   Holding never triggers the element. Usage: <button data-dica="...">  +  Dica.iniciar()  (once). */
(function (raiz) {
  'use strict';
  var cfg = { atraso: 500, segurar: 500, margem: 8 };
  var balao = null, alvo = null, pendente = null, timer = 0, segurado = false, iniciado = false;
  var xy = null, obs = null;
  var SEM_SEGURAR = 'input[type=range], input[type=text], input[type=search], input:not([type]), textarea, select, [contenteditable]';

  function achar(n) { return n && n.closest ? n.closest('[data-dica]') : null; }
  function semTitle(el) {
    if (!el.hasAttribute('title')) return;
    if (!el.hasAttribute('aria-label')) el.setAttribute('aria-label', el.getAttribute('title'));
    el.removeAttribute('title');
  }
  function topo() { return typeof balao.showPopover === 'function'; }

  function criar() {
    balao = document.createElement('div');
    balao.className = 'dica'; balao.id = 'dica-balao';
    balao.setAttribute('role', 'tooltip');
    if ('popover' in HTMLElement.prototype) balao.setAttribute('popover', 'manual');
  }

  function esconder() {
    clearTimeout(timer); pendente = null;
    if (!alvo) return;
    var antes = alvo.getAttribute('data-dica-aria');
    if (antes) alvo.setAttribute('aria-describedby', antes); else alvo.removeAttribute('aria-describedby');
    alvo.removeAttribute('data-dica-aria');
    alvo = null;
    if (obs) obs.disconnect();
    if (topo()) { if (balao.matches(':popover-open')) balao.hidePopover(); } else balao.remove();
  }

  function posicionar() {
    var a = alvo.getBoundingClientRect(), M = cfg.margem, G = 6, b = balao;
    var W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
    var w = b.offsetWidth, h = b.offsetHeight;
    var cx = xy ? xy.x : a.left + a.width / 2;
    var x = Math.max(M, Math.min(W - w - M, cx - w / 2));
    var y = a.bottom + G;                                   // below, as in Nowbar
    if (y + h > H - M) y = Math.max(M, a.top - G - h);       // no room: above
    // Never cover the pointer.
    if (xy && xy.x >= x - 4 && xy.x <= x + w + 4 && xy.y >= y - 4 && xy.y <= y + h + 4)
      y = xy.y + 20 + h <= H - M ? xy.y + 20 : Math.max(M, xy.y - 14 - h);
    b.style.left = '0px'; b.style.top = '0px';
    var o = b.getBoundingClientRect();                      // compensates for a container with transform (without popover)
    b.style.left = (x - o.left) + 'px'; b.style.top = (y - o.top) + 'px';
  }

  function mostrar(el) {
    var s = el && el.getAttribute('data-dica');
    if (!s || !el.isConnected) return;
    try { if (document.querySelector('select:open')) return; } catch (_) {}
    esconder();
    if (!balao) criar();
    alvo = el;
    balao.textContent = s;
    if (topo()) { if (!balao.isConnected) document.body.appendChild(balao); balao.showPopover(); }
    else (el.closest('dialog[open]') || document.body).appendChild(balao);
    var d = el.getAttribute('aria-describedby') || '';
    el.setAttribute('data-dica-aria', d);
    el.setAttribute('aria-describedby', (d ? d + ' ' : '') + balao.id);
    posicionar();
    if (!obs) obs = new MutationObserver(function () { if (alvo && !alvo.isConnected) esconder(); });
    obs.observe(document.documentElement, { childList: true, subtree: true });
  }

  function agendar(el, espera, aoMostrar) {
    clearTimeout(timer); pendente = el;
    timer = setTimeout(function () { pendente = null; if (aoMostrar) aoMostrar(); mostrar(el); }, espera);
  }

  function iniciar(op) {
    op = op || {};
    if (op.atraso != null) cfg.atraso = op.atraso;
    if (op.segurar != null) cfg.segurar = op.segurar;
    if (op.margem != null) cfg.margem = op.margem;
    if (iniciado) return; iniciado = true;
    var d = document;
    d.querySelectorAll('[data-dica][title]').forEach(semTitle);
    d.addEventListener('pointerover', function (e) {
      var el = achar(e.target);
      if (el) semTitle(el);
      if (e.buttons || e.pointerType === 'touch') return;
      if (el && (el === alvo || el === pendente)) return;
      esconder();
      if (el) agendar(el, cfg.atraso);
    }, true);
    d.addEventListener('pointermove', function (e) {
      if (e.buttons && xy && Math.hypot(e.clientX - xy.x, e.clientY - xy.y) > 6 && !segurado) esconder();
      if (!e.buttons) xy = { x: e.clientX, y: e.clientY };
    }, true);
    d.addEventListener('pointerdown', function (e) {
      esconder(); segurado = false; xy = { x: e.clientX, y: e.clientY };
      var el = e.button === 0 && !e.target.closest(SEM_SEGURAR) && achar(e.target);
      if (el) agendar(el, cfg.segurar, function () { segurado = true; });
    }, true);
    d.addEventListener('pointerup', function () {
      if (segurado) setTimeout(function () { segurado = false; esconder(); }, 60); else esconder();
    }, true);
    d.addEventListener('click', function (e) {
      if (segurado && e.detail) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    d.addEventListener('contextmenu', function (e) { if (segurado) e.preventDefault(); }, true);
    d.addEventListener('focusin', function (e) {
      if (!e.target.matches(':focus-visible') || e.target.matches(SEM_SEGURAR)) return;
      var el = achar(e.target); esconder(); xy = null;
      if (el) { semTitle(el); agendar(el, cfg.atraso); }
    });
    d.addEventListener('focusout', function (e) {
      var el = achar(e.target);
      if (el && (el === alvo || el === pendente) && !el.contains(e.relatedTarget)) esconder();
    });
    ['scroll', 'wheel', 'keydown', 'pointercancel', 'change'].forEach(function (n) { d.addEventListener(n, esconder, true); });
    d.documentElement.addEventListener('pointerleave', esconder);
    raiz.addEventListener('blur', esconder);
    raiz.addEventListener('resize', esconder);
  }

  function texto(el, s) {
    if (!el) return;
    if (s) el.setAttribute('data-dica', s); else el.removeAttribute('data-dica');
    if (el !== alvo) return;
    if (!s) return esconder();
    balao.textContent = s; posicionar();
  }

  var Dica = { iniciar: iniciar, texto: texto, esconder: esconder };
  raiz.Dica = Dica;
  if (typeof module === 'object' && module && module.exports) module.exports = Dica;
})(typeof window !== 'undefined' ? window : this);
