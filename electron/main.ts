import path from 'path';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { AppStore } from './services/store';
import { SshManager } from './services/sshManager';
import { SftpManager } from './services/sftpManager';
import { MonitorManager } from './services/monitorManager';
import { LocalPtyManager } from './services/localPtyManager';
import { AppSettings, HostSaveInput, LocalShellType, SshConnectOptions, SnippetItem } from './types';

let mainWindow: BrowserWindow | null = null;
let store: AppStore;
let sshManager: SshManager;
let sftpManager: SftpManager;
let monitorManager: MonitorManager;
let localPtyManager: LocalPtyManager;

function sendToRenderer(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 920,
    minHeight: 580,
    frame: false,
    backgroundColor: '#0c0d10',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('maximize', () => sendToRenderer('window:maximized', true));
  mainWindow.on('unmaximize', () => sendToRenderer('window:maximized', false));

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
  } else if (!app.isPackaged && (process.argv.includes('--dev') || process.env.ELECTRON_DEV === '1')) {
    void mainWindow.loadURL('http://localhost:5173');
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

function registerIpcHandlers(): void {
  // Window controls
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.handle('window:close', () => mainWindow?.close());
  ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized() ?? false);

  // Store
  ipcMain.handle('store:getHosts', () => store.getHosts());
  ipcMain.handle('store:saveHost', (_e, host: HostSaveInput) => store.saveHost(host));
  ipcMain.handle('store:deleteHost', (_e, id: string) => store.deleteHost(id));
  ipcMain.handle('store:getGroups', () => store.getGroups());
  ipcMain.handle('store:addGroup', (_e, name: string) => store.addGroup(name));
  ipcMain.handle('store:deleteGroup', (_e, name: string) => store.deleteGroup(name));
  ipcMain.handle('store:getSnippets', () => store.getSnippets());
  ipcMain.handle('store:saveSnippet', (_e, snippet: Omit<SnippetItem, 'id'> & { id?: string }) =>
    store.saveSnippet(snippet)
  );
  ipcMain.handle('store:deleteSnippet', (_e, id: string) => store.deleteSnippet(id));
  ipcMain.handle('store:getSettings', () => store.getSettings());
  ipcMain.handle('store:saveSettings', (_e, partial: Partial<AppSettings>) =>
    store.saveSettings(partial)
  );

  // Dialogs
  ipcMain.handle('dialog:selectPrivateKey', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '选择 SSH 私钥文件',
      properties: ['openFile', 'showHiddenFiles'],
    });
    return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0];
  });

  ipcMain.handle('dialog:selectUploadFiles', async () => {
    if (!mainWindow) return [];
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '选择要上传的文件',
      properties: ['openFile', 'multiSelections'],
    });
    return res.canceled ? [] : res.filePaths;
  });

  ipcMain.handle('dialog:selectDownloadPath', async (_e, defaultName: string) => {
    if (!mainWindow) return null;
    const res = await dialog.showSaveDialog(mainWindow, {
      title: '保存下载文件',
      defaultPath: defaultName,
    });
    return res.canceled || !res.filePath ? null : res.filePath;
  });

  // SSH
  ipcMain.handle('ssh:connect', async (_e, options: SshConnectOptions) => {
    try {
      await sshManager.connect(options);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });
  ipcMain.handle('ssh:test', async (_e, options: SshConnectOptions) => {
    return sshManager.testConnection(options);
  });
  ipcMain.on('ssh:write', (_e, sessionId: string, data: string) => {
    sshManager.write(sessionId, data);
  });
  ipcMain.on('ssh:resize', (_e, sessionId: string, cols: number, rows: number) => {
    sshManager.resize(sessionId, cols, rows);
  });
  ipcMain.handle('ssh:disconnect', (_e, sessionId: string) => {
    monitorManager.stop(sessionId);
    sftpManager.closeSession(sessionId);
    sshManager.disconnect(sessionId);
  });

  // Local Terminal
  ipcMain.handle(
    'local:start',
    (_e, sessionId: string, shellType: LocalShellType, cols: number, rows: number) => {
      return localPtyManager.start(sessionId, shellType, cols, rows);
    }
  );
  ipcMain.on('local:write', (_e, sessionId: string, data: string) => {
    localPtyManager.write(sessionId, data);
  });
  ipcMain.on('local:resize', (_e, sessionId: string, cols: number, rows: number) => {
    localPtyManager.resize(sessionId, cols, rows);
  });
  ipcMain.handle('local:kill', (_e, sessionId: string) => {
    localPtyManager.kill(sessionId);
  });

  // SFTP
  ipcMain.handle('sftp:list', (_e, sessionId: string, dirPath: string) =>
    sftpManager.list(sessionId, dirPath)
  );
  ipcMain.handle('sftp:upload', (_e, sessionId: string, localPath: string, remoteDir: string) => {
    const fileName = path.basename(localPath);
    return sftpManager.upload(sessionId, localPath, remoteDir, (percent) => {
      sendToRenderer('sftp:progress', { sessionId, action: 'upload', fileName, percent });
    });
  });
  ipcMain.handle(
    'sftp:download',
    (_e, sessionId: string, remotePath: string, localPath: string) => {
      const fileName = path.posix.basename(remotePath);
      return sftpManager.download(sessionId, remotePath, localPath, (percent) => {
        sendToRenderer('sftp:progress', { sessionId, action: 'download', fileName, percent });
      });
    }
  );
  ipcMain.handle('sftp:mkdir', (_e, sessionId: string, remotePath: string) =>
    sftpManager.mkdir(sessionId, remotePath)
  );
  ipcMain.handle('sftp:createFile', (_e, sessionId: string, remotePath: string) =>
    sftpManager.createFile(sessionId, remotePath)
  );
  ipcMain.handle('sftp:rename', (_e, sessionId: string, oldPath: string, newPath: string) =>
    sftpManager.rename(sessionId, oldPath, newPath)
  );
  ipcMain.handle(
    'sftp:delete',
    (_e, sessionId: string, targetPath: string, isDirectory: boolean) =>
      sftpManager.delete(sessionId, targetPath, isDirectory)
  );
  ipcMain.handle('sftp:readText', (_e, sessionId: string, remotePath: string) =>
    sftpManager.readTextFile(sessionId, remotePath)
  );
  ipcMain.handle('sftp:writeText', (_e, sessionId: string, remotePath: string, content: string) =>
    sftpManager.writeTextFile(sessionId, remotePath, content)
  );

  // Monitor
  ipcMain.handle('monitor:start', (_e, sessionId: string) => {
    monitorManager.start(sessionId);
  });
  ipcMain.handle('monitor:stop', (_e, sessionId: string) => {
    monitorManager.stop(sessionId);
  });
}

app.whenReady().then(() => {
  store = new AppStore();
  sshManager = new SshManager(store, {
    onData: (sessionId, data) => sendToRenderer('terminal:data', { sessionId, data }),
    onStatus: (sessionId, status, message) =>
      sendToRenderer('terminal:status', { sessionId, status, message }),
  });
  sftpManager = new SftpManager(sshManager);
  monitorManager = new MonitorManager(sshManager, (sessionId, metrics) => {
    sendToRenderer('monitor:metrics', { sessionId, metrics });
  });
  localPtyManager = new LocalPtyManager({
    onData: (sessionId, data) => sendToRenderer('terminal:data', { sessionId, data }),
    onStatus: (sessionId, status, message) =>
      sendToRenderer('terminal:status', { sessionId, status, message }),
  });

  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  monitorManager?.stopAll();
  sshManager?.disconnectAll();
  localPtyManager?.killAll();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
