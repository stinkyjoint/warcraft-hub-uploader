'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hub', {
    state: () => ipcRenderer.invoke('state'),
    scan: () => ipcRenderer.invoke('scan'),
    save: (values) => ipcRenderer.invoke('save', values),
    test: () => ipcRenderer.invoke('test'),
    addFolder: () => ipcRenderer.invoke('addFolder'),
    removeFolder: (folder) => ipcRenderer.invoke('removeFolder', folder),
    upload: (id) => ipcRenderer.invoke('upload', id),
    open: (url) => ipcRenderer.invoke('open', url),
    on: (channel, fn) => { if (['history', 'rescan'].includes(channel)) ipcRenderer.on(channel, (_e, v) => fn(v)); },
});
