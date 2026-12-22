// Bridge for the installer screen: only these functions.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('setup', {
  info: () => ipcRenderer.invoke('setup:info'),
  aberto: () => ipcRenderer.invoke('setup:aberto'),
  escolher: (modo, dados, idioma) => ipcRenderer.invoke('setup:escolher', modo, !!dados, idioma || ''),
  fechar: () => ipcRenderer.invoke('setup:fechar'),
  min: () => ipcRenderer.invoke('setup:min'),
  onEstado: (f) => ipcRenderer.on('setup:estado', (_e, v) => f(v)),
});
