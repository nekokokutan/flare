const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('banner', {
  on: (fn) => ipcRenderer.on('banner', (_e, x) => fn(x)),
  sound: (fn) => ipcRenderer.on('banner-sound', (_e, x) => fn(x)),
  over: (on) => ipcRenderer.send('banner-over', on),
  aim: (fn) => ipcRenderer.on('banner-aim', (_e, at) => fn(at)),
  game: (fn) => ipcRenderer.on('banner-game', (_e, on) => fn(on)),
  open: (id) => ipcRenderer.send('banner-open', id),
  later: (id) => ipcRenderer.send('banner-later', id),
  empty: () => ipcRenderer.send('banner-empty'),
});
