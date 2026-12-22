// Bridge for the installer screen: only these functions.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('native', {
  info: () => ipcRenderer.invoke('setup:info'),
  isOpen: () => ipcRenderer.invoke('setup:open'),
  run: (act, data, lang) => ipcRenderer.invoke('setup:run', act, !!data, lang || ''),
  download: () => ipcRenderer.invoke('setup:download'),
  cancel: () => ipcRenderer.invoke('setup:cancel'),
  reopen: () => ipcRenderer.invoke('setup:reopen'),
  close: () => ipcRenderer.invoke('setup:close'),
  minimize: () => ipcRenderer.invoke('setup:min'),
  onState: (f) => ipcRenderer.on('setup:state', (_e, v) => f(v)),
  onEnd: (f) => ipcRenderer.on('setup:end', (_e, error, again) => f(error, again)),
  onNewer: (f) => ipcRenderer.on('setup:newer', (_e, v) => f(v)),
});
