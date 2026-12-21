const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('update', { choose: (v) => ipcRenderer.invoke('update-choice', v) });
