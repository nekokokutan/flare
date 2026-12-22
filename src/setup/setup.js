// Installer screens. Portuguese or English, from the Windows language. NSIS does the work; this only offers the choices and shows progress.
const TX = {
  pt: {
    what: 'Avisos das suas redes, cada um no seu canal do Discord.', install: 'Instalar',
    have: '{p} {v} está instalado', haveNoVer: '{p} está instalado',
    repair: 'Reparar', updateTo: 'Atualizar para {n}', otherVer: 'Instalar a versão {n}', keepD: 'Mantém seus ajustes e login.',
    clean: 'Instalação limpa', cleanD: 'Apaga ajustes, login e dados. Instala do zero.',
    un: 'Desinstalar', unD: 'Tira o {p} deste computador.',
    unT: 'Desinstalar o {p}', goes: 'Sai', stays: 'Fica',
    settings: 'Ajustes e canais', login: 'Login das redes', history: 'Histórico e registros', startup: 'Iniciar com o Windows',
    files: 'Seus arquivos', others: 'Outros apps', program: 'O programa e os atalhos', settingsLogin: 'Ajustes, canais e login', filesOthers: 'Seus arquivos e outros apps',
    alsoData: 'Apagar também meus ajustes e login', cancel: 'Cancelar', cleanGo: 'Apagar e instalar', unGo: 'Desinstalar',
    openT: 'O {p} está aberto', openD: 'Ele vai fechar para continuar.', openGo: 'Fechar e continuar',
    wInstall: 'Instalando o {p}…', wUpdate: 'Atualizando o {p}…', wRepair: 'Reparando o {p}…', wClean: 'Instalando do zero…', wUn: 'Desinstalando o {p}…',
    sFechar: 'Fechando o {p}…', sCopiar: 'Copiando os arquivos…', sApagar: 'Apagando ajustes e login…', sRemover: 'Removendo os arquivos…',
    doneInst: '{p} instalado', doneUpd: '{p} atualizado', doneRep: '{p} reparado', opening: 'Abrindo…',
    gone: '{p} desinstalado', goneKeep: 'Seus ajustes ficaram guardados.', goneDel: 'Ajustes e login apagados.',
    failInst: 'Não deu para instalar', failUn: 'Não deu para desinstalar',
    eFechar: 'O {p} não fechou. Feche ele pelo ícone perto do relógio e tente de novo.', eArquivo: 'Faltou o arquivo {d}.',
    eSobrou: 'Alguns arquivos não saíram de {d}.', eVelho: 'O desinstalador da versão anterior falhou (código {d}).', eOutro: 'Algo deu errado.',
    aVoltou: 'A versão {d} continua instalada.', aGuardada: 'A versão anterior ficou em {d}.', aBaixe: 'Baixe o instalador de novo.',
    close: 'Fechar', min: 'Minimizar',
  },
  en: {
    what: 'Alerts from your networks, each one in its own Discord channel.', install: 'Install',
    have: '{p} {v} is installed', haveNoVer: '{p} is installed',
    repair: 'Repair', updateTo: 'Update to {n}', otherVer: 'Install version {n}', keepD: 'Keeps your settings and login.',
    clean: 'Clean install', cleanD: 'Deletes settings, login and data. Installs from scratch.',
    un: 'Uninstall', unD: 'Removes {p} from this computer.',
    unT: 'Uninstall {p}', goes: 'Goes', stays: 'Stays',
    settings: 'Settings and channels', login: 'Network logins', history: 'History and logs', startup: 'Start with Windows',
    files: 'Your files', others: 'Other apps', program: 'The program and shortcuts', settingsLogin: 'Settings, channels and login', filesOthers: 'Your files and other apps',
    alsoData: 'Also delete my settings and login', cancel: 'Cancel', cleanGo: 'Delete and install', unGo: 'Uninstall',
    openT: '{p} is open', openD: 'It will close to continue.', openGo: 'Close and continue',
    wInstall: 'Installing {p}…', wUpdate: 'Updating {p}…', wRepair: 'Repairing {p}…', wClean: 'Installing from scratch…', wUn: 'Uninstalling {p}…',
    sFechar: 'Closing {p}…', sCopiar: 'Copying files…', sApagar: 'Deleting settings and login…', sRemover: 'Removing files…',
    doneInst: '{p} installed', doneUpd: '{p} updated', doneRep: '{p} repaired', opening: 'Opening…',
    gone: '{p} uninstalled', goneKeep: 'Your settings were kept.', goneDel: 'Settings and login deleted.',
    failInst: 'Could not install', failUn: 'Could not uninstall',
    eFechar: '{p} did not close. Close it from the icon near the clock and try again.', eArquivo: 'The file {d} is missing.',
    eSobrou: 'Some files could not be removed from {d}.', eVelho: 'The uninstaller of the previous version failed (code {d}).', eOutro: 'Something went wrong.',
    aVoltou: 'Version {d} is still installed.', aGuardada: 'The previous version was kept in {d}.', aBaixe: 'Download the installer again.',
    close: 'Close', min: 'Minimize',
  },
};
const LISTS = {
  clean: [['settings', 'login', 'history', 'startup'], ['files', 'others']],
  unData: [['program', 'startup', 'settingsLogin', 'history'], ['files', 'others']],
  unKeep: [['program', 'startup'], ['settingsLogin', 'history', 'filesOthers']],
};
const FOCUS = { idioma: '#lPt', instalar: '#iGo', gerenciar: '#mRepair', confirmar: '#cNo', aberto: '#oGo', feito: '#dGo', falhou: '#xGo' };
const ERR = { fechar: 'eFechar', arquivo: 'eArquivo', sobrou: 'eSobrou', velho: 'eVelho' };
const AFTER = { voltou: 'aVoltou', guardada: 'aGuardada', baixe: 'aBaixe' };

const $ = (s) => document.querySelector(s);
let E = {}, L = 'pt', pickedLang = '', here = '', act = '', back = '', pend = null, ended = false;
const T = (k, d = '') => (TX[L][k] ?? TX.pt[k] ?? k).replaceAll('{p}', E.produto || 'Flare').replaceAll('{v}', (E.instalada || '').trim()).replaceAll('{n}', E.versao || '').replaceAll('{d}', d);
const updating = () => E.botao === 'atualizar';

function go(s) {
  here = s;
  document.querySelectorAll('section').forEach((e) => e.classList.toggle('on', e.id === s));
  document.body.classList.toggle('busy', s === 'trabalho');
  paint();
  const f = s === 'idioma' ? (L === 'en' ? '#lEn' : '#lPt') : FOCUS[s];
  if (f && $(f).offsetParent) $(f).focus();
}

const beta = () => Object.assign(document.createElement('span'), { className: 'beta', textContent: 'beta' }); // Flare is in beta

function list(el, keys) { el.replaceChildren(...keys.map((k) => Object.assign(document.createElement('li'), { textContent: T(k) }))); }

function paint() {
  document.documentElement.lang = L === 'pt' ? 'pt-BR' : 'en';
  document.title = E.produto || 'Flare';
  document.querySelectorAll('[data-t]').forEach((e) => { e.textContent = T(e.dataset.t); });
  document.querySelectorAll('.prod').forEach((e) => { e.textContent = E.produto || 'Flare'; e.append(beta()); });
  for (const [b, k] of [['#wMin', 'min'], ['#wClose', 'close']]) { $(b).title = T(k); $(b).setAttribute('aria-label', T(k)); }
  $('#mT').textContent = T((E.instalada || '').trim() ? 'have' : 'haveNoVer');
  $('#mT').append(beta());
  $('#mRepairT').textContent = T(updating() ? 'updateTo' : E.botao === 'outra' ? 'otherVer' : 'repair');
  // confirmation
  const un = act === 'uninstall', data = $('#cData').checked;
  $('#cT').textContent = T(un ? 'unT' : 'clean');
  const [goes, stays] = LISTS[un ? (data ? 'unData' : 'unKeep') : 'clean'];
  list($('#cGoes'), goes); list($('#cStays'), stays);
  $('#cRow').style.display = un ? '' : 'none';
  $('#cYes').textContent = T(un ? 'unGo' : 'cleanGo');
  $('#oT').textContent = T('openT');
  $('#mLang').textContent = L === 'pt' ? 'English' : 'Português';
  $('#lPt').classList.toggle('sel', L === 'pt'); $('#lEn').classList.toggle('sel', L === 'en');
  // work
  $('#wT').textContent = T({ install: 'wInstall', repair: updating() ? 'wUpdate' : 'wRepair', clean: 'wClean', uninstall: 'wUn' }[act] || 'wInstall');
  $('#wD').textContent = { fechar: T('sFechar'), copiar: T('sCopiar'), apagar: T('sApagar'), remover: T('sRemover') }[E.passo] || '';
  // end
  if (un) { $('#dT').textContent = T('gone'); $('#dD').textContent = T(E.dados === '1' ? 'goneDel' : 'goneKeep'); }
  else { $('#dT').textContent = T(act === 'repair' ? (updating() ? 'doneUpd' : 'doneRep') : 'doneInst'); $('#dD').textContent = T('opening'); }
  $('#dGo').style.display = un ? '' : 'none';
  $('#xT').textContent = T(un ? 'failUn' : 'failInst');
  const why = ERR[E.erro] ? T(ERR[E.erro], E.detalhe || '') : T('eOutro');
  const after = AFTER[E.depois] ? ' ' + T(AFTER[E.depois], E.depoisInfo || '') : '';
  $('#xD').textContent = why + after;
}

function ask(a) { act = a; $('#cData').checked = false; go('confirmar'); }

async function pick(modo, dados = false) {
  act = modo;
  if (await setup.aberto()) { pend = { modo, dados }; back = here; go('aberto'); return; }
  run(modo, dados);
}

async function run(modo, dados) {
  act = modo; E.passo = ''; go('trabalho');
  // A fresh installation passes the chosen language to the app; repairing and updating keep the app's own.
  const idioma = modo === 'install' || modo === 'clean' ? L : pickedLang;
  if (!(await setup.escolher(modo, dados, idioma))) return;
  check();
}

function check() {
  if (here !== 'trabalho' || ended) return;
  if (E.fase === 'feito') {
    ended = true; go('feito');
    if (act !== 'uninstall') setTimeout(() => setup.fechar(), 1400); // the window closes and NSIS opens the app
  } else if (E.fase === 'falhou') { ended = true; go('falhou'); }
  else paint();
}

const chooseLang = (l) => { L = l; pickedLang = l; go('instalar'); };
$('#lPt').onclick = () => chooseLang('pt');
$('#lEn').onclick = () => chooseLang('en');
$('#mLang').onclick = () => { L = L === 'pt' ? 'en' : 'pt'; pickedLang = L; paint(); };
$('#iGo').onclick = () => pick('install');
$('#mRepair').onclick = () => pick('repair');
$('#mClean').onclick = () => ask('clean');
$('#mUn').onclick = () => ask('uninstall');
$('#cNo').onclick = () => (E.tela === 'desinstalar' ? setup.fechar() : go('gerenciar'));
$('#cYes').onclick = () => pick(act, act === 'uninstall' && $('#cData').checked);
$('#cData').onchange = paint;
$('#oGo').onclick = () => pend && run(pend.modo, pend.dados);
$('#oNo').onclick = () => go(back);
$('#dGo').onclick = $('#xGo').onclick = $('#wClose').onclick = () => setup.fechar();
$('#wMin').onclick = () => setup.min();

addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    if (here === 'confirmar') $('#cNo').click();
    else if (here === 'instalar') go('idioma');
    else if (here === 'aberto') $('#oNo').click();
    else if (here !== 'trabalho') setup.fechar();
  } else if (e.key === 'Enter' && here === 'instalar' && !(document.activeElement instanceof HTMLButtonElement)) {
    e.preventDefault(); $('#iGo').click();
  }
});

setup.onEstado((v) => { E = v; check(); });
setup.info().then((i) => {
  E = i.estado; L = i.appLang || i.lang;
  document.querySelectorAll('img.logo').forEach((e) => { if (i.icon) e.src = i.icon; else e.remove(); });
  if (E.tela === 'desinstalar') ask('uninstall');
  else go(E.tela === 'gerenciar' ? 'gerenciar' : 'idioma'); // first installation: language comes first
});
