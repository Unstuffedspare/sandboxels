const { contextBridge, ipcRenderer } = require('electron');

// Expose a secure API to the renderer process
contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  platform: process.platform,

  // --- File Operations (invoke = async, returns promise) ---
  saveFile: (data, defaultName) =>
    ipcRenderer.invoke('save-file', { data, defaultName }),

  loadFile: () =>
    ipcRenderer.invoke('load-file'),

  saveScreenshot: (dataUrl, defaultName) =>
    ipcRenderer.invoke('save-screenshot', { dataUrl, defaultName }),

  loadModFile: () =>
    ipcRenderer.invoke('load-mod-file'),

  // --- Window Operations ---
  toggleFullscreen: () =>
    ipcRenderer.invoke('toggle-fullscreen'),

  setTitle: (title) =>
    ipcRenderer.send('set-title', title),

  getUserDataPath: () =>
    ipcRenderer.invoke('get-user-data-path'),

  // --- Custom title bar controls (Linux) ---
  windowMinimize: () =>
    ipcRenderer.send('window-minimize'),

  windowMaximize: () =>
    ipcRenderer.send('window-maximize'),

  windowClose: () =>
    ipcRenderer.send('window-close'),

  windowIsMaximized: () =>
    ipcRenderer.invoke('window-is-maximized'),

  onWindowMaximizedChange: (callback) =>
    ipcRenderer.on('window-maximized-change', (event, isMaximized) => callback(isMaximized)),

  // --- Menu event listeners (main process -> renderer) ---
  onMenuSaveFile: (callback) =>
    ipcRenderer.on('menu-save-file', () => callback()),

  onMenuLoadFile: (callback) =>
    ipcRenderer.on('menu-load-file', () => callback()),

  onMenuSaveScreenshot: (callback) =>
    ipcRenderer.on('menu-save-screenshot', () => callback()),

  onMenuReset: (callback) =>
    ipcRenderer.on('menu-reset', () => callback()),

  onMenuTogglePause: (callback) =>
    ipcRenderer.on('menu-toggle-pause', () => callback()),

  onMenuStepFrame: (callback) =>
    ipcRenderer.on('menu-step-frame', () => callback()),

  onMenuBrushSize: (callback) =>
    ipcRenderer.on('menu-brush-size', (event, delta) => callback(delta)),

  onMenuShowMods: (callback) =>
    ipcRenderer.on('menu-show-mods', () => callback()),

  onMenuLoadModFile: (callback) =>
    ipcRenderer.on('menu-load-mod-file', () => callback()),
});
