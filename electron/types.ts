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

export interface StoreSchema {
  hosts: HostRecordInternal[];
  groups: string[];
  snippets: SnippetItem[];
  settings: AppSettings;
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
