// Links the standard installer screens (setup.js, apps.js) to Flare's installer. "native" comes from setup-preload.js.
Object.assign(SETUP_APPS.flare.pt, { ePart: 'Parou no meio. Abra o instalador de novo e tente mais uma vez.' });
Object.assign(SETUP_APPS.flare.en, { ePart: 'It stopped halfway. Open the installer again and retry.' });

let failed = false; // the installer already gave up: trying again opens it from the start
const screen7 = new Setup(document.getElementById('setup'), SETUP_APPS.flare, '../../build/icon-ui.png', {
  info: () => native.info(),
  isOpen: () => !failed && native.isOpen(),
  run: (act, o) => (act === 'download' ? native.download() : failed ? native.reopen() : native.run(act, act === 'uninstall' && o.data, o.lang)),
  cancel: () => native.cancel(), extra() {}, close: () => native.close(), minimize: () => native.minimize(),
});
native.onState((s) => screen7.state(s));
native.onEnd((error, again) => {
  failed = !!error && again; screen7.finish(error);
  document.title = document.querySelector('h1').textContent;
  if (!error && screen7.act !== 'uninstall') setTimeout(() => native.close(), 1400); // the window closes and the installer opens the app
});
// The answer about a newer version may arrive after the first screen: it is offered on "Continue".
native.onNewer((v) => { if (['lang', 'install'].includes(screen7.here)) screen7.I.newer = v; });
screen7.start();
