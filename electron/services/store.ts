import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { app, safeStorage } from 'electron';
import {
  AppSettings,
  CommandHistoryItem,
  HostNote,
  HostPublic,
  HostRecordInternal,
  HostSaveInput,
  McpConfig,
  SnippetItem,
  StoreSchema,
  TunnelRule,
} from '../types';

const DEFAULT_SETTINGS: AppSettings = {
  appTheme: 'dark',
  uiTheme: 'obsidian-frost',
  terminalTheme: 'obsidian-frost',
  syncTerminalTheme: true,
  fontSize: 14,
  fontFamily: '"Cascadia Mono", "JetBrains Mono", Consolas, "Courier New", monospace',
  copyOnSelect: false,
  rightClickPaste: true,
  scrollback: 5000,
};

const DEFAULT_SNIPPETS: SnippetItem[] = [
  {
    id: 'snip-sys-info',
    name: '系统概览与负载',
    category: '常用命令',
    command: 'uname -a && uptime && free -h && df -hT',
    autoEnter: true,
    description: '查看内核、运行时间、内存与磁盘（示例指令，可自行删除）',
  },
];

const LEGACY_EXTRA_SNIPPET_IDS = new Set([
  'snip-ports',
  'snip-top-mem',
  'snip-top-cpu',
  'snip-du-dir',
  'snip-docker-ps',
  'snip-docker-stats',
  'snip-nginx-reload',
  'snip-journalctl',
  'snip-find-large',
]);

function createDefaultMcpConfig(): McpConfig {
  return {
    enabled: false,
    autoStart: false,
    port: 38472,
    requireAuth: false,
    token: `lt_${crypto.randomBytes(18).toString('hex')}`,
    readOnly: false,
    blockDangerousCommands: true,
    allowedHostIds: [],
  };
}
export class AppStore {
  private filePath: string;
  private keyPath: string;
  private data: StoreSchema;

  constructor() {
    const userData = app.getPath('userData');
    fs.mkdirSync(userData, { recursive: true });
    this.filePath = path.join(userData, 'liteterm-data.json');
    this.keyPath = path.join(userData, '.liteterm.key');
    this.data = this.load();
  }

  private getFallbackKey(): Buffer {
    if (fs.existsSync(this.keyPath)) {
      const hex = fs.readFileSync(this.keyPath, 'utf-8').trim();
      if (hex.length === 64) {
        return Buffer.from(hex, 'hex');
      }
    }
    const key = crypto.randomBytes(32);
    fs.writeFileSync(this.keyPath, key.toString('hex'), { mode: 0o600 });
    return key;
  }

  private encryptSecret(plain?: string): string | undefined {
    if (!plain) return undefined;
    try {
      if (safeStorage.isEncryptionAvailable()) {
        const buf = safeStorage.encryptString(plain);
        return `dpapi:${buf.toString('base64')}`;
      }
    } catch {
      // fall through to AES-256-GCM
    }
    const key = this.getFallbackKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(plain, 'utf-8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `aes:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
  }

  public decryptSecret(enc?: string): string | undefined {
    if (!enc) return undefined;
    if (enc.startsWith('dpapi:')) {
      try {
        const buf = Buffer.from(enc.slice(6), 'base64');
        return safeStorage.decryptString(buf);
      } catch {
        return undefined;
      }
    }
    if (enc.startsWith('aes:')) {
      try {
        const [, ivB64, tagB64, dataB64] = enc.split(':');
        const key = this.getFallbackKey();
        const decipher = crypto.createDecipheriv(
          'aes-256-gcm',
          key,
          Buffer.from(ivB64, 'base64')
        );
        decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
        const dec = Buffer.concat([
          decipher.update(Buffer.from(dataB64, 'base64')),
          decipher.final(),
        ]);
        return dec.toString('utf-8');
      } catch {
        return undefined;
      }
    }
    return enc;
  }

  private load(): StoreSchema {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as Partial<StoreSchema>;
        let snippets: SnippetItem[];
        if (Array.isArray(raw.snippets)) {
          // If user still has the untouched legacy 10-item preset list, trim extra 9 defaults once
          const hasAllLegacy =
            raw.snippets.length >= 10 &&
            Array.from(LEGACY_EXTRA_SNIPPET_IDS).every((id) =>
              raw.snippets!.some((s) => s.id === id)
            );
          snippets = hasAllLegacy
            ? raw.snippets.filter((s) => !LEGACY_EXTRA_SNIPPET_IDS.has(s.id))
            : raw.snippets;
        } else {
          snippets = [...DEFAULT_SNIPPETS];
        }
        return {
          hosts: Array.isArray(raw.hosts) ? raw.hosts : [],
          groups: Array.isArray(raw.groups) && raw.groups.length > 0 ? raw.groups : ['默认分组'],
          snippets,
          notes: Array.isArray(raw.notes) ? raw.notes : [],
          tunnels: Array.isArray(raw.tunnels) ? raw.tunnels : [],
          history: Array.isArray(raw.history) ? raw.history : [],
          settings: { ...DEFAULT_SETTINGS, ...(raw.settings || {}) },
          mcp: { ...createDefaultMcpConfig(), ...(raw.mcp || {}) },
        };
      }
    } catch {
      // reset to defaults on corrupt JSON
    }
    const initial: StoreSchema = {
      hosts: [],
      groups: ['默认分组', '生产环境', '测试环境'],
      snippets: [...DEFAULT_SNIPPETS],
      notes: [],
      tunnels: [],
      history: [],
      settings: { ...DEFAULT_SETTINGS },
      mcp: createDefaultMcpConfig(),
    };
    this.save(initial);
    return initial;
  }

  private save(data: StoreSchema = this.data): void {
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.filePath);
  }

  private toPublicHost(h: HostRecordInternal): HostPublic {
    return {
      id: h.id,
      name: h.name,
      group: h.group || '默认分组',
      host: h.host,
      port: h.port,
      username: h.username,
      authType: h.authType,
      hasPassword: Boolean(h.passwordEnc),
      privateKeyPath: h.privateKeyPath,
      hasPassphrase: Boolean(h.passphraseEnc),
      color: h.color,
      notes: h.notes,
      lastConnectedAt: h.lastConnectedAt,
      createdAt: h.createdAt,
    };
  }

  public getHosts(): HostPublic[] {
    return this.data.hosts.map((h) => this.toPublicHost(h));
  }

  public getHostInternal(id: string): HostRecordInternal | undefined {
    return this.data.hosts.find((h) => h.id === id);
  }

  public getHostCredentials(id: string): {
    record: HostRecordInternal;
    password?: string;
    passphrase?: string;
  } | null {
    const record = this.getHostInternal(id);
    if (!record) return null;
    return {
      record,
      password: this.decryptSecret(record.passwordEnc),
      passphrase: this.decryptSecret(record.passphraseEnc),
    };
  }

  public saveHost(input: HostSaveInput): HostPublic {
    const group = (input.group || '默认分组').trim() || '默认分组';
    if (!this.data.groups.includes(group)) {
      this.data.groups.push(group);
    }

    const existingIdx = input.id
      ? this.data.hosts.findIndex((h) => h.id === input.id)
      : -1;

    if (existingIdx >= 0) {
      const prev = this.data.hosts[existingIdx];
      const updated: HostRecordInternal = {
        ...prev,
        name: input.name.trim() || `${input.username}@${input.host}`,
        group,
        host: input.host.trim(),
        port: Number(input.port) || 22,
        username: input.username.trim() || 'root',
        authType: input.authType,
        privateKeyPath: input.privateKeyPath?.trim() || undefined,
        color: input.color,
        notes: input.notes,
        passwordEnc:
          input.password === undefined
            ? prev.passwordEnc
            : input.password === ''
            ? undefined
            : this.encryptSecret(input.password),
        passphraseEnc:
          input.passphrase === undefined
            ? prev.passphraseEnc
            : input.passphrase === ''
            ? undefined
            : this.encryptSecret(input.passphrase),
      };
      this.data.hosts[existingIdx] = updated;
      this.save();
      return this.toPublicHost(updated);
    }

    const created: HostRecordInternal = {
      id: `host-${crypto.randomUUID()}`,
      name: input.name.trim() || `${input.username}@${input.host}`,
      group,
      host: input.host.trim(),
      port: Number(input.port) || 22,
      username: input.username.trim() || 'root',
      authType: input.authType,
      passwordEnc: this.encryptSecret(input.password),
      privateKeyPath: input.privateKeyPath?.trim() || undefined,
      passphraseEnc: this.encryptSecret(input.passphrase),
      color: input.color || '#3b82f6',
      notes: input.notes,
      createdAt: Date.now(),
    };
    this.data.hosts.push(created);
    this.save();
    return this.toPublicHost(created);
  }

  public deleteHost(id: string): void {
    this.data.hosts = this.data.hosts.filter((h) => h.id !== id);
    this.data.tunnels = this.data.tunnels.filter((t) => t.hostId !== id);
    this.save();
  }

  public moveHost(hostId: string, targetGroup: string, beforeHostId?: string): HostPublic[] {
    const idx = this.data.hosts.findIndex((h) => h.id === hostId);
    if (idx === -1) return this.getHosts();

    const group = targetGroup.trim() || '默认分组';
    if (!this.data.groups.includes(group)) {
      this.data.groups.push(group);
    }

    const [item] = this.data.hosts.splice(idx, 1);
    item.group = group;

    if (beforeHostId && beforeHostId !== hostId) {
      const targetIdx = this.data.hosts.findIndex((h) => h.id === beforeHostId);
      if (targetIdx >= 0) {
        this.data.hosts.splice(targetIdx, 0, item);
      } else {
        this.data.hosts.push(item);
      }
    } else {
      this.data.hosts.push(item);
    }

    this.save();
    return this.getHosts();
  }

  public markHostConnected(id: string): void {
    const h = this.data.hosts.find((item) => item.id === id);
    if (h) {
      h.lastConnectedAt = Date.now();
      this.save();
    }
  }

  public getGroups(): string[] {
    return [...this.data.groups];
  }

  public addGroup(name: string): string[] {
    const trimmed = name.trim();
    if (trimmed && !this.data.groups.includes(trimmed)) {
      this.data.groups.push(trimmed);
      this.save();
    }
    return this.getGroups();
  }

  public deleteGroup(name: string): string[] {
    if (name === '默认分组') return this.getGroups();
    this.data.groups = this.data.groups.filter((g) => g !== name);
    for (const host of this.data.hosts) {
      if (host.group === name) {
        host.group = '默认分组';
      }
    }
    if (!this.data.groups.includes('默认分组')) {
      this.data.groups.unshift('默认分组');
    }
    this.save();
    return this.getGroups();
  }

  public getSnippets(): SnippetItem[] {
    return [...this.data.snippets];
  }

  public saveSnippet(item: Omit<SnippetItem, 'id'> & { id?: string }): SnippetItem {
    if (item.id) {
      const idx = this.data.snippets.findIndex((s) => s.id === item.id);
      if (idx >= 0) {
        const updated: SnippetItem = {
          ...item,
          id: item.id,
          name: item.name.trim(),
          category: item.category.trim() || '常用命令',
        };
        this.data.snippets[idx] = updated;
        this.save();
        return updated;
      }
    }
    const created: SnippetItem = {
      id: `snip-${crypto.randomUUID()}`,
      name: item.name.trim(),
      category: item.category.trim() || '常用命令',
      command: item.command,
      autoEnter: item.autoEnter,
      description: item.description,
    };
    this.data.snippets.unshift(created);
    this.save();
    return created;
  }

  public deleteSnippet(id: string): void {
    this.data.snippets = this.data.snippets.filter((s) => s.id !== id);
    this.save();
  }

  public getSettings(): AppSettings {
    return { ...this.data.settings };
  }

  public saveSettings(partial: Partial<AppSettings>): AppSettings {
    this.data.settings = { ...this.data.settings, ...partial };
    this.save();
    return this.getSettings();
  }

  public getMcpConfig(): McpConfig {
    if (!this.data.mcp) {
      this.data.mcp = createDefaultMcpConfig();
      this.save();
    }
    return { ...this.data.mcp, allowedHostIds: [...(this.data.mcp.allowedHostIds || [])] };
  }

  public saveMcpConfig(partial: Partial<McpConfig>): McpConfig {
    this.data.mcp = { ...this.getMcpConfig(), ...partial };
    this.save();
    return this.getMcpConfig();
  }

  public regenerateMcpToken(): McpConfig {
    return this.saveMcpConfig({ token: `lt_${crypto.randomBytes(18).toString('hex')}` });
  }

  // Per-host Notes
  public getNotes(hostKey?: string): HostNote[] {
    const list = hostKey
      ? this.data.notes.filter((n) => n.hostKey === hostKey)
      : this.data.notes;
    return [...list].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });
  }

  public saveNote(
    input: Omit<HostNote, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): HostNote {
    const now = Date.now();
    if (input.id) {
      const idx = this.data.notes.findIndex((n) => n.id === input.id);
      if (idx >= 0) {
        const updated: HostNote = {
          ...this.data.notes[idx],
          ...input,
          id: input.id,
          title: input.title.trim() || '未命名笔记',
          updatedAt: now,
        };
        this.data.notes[idx] = updated;
        this.save();
        return updated;
      }
    }
    const created: HostNote = {
      id: `note-${crypto.randomUUID()}`,
      hostKey: input.hostKey,
      title: input.title.trim() || '未命名笔记',
      content: input.content || '',
      pinned: Boolean(input.pinned),
      createdAt: now,
      updatedAt: now,
    };
    this.data.notes.unshift(created);
    this.save();
    return created;
  }

  public deleteNote(id: string): void {
    this.data.notes = this.data.notes.filter((n) => n.id !== id);
    this.save();
  }

  // SSH Port Forwarding Rules
  public getTunnels(hostId?: string): TunnelRule[] {
    const list = hostId
      ? this.data.tunnels.filter((t) => t.hostId === hostId)
      : this.data.tunnels;
    return [...list];
  }

  public saveTunnel(input: Omit<TunnelRule, 'id' | 'createdAt'> & { id?: string }): TunnelRule {
    if (input.id) {
      const idx = this.data.tunnels.findIndex((t) => t.id === input.id);
      if (idx >= 0) {
        const updated: TunnelRule = {
          ...this.data.tunnels[idx],
          ...input,
          id: input.id,
          name: input.name.trim() || `${input.type.toUpperCase()} :${input.localPort}`,
          localHost: input.localHost.trim() || '127.0.0.1',
          localPort: Number(input.localPort) || 0,
          remoteHost: input.remoteHost.trim() || '127.0.0.1',
          remotePort: Number(input.remotePort) || 0,
        };
        this.data.tunnels[idx] = updated;
        this.save();
        return updated;
      }
    }
    const created: TunnelRule = {
      id: `tun-${crypto.randomUUID()}`,
      hostId: input.hostId,
      name: input.name.trim() || `${input.type.toUpperCase()} :${input.localPort}`,
      type: input.type,
      localHost: input.localHost.trim() || '127.0.0.1',
      localPort: Number(input.localPort) || 0,
      remoteHost: input.remoteHost.trim() || '127.0.0.1',
      remotePort: Number(input.remotePort) || 0,
      autoStart: Boolean(input.autoStart),
      createdAt: Date.now(),
    };
    this.data.tunnels.push(created);
    this.save();
    return created;
  }

  public deleteTunnel(id: string): void {
    this.data.tunnels = this.data.tunnels.filter((t) => t.id !== id);
    this.save();
  }

  // Local recorded command history (per host)
  public getHistory(hostKey?: string): CommandHistoryItem[] {
    const list = hostKey
      ? this.data.history.filter((item) => item.hostKey === hostKey)
      : this.data.history;
    return [...list].sort((a, b) => b.timestamp - a.timestamp);
  }

  public addHistory(hostKey: string, command: string): CommandHistoryItem | null {
    const cleaned = command.trim();
    if (!cleaned || cleaned.length > 2000) return null;
    // Deduplicate identical command for same hostKey by moving to top
    this.data.history = this.data.history.filter(
      (h) => !(h.hostKey === hostKey && h.command === cleaned)
    );
    const entry: CommandHistoryItem = {
      id: `hist-${crypto.randomUUID()}`,
      hostKey,
      command: cleaned,
      timestamp: Date.now(),
      source: 'local',
    };
    this.data.history.unshift(entry);
    if (this.data.history.length > 500) {
      this.data.history.length = 500;
    }
    this.save();
    return entry;
  }

  public clearHistory(hostKey?: string): void {
    if (hostKey) {
      this.data.history = this.data.history.filter((h) => h.hostKey !== hostKey);
    } else {
      this.data.history = [];
    }
    this.save();
  }
}
