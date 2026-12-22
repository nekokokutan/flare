const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('app', {
  call: (name, args) => ipcRenderer.invoke('call', name, args),
  onState: (fn) => ipcRenderer.on('state', (_e, s) => fn(s)),
});

contextBridge.exposeInMainWorld('contaCanto', { call: (fn, arg) => ipcRenderer.invoke('conta-canto', fn, arg), on: (fn) => ipcRenderer.on('conta-canto', (_e, s) => fn(s)) });
contextBridge.exposeInMainWorld('contaFlare', { call: (fn, arg) => ipcRenderer.invoke('conta-flare', fn, arg), on: (fn) => ipcRenderer.on('conta-flare', (_e, s) => fn(s)) });
