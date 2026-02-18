const { contextBridge } = require('electron');

// Expose a flag so the game knows it's running in Electron
contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  platform: process.platform,
});
