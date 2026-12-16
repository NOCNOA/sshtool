export type AuthType = 'password' | 'privateKey';

export interface HostRecordInternal {
  id: string;
  name: string;
  group: string;
  host: string;
  port: number;
  username: string;
  authType: AuthType;
  passwordEnc?: string;
  privateKeyPath?: string;
  passphraseEnc?: string;
  color?: string;
  notes?: string;
  lastConnectedAt?: number;
  createdAt: number;
}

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
  password?: string; // undefined => keep existing on update
  privateKeyPath?: string;
  passphrase?: string; // undefined => keep existing on update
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

export interface McpConfig {
  enabled: boolean;
  autoStart: boolean;
  port: number;
  requireAuth: boolean;
  token: string;
  readOnly: boolean;
  blockDangerousCommands: boolean;
  allowedHostIds: string[]; // empty => allow all saved hosts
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
  hostKey: string; // hostId, or quick:<user>@<host>:<port>, or 'local'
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

export interface StoreSchema {
  hosts: HostRecordInternal[];
  groups: string[];
  snippets: SnippetItem[];
  notes: HostNote[];
  tunnels: TunnelRule[];
  history: CommandHistoryItem[];
  settings: AppSettings;
  mcp: McpConfig;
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

export type LocalShellType = 'powershell' | 'cmd' | 'gitbash';
