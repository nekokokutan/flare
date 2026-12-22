const { contextBridge, ipcRenderer } = require('electron');
const names = ['info', 'send', 'verify', 'copy', 'file', 'kept', 'open', 'reset', 'renew', 'name', 'devices', 'signOut', 'signOutAll', 'remove', 'close'];
contextBridge.exposeInMainWorld('conta', Object.fromEntries(names.map((n) => [n, (...a) => ipcRenderer.invoke('conta', n, ...a)])));
