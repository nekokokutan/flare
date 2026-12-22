const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('update', { choose: (v) => ipcRenderer.invoke('update-choice', v), onPct: (f) => ipcRenderer.on('update-pct', (_e, p) => f(p)) });
