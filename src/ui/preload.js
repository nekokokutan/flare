const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('app', {
  call: (name, args) => ipcRenderer.invoke('call', name, args),
  onState: (fn) => ipcRenderer.on('state', (_e, s) => fn(s)),
});
