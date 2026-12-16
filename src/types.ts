export type AuthType = 'password' | 'privateKey';
export type LocalShellType = 'powershell' | 'cmd' | 'gitbash';

export interface HostPublic {
  id: string;
  name: string;
  group: string;
  host: string;
  port: number;
  username: string;
  authType: AuthType;
  hasPassword: boolean;
  privateKeyPath?: string;
  hasPassphrase: boolean;
  color?: string;
  notes?: string;
  lastConnectedAt?: number;
  createdAt: number;
}

export interface HostSaveInput {
  id?: string;
  name: string;
  group: string;
  host: string;
  port: number;
  username: string;
  authType: AuthType;
  password?: string;
  privateKeyPath?: string;
  passphrase?: string;
  color?: string;
  notes?: string;
}

export interface SnippetItem {
  id: string;
  name: string;
  category: string;
  command: string;
  autoEnter: boolean;
  description?: string;
}

export interface AppSettings {
  appTheme: 'dark' | 'light';
  uiTheme: string;
  terminalTheme: string;
  syncTerminalTheme: boolean;
  fontSize: number;
  fontFamily: string;
  copyOnSelect: boolean;
  rightClickPaste: boolean;
  scrollback: number;
}

export interface SshConnectOptions {
  sessionId: string;
  hostId?: string;
  host?: string;
  port?: number;
  username?: string;
  authType?: AuthType;
  password?: string;
  privateKeyPath?: string;
  passphrase?: string;
  cols?: number;
  rows?: number;
}

export interface SftpEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  isSymlink: boolean;
  size: number;
  modifyTime: number;
  permissions: string;
  mode: number;
  owner: number;
  group: number;
}

export interface ServerMetrics {
  timestamp: number;
  hostname: string;
  os: string;
  kernel: string;
  uptimeSeconds: number;
  loadAvg: [number, number, number];
  cpuPercent: number;
  cpuCores: number;
  memTotalKB: number;
  memUsedKB: number;
  memAvailableKB: number;
  swapTotalKB: number;
  swapUsedKB: number;
  netRxBytesPerSec: number;
  netTxBytesPerSec: number;
  disks: Array<{
    filesystem: string;
    mount: string;
    size: string;
    used: string;
    avail: string;
    usePercent: number;
  }>;
}

export type SessionStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

export interface TerminalSession {
  id: string;
  kind: 'ssh' | 'local';
  title: string;
  subtitle: string;
  status: SessionStatus;
  statusMessage?: string;
  hostId?: string;
  color?: string;
  shellType?: LocalShellType;
  quickConnect?: {
    host: string;
    port: number;
    username: string;
    password?: string;
  };
}

export type SplitLayout = 'single' | 'vertical' | 'horizontal';

export interface WorkspaceTab {
  id: string;
  serverKey: string;
  serverTitle: string;
  serverColor?: string;
  title: string;
  layout: SplitLayout;
  paneIds: string[]; // 1..4 TerminalSession IDs
  activePaneId: string;
  broadcast: boolean;
}

export interface McpConfig {
  enabled: boolean;
  autoStart: boolean;
  port: number;
  requireAuth: boolean;
  token: string;
  readOnly: boolean;
  blockDangerousCommands: boolean;
  allowedHostIds: string[];
}

export interface McpAuditEntry {
  id: string;
  timestamp: number;
  tool: string;
  targetHost?: string;
  summary: string;
  status: 'ok' | 'blocked' | 'error';
  durationMs: number;
  error?: string;
}

export interface McpStatus {
  running: boolean;
  url: string;
  stdioBridgePath: string;
  config: McpConfig;
  toolCount: number;
  activeConnections: number;
}

export interface HostNote {
  id: string;
  hostKey: string;
  title: string;
  content: string;
  pinned?: boolean;
  createdAt: number;
  updatedAt: number;
}

export type TunnelType = 'local' | 'remote' | 'dynamic';

export interface TunnelRule {
  id: string;
  hostId: string;
  name: string;
  type: TunnelType;
  localHost: string;
  localPort: number;
  remoteHost: string;
  remotePort: number;
  autoStart: boolean;
  createdAt: number;
}

export interface TunnelRuntimeState {
  ruleId: string;
  sessionId: string;
  status: 'running' | 'stopped' | 'error';
  activeConnections: number;
  error?: string;
}

export interface ParsedSshConfigHost {
  alias: string;
  host: string;
  port: number;
  username: string;
  authType: AuthType;
  privateKeyPath?: string;
  notes?: string;
}

export interface CommandHistoryItem {
  id: string;
  hostKey: string;
  command: string;
  timestamp: number;
  source: 'remote' | 'local';
}

export interface LiteTermAPI {
  window: {
    minimize: () => Promise<void>;
    maximize: () => Promise<void>;
    close: () => Promise<void>;
    isMaximized: () => Promise<boolean>;
    onMaximizedChange: (cb: (isMax: boolean) => void) => () => void;
  };
  store: {
    getHosts: () => Promise<HostPublic[]>;
    saveHost: (host: HostSaveInput) => Promise<HostPublic>;
    deleteHost: (id: string) => Promise<void>;
    moveHost: (hostId: string, targetGroup: string, beforeHostId?: string) => Promise<HostPublic[]>;
    getGroups: () => Promise<string[]>;
    addGroup: (name: string) => Promise<string[]>;
    deleteGroup: (name: string) => Promise<string[]>;
    getSnippets: () => Promise<SnippetItem[]>;
    saveSnippet: (snippet: Omit<SnippetItem, 'id'> & { id?: string }) => Promise<SnippetItem>;
    deleteSnippet: (id: string) => Promise<void>;
    getSettings: () => Promise<AppSettings>;
    saveSettings: (settings: Partial<AppSettings>) => Promise<AppSettings>;
    getNotes: (hostKey?: string) => Promise<HostNote[]>;
    saveNote: (
      note: Omit<HostNote, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
    ) => Promise<HostNote>;
    deleteNote: (id: string) => Promise<void>;
    getTunnels: (hostId?: string) => Promise<TunnelRule[]>;
    saveTunnel: (rule: Omit<TunnelRule, 'id' | 'createdAt'> & { id?: string }) => Promise<TunnelRule>;
    deleteTunnel: (id: string) => Promise<void>;
    getHistory: (hostKey?: string) => Promise<CommandHistoryItem[]>;
    addHistory: (hostKey: string, command: string) => Promise<CommandHistoryItem | null>;
    clearHistory: (hostKey?: string) => Promise<void>;
  };
  sshConfig: {
    parse: (customPath?: string) => Promise<{
      filePath: string;
      exists: boolean;
      hosts: ParsedSshConfigHost[];
    }>;
  };
  dialog: {
    selectPrivateKey: () => Promise<string | null>;
    selectSshConfig: () => Promise<string | null>;
    selectUploadFiles: () => Promise<string[]>;
    selectDownloadPath: (defaultName: string) => Promise<string | null>;
  };
  fs: {
    getPathForFile: (file: File) => string;
  };
  ssh: {
    connect: (options: SshConnectOptions) => Promise<{ ok: boolean; error?: string }>;
    test: (options: SshConnectOptions) => Promise<{ ok: boolean; latencyMs: number; message: string }>;
    probeLatencies: (
      targets: Array<{ id: string; host: string; port: number }>
    ) => Promise<Record<string, { ok: boolean; latencyMs: number | null }>>;
    write: (sessionId: string, data: string) => void;
    resize: (sessionId: string, cols: number, rows: number) => void;
    disconnect: (sessionId: string) => Promise<void>;
    fetchRemoteHistory: (sessionId: string) => Promise<string[]>;
  };
  local: {
    start: (
      sessionId: string,
      shellType: LocalShellType,
      cols: number,
      rows: number
    ) => Promise<{ mode: 'pty' | 'pipe'; label: string }>;
    write: (sessionId: string, data: string) => void;
    resize: (sessionId: string, cols: number, rows: number) => void;
    kill: (sessionId: string) => Promise<void>;
  };
  terminal: {
    onData: (cb: (payload: { sessionId: string; data: string }) => void) => () => void;
    onStatus: (
      cb: (payload: { sessionId: string; status: SessionStatus; message?: string }) => void
    ) => () => void;
  };
  sftp: {
    list: (sessionId: string, dirPath: string) => Promise<{ path: string; entries: SftpEntry[] }>;
    upload: (sessionId: string, localPath: string, remoteDir: string) => Promise<string>;
    download: (sessionId: string, remotePath: string, localPath: string) => Promise<void>;
    mkdir: (sessionId: string, remotePath: string) => Promise<void>;
    createFile: (sessionId: string, remotePath: string) => Promise<void>;
    rename: (sessionId: string, oldPath: string, newPath: string) => Promise<void>;
    delete: (sessionId: string, targetPath: string, isDirectory: boolean) => Promise<void>;
    readText: (sessionId: string, remotePath: string) => Promise<string>;
    readImage: (
      sessionId: string,
      remotePath: string
    ) => Promise<{ dataUrl: string; mimeType: string; size: number }>;
    writeText: (sessionId: string, remotePath: string, content: string) => Promise<void>;
    onProgress: (
      cb: (payload: {
        sessionId: string;
        action: 'upload' | 'download';
        fileName: string;
        percent: number;
      }) => void
    ) => () => void;
  };
  monitor: {
    start: (sessionId: string) => Promise<void>;
    stop: (sessionId: string) => Promise<void>;
    onMetrics: (cb: (payload: { sessionId: string; metrics: ServerMetrics }) => void) => () => void;
  };
  mcp: {
    getStatus: () => Promise<McpStatus>;
    start: () => Promise<McpStatus>;
    stop: () => Promise<McpStatus>;
    updateConfig: (partial: Partial<McpConfig>) => Promise<McpStatus>;
    regenerateToken: () => Promise<McpStatus>;
    getLogs: () => Promise<McpAuditEntry[]>;
    clearLogs: () => Promise<void>;
    onStatusChange: (cb: (status: McpStatus) => void) => () => void;
    onAuditLog: (cb: (entry: McpAuditEntry) => void) => () => void;
  };
  tunnels: {
    getStates: () => Promise<TunnelRuntimeState[]>;
    start: (sessionId: string, ruleId: string) => Promise<TunnelRuntimeState>;
    stop: (ruleId: string) => Promise<TunnelRuntimeState>;
    onStateChange: (cb: (states: TunnelRuntimeState[]) => void) => () => void;
  };
}

declare global {
  interface Window {
    liteterm: LiteTermAPI;
  }
}
