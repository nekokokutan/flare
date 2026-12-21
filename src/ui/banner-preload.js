const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('banner', {
  on: (fn) => ipcRenderer.on('banner', (_e, x) => fn(x)),
  over: (on) => ipcRenderer.send('banner-over', on),
  open: (id) => ipcRenderer.send('banner-open', id),
  empty: () => ipcRenderer.send('banner-empty'),
});
