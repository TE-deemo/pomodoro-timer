const { app, BrowserWindow, Tray, Menu, Notification, ipcMain, nativeImage } = require('electron');
const path = require('path');

let mainWindow = null;
let tray = null;
let isQuitting = false;

console.log('[main] Starting Pomodoro Timer...');

// ─── Window ──────────────────────────────────────────────

function createWindow() {
  console.log('[main] Creating window...');

  mainWindow = new BrowserWindow({
    width: 860,
    height: 560,
    minWidth: 680,
    minHeight: 460,
    show: true,
    backgroundColor: '#0f0f14',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const htmlPath = path.join(__dirname, 'renderer', 'index.html');
  console.log('[main] Loading:', htmlPath);

  mainWindow.loadFile(htmlPath);

  mainWindow.webContents.on('did-finish-load', () => {
    console.log('[main] Window loaded successfully');
  });

  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
    console.error('[main] Failed to load:', errorCode, errorDescription);
  });

  mainWindow.on('close', (e) => {
    console.log('[main] Close event, isQuitting:', isQuitting);
    if (!isQuitting) {
      e.preventDefault();
      mainWindow.hide();
      console.log('[main] Window hidden (minimized to tray)');
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    console.log('[main] Window closed');
  });

  console.log('[main] Window created');
}

// ─── Tray ─────────────────────────────────────────────────

function createTray() {
  try {
    // Use a simple colored 16x16 icon
    const size = 16;
    const buf = Buffer.alloc(size * size * 4);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const cx = x - size / 2;
        const cy = y - size / 2;
        const dist = Math.sqrt(cx * cx + cy * cy);

        if (dist < 6) {
          buf[idx] = 0xff;     // R
          buf[idx + 1] = 0x40; // G
          buf[idx + 2] = 0x40; // B
          buf[idx + 3] = 0xff; // A
        } else {
          buf[idx] = 0;
          buf[idx + 1] = 0;
          buf[idx + 2] = 0;
          buf[idx + 3] = 0;
        }
      }
    }

    const icon = nativeImage.createFromBuffer(buf, { width: size, height: size });
    tray = new Tray(icon);
    tray.setToolTip('番茄钟 - 专注工作');

    tray.on('double-click', () => {
      if (mainWindow) {
        mainWindow.isVisible() ? mainWindow.hide() : mainWindow.show();
      }
    });

    console.log('[main] Tray created');
  } catch (err) {
    console.error('[main] Tray creation failed:', err.message);
  }
}

function updateTrayMenu(timerState = {}) {
  if (!tray) return;

  const contextMenu = Menu.buildFromTemplate([
    {
      label: timerState.running ? `⏱ ${timerState.display || '--:--'}` : '🍅 番茄钟',
      enabled: false,
    },
    { type: 'separator' },
    {
      label: timerState.running ? '暂停' : '开始',
      click: () => mainWindow?.webContents.send('tray-toggle'),
    },
    {
      label: '显示窗口',
      click: () => mainWindow?.show(),
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
}

// ─── IPC Handlers ─────────────────────────────────────────

ipcMain.on('timer-update', (_event, state) => {
  updateTrayMenu(state);
  if (tray && state.display) {
    tray.setToolTip(`🍅 ${state.display} — ${state.modeLabel || '番茄钟'}`);
  }
});

ipcMain.on('send-notification', (_event, { title, body }) => {
  try {
    if (Notification.isSupported()) {
      const notif = new Notification({ title, body, silent: false });
      notif.show();
    }
  } catch (err) {
    console.error('[main] Notification failed:', err.message);
  }
});

// ─── App Lifecycle ────────────────────────────────────────

app.whenReady().then(() => {
  console.log('[main] App ready');
  createWindow();
  createTray();
});

app.on('window-all-closed', () => {
  // Keep running in tray on Windows
  console.log('[main] All windows closed');
});

app.on('before-quit', () => {
  isQuitting = true;
  console.log('[main] Quitting');
});

app.on('activate', () => {
  if (mainWindow) {
    mainWindow.show();
  } else {
    createWindow();
  }
});
