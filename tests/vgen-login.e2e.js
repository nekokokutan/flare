// Does the VGen login survive closing the app? Creates a fake session cookie, closes and reopens.
// Usage: electron tests/vgen-login.e2e.js <folder> <gravar|ler>
const { app, session } = require('electron');
process.on('uncaughtException', (e) => { console.log('ERRO', e.stack || String(e)); process.exit(1); }); // test error: console only, never a window on screen
const path = require('path');
const [dir, step] = process.argv.slice(2);
app.setPath('userData', dir);
setTimeout(() => { console.log('FALHOU: demorou demais'); app.exit(1); }, 20000);
app.whenReady().then(async () => {
  const ses = session.fromPartition('persist:vgen');
  if (step === 'gravar') {
    const { createVgen } = require('../src/vgen-window');
    const v = createVgen({ store: { state: { vgen: {} }, saveState() {} }, icon: path.join(__dirname, '../build/icon.png'), onMessage() {}, onChange() {}, log: console.log });
    v.ensureForTest();
    await ses.cookies.set({ url: 'https://api.vgen.co/', name: 'teste_sessao', value: '1', domain: '.vgen.co', secure: true, httpOnly: true });
    await ses.cookies.set({ url: 'https://example.com/', name: 'outro', value: '1' });
    await new Promise((r) => setTimeout(r, 1500));
    await ses.cookies.flushStore();
    v.quit(); app.quit();
  } else {
    const c = (await ses.cookies.get({ name: 'teste_sessao' }))[0];
    const o = (await ses.cookies.get({ name: 'outro' }))[0];
    const days = c && Math.round((c.expirationDate - Date.now() / 1000) / 86400);
    console.log(c && c.httpOnly && c.secure && !o ? `ok login guardado depois de fechar (${days} dias), só para vgen.co` : `FALHOU: ${JSON.stringify({ c, o })}`);
    app.exit(c ? 0 : 1);
  }
});
