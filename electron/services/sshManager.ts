import fs from 'fs';
import os from 'os';
import path from 'path';
import { Client, ClientChannel, ConnectConfig } from 'ssh2';
import { AppStore } from './store';
import { SshConnectOptions } from '../types';

export interface SshSessionCallbacks {
  onData: (sessionId: string, data: string) => void;
  onStatus: (
    sessionId: string,
    status: 'connecting' | 'connected' | 'disconnected' | 'error',
    message?: string
  ) => void;
}

interface ActiveSshSession {
  sessionId: string;
  client: Client;
  stream?: ClientChannel;
  hostId?: string;
}

function resolveHomePath(p: string): string {
  if (p.startsWith('~/') || p.startsWith('~\\')) {
    return path.join(os.homedir(), p.slice(2));
  }
  return p;
}

export class SshManager {
  private sessions = new Map<string, ActiveSshSession>();
  private store: AppStore;
  private callbacks: SshSessionCallbacks;
  private onSessionClosedListeners: Array<(sessionId: string) => void> = [];

  constructor(store: AppStore, callbacks: SshSessionCallbacks) {
    this.store = store;
    this.callbacks = callbacks;
  }

  public onSessionClosed(listener: (sessionId: string) => void): void {
    this.onSessionClosedListeners.push(listener);
  }

  private buildConnectConfig(options: SshConnectOptions): {
    config: ConnectConfig;
    password?: string;
    hostId?: string;
  } {
    let host = options.host || '';
    let port = options.port || 22;
    let username = options.username || 'root';
    let authType = options.authType || 'password';
    let password = options.password;
    let privateKeyPath = options.privateKeyPath;
    let passphrase = options.passphrase;

    if (options.hostId) {
      const creds = this.store.getHostCredentials(options.hostId);
      if (!creds) {
        throw new Error('找不到对应的主机配置');
      }
      host = creds.record.host;
      port = creds.record.port;
      username = creds.record.username;
      authType = creds.record.authType;
      password = options.password ?? creds.password;
      privateKeyPath = options.privateKeyPath ?? creds.record.privateKeyPath;
      passphrase = options.passphrase ?? creds.passphrase;
    }

    if (!host) {
      throw new Error('主机地址不能为空');
    }

    const config: ConnectConfig = {
      host,
      port: Number(port) || 22,
      username,
      readyTimeout: 15000,
      keepaliveInterval: 15000,
      keepaliveCountMax: 4,
      tryKeyboard: true,
    };

    if (authType === 'privateKey') {
      if (!privateKeyPath) {
        throw new Error('请先配置私钥文件路径');
      }
      const resolved = resolveHomePath(privateKeyPath);
      if (!fs.existsSync(resolved)) {
        throw new Error(`私钥文件不存在: ${resolved}`);
      }
      config.privateKey = fs.readFileSync(resolved);
      if (passphrase) {
        config.passphrase = passphrase;
      }
    } else if (password) {
      config.password = password;
    }

    return { config, password, hostId: options.hostId };
  }

  public async connect(options: SshConnectOptions): Promise<void> {
    const { sessionId } = options;
    this.disconnect(sessionId);

    const { config, password, hostId } = this.buildConnectConfig(options);
    const client = new Client();

    const session: ActiveSshSession = {
      sessionId,
      client,
      hostId,
    };
    this.sessions.set(sessionId, session);
    this.callbacks.onStatus(sessionId, 'connecting', `正在连接 ${config.username}@${config.host}:${config.port}...`);

    return new Promise((resolve, reject) => {
      let settled = false;

      client.on('keyboard-interactive', (_name, _instructions, _lang, prompts, finish) => {
        if (prompts.length > 0 && password) {
          finish(prompts.map(() => password));
        } else {
          finish([]);
        }
      });

      client.on('ready', () => {
        if (hostId) {
          this.store.markHostConnected(hostId);
        }

        client.shell(
          {
            term: 'xterm-256color',
            cols: options.cols || 100,
            rows: options.rows || 30,
          },
          (err, stream) => {
            if (err) {
              this.callbacks.onStatus(sessionId, 'error', `打开 Shell 失败: ${err.message}`);
              this.cleanupSession(sessionId);
              if (!settled) {
                settled = true;
                reject(err);
              }
              return;
            }

            session.stream = stream;
            this.callbacks.onStatus(sessionId, 'connected');
            if (!settled) {
              settled = true;
              resolve();
            }

            stream.on('data', (chunk: Buffer) => {
              this.callbacks.onData(sessionId, chunk.toString('utf-8'));
            });

            stream.stderr.on('data', (chunk: Buffer) => {
              this.callbacks.onData(sessionId, chunk.toString('utf-8'));
            });

            stream.on('close', () => {
              this.callbacks.onData(sessionId, '\r\n\x1b[33m[会话已关闭]\x1b[0m\r\n');
              this.callbacks.onStatus(sessionId, 'disconnected', '远程会话已关闭');
              this.cleanupSession(sessionId);
            });
          }
        );
      });

      client.on('error', (err) => {
        const msg = err.message || 'SSH 连接错误';
        this.callbacks.onData(sessionId, `\r\n\x1b[31m[SSH 错误] ${msg}\x1b[0m\r\n`);
        this.callbacks.onStatus(sessionId, 'error', msg);
        this.cleanupSession(sessionId);
        if (!settled) {
          settled = true;
          reject(new Error(msg));
        }
      });

      client.on('close', () => {
        if (this.sessions.has(sessionId)) {
          this.callbacks.onStatus(sessionId, 'disconnected', '连接已断开');
          this.cleanupSession(sessionId);
        }
      });

      client.on('end', () => {
        if (this.sessions.has(sessionId)) {
          this.callbacks.onStatus(sessionId, 'disconnected', '连接已结束');
          this.cleanupSession(sessionId);
        }
      });

      try {
        client.connect(config);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.callbacks.onStatus(sessionId, 'error', msg);
        this.cleanupSession(sessionId);
        if (!settled) {
          settled = true;
          reject(new Error(msg));
        }
      }
    });
  }

  public async testConnection(options: SshConnectOptions): Promise<{ ok: boolean; latencyMs: number; message: string }> {
    const start = Date.now();
    const { config, password } = this.buildConnectConfig(options);
    const client = new Client();

    return new Promise((resolve) => {
      let done = false;
      const finish = (ok: boolean, message: string) => {
        if (done) return;
        done = true;
        try {
          client.end();
        } catch {
          // ignore
        }
        resolve({ ok, latencyMs: Date.now() - start, message });
      };

      client.on('keyboard-interactive', (_n, _i, _l, prompts, cb) => {
        cb(prompts.length > 0 && password ? prompts.map(() => password) : []);
      });

      client.on('ready', () => {
        finish(true, `连接成功 (${Date.now() - start} ms)`);
      });

      client.on('error', (err) => {
        finish(false, err.message || '连接失败');
      });

      try {
        client.connect({ ...config, readyTimeout: 10000 });
      } catch (err) {
        finish(false, err instanceof Error ? err.message : String(err));
      }
    });
  }

  public write(sessionId: string, data: string): void {
    const session = this.sessions.get(sessionId);
    if (session?.stream && !session.stream.destroyed) {
      session.stream.write(data);
    }
  }

  public resize(sessionId: string, cols: number, rows: number): void {
    const session = this.sessions.get(sessionId);
    if (session?.stream && cols > 0 && rows > 0) {
      try {
        session.stream.setWindow(rows, cols, 0, 0);
      } catch {
        // ignore resize errors on closing stream
      }
    }
  }

  public getClient(sessionId: string): Client | undefined {
    return this.sessions.get(sessionId)?.client;
  }

  public exec(sessionId: string, command: string, timeoutMs = 8000): Promise<string> {
    const client = this.getClient(sessionId);
    if (!client) {
      return Promise.reject(new Error('SSH 会话未连接'));
    }
    return new Promise((resolve, reject) => {
      let timer: NodeJS.Timeout | undefined;
      let settled = false;

      const finish = (err: Error | null, output?: string) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (err) reject(err);
        else resolve(output || '');
      };

      timer = setTimeout(() => {
        finish(new Error('命令执行超时'));
      }, timeoutMs);

      client.exec(command, (err, stream) => {
        if (err) {
          finish(err);
          return;
        }
        let stdout = '';
        let stderr = '';
        stream.on('data', (d: Buffer) => {
          stdout += d.toString('utf-8');
        });
        stream.stderr.on('data', (d: Buffer) => {
          stderr += d.toString('utf-8');
        });
        stream.on('close', () => {
          finish(null, stdout || stderr);
        });
        stream.on('error', (streamErr: Error) => {
          finish(streamErr);
        });
      });
    });
  }

  public disconnect(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    try {
      session.stream?.end();
    } catch {
      // ignore
    }
    try {
      session.client.end();
    } catch {
      // ignore
    }
    this.cleanupSession(sessionId);
  }

  public disconnectAll(): void {
    for (const sessionId of Array.from(this.sessions.keys())) {
      this.disconnect(sessionId);
    }
  }

  private cleanupSession(sessionId: string): void {
    if (this.sessions.delete(sessionId)) {
      for (const listener of this.onSessionClosedListeners) {
        try {
          listener(sessionId);
        } catch {
          // ignore
        }
      }
    }
  }
}
