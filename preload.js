const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  updateTray: (state) => ipcRenderer.send('timer-update', state),
  sendNotification: (opts) => ipcRenderer.send('send-notification', opts),
  onTrayToggle: (callback) => ipcRenderer.on('tray-toggle', callback),
});
