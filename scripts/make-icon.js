// Gera build/icon.png (512x512) a partir do desenho abaixo. Uso: npm run icon
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'vigia-icone-')));
// Quadrado escuro de cantos redondos, sino branco no meio e um ponto azul de "chegou aviso".
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2e2e30"/><stop offset="1" stop-color="#121213"/></linearGradient>
<linearGradient id="e" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity=".04"/></linearGradient></defs>
<rect x="24" y="24" width="464" height="464" rx="108" fill="url(#a)"/>
<rect x="25.5" y="25.5" width="461" height="461" rx="106.5" fill="none" stroke="url(#e)" stroke-width="3"/>
<g transform="translate(256 262) scale(.86) translate(-256 -262)">
<path fill="#fff" d="M256 112c-66 0-110 50-110 114 0 84-38 104-38 136 0 10 8 16 18 16h260c10 0 18-6 18-16 0-32-38-52-38-136 0-64-44-114-110-114z"/>
<path fill="#fff" d="M208 398h96c-4 26-24 42-48 42s-44-16-48-42z"/></g>
<circle cx="346" cy="150" r="46" fill="#0a84ff" stroke="#1f1f20" stroke-width="16"/></svg>`;
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false });
  await w.loadURL('data:text/html,<p>');
  const url = await w.webContents.executeJavaScript(`new Promise((ok,no)=>{const i=new Image();i.onload=()=>{const c=document.createElement('canvas');c.width=c.height=512;c.getContext('2d').drawImage(i,0,0);ok(c.toDataURL())};i.onerror=no;i.src='data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}'})`);
  fs.writeFileSync(path.join(__dirname, '..', 'build', 'icon.png'), Buffer.from(url.split(',')[1], 'base64'));
  app.exit(0);
});
