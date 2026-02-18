const { app, BrowserWindow, Menu, shell, dialog, ipcMain } = require('electron');
const isLinux = process.platform === 'linux';
const path = require('path');
const fs = require('fs');

// --- Window State Persistence ---
const stateFile = path.join(app.getPath('userData'), 'window-state.json');

function loadWindowState() {
  try {
    return JSON.parse(fs.readFileSync(stateFile, 'utf-8'));
  } catch {
    return { width: 1024, height: 768 };
  }
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  const bounds = win.getBounds();
  const state = {
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    isMaximized: win.isMaximized(),
    isFullScreen: win.isFullScreen(),
  };
  try {
    fs.writeFileSync(stateFile, JSON.stringify(state));
  } catch {
    // ignore write errors
  }
}

// --- Main Window ---
let mainWindow;

function createWindow() {
  const state = loadWindowState();

  const windowOptions = {
    width: state.width,
    height: state.height,
    minWidth: 640,
    minHeight: 480,
    title: 'Sandboxels',
    icon: path.join(__dirname, '..', 'icons', 'android-chrome-384x384.png'),
    backgroundColor: '#0a0a0e',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
    show: false,
    autoHideMenuBar: false,
    // On Linux, remove the native title bar to avoid GTK theme mismatch
    ...(isLinux ? { frame: false } : {}),
  };

  // Restore position if it was saved
  if (state.x !== undefined && state.y !== undefined) {
    windowOptions.x = state.x;
    windowOptions.y = state.y;
  }

  mainWindow = new BrowserWindow(windowOptions);

  // Restore maximized/fullscreen state
  if (state.isMaximized) {
    mainWindow.maximize();
  }
  if (state.isFullScreen) {
    mainWindow.setFullScreen(true);
  }

  mainWindow.loadFile(path.join(__dirname, '..', 'index.html'));

  // Forward maximize/unmaximize events so the custom title bar can update
  mainWindow.on('maximize', () => {
    mainWindow.webContents.send('window-maximized-change', true);
  });
  mainWindow.on('unmaximize', () => {
    mainWindow.webContents.send('window-maximized-change', false);
  });

  // Show window when ready to avoid visual flash
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // Save state on close
  mainWindow.on('close', () => {
    saveWindowState(mainWindow);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Open external links in the default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Intercept navigation to external URLs
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  buildMenu();
}

// --- IPC Handlers ---

// Save file to disk with native dialog
ipcMain.handle('save-file', async (event, { data, defaultName }) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Save Simulation',
    defaultPath: defaultName || 'sandboxels-save.sbxls',
    filters: [
      { name: 'Sandboxels Save', extensions: ['sbxls'] },
      { name: 'JSON', extensions: ['json'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  if (result.canceled) return { canceled: true };
  try {
    fs.writeFileSync(result.filePath, data, 'utf-8');
    return { canceled: false, filePath: result.filePath };
  } catch (err) {
    return { canceled: true, error: err.message };
  }
});

// Load file from disk with native dialog
ipcMain.handle('load-file', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Load Simulation',
    filters: [
      { name: 'Sandboxels Save', extensions: ['sbxls', 'json', 'txt'] },
      { name: 'All Files', extensions: ['*'] },
    ],
    properties: ['openFile'],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true };
  }
  try {
    const filePath = result.filePaths[0];
    const content = fs.readFileSync(filePath, 'utf-8');
    return { canceled: false, content, filePath };
  } catch (err) {
    return { canceled: true, error: err.message };
  }
});

// Save screenshot with native dialog
ipcMain.handle('save-screenshot', async (event, { dataUrl, defaultName }) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Save Screenshot',
    defaultPath: defaultName || 'sandboxels-screenshot.png',
    filters: [
      { name: 'PNG Image', extensions: ['png'] },
    ],
  });
  if (result.canceled) return { canceled: true };
  try {
    // Strip the data URL prefix to get raw base64
    const base64Data = dataUrl.replace(/^data:image\/png;base64,/, '');
    fs.writeFileSync(result.filePath, Buffer.from(base64Data, 'base64'));
    return { canceled: false, filePath: result.filePath };
  } catch (err) {
    return { canceled: true, error: err.message };
  }
});

// Load a local mod file
ipcMain.handle('load-mod-file', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Load Mod',
    filters: [
      { name: 'JavaScript Mod', extensions: ['js'] },
      { name: 'All Files', extensions: ['*'] },
    ],
    properties: ['openFile', 'multiSelections'],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true };
  }
  try {
    const mods = result.filePaths.map((fp) => ({
      filePath: fp,
      name: path.basename(fp),
      content: fs.readFileSync(fp, 'utf-8'),
    }));
    return { canceled: false, mods };
  } catch (err) {
    return { canceled: true, error: err.message };
  }
});

// Get the user data path (for portable saves directory)
ipcMain.handle('get-user-data-path', () => {
  return app.getPath('userData');
});

// --- Custom title bar window controls (Linux) ---
ipcMain.on('window-minimize', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.on('window-maximize', () => {
  if (mainWindow) {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  }
});

ipcMain.on('window-close', () => {
  if (mainWindow) mainWindow.close();
});

ipcMain.handle('window-is-maximized', () => {
  return mainWindow ? mainWindow.isMaximized() : false;
});

// Toggle fullscreen
ipcMain.handle('toggle-fullscreen', () => {
  if (mainWindow) {
    mainWindow.setFullScreen(!mainWindow.isFullScreen());
    return mainWindow.isFullScreen();
  }
  return false;
});

// Set window title
ipcMain.on('set-title', (event, title) => {
  if (mainWindow) {
    mainWindow.setTitle(title);
  }
});

// --- Native Menu ---

function buildMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Save to File...',
          accelerator: 'CmdOrCtrl+S',
          click: () => {
            mainWindow.webContents.send('menu-save-file');
          },
        },
        {
          label: 'Load from File...',
          accelerator: 'CmdOrCtrl+O',
          click: () => {
            mainWindow.webContents.send('menu-load-file');
          },
        },
        { type: 'separator' },
        {
          label: 'Save Screenshot...',
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => {
            mainWindow.webContents.send('menu-save-screenshot');
          },
        },
        { type: 'separator' },
        {
          label: 'Reset Simulation',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            mainWindow.webContents.send('menu-reset');
          },
        },
        { type: 'separator' },
        {
          label: 'Reload App',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: () => {
            mainWindow.reload();
          },
        },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'Simulation',
      submenu: [
        {
          label: 'Pause / Resume',
          accelerator: 'Space',
          click: () => {
            mainWindow.webContents.send('menu-toggle-pause');
          },
        },
        {
          label: 'Step Frame',
          accelerator: '.',
          click: () => {
            mainWindow.webContents.send('menu-step-frame');
          },
        },
        { type: 'separator' },
        {
          label: 'Increase Brush Size',
          accelerator: '=',
          click: () => {
            mainWindow.webContents.send('menu-brush-size', 1);
          },
        },
        {
          label: 'Decrease Brush Size',
          accelerator: '-',
          click: () => {
            mainWindow.webContents.send('menu-brush-size', -1);
          },
        },
      ],
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Toggle Fullscreen',
          accelerator: 'F11',
          click: () => {
            mainWindow.setFullScreen(!mainWindow.isFullScreen());
          },
        },
        { type: 'separator' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'resetZoom' },
        { type: 'separator' },
        { role: 'toggleDevTools' },
      ],
    },
    {
      label: 'Mods',
      submenu: [
        {
          label: 'Mod Manager...',
          accelerator: 'CmdOrCtrl+M',
          click: () => {
            mainWindow.webContents.send('menu-show-mods');
          },
        },
        {
          label: 'Load Mod from File...',
          click: () => {
            mainWindow.webContents.send('menu-load-mod-file');
          },
        },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Controls',
          click: () => {
            shell.openExternal('https://sandboxels.r74n.com/controls');
          },
        },
        {
          label: 'Wiki',
          click: () => {
            shell.openExternal('https://sandboxels.fandom.com/');
          },
        },
        {
          label: 'Discord',
          click: () => {
            shell.openExternal('https://r74n.com/discord/');
          },
        },
        { type: 'separator' },
        {
          label: 'About Sandboxels',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'About Sandboxels',
              message: 'Sandboxels',
              detail: `Version ${app.getVersion()}\nA falling sand simulation game with over 500 elements.\n\nDeveloped by R74n\nhttps://sandboxels.r74n.com`,
            });
          },
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

// --- App Lifecycle ---

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  app.quit();
});

app.on('activate', () => {
  if (mainWindow === null) {
    createWindow();
  }
});
