import fs from 'fs';
import os from 'os';
import { ChildProcessWithoutNullStreams, spawn } from 'child_process';
import { LocalShellType } from '../types';

interface NodePtyInstance {
  onData: (cb: (data: string) => void) => void;
  onExit: (cb: (e: { exitCode: number; signal?: number }) => void) => void;
  write: (data: string) => void;
  resize: (cols: number, rows: number) => void;
  kill: () => void;
}

interface NodePtyModule {
  spawn: (
    file: string,
    args: string[],
    options: {
      name?: string;
      cols?: number;
      rows?: number;
      cwd?: string;
      env?: Record<string, string | undefined>;
      useConpty?: boolean;
    }
  ) => NodePtyInstance;
}

interface ActiveLocalSession {
  mode: 'pty' | 'pipe';
  pty?: NodePtyInstance;
  proc?: ChildProcessWithoutNullStreams;
  lineBuffer: string;
}

export interface LocalPtyCallbacks {
  onData: (sessionId: string, data: string) => void;
  onStatus: (
    sessionId: string,
    status: 'connected' | 'disconnected' | 'error',
    message?: string
  ) => void;
}

function resolveShell(shellType: LocalShellType): { command: string; args: string[]; label: string } {
  if (process.platform === 'win32') {
    if (shellType === 'cmd') {
      return { command: 'cmd.exe', args: ['/K', 'chcp 65001 >nul'], label: 'Command Prompt' };
    }
    if (shellType === 'gitbash') {
      const candidates = [
        'C:\\Program Files\\Git\\bin\\bash.exe',
        'C:\\Program Files (x86)\\Git\\bin\\bash.exe',
      ];
      const found = candidates.find((p) => fs.existsSync(p));
      if (found) {
        return { command: found, args: ['--login', '-i'], label: 'Git Bash' };
      }
    }
    // Prefer pwsh if available, else Windows PowerShell
    return { command: 'powershell.exe', args: ['-NoLogo'], label: 'PowerShell' };
  }
  const sh = process.env.SHELL || '/bin/bash';
  return { command: sh, args: ['-l'], label: sh };
}

export class LocalPtyManager {
  private sessions = new Map<string, ActiveLocalSession>();
  private callbacks: LocalPtyCallbacks;
  private nodePty: NodePtyModule | null = null;
  private triedLoadPty = false;

  constructor(callbacks: LocalPtyCallbacks) {
    this.callbacks = callbacks;
  }

  private getNodePty(): NodePtyModule | null {
    if (this.triedLoadPty) return this.nodePty;
    this.triedLoadPty = true;
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      this.nodePty = require('node-pty') as NodePtyModule;
    } catch {
      this.nodePty = null;
    }
    return this.nodePty;
  }

  public start(
    sessionId: string,
    shellType: LocalShellType = 'powershell',
    cols = 100,
    rows = 30
  ): { mode: 'pty' | 'pipe'; label: string } {
    this.kill(sessionId);

    const { command, args, label } = resolveShell(shellType);
    const cwd = os.homedir();
    const env = { ...process.env, TERM: 'xterm-256color', LANG: 'en_US.UTF-8' };

    const ptyMod = this.getNodePty();
    if (ptyMod) {
      try {
        const pty = ptyMod.spawn(command, args, {
          name: 'xterm-256color',
          cols,
          rows,
          cwd,
          env,
          useConpty: process.platform === 'win32',
        });

        this.sessions.set(sessionId, { mode: 'pty', pty, lineBuffer: '' });
        this.callbacks.onStatus(sessionId, 'connected');

        pty.onData((data) => {
          this.callbacks.onData(sessionId, data);
        });

        pty.onExit(({ exitCode }) => {
          this.callbacks.onData(
            sessionId,
            `\r\n\x1b[33m[本地终端已退出，退出码: ${exitCode}]\x1b[0m\r\n`
          );
          this.callbacks.onStatus(sessionId, 'disconnected', `进程退出 (${exitCode})`);
          this.sessions.delete(sessionId);
        });

        return { mode: 'pty', label };
      } catch {
        // Fall back to pipe mode cleanly
      }
    }

    // Fallback: interactive pipe-based local shell (works without native C++ addons)
    const pipeArgs =
      shellType === 'powershell' && process.platform === 'win32'
        ? [
            '-NoLogo',
            '-NoExit',
            '-Command',
            '[Console]::InputEncoding = [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)',
          ]
        : args;

    const proc = spawn(command, pipeArgs, {
      cwd,
      env,
      windowsHide: true,
    });

    this.sessions.set(sessionId, { mode: 'pipe', proc, lineBuffer: '' });
    this.callbacks.onStatus(sessionId, 'connected');
    this.callbacks.onData(
      sessionId,
      `\x1b[36m[LiteTerm 本地终端 - ${label} (兼容模式)]\x1b[0m\r\n`
    );

    const emitChunk = (chunk: Buffer) => {
      const text = chunk.toString('utf-8').replace(/\r?\n/g, '\r\n');
      this.callbacks.onData(sessionId, text);
    };

    proc.stdout.on('data', emitChunk);
    proc.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf-8').replace(/\r?\n/g, '\r\n');
      this.callbacks.onData(sessionId, `\x1b[31m${text}\x1b[0m`);
    });

    proc.on('error', (err) => {
      this.callbacks.onData(sessionId, `\r\n\x1b[31m[本地终端启动失败] ${err.message}\x1b[0m\r\n`);
      this.callbacks.onStatus(sessionId, 'error', err.message);
      this.sessions.delete(sessionId);
    });

    proc.on('close', (code) => {
      this.callbacks.onData(
        sessionId,
        `\r\n\x1b[33m[本地终端已退出，退出码: ${code ?? 0}]\x1b[0m\r\n`
      );
      this.callbacks.onStatus(sessionId, 'disconnected', `退出码 ${code ?? 0}`);
      this.sessions.delete(sessionId);
    });

    return { mode: 'pipe', label };
  }

  public write(sessionId: string, data: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    if (session.mode === 'pty' && session.pty) {
      session.pty.write(data);
      return;
    }

    if (session.mode === 'pipe' && session.proc && !session.proc.killed) {
      // Handle basic line editing in pipe fallback mode
      for (let i = 0; i < data.length; i++) {
        const ch = data[i];
        if (ch === '\r' || ch === '\n') {
          this.callbacks.onData(sessionId, '\r\n');
          session.proc.stdin.write(`${session.lineBuffer}\n`);
          session.lineBuffer = '';
        } else if (ch === '\x7f' || ch === '\b') {
          if (session.lineBuffer.length > 0) {
            session.lineBuffer = session.lineBuffer.slice(0, -1);
            this.callbacks.onData(sessionId, '\b \b');
          }
        } else if (ch === '\x03') {
          session.lineBuffer = '';
          this.callbacks.onData(sessionId, '^C\r\n');
        } else if (ch >= ' ' || ch === '\t') {
          session.lineBuffer += ch;
          this.callbacks.onData(sessionId, ch);
        }
      }
    }
  }

  public resize(sessionId: string, cols: number, rows: number): void {
    const session = this.sessions.get(sessionId);
    if (session?.mode === 'pty' && session.pty && cols > 0 && rows > 0) {
      try {
        session.pty.resize(cols, rows);
      } catch {
        // ignore
      }
    }
  }

  public kill(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    try {
      if (session.mode === 'pty') {
        session.pty?.kill();
      } else {
        session.proc?.kill();
      }
    } catch {
      // ignore
    }
    this.sessions.delete(sessionId);
  }

  public killAll(): void {
    for (const id of Array.from(this.sessions.keys())) {
      this.kill(id);
    }
  }
}
