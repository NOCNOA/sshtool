import { contextBridge, ipcRenderer, webUtils } from 'electron';
import {
  AppSettings,
  HostSaveInput,
  LocalShellType,
  ServerMetrics,
  SshConnectOptions,
  SnippetItem,
} from './types';

const api = {
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized') as Promise<boolean>,
    onMaximizedChange: (cb: (isMax: boolean) => void) => {
      const handler = (_: Electron.IpcRendererEvent, isMax: boolean) => cb(isMax);
      ipcRenderer.on('window:maximized', handler);
      return () => ipcRenderer.removeListener('window:maximized', handler);
    },
  },
  store: {
    getHosts: () => ipcRenderer.invoke('store:getHosts'),
    saveHost: (host: HostSaveInput) => ipcRenderer.invoke('store:saveHost', host),
    deleteHost: (id: string) => ipcRenderer.invoke('store:deleteHost', id),
    getGroups: () => ipcRenderer.invoke('store:getGroups'),
    addGroup: (name: string) => ipcRenderer.invoke('store:addGroup', name),
    deleteGroup: (name: string) => ipcRenderer.invoke('store:deleteGroup', name),
    getSnippets: () => ipcRenderer.invoke('store:getSnippets'),
    saveSnippet: (snippet: Omit<SnippetItem, 'id'> & { id?: string }) =>
      ipcRenderer.invoke('store:saveSnippet', snippet),
    deleteSnippet: (id: string) => ipcRenderer.invoke('store:deleteSnippet', id),
    getSettings: () => ipcRenderer.invoke('store:getSettings'),
    saveSettings: (settings: Partial<AppSettings>) =>
      ipcRenderer.invoke('store:saveSettings', settings),
  },
  dialog: {
    selectPrivateKey: () => ipcRenderer.invoke('dialog:selectPrivateKey') as Promise<string | null>,
    selectUploadFiles: () => ipcRenderer.invoke('dialog:selectUploadFiles') as Promise<string[]>,
    selectDownloadPath: (defaultName: string) =>
      ipcRenderer.invoke('dialog:selectDownloadPath', defaultName) as Promise<string | null>,
  },
  fs: {
    getPathForFile: (file: File) => {
      try {
        return webUtils.getPathForFile(file);
      } catch {
        return (file as File & { path?: string }).path || '';
      }
    },
  },
  ssh: {
    connect: (options: SshConnectOptions) => ipcRenderer.invoke('ssh:connect', options),
    test: (options: SshConnectOptions) => ipcRenderer.invoke('ssh:test', options),
    write: (sessionId: string, data: string) => ipcRenderer.send('ssh:write', sessionId, data),
    resize: (sessionId: string, cols: number, rows: number) =>
      ipcRenderer.send('ssh:resize', sessionId, cols, rows),
    disconnect: (sessionId: string) => ipcRenderer.invoke('ssh:disconnect', sessionId),
  },
  local: {
    start: (sessionId: string, shellType: LocalShellType, cols: number, rows: number) =>
      ipcRenderer.invoke('local:start', sessionId, shellType, cols, rows),
    write: (sessionId: string, data: string) => ipcRenderer.send('local:write', sessionId, data),
    resize: (sessionId: string, cols: number, rows: number) =>
      ipcRenderer.send('local:resize', sessionId, cols, rows),
    kill: (sessionId: string) => ipcRenderer.invoke('local:kill', sessionId),
  },
  terminal: {
    onData: (cb: (payload: { sessionId: string; data: string }) => void) => {
      const handler = (_: Electron.IpcRendererEvent, payload: { sessionId: string; data: string }) =>
        cb(payload);
      ipcRenderer.on('terminal:data', handler);
      return () => ipcRenderer.removeListener('terminal:data', handler);
    },
    onStatus: (
      cb: (payload: {
        sessionId: string;
        status: 'connecting' | 'connected' | 'disconnected' | 'error';
        message?: string;
      }) => void
    ) => {
      const handler = (
        _: Electron.IpcRendererEvent,
        payload: {
          sessionId: string;
          status: 'connecting' | 'connected' | 'disconnected' | 'error';
          message?: string;
        }
      ) => cb(payload);
      ipcRenderer.on('terminal:status', handler);
      return () => ipcRenderer.removeListener('terminal:status', handler);
    },
  },
  sftp: {
    list: (sessionId: string, dirPath: string) => ipcRenderer.invoke('sftp:list', sessionId, dirPath),
    upload: (sessionId: string, localPath: string, remoteDir: string) =>
      ipcRenderer.invoke('sftp:upload', sessionId, localPath, remoteDir),
    download: (sessionId: string, remotePath: string, localPath: string) =>
      ipcRenderer.invoke('sftp:download', sessionId, remotePath, localPath),
    mkdir: (sessionId: string, remotePath: string) =>
      ipcRenderer.invoke('sftp:mkdir', sessionId, remotePath),
    createFile: (sessionId: string, remotePath: string) =>
      ipcRenderer.invoke('sftp:createFile', sessionId, remotePath),
    rename: (sessionId: string, oldPath: string, newPath: string) =>
      ipcRenderer.invoke('sftp:rename', sessionId, oldPath, newPath),
    delete: (sessionId: string, targetPath: string, isDirectory: boolean) =>
      ipcRenderer.invoke('sftp:delete', sessionId, targetPath, isDirectory),
    readText: (sessionId: string, remotePath: string) =>
      ipcRenderer.invoke('sftp:readText', sessionId, remotePath),
    writeText: (sessionId: string, remotePath: string, content: string) =>
      ipcRenderer.invoke('sftp:writeText', sessionId, remotePath, content),
    onProgress: (
      cb: (payload: {
        sessionId: string;
        action: 'upload' | 'download';
        fileName: string;
        percent: number;
      }) => void
    ) => {
      const handler = (
        _: Electron.IpcRendererEvent,
        payload: {
          sessionId: string;
          action: 'upload' | 'download';
          fileName: string;
          percent: number;
        }
      ) => cb(payload);
      ipcRenderer.on('sftp:progress', handler);
      return () => ipcRenderer.removeListener('sftp:progress', handler);
    },
  },
  monitor: {
    start: (sessionId: string) => ipcRenderer.invoke('monitor:start', sessionId),
    stop: (sessionId: string) => ipcRenderer.invoke('monitor:stop', sessionId),
    onMetrics: (cb: (payload: { sessionId: string; metrics: ServerMetrics }) => void) => {
      const handler = (
        _: Electron.IpcRendererEvent,
        payload: { sessionId: string; metrics: ServerMetrics }
      ) => cb(payload);
      ipcRenderer.on('monitor:metrics', handler);
      return () => ipcRenderer.removeListener('monitor:metrics', handler);
    },
  },
};

contextBridge.exposeInMainWorld('liteterm', api);
