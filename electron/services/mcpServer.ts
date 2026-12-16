import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { Client, ConnectConfig, SFTPWrapper } from 'ssh2';
import { AppStore } from './store';
import { HostRecordInternal, McpAuditEntry, McpConfig, McpStatus } from '../types';

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

interface PooledConnection {
  hostId: string;
  client: Client;
  sftp?: SFTPWrapper;
  lastUsedAt: number;
}

const DANGEROUS_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\brm\s+(-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r)\s+(\/|\/\*|~\/\*|\$HOME)/i, reason: '拦截根目录/主目录递归强制删除命令' },
  { pattern: /\brm\s+-rf\s+\/(\s|$)/i, reason: '拦截删除根目录命令' },
  { pattern: /\bmkfs(\.\w+)?\b/i, reason: '拦截磁盘格式化命令 (mkfs)' },
  { pattern: /\bwipefs\b/i, reason: '拦截擦除文件系统签名命令 (wipefs)' },
  { pattern: /\bdd\s+if=.*\bof=\/dev\/(sd|vd|nvme|hd|xvd)/i, reason: '拦截直接覆写块设备命令 (dd)' },
  { pattern: /:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/, reason: '拦截 Fork 炸弹' },
  { pattern: /\b(shutdown|reboot|poweroff|halt)\b/i, reason: '拦截关机/重启命令' },
  { pattern: /\binit\s+[06]\b/i, reason: '拦截系统停机/重启指令 (init 0/6)' },
  { pattern: /\bchmod\s+(-R\s+)?777\s+\/(\s|$)/i, reason: '拦截递归修改根目录 777 权限' },
  { pattern: />\s*\/dev\/(sd|vd|nvme|hd|xvd)/i, reason: '拦截重定向覆写块设备' },
];

const READONLY_MUTATING_PATTERNS: RegExp[] = [
  /\b(rm|rmdir|mv|cp|mkdir|touch|chmod|chown|chgrp|ln|dd|mkfs|truncate|shred)\b/i,
  /\bsed\s+-i/i,
  /\btee\b/i,
  /(^|[^0-9])>>?\s*[^&\s]/,
  /\b(apt|apt-get|yum|dnf|pacman|apk|brew|pip|npm)\s+(install|remove|purge|uninstall|upgrade)/i,
  /\bsystemctl\s+(start|stop|restart|reload|enable|disable|mask)/i,
  /\bservice\s+\S+\s+(start|stop|restart|reload)/i,
  /\b(kill|killall|pkill)\b/i,
  /\bdocker\s+(rm|rmi|stop|kill|restart|run|start|prune|system\s+prune)/i,
  /\b(useradd|userdel|usermod|passwd|groupadd|groupdel)\b/i,
];

const PROTECTED_PATHS = new Set([
  '/',
  '/bin',
  '/boot',
  '/dev',
  '/etc',
  '/home',
  '/lib',
  '/lib64',
  '/opt',
  '/proc',
  '/root',
  '/run',
  '/sbin',
  '/srv',
  '/sys',
  '/usr',
  '/var',
]);

const MCP_TOOLS = [
  {
    name: 'list_hosts',
    description:
      '列出 LiteTerm 中已保存且允许 MCP 访问的 SSH 主机清单（包含 id、名称、分组、IP、端口、用户名、认证方式与备注，不含明文密码/私钥）。',
    inputSchema: {
      type: 'object',
      properties: {
        group: { type: 'string', description: '可选：按分组名称过滤' },
        query: { type: 'string', description: '可选：按名称、IP 或用户名关键字过滤' },
      },
    },
  },
  {
    name: 'list_snippets',
    description: '列出 LiteTerm 中保存的常用运维命令片段，便于复用用户的运维脚本与命令。',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string', description: '可选：按分类筛选' },
      },
    },
  },
  {
    name: 'ssh_exec',
    description:
      '在指定的 LiteTerm SSH 主机上执行单条 Shell 命令并返回 stdout、stderr、退出码与耗时。受只读模式和危险命令防火墙保护。',
    inputSchema: {
      type: 'object',
      properties: {
        host: {
          type: 'string',
          description: '目标主机标识：支持主机 id、备注名称、或 IP/域名',
        },
        command: { type: 'string', description: '要执行的 Shell 命令' },
        timeoutMs: {
          type: 'number',
          description: '可选超时时间（毫秒），默认 20000，最大 120000',
        },
      },
      required: ['host', 'command'],
    },
  },
  {
    name: 'server_metrics',
    description:
      '采集目标 Linux 主机的实时系统状态（主机名、OS、内核、运行时间、平均负载、CPU 核数与瞬时占用、内存与 Swap、磁盘分区使用率）。',
    inputSchema: {
      type: 'object',
      properties: {
        host: {
          type: 'string',
          description: '目标主机标识：支持主机 id、备注名称、或 IP/域名',
        },
      },
      required: ['host'],
    },
  },
  {
    name: 'sftp_list',
    description: '通过 SFTP 列出目标主机指定目录下的文件和子目录。',
    inputSchema: {
      type: 'object',
      properties: {
        host: { type: 'string', description: '目标主机标识（id / 名称 / IP）' },
        path: { type: 'string', description: '远程目录路径，默认 "~"（主目录）' },
      },
      required: ['host'],
    },
  },
  {
    name: 'sftp_read',
    description:
      '通过 SFTP 读取目标主机上的远程文本文件内容（最大 2MB，可选 startLine / endLine 分段阅读大日志或配置文件）。',
    inputSchema: {
      type: 'object',
      properties: {
        host: { type: 'string', description: '目标主机标识（id / 名称 / IP）' },
        path: { type: 'string', description: '远程文件完整路径' },
        startLine: { type: 'number', description: '可选：起始行号（从 1 开始）' },
        endLine: { type: 'number', description: '可选：结束行号（包含）' },
      },
      required: ['host', 'path'],
    },
  },
  {
    name: 'sftp_write',
    description: '通过 SFTP 写入或创建远程文本文件（只读模式下不可用）。',
    inputSchema: {
      type: 'object',
      properties: {
        host: { type: 'string', description: '目标主机标识（id / 名称 / IP）' },
        path: { type: 'string', description: '远程文件完整路径' },
        content: { type: 'string', description: '要写入的完整文本内容' },
      },
      required: ['host', 'path', 'content'],
    },
  },
  {
    name: 'sftp_upload',
    description: '将本机文件通过 SFTP 上传到目标主机指定远程目录（只读模式下不可用）。',
    inputSchema: {
      type: 'object',
      properties: {
        host: { type: 'string', description: '目标主机标识（id / 名称 / IP）' },
        localPath: { type: 'string', description: '本机绝对文件路径' },
        remoteDir: { type: 'string', description: '远程目标目录路径' },
      },
      required: ['host', 'localPath', 'remoteDir'],
    },
  },
  {
    name: 'sftp_download',
    description: '将目标主机上的远程文件通过 SFTP 下载到本机指定路径。',
    inputSchema: {
      type: 'object',
      properties: {
        host: { type: 'string', description: '目标主机标识（id / 名称 / IP）' },
        remotePath: { type: 'string', description: '远程文件完整路径' },
        localPath: { type: 'string', description: '本机保存目标完整路径' },
      },
      required: ['host', 'remotePath', 'localPath'],
    },
  },
  {
    name: 'sftp_delete',
    description: '删除目标主机上的远程文件或目录（受只读模式与系统关键路径保护）。',
    inputSchema: {
      type: 'object',
      properties: {
        host: { type: 'string', description: '目标主机标识（id / 名称 / IP）' },
        path: { type: 'string', description: '远程文件或目录完整路径' },
        isDirectory: { type: 'boolean', description: '是否为目录，默认 false' },
      },
      required: ['host', 'path'],
    },
  },
];

function resolveHomePath(p: string): string {
  if (p.startsWith('~/') || p.startsWith('~\\')) {
    return path.join(os.homedir(), p.slice(2));
  }
  return p;
}

function joinPosix(base: string, name: string): string {
  if (base === '/') return `/${name}`;
  return `${base.replace(/\/+$/, '')}/${name}`;
}

export class McpServerManager {
  private store: AppStore;
  private server: http.Server | null = null;
  private pool = new Map<string, PooledConnection>();
  private cleanupTimer: NodeJS.Timeout | null = null;
  private logs: McpAuditEntry[] = [];
  private stdioBridgePath: string;
  private onStatusChange: (status: McpStatus) => void;
  private onAuditLog: (entry: McpAuditEntry) => void;

  constructor(
    store: AppStore,
    stdioBridgePath: string,
    callbacks: {
      onStatusChange: (status: McpStatus) => void;
      onAuditLog: (entry: McpAuditEntry) => void;
    }
  ) {
    this.store = store;
    this.stdioBridgePath = stdioBridgePath;
    this.onStatusChange = callbacks.onStatusChange;
    this.onAuditLog = callbacks.onAuditLog;
  }

  public getStatus(): McpStatus {
    const config = this.store.getMcpConfig();
    return {
      running: Boolean(this.server && this.server.listening),
      url: `http://127.0.0.1:${config.port}/mcp`,
      stdioBridgePath: this.stdioBridgePath,
      config,
      toolCount: MCP_TOOLS.length,
      activeConnections: this.pool.size,
    };
  }

  public getLogs(): McpAuditEntry[] {
    return [...this.logs];
  }

  public clearLogs(): void {
    this.logs = [];
  }

  private pushAudit(entry: Omit<McpAuditEntry, 'id' | 'timestamp'>): void {
    const full: McpAuditEntry = {
      id: `audit-${crypto.randomUUID()}`,
      timestamp: Date.now(),
      ...entry,
    };
    this.logs.unshift(full);
    if (this.logs.length > 200) {
      this.logs.length = 200;
    }
    this.onAuditLog(full);
  }

  public async start(): Promise<McpStatus> {
    if (this.server && this.server.listening) {
      return this.getStatus();
    }

    const config = this.store.getMcpConfig();
    const port = Math.max(1024, Math.min(65535, Number(config.port) || 38472));

    const server = http.createServer((req, res) => {
      void this.handleHttpRequest(req, res);
    });

    await new Promise<void>((resolve, reject) => {
      server.once('error', (err) => reject(err));
      server.listen(port, '127.0.0.1', () => {
        resolve();
      });
    });

    this.server = server;
    this.store.saveMcpConfig({ enabled: true, port });

    this.cleanupTimer = setInterval(() => {
      const now = Date.now();
      for (const [hostId, conn] of this.pool.entries()) {
        if (now - conn.lastUsedAt > 5 * 60 * 1000) {
          this.closePooledConnection(hostId);
        }
      }
    }, 60 * 1000);

    const status = this.getStatus();
    this.onStatusChange(status);
    return status;
  }

  public async stop(): Promise<McpStatus> {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    this.closeAllConnections();

    if (this.server) {
      const srv = this.server;
      this.server = null;
      await new Promise<void>((resolve) => {
        srv.close(() => resolve());
      });
    }

    this.store.saveMcpConfig({ enabled: false });
    const status = this.getStatus();
    this.onStatusChange(status);
    return status;
  }

  public async updateConfig(partial: Partial<McpConfig>): Promise<McpStatus> {
    const prev = this.store.getMcpConfig();
    const next = this.store.saveMcpConfig(partial);
    const wasRunning = Boolean(this.server && this.server.listening);

    // If port changed while running, restart server cleanly
    if (wasRunning && partial.port !== undefined && partial.port !== prev.port) {
      await this.stop();
      return this.start();
    }

    // If allowedHostIds tightened, drop pooled connections no longer allowed
    if (partial.allowedHostIds && next.allowedHostIds.length > 0) {
      for (const hostId of Array.from(this.pool.keys())) {
        if (!next.allowedHostIds.includes(hostId)) {
          this.closePooledConnection(hostId);
        }
      }
    }

    const status = this.getStatus();
    this.onStatusChange(status);
    return status;
  }

  public regenerateToken(): McpStatus {
    this.store.regenerateMcpToken();
    const status = this.getStatus();
    this.onStatusChange(status);
    return status;
  }

  private closePooledConnection(hostId: string): void {
    const conn = this.pool.get(hostId);
    if (!conn) return;
    try {
      conn.sftp?.end();
    } catch {
      // ignore
    }
    try {
      conn.client.end();
    } catch {
      // ignore
    }
    this.pool.delete(hostId);
  }

  private closeAllConnections(): void {
    for (const hostId of Array.from(this.pool.keys())) {
      this.closePooledConnection(hostId);
    }
  }

  private verifyAuth(req: http.IncomingMessage, config: McpConfig): boolean {
    if (!config.requireAuth) return true;
    const header = req.headers.authorization || '';
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (!match || !config.token) return false;
    const provided = Buffer.from(match[1].trim(), 'utf-8');
    const expected = Buffer.from(config.token, 'utf-8');
    if (provided.length !== expected.length) return false;
    return crypto.timingSafeEqual(provided, expected);
  }

  private async handleHttpRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse
  ): Promise<void> {
    res.setHeader('Access-Control-Allow-Origin', 'http://127.0.0.1');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Mcp-Session-Id');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = (req.url || '/').split('?')[0];
    const config = this.store.getMcpConfig();

    if (req.method === 'GET' && url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          ok: true,
          name: 'liteterm-mcp',
          version: '1.0.0',
          readOnly: config.readOnly,
          requireAuth: config.requireAuth,
          toolCount: MCP_TOOLS.length,
        })
      );
      return;
    }

    if (url !== '/mcp') {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Not found. Use POST /mcp or GET /health' }));
      return;
    }

    if (!this.verifyAuth(req, config)) {
      res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32001, message: 'Unauthorized: invalid or missing Bearer token' },
        })
      );
      return;
    }

    if (req.method === 'DELETE') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method !== 'POST') {
      res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Method Not Allowed. Send JSON-RPC 2.0 via POST /mcp' }));
      return;
    }

    let body = '';
    try {
      body = await new Promise<string>((resolve, reject) => {
        let size = 0;
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > 8 * 1024 * 1024) {
            reject(new Error('Request body too large'));
            req.destroy();
            return;
          }
          chunks.push(chunk);
        });
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
        req.on('error', reject);
      });
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: err instanceof Error ? err.message : 'Read error' },
        })
      );
      return;
    }

    let parsed: JsonRpcRequest | JsonRpcRequest[];
    try {
      parsed = JSON.parse(body) as JsonRpcRequest | JsonRpcRequest[];
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'Parse error: invalid JSON' },
        })
      );
      return;
    }

    if (Array.isArray(parsed)) {
      const results = [];
      for (const item of parsed) {
        const r = await this.handleJsonRpc(item);
        if (r !== null) results.push(r);
      }
      if (results.length === 0) {
        res.writeHead(202);
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(results));
      return;
    }

    const response = await this.handleJsonRpc(parsed);
    if (response === null) {
      res.writeHead(202);
      res.end();
      return;
    }

    if (parsed.method === 'initialize') {
      res.setHeader('Mcp-Session-Id', crypto.randomUUID());
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(response));
  }

  private async handleJsonRpc(req: JsonRpcRequest): Promise<Record<string, unknown> | null> {
    if (!req || req.jsonrpc !== '2.0' || typeof req.method !== 'string') {
      return {
        jsonrpc: '2.0',
        id: req?.id ?? null,
        error: { code: -32600, message: 'Invalid JSON-RPC 2.0 Request' },
      };
    }

    // Notifications (no id) require no response body
    const isNotification = req.id === undefined;

    if (req.method === 'notifications/initialized' || req.method === 'notifications/cancelled') {
      return null;
    }

    if (req.method === 'ping') {
      return isNotification ? null : { jsonrpc: '2.0', id: req.id, result: {} };
    }

    if (req.method === 'initialize') {
      const requestedVersion =
        typeof req.params?.protocolVersion === 'string'
          ? req.params.protocolVersion
          : '2025-03-26';
      return {
        jsonrpc: '2.0',
        id: req.id ?? null,
        result: {
          protocolVersion: requestedVersion,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: 'liteterm-mcp',
            version: '1.0.0',
          },
        },
      };
    }

    if (req.method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id: req.id ?? null,
        result: { tools: MCP_TOOLS },
      };
    }

    if (req.method === 'tools/call') {
      const toolName = String(req.params?.name || '');
      const args = (req.params?.arguments || {}) as Record<string, unknown>;
      const callResult = await this.executeTool(toolName, args);
      return {
        jsonrpc: '2.0',
        id: req.id ?? null,
        result: callResult,
      };
    }

    if (isNotification) return null;

    return {
      jsonrpc: '2.0',
      id: req.id ?? null,
      error: { code: -32601, message: `Method not found: ${req.method}` },
    };
  }

  private getAllowedHosts(): HostRecordInternal[] {
    const config = this.store.getMcpConfig();
    const publicHosts = this.store.getHosts();
    const internals = publicHosts
      .map((h) => this.store.getHostInternal(h.id))
      .filter((h): h is HostRecordInternal => Boolean(h));

    if (config.allowedHostIds.length === 0) {
      return internals;
    }
    const allowSet = new Set(config.allowedHostIds);
    return internals.filter((h) => allowSet.has(h.id));
  }

  private resolveTargetHost(hostQuery: string): HostRecordInternal {
    const q = hostQuery.trim();
    if (!q) {
      throw new Error('缺少必需参数 host（可传主机 id、名称或 IP）');
    }
    const allowed = this.getAllowedHosts();
    if (allowed.length === 0) {
      throw new Error('LiteTerm 中暂无允许 MCP 访问的已保存主机，请先在 LiteTerm 中添加主机并放行');
    }

    const lower = q.toLowerCase();
    const exact =
      allowed.find((h) => h.id === q) ||
      allowed.find((h) => h.name.toLowerCase() === lower) ||
      allowed.find((h) => h.host.toLowerCase() === lower) ||
      allowed.find((h) => `${h.username}@${h.host}`.toLowerCase() === lower);
    if (exact) return exact;

    const partial = allowed.filter(
      (h) => h.name.toLowerCase().includes(lower) || h.host.toLowerCase().includes(lower)
    );
    if (partial.length === 1) return partial[0];
    if (partial.length > 1) {
      const names = partial.map((h) => `${h.name} (${h.id})`).join(', ');
      throw new Error(`匹配到多台主机，请传入精确的 host id 或名称: ${names}`);
    }

    throw new Error(`未找到允许访问的主机 "${q}"，请先调用 list_hosts 查看可用主机`);
  }

  private async getPooledConnection(hostId: string): Promise<PooledConnection> {
    const existing = this.pool.get(hostId);
    if (existing) {
      existing.lastUsedAt = Date.now();
      return existing;
    }

    const creds = this.store.getHostCredentials(hostId);
    if (!creds) {
      throw new Error(`找不到主机配置: ${hostId}`);
    }

    const { record, password, passphrase } = creds;
    const config: ConnectConfig = {
      host: record.host,
      port: record.port || 22,
      username: record.username,
      readyTimeout: 15000,
      keepaliveInterval: 15000,
      keepaliveCountMax: 3,
      tryKeyboard: true,
    };

    if (record.authType === 'privateKey') {
      if (!record.privateKeyPath) {
        throw new Error(`主机 ${record.name} 未配置私钥文件路径`);
      }
      const resolved = resolveHomePath(record.privateKeyPath);
      if (!fs.existsSync(resolved)) {
        throw new Error(`私钥文件不存在: ${resolved}`);
      }
      config.privateKey = fs.readFileSync(resolved);
      if (passphrase) config.passphrase = passphrase;
    } else if (password) {
      config.password = password;
    }

    const client = new Client();
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      client.on('keyboard-interactive', (_n, _i, _l, prompts, finish) => {
        finish(prompts.length > 0 && password ? prompts.map(() => password) : []);
      });
      client.once('ready', () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      });
      client.once('error', (err) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      });
      client.connect(config);
    });

    const conn: PooledConnection = {
      hostId,
      client,
      lastUsedAt: Date.now(),
    };

    client.on('close', () => {
      if (this.pool.get(hostId) === conn) {
        this.pool.delete(hostId);
        this.onStatusChange(this.getStatus());
      }
    });
    client.on('error', () => {
      if (this.pool.get(hostId) === conn) {
        this.pool.delete(hostId);
        this.onStatusChange(this.getStatus());
      }
    });

    this.pool.set(hostId, conn);
    this.store.markHostConnected(hostId);
    this.onStatusChange(this.getStatus());
    return conn;
  }

  private async getPooledSftp(hostId: string): Promise<SFTPWrapper> {
    const conn = await this.getPooledConnection(hostId);
    if (conn.sftp) return conn.sftp;

    const sftp = await new Promise<SFTPWrapper>((resolve, reject) => {
      conn.client.sftp((err, wrapper) => {
        if (err) reject(err);
        else resolve(wrapper);
      });
    });

    sftp.on('close', () => {
      if (conn.sftp === sftp) conn.sftp = undefined;
    });
    conn.sftp = sftp;
    return sftp;
  }

  private async execRemote(
    hostId: string,
    command: string,
    timeoutMs = 20000
  ): Promise<{ stdout: string; stderr: string; exitCode: number }> {
    const conn = await this.getPooledConnection(hostId);
    const clampedTimeout = Math.max(1000, Math.min(120000, timeoutMs));

    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error(`命令执行超时 (${clampedTimeout}ms)`));
        }
      }, clampedTimeout);

      conn.client.exec(command, (err, stream) => {
        if (err) {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            reject(err);
          }
          return;
        }

        let stdout = '';
        let stderr = '';
        const MAX_OUT = 512 * 1024;

        stream.on('data', (chunk: Buffer) => {
          if (stdout.length < MAX_OUT) {
            stdout += chunk.toString('utf-8');
          }
        });
        stream.stderr.on('data', (chunk: Buffer) => {
          if (stderr.length < MAX_OUT) {
            stderr += chunk.toString('utf-8');
          }
        });
        stream.on('close', (code: number | null) => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            resolve({ stdout, stderr, exitCode: code ?? 0 });
          }
        });
        stream.on('error', (streamErr: Error) => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            reject(streamErr);
          }
        });
      });
    });
  }

  private checkCommandSafety(command: string, config: McpConfig): string | null {
    if (config.blockDangerousCommands) {
      for (const rule of DANGEROUS_PATTERNS) {
        if (rule.pattern.test(command)) {
          return `[安全拦截] ${rule.reason}`;
        }
      }
    }
    if (config.readOnly) {
      for (const re of READONLY_MUTATING_PATTERNS) {
        if (re.test(command)) {
          return '[只读模式拦截] 当前 MCP 处于只读模式，禁止执行可能修改系统或文件的命令';
        }
      }
    }
    return null;
  }

  private async executeTool(
    toolName: string,
    args: Record<string, unknown>
  ): Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }> {
    const start = Date.now();
    const config = this.store.getMcpConfig();
    let targetLabel: string | undefined;

    const okResult = (data: unknown, summary: string) => {
      this.pushAudit({
        tool: toolName,
        targetHost: targetLabel,
        summary,
        status: 'ok',
        durationMs: Date.now() - start,
      });
      return {
        content: [
          {
            type: 'text' as const,
            text: typeof data === 'string' ? data : JSON.stringify(data, null, 2),
          },
        ],
      };
    };

    const blockedResult = (reason: string, summary: string) => {
      this.pushAudit({
        tool: toolName,
        targetHost: targetLabel,
        summary,
        status: 'blocked',
        durationMs: Date.now() - start,
        error: reason,
      });
      return {
        isError: true,
        content: [{ type: 'text' as const, text: reason }],
      };
    };

    try {
      if (toolName === 'list_hosts') {
        const groupFilter = typeof args.group === 'string' ? args.group.trim().toLowerCase() : '';
        const queryFilter = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
        const list = this.getAllowedHosts()
          .filter((h) => {
            if (groupFilter && h.group.toLowerCase() !== groupFilter) return false;
            if (
              queryFilter &&
              !h.name.toLowerCase().includes(queryFilter) &&
              !h.host.toLowerCase().includes(queryFilter) &&
              !h.username.toLowerCase().includes(queryFilter)
            ) {
              return false;
            }
            return true;
          })
          .map((h) => ({
            id: h.id,
            name: h.name,
            group: h.group,
            host: h.host,
            port: h.port,
            username: h.username,
            authType: h.authType,
            notes: h.notes || '',
          }));
        return okResult({ count: list.length, hosts: list }, `返回 ${list.length} 台主机`);
      }

      if (toolName === 'list_snippets') {
        const cat = typeof args.category === 'string' ? args.category.trim().toLowerCase() : '';
        const list = this.store
          .getSnippets()
          .filter((s) => !cat || s.category.toLowerCase() === cat);
        return okResult({ count: list.length, snippets: list }, `返回 ${list.length} 条命令片段`);
      }

      // All remaining tools target a specific SSH host
      const hostRec = this.resolveTargetHost(String(args.host || ''));
      targetLabel = `${hostRec.name} (${hostRec.host})`;

      if (toolName === 'ssh_exec') {
        const command = String(args.command || '').trim();
        if (!command) throw new Error('command 不能为空');
        const safetyErr = this.checkCommandSafety(command, config);
        if (safetyErr) {
          return blockedResult(safetyErr, command.slice(0, 80));
        }
        const timeoutMs = typeof args.timeoutMs === 'number' ? args.timeoutMs : 20000;
        const res = await this.execRemote(hostRec.id, command, timeoutMs);
        return okResult(
          {
            host: targetLabel,
            command,
            exitCode: res.exitCode,
            durationMs: Date.now() - start,
            stdout: res.stdout,
            stderr: res.stderr,
          },
          `${command.slice(0, 60)} (exit ${res.exitCode})`
        );
      }

      if (toolName === 'server_metrics') {
        const cmd = [
          'echo "===HOST==="; hostname 2>/dev/null',
          'echo "===OS==="; (grep -E "^PRETTY_NAME=" /etc/os-release 2>/dev/null | head -n1 | cut -d= -f2- | tr -d \'"\') || uname -s',
          'echo "===KERNEL==="; uname -r 2>/dev/null',
          'echo "===UPTIME==="; uptime -p 2>/dev/null || uptime',
          'echo "===LOAD==="; cat /proc/loadavg 2>/dev/null',
          'echo "===CORES==="; nproc 2>/dev/null || echo 1',
          'echo "===CPU_IDLE==="; vmstat 1 2 2>/dev/null | tail -n1 || top -bn1 2>/dev/null | head -n5',
          'echo "===MEM==="; free -m 2>/dev/null',
          'echo "===DISK==="; df -hT 2>/dev/null | grep -vE "tmpfs|devtmpfs|squashfs|overlay"',
        ].join('; ');
        const res = await this.execRemote(hostRec.id, cmd, 12000);
        return okResult(res.stdout || res.stderr, '采集服务器实时状态');
      }

      if (toolName === 'sftp_list') {
        const sftp = await this.getPooledSftp(hostRec.id);
        let dir = typeof args.path === 'string' && args.path.trim() ? args.path.trim() : '~';
        if (dir === '~' || dir === '.') {
          dir = await new Promise<string>((resolve, reject) => {
            sftp.realpath('.', (err, p) => (err ? reject(err) : resolve(p)));
          });
        }
        const raw = await new Promise<
          Array<{ filename: string; longname: string; attrs: { size: number; mtime: number; mode: number } }>
        >((resolve, reject) => {
          sftp.readdir(dir, (err, list) => (err ? reject(err) : resolve(list)));
        });
        const entries = raw
          .map((item) => ({
            name: item.filename,
            path: joinPosix(dir, item.filename),
            isDirectory: (item.attrs.mode & 0o170000) === 0o040000 || item.longname.startsWith('d'),
            size: item.attrs.size,
            modifyTime: new Date((item.attrs.mtime || 0) * 1000).toISOString(),
          }))
          .sort((a, b) =>
            a.isDirectory !== b.isDirectory ? (a.isDirectory ? -1 : 1) : a.name.localeCompare(b.name)
          );
        return okResult({ path: dir, count: entries.length, entries }, `列出 ${dir} (${entries.length} 项)`);
      }

      if (toolName === 'sftp_read') {
        const remotePath = String(args.path || '').trim();
        if (!remotePath) throw new Error('path 不能为空');
        const sftp = await this.getPooledSftp(hostRec.id);
        const stats = await new Promise<{ size: number }>((resolve, reject) => {
          sftp.stat(remotePath, (err, st) => (err ? reject(err) : resolve(st)));
        });
        if (stats.size > 2 * 1024 * 1024) {
          throw new Error(`文件过大 (${(stats.size / 1024 / 1024).toFixed(2)} MB)，最大支持读取 2MB`);
        }
        const content = await new Promise<string>((resolve, reject) => {
          const chunks: Buffer[] = [];
          const stream = sftp.createReadStream(remotePath);
          stream.on('data', (c: Buffer) => chunks.push(c));
          stream.on('error', reject);
          stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
        });
        const startLine = typeof args.startLine === 'number' ? Math.max(1, args.startLine) : undefined;
        const endLine = typeof args.endLine === 'number' ? Math.max(1, args.endLine) : undefined;
        let output = content;
        const totalLines = content.split('\n').length;
        if (startLine !== undefined || endLine !== undefined) {
          const lines = content.split('\n');
          const s = (startLine ?? 1) - 1;
          const e = endLine ?? lines.length;
          output = lines.slice(s, e).join('\n');
        }
        return okResult(
          { path: remotePath, size: stats.size, totalLines, content: output },
          `读取 ${remotePath}`
        );
      }

      if (toolName === 'sftp_write') {
        const remotePath = String(args.path || '').trim();
        if (config.readOnly) {
          return blockedResult('[只读模式拦截] 当前 MCP 处于只读模式，禁止写入远程文件', remotePath);
        }
        if (!remotePath) throw new Error('path 不能为空');
        const content = String(args.content ?? '');
        const sftp = await this.getPooledSftp(hostRec.id);
        await new Promise<void>((resolve, reject) => {
          const stream = sftp.createWriteStream(remotePath, { encoding: 'utf8' });
          stream.on('error', reject);
          stream.on('close', () => resolve());
          stream.end(content, 'utf8');
        });
        return okResult(
          { ok: true, path: remotePath, bytesWritten: Buffer.byteLength(content, 'utf-8') },
          `写入 ${remotePath}`
        );
      }

      if (toolName === 'sftp_upload') {
        const localPath = String(args.localPath || '').trim();
        const remoteDir = String(args.remoteDir || '').trim();
        if (config.readOnly) {
          return blockedResult('[只读模式拦截] 当前 MCP 处于只读模式，禁止上传文件', localPath);
        }
        if (!localPath || !remoteDir) throw new Error('localPath 与 remoteDir 不能为空');
        if (!fs.existsSync(localPath)) throw new Error(`本机文件不存在: ${localPath}`);
        const sftp = await this.getPooledSftp(hostRec.id);
        const remotePath = joinPosix(remoteDir, path.basename(localPath));
        await new Promise<void>((resolve, reject) => {
          sftp.fastPut(localPath, remotePath, (err) => (err ? reject(err) : resolve()));
        });
        return okResult({ ok: true, localPath, remotePath }, `上传 -> ${remotePath}`);
      }

      if (toolName === 'sftp_download') {
        const remotePath = String(args.remotePath || '').trim();
        const localPath = String(args.localPath || '').trim();
        if (!remotePath || !localPath) throw new Error('remotePath 与 localPath 不能为空');
        fs.mkdirSync(path.dirname(localPath), { recursive: true });
        const sftp = await this.getPooledSftp(hostRec.id);
        await new Promise<void>((resolve, reject) => {
          sftp.fastGet(remotePath, localPath, (err) => (err ? reject(err) : resolve()));
        });
        return okResult({ ok: true, remotePath, localPath }, `下载 ${remotePath}`);
      }

      if (toolName === 'sftp_delete') {
        const remotePath = String(args.path || '').trim();
        const isDirectory = Boolean(args.isDirectory);
        if (config.readOnly) {
          return blockedResult('[只读模式拦截] 当前 MCP 处于只读模式，禁止删除远程文件', remotePath);
        }
        if (!remotePath) throw new Error('path 不能为空');
        const normalized = remotePath.replace(/\/+$/, '') || '/';
        if (PROTECTED_PATHS.has(normalized)) {
          return blockedResult(`[安全拦截] 禁止删除系统关键路径: ${normalized}`, normalized);
        }
        const sftp = await this.getPooledSftp(hostRec.id);
        const deleteRec = async (target: string, dir: boolean) => {
          if (!dir) {
            await new Promise<void>((resolve, reject) => {
              sftp.unlink(target, (err) => (err ? reject(err) : resolve()));
            });
            return;
          }
          const children = await new Promise<
            Array<{ filename: string; longname: string; attrs: { mode: number } }>
          >((resolve, reject) => {
            sftp.readdir(target, (err, list) => (err ? reject(err) : resolve(list)));
          });
          for (const c of children) {
            const cIsDir = (c.attrs.mode & 0o170000) === 0o040000 || c.longname.startsWith('d');
            await deleteRec(joinPosix(target, c.filename), cIsDir);
          }
          await new Promise<void>((resolve, reject) => {
            sftp.rmdir(target, (err) => (err ? reject(err) : resolve()));
          });
        };
        await deleteRec(normalized, isDirectory);
        return okResult({ ok: true, deleted: normalized }, `删除 ${normalized}`);
      }

      throw new Error(`未知 MCP 工具: ${toolName}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.pushAudit({
        tool: toolName,
        targetHost: targetLabel,
        summary: String(args.command || args.path || args.remotePath || toolName).slice(0, 80),
        status: 'error',
        durationMs: Date.now() - start,
        error: msg,
      });
      return {
        isError: true,
        content: [{ type: 'text', text: `执行失败: ${msg}` }],
      };
    }
  }
}
