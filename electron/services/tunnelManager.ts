import net from 'net';
import { Client } from 'ssh2';
import { SshManager } from './sshManager';
import { AppStore } from './store';
import { TunnelRule, TunnelRuntimeState } from '../types';

interface ActiveTunnel {
  rule: TunnelRule;
  sessionId: string;
  server?: net.Server;
  sockets: Set<net.Socket>;
  remoteCleanup?: () => void;
  state: TunnelRuntimeState;
}

export class TunnelManager {
  private sshManager: SshManager;
  private store: AppStore;
  private active = new Map<string, ActiveTunnel>(); // keyed by ruleId
  private onStatesChanged: (states: TunnelRuntimeState[]) => void;

  constructor(
    sshManager: SshManager,
    store: AppStore,
    onStatesChanged: (states: TunnelRuntimeState[]) => void
  ) {
    this.sshManager = sshManager;
    this.store = store;
    this.onStatesChanged = onStatesChanged;

    this.sshManager.onSessionClosed((sessionId) => {
      this.stopBySession(sessionId);
    });
  }

  public getStates(): TunnelRuntimeState[] {
    return Array.from(this.active.values()).map((t) => ({ ...t.state }));
  }

  private emitStates(): void {
    this.onStatesChanged(this.getStates());
  }

  public async autoStartForHost(sessionId: string, hostId: string): Promise<void> {
    const rules = this.store.getTunnels(hostId).filter((r) => r.autoStart);
    for (const rule of rules) {
      if (!this.active.has(rule.id)) {
        try {
          await this.start(sessionId, rule.id);
        } catch {
          // error state already recorded
        }
      }
    }
  }

  public async start(sessionId: string, ruleId: string): Promise<TunnelRuntimeState> {
    const existing = this.active.get(ruleId);
    if (existing && existing.state.status === 'running') {
      return { ...existing.state };
    }
    this.stop(ruleId);

    const rule = this.store.getTunnels().find((r) => r.id === ruleId);
    if (!rule) {
      throw new Error('找不到对应的端口映射规则');
    }

    const client = this.sshManager.getClient(sessionId);
    if (!client) {
      throw new Error('目标 SSH 会话未连接，无法启动端口映射');
    }

    const entry: ActiveTunnel = {
      rule,
      sessionId,
      sockets: new Set(),
      state: {
        ruleId,
        sessionId,
        status: 'running',
        activeConnections: 0,
      },
    };

    try {
      if (rule.type === 'local') {
        await this.startLocalForward(client, entry);
      } else if (rule.type === 'remote') {
        await this.startRemoteForward(client, entry);
      } else {
        await this.startDynamicSocks5(client, entry);
      }
      this.active.set(ruleId, entry);
      this.emitStates();
      return { ...entry.state };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const errState: TunnelRuntimeState = {
        ruleId,
        sessionId,
        status: 'error',
        activeConnections: 0,
        error: msg,
      };
      this.active.set(ruleId, { ...entry, state: errState });
      this.emitStates();
      throw new Error(msg);
    }
  }

  private startLocalForward(client: Client, entry: ActiveTunnel): Promise<void> {
    const { localHost, localPort, remoteHost, remotePort } = entry.rule;
    return new Promise((resolve, reject) => {
      const server = net.createServer((socket) => {
        entry.sockets.add(socket);
        entry.state.activeConnections = entry.sockets.size;
        this.emitStates();

        const cleanup = () => {
          if (entry.sockets.delete(socket)) {
            entry.state.activeConnections = entry.sockets.size;
            this.emitStates();
          }
        };
        socket.on('close', cleanup);
        socket.on('error', cleanup);

        client.forwardOut(
          socket.remoteAddress || '127.0.0.1',
          socket.remotePort || 0,
          remoteHost || '127.0.0.1',
          remotePort,
          (err, stream) => {
            if (err) {
              socket.destroy();
              cleanup();
              return;
            }
            socket.pipe(stream).pipe(socket);
            stream.on('close', () => socket.destroy());
            stream.on('error', () => socket.destroy());
          }
        );
      });

      server.once('error', (err) => reject(err));
      server.listen(localPort, localHost || '127.0.0.1', () => {
        entry.server = server;
        resolve();
      });
    });
  }

  private startRemoteForward(client: Client, entry: ActiveTunnel): Promise<void> {
    const { localHost, localPort, remoteHost, remotePort } = entry.rule;
    const bindAddr = remoteHost || '127.0.0.1';

    return new Promise((resolve, reject) => {
      client.forwardIn(bindAddr, remotePort, (err, actualPort) => {
        if (err) {
          reject(err);
          return;
        }
        const boundPort = actualPort || remotePort;

        const onTcpConnection = (
          info: { destIP: string; destPort: number; srcIP: string; srcPort: number },
          accept: () => any,
          rejectConn: () => void
        ) => {
          if (info.destPort !== boundPort) return;
          const stream = accept();
          const localSock = net.connect(localPort, localHost || '127.0.0.1');
          entry.sockets.add(localSock);
          entry.state.activeConnections = entry.sockets.size;
          this.emitStates();

          const cleanup = () => {
            if (entry.sockets.delete(localSock)) {
              entry.state.activeConnections = entry.sockets.size;
              this.emitStates();
            }
          };

          localSock.on('error', () => {
            try {
              stream.end();
            } catch {
              // ignore
            }
            cleanup();
          });
          localSock.on('close', cleanup);
          stream.on('close', () => localSock.destroy());
          stream.on('error', () => localSock.destroy());

          stream.pipe(localSock).pipe(stream);
        };

        client.on('tcp connection', onTcpConnection);
        entry.remoteCleanup = () => {
          client.removeListener('tcp connection', onTcpConnection);
          try {
            client.unforwardIn(bindAddr, boundPort, () => {
              // ignore unforward errors
            });
          } catch {
            // ignore
          }
        };
        resolve();
      });
    });
  }

  private startDynamicSocks5(client: Client, entry: ActiveTunnel): Promise<void> {
    const { localHost, localPort } = entry.rule;
    return new Promise((resolve, reject) => {
      const server = net.createServer((socket) => {
        entry.sockets.add(socket);
        entry.state.activeConnections = entry.sockets.size;
        this.emitStates();

        const cleanup = () => {
          if (entry.sockets.delete(socket)) {
            entry.state.activeConnections = entry.sockets.size;
            this.emitStates();
          }
        };
        socket.on('close', cleanup);
        socket.on('error', cleanup);

        // Minimal RFC 1928 SOCKS5 handshake (No Auth -> CONNECT)
        let stage: 'greeting' | 'request' | 'streaming' = 'greeting';
        let buf = Buffer.alloc(0);

        const onData = (chunk: Buffer) => {
          buf = Buffer.concat([buf, chunk]);

          if (stage === 'greeting') {
            if (buf.length < 2) return;
            const ver = buf[0];
            const nMethods = buf[1];
            if (ver !== 0x05) {
              socket.destroy();
              return;
            }
            if (buf.length < 2 + nMethods) return;
            buf = buf.subarray(2 + nMethods);
            // Reply: SOCKS5 + No Authentication Required (0x00)
            socket.write(Buffer.from([0x05, 0x00]));
            stage = 'request';
          }

          if (stage === 'request') {
            if (buf.length < 4) return;
            const ver = buf[0];
            const cmd = buf[1];
            const atyp = buf[3];
            if (ver !== 0x05 || cmd !== 0x01) {
              // Command not supported
              socket.end(Buffer.from([0x05, 0x07, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
              return;
            }

            let dstHost = '';
            let headerLen = 0;
            if (atyp === 0x01) {
              // IPv4
              if (buf.length < 10) return;
              dstHost = `${buf[4]}.${buf[5]}.${buf[6]}.${buf[7]}`;
              headerLen = 10;
            } else if (atyp === 0x03) {
              // Domain
              if (buf.length < 5) return;
              const domLen = buf[4];
              if (buf.length < 5 + domLen + 2) return;
              dstHost = buf.subarray(5, 5 + domLen).toString('utf-8');
              headerLen = 5 + domLen + 2;
            } else if (atyp === 0x04) {
              // IPv6
              if (buf.length < 22) return;
              const parts: string[] = [];
              for (let i = 0; i < 16; i += 2) {
                parts.push(buf.readUInt16BE(4 + i).toString(16));
              }
              dstHost = parts.join(':');
              headerLen = 22;
            } else {
              socket.end(Buffer.from([0x05, 0x08, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
              return;
            }

            const dstPort = buf.readUInt16BE(headerLen - 2);
            const leftover = buf.subarray(headerLen);
            buf = Buffer.alloc(0);
            stage = 'streaming';
            socket.removeListener('data', onData);

            client.forwardOut(
              socket.remoteAddress || '127.0.0.1',
              socket.remotePort || 0,
              dstHost,
              dstPort,
              (err, stream) => {
                if (err) {
                  socket.end(Buffer.from([0x05, 0x05, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
                  return;
                }
                // Success reply
                socket.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
                if (leftover.length > 0) {
                  stream.write(leftover);
                }
                socket.pipe(stream).pipe(socket);
                stream.on('close', () => socket.destroy());
                stream.on('error', () => socket.destroy());
              }
            );
          }
        };

        socket.on('data', onData);
      });

      server.once('error', (err) => reject(err));
      server.listen(localPort, localHost || '127.0.0.1', () => {
        entry.server = server;
        resolve();
      });
    });
  }

  public stop(ruleId: string): TunnelRuntimeState {
    const entry = this.active.get(ruleId);
    if (entry) {
      for (const sock of entry.sockets) {
        try {
          sock.destroy();
        } catch {
          // ignore
        }
      }
      entry.sockets.clear();
      try {
        entry.server?.close();
      } catch {
        // ignore
      }
      try {
        entry.remoteCleanup?.();
      } catch {
        // ignore
      }
      this.active.delete(ruleId);
      this.emitStates();
    }
    return {
      ruleId,
      sessionId: '',
      status: 'stopped',
      activeConnections: 0,
    };
  }

  public stopBySession(sessionId: string): void {
    let changed = false;
    for (const [ruleId, entry] of Array.from(this.active.entries())) {
      if (entry.sessionId === sessionId) {
        for (const sock of entry.sockets) {
          try {
            sock.destroy();
          } catch {
            // ignore
          }
        }
        entry.sockets.clear();
        try {
          entry.server?.close();
        } catch {
          // ignore
        }
        try {
          entry.remoteCleanup?.();
        } catch {
          // ignore
        }
        this.active.delete(ruleId);
        changed = true;
      }
    }
    if (changed) {
      this.emitStates();
    }
  }

  public stopAll(): void {
    for (const ruleId of Array.from(this.active.keys())) {
      this.stop(ruleId);
    }
  }
}
