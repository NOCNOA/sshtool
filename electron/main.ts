import path from 'path';
import net from 'net';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { AppStore } from './services/store';
import { SshManager } from './services/sshManager';
import { SftpManager } from './services/sftpManager';
import { MonitorManager } from './services/monitorManager';
import { LocalPtyManager } from './services/localPtyManager';
import { McpServerManager } from './services/mcpServer';
import { TunnelManager } from './services/tunnelManager';
import { parseSshConfigFile } from './services/sshConfigParser';
import {
  AppSettings,
  HostNote,
  HostSaveInput,
  LocalShellType,
  McpConfig,
  SshConnectOptions,
  SnippetItem,
  TunnelRule,
} from './types';

let mainWindow: BrowserWindow | null = null;
let store: AppStore;
let sshManager: SshManager;
let sftpManager: SftpManager;
let monitorManager: MonitorManager;
let localPtyManager: LocalPtyManager;
let mcpServer: McpServerManager;
let tunnelManager: TunnelManager;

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
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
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
  ipcMain.handle(
    'store:moveHost',
    (_e, hostId: string, targetGroup: string, beforeHostId?: string) =>
      store.moveHost(hostId, targetGroup, beforeHostId)
  );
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
  ipcMain.handle('store:getNotes', (_e, hostKey?: string) => store.getNotes(hostKey));
  ipcMain.handle(
    'store:saveNote',
    (_e, note: Omit<HostNote, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) =>
      store.saveNote(note)
  );
  ipcMain.handle('store:deleteNote', (_e, id: string) => store.deleteNote(id));
  ipcMain.handle('store:getTunnels', (_e, hostId?: string) => store.getTunnels(hostId));
  ipcMain.handle(
    'store:saveTunnel',
    (_e, rule: Omit<TunnelRule, 'id' | 'createdAt'> & { id?: string }) => store.saveTunnel(rule)
  );
  ipcMain.handle('store:deleteTunnel', (_e, id: string) => {
    tunnelManager.stop(id);
    store.deleteTunnel(id);
  });
  ipcMain.handle('store:getHistory', (_e, hostKey?: string) => store.getHistory(hostKey));
  ipcMain.handle('store:addHistory', (_e, hostKey: string, command: string) =>
    store.addHistory(hostKey, command)
  );
  ipcMain.handle('store:clearHistory', (_e, hostKey?: string) => store.clearHistory(hostKey));
  ipcMain.handle('sshConfig:parse', (_e, customPath?: string) => parseSshConfigFile(customPath));
  ipcMain.handle('dialog:selectSshConfig', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '选择 SSH Config 文件',
      properties: ['openFile', 'showHiddenFiles'],
    });
    return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0];
  });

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
      if (options.hostId) {
        void tunnelManager.autoStartForHost(options.sessionId, options.hostId);
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });
  ipcMain.handle('ssh:test', async (_e, options: SshConnectOptions) => {
    return sshManager.testConnection(options);
  });
  ipcMain.handle(
    'ssh:probeLatencies',
    async (_e, targets: Array<{ id: string; host: string; port: number }>) => {
      const probeOne = (target: { id: string; host: string; port: number }) =>
        new Promise<{ id: string; ok: boolean; latencyMs: number | null }>((resolve) => {
          const start = Date.now();
          let settled = false;
          const sock = net.createConnection({
            host: target.host,
            port: Number(target.port) || 22,
          });
          const finish = (ok: boolean) => {
            if (settled) return;
            settled = true;
            try {
              sock.destroy();
            } catch {
              // ignore
            }
            resolve({
              id: target.id,
              ok,
              latencyMs: ok ? Math.max(1, Date.now() - start) : null,
            });
          };
          sock.setTimeout(2500);
          sock.once('connect', () => finish(true));
          sock.once('timeout', () => finish(false));
          sock.once('error', () => finish(false));
        });

      const results: Record<string, { ok: boolean; latencyMs: number | null }> = {};
      const concurrency = 8;
      for (let i = 0; i < targets.length; i += concurrency) {
        const batch = targets.slice(i, i + concurrency);
        const batchRes = await Promise.all(batch.map(probeOne));
        for (const r of batchRes) {
          results[r.id] = { ok: r.ok, latencyMs: r.latencyMs };
        }
      }
      return results;
    }
  );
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
  ipcMain.handle('ssh:fetchRemoteHistory', async (_e, sessionId: string) => {
    const cmd = [
      'for f in "$HOME/.zsh_history" "$HOME/.bash_history" "$HOME/.ash_history" "$HOME/.sh_history"; do',
      '  if [ -r "$f" ]; then tail -n 400 "$f"; fi;',
      'done',
    ].join(' ');
    const raw = await sshManager.exec(sessionId, cmd, 8000);
    const seen = new Set<string>();
    const results: string[] = [];
    const lines = raw.split(/\r?\n/);
    for (let i = lines.length - 1; i >= 0; i--) {
      let line = lines[i].trim();
      if (!line || line.startsWith('#')) continue;
      // Strip zsh extended history prefix ": 1700000000:0;actual command"
      const zshMatch = line.match(/^:\s*\d+:\d+;(.*)$/);
      if (zshMatch) line = zshMatch[1].trim();
      if (!line || seen.has(line)) continue;
      seen.add(line);
      results.push(line);
      if (results.length >= 300) break;
    }
    return results;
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
  ipcMain.handle('sftp:readImage', (_e, sessionId: string, remotePath: string) =>
    sftpManager.readImageFile(sessionId, remotePath)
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

  // MCP Server
  ipcMain.handle('mcp:getStatus', () => mcpServer.getStatus());
  ipcMain.handle('mcp:start', () => mcpServer.start());
  ipcMain.handle('mcp:stop', () => mcpServer.stop());
  ipcMain.handle('mcp:updateConfig', (_e, partial: Partial<McpConfig>) =>
    mcpServer.updateConfig(partial)
  );
  ipcMain.handle('mcp:regenerateToken', () => mcpServer.regenerateToken());
  ipcMain.handle('mcp:getLogs', () => mcpServer.getLogs());
  ipcMain.handle('mcp:clearLogs', () => mcpServer.clearLogs());

  // Port Forwarding / Tunnels
  ipcMain.handle('tunnels:getStates', () => tunnelManager.getStates());
  ipcMain.handle('tunnels:start', (_e, sessionId: string, ruleId: string) =>
    tunnelManager.start(sessionId, ruleId)
  );
  ipcMain.handle('tunnels:stop', (_e, ruleId: string) => tunnelManager.stop(ruleId));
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

  const stdioBridgePath = app.isPackaged
    ? path.join(process.resourcesPath, 'mcp', 'stdio-bridge.js')
    : path.join(__dirname, '..', 'mcp', 'stdio-bridge.js');

  mcpServer = new McpServerManager(store, stdioBridgePath, {
    onStatusChange: (status) => sendToRenderer('mcp:status', status),
    onAuditLog: (entry) => sendToRenderer('mcp:audit', entry),
  });
  tunnelManager = new TunnelManager(sshManager, store, (states) => {
    sendToRenderer('tunnels:states', states);
  });

  registerIpcHandlers();
  createWindow();

  const mcpCfg = store.getMcpConfig();
  if (mcpCfg.autoStart) {
    void mcpServer.start().catch(() => {
      // ignore port conflict on auto-start
    });
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  tunnelManager?.stopAll();
  void mcpServer?.stop();
  monitorManager?.stopAll();
  sshManager?.disconnectAll();
  localPtyManager?.killAll();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
