import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { app, safeStorage } from 'electron';
import {
  AppSettings,
  HostPublic,
  HostRecordInternal,
  HostSaveInput,
  SnippetItem,
  StoreSchema,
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
    category: '系统监控',
    command: 'uname -a && uptime && free -h && df -hT',
    autoEnter: true,
    description: '查看内核、运行时间、内存与磁盘',
  },
  {
    id: 'snip-ports',
    name: '查看监听端口',
    category: '网络诊断',
    command: 'ss -tulnp || netstat -tulnp',
    autoEnter: true,
    description: '列出当前监听的 TCP/UDP 端口及进程',
  },
  {
    id: 'snip-top-mem',
    name: '内存占用 Top 10 进程',
    category: '系统监控',
    command: 'ps aux --sort=-%mem | head -n 11',
    autoEnter: true,
    description: '按内存占用从高到低排序',
  },
  {
    id: 'snip-top-cpu',
    name: 'CPU 占用 Top 10 进程',
    category: '系统监控',
    command: 'ps aux --sort=-%cpu | head -n 11',
    autoEnter: true,
    description: '按 CPU 占用从高到低排序',
  },
  {
    id: 'snip-du-dir',
    name: '当前目录大小排序',
    category: '磁盘管理',
    command: 'du -sh * 2>/dev/null | sort -rh | head -n 20',
    autoEnter: true,
    description: '快速定位大文件或大目录',
  },
  {
    id: 'snip-docker-ps',
    name: 'Docker 容器状态',
    category: 'Docker',
    command: 'docker ps -a --format "table {{.Names}}\\t{{.Status}}\\t{{.Ports}}"',
    autoEnter: true,
    description: '以精简表格查看所有容器',
  },
  {
    id: 'snip-docker-stats',
    name: 'Docker 实时资源占用',
    category: 'Docker',
    command: 'docker stats --no-stream',
    autoEnter: true,
    description: '查看容器 CPU/内存快照',
  },
  {
    id: 'snip-nginx-reload',
    name: 'Nginx 校验并重载',
    category: '服务运维',
    command: 'nginx -t && systemctl reload nginx',
    autoEnter: false,
    description: '先检查配置语法再平滑重载',
  },
  {
    id: 'snip-journalctl',
    name: '查看最近系统日志',
    category: '日志排查',
    command: 'journalctl -n 100 --no-pager',
    autoEnter: true,
    description: '输出最近 100 条 systemd 日志',
  },
  {
    id: 'snip-find-large',
    name: '查找大于 100MB 的文件',
    category: '磁盘管理',
    command: 'find / -type f -size +100M -exec ls -lh {} + 2>/dev/null | head -n 20',
    autoEnter: false,
    description: '全盘搜索大文件',
  },
];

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
        return {
          hosts: Array.isArray(raw.hosts) ? raw.hosts : [],
          groups: Array.isArray(raw.groups) && raw.groups.length > 0 ? raw.groups : ['默认分组'],
          snippets:
            Array.isArray(raw.snippets) && raw.snippets.length > 0
              ? raw.snippets
              : [...DEFAULT_SNIPPETS],
          settings: { ...DEFAULT_SETTINGS, ...(raw.settings || {}) },
        };
      }
    } catch {
      // reset to defaults on corrupt JSON
    }
    const initial: StoreSchema = {
      hosts: [],
      groups: ['默认分组', '生产环境', '测试环境'],
      snippets: [...DEFAULT_SNIPPETS],
      settings: { ...DEFAULT_SETTINGS },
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
    this.save();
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
}
