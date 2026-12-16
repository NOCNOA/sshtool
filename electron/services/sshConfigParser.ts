import fs from 'fs';
import os from 'os';
import path from 'path';
import { AuthType } from '../types';

export interface ParsedSshConfigHost {
  alias: string;
  host: string;
  port: number;
  username: string;
  authType: AuthType;
  privateKeyPath?: string;
  notes?: string;
}

function expandHome(p: string): string {
  const cleaned = p.replace(/^["']|["']$/g, '').trim();
  if (cleaned === '~') return os.homedir();
  if (cleaned.startsWith('~/') || cleaned.startsWith('~\\')) {
    return path.join(os.homedir(), cleaned.slice(2));
  }
  return cleaned;
}

function readConfigLines(filePath: string, visited = new Set<string>()): string[] {
  const abs = path.resolve(expandHome(filePath));
  if (visited.has(abs) || !fs.existsSync(abs)) return [];
  visited.add(abs);

  const dir = path.dirname(abs);
  const raw = fs.readFileSync(abs, 'utf-8');
  const out: string[] = [];

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const incMatch = trimmed.match(/^Include\s+(.+)$/i);
    if (incMatch) {
      const patterns = incMatch[1].trim().split(/\s+/);
      for (const pat of patterns) {
        const expanded = expandHome(pat);
        const resolvedBase = path.isAbsolute(expanded) ? expanded : path.join(dir, expanded);
        if (resolvedBase.includes('*')) {
          const parent = path.dirname(resolvedBase);
          const globName = path.basename(resolvedBase);
          if (fs.existsSync(parent)) {
            const regex = new RegExp(
              '^' + globName.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'
            );
            for (const f of fs.readdirSync(parent)) {
              if (regex.test(f)) {
                const candidate = path.join(parent, f);
                if (fs.statSync(candidate).isFile()) {
                  out.push(...readConfigLines(candidate, visited));
                }
              }
            }
          }
        } else if (fs.existsSync(resolvedBase) && fs.statSync(resolvedBase).isFile()) {
          out.push(...readConfigLines(resolvedBase, visited));
        }
      }
      continue;
    }

    out.push(trimmed);
  }

  return out;
}

export function getDefaultSshConfigPath(): string {
  return path.join(os.homedir(), '.ssh', 'config');
}

export function parseSshConfigFile(filePath?: string): {
  filePath: string;
  exists: boolean;
  hosts: ParsedSshConfigHost[];
} {
  const target = filePath ? expandHome(filePath) : getDefaultSshConfigPath();
  if (!fs.existsSync(target)) {
    return { filePath: target, exists: false, hosts: [] };
  }

  const lines = readConfigLines(target);

  interface Block {
    patterns: string[];
    hostName?: string;
    port?: number;
    user?: string;
    identityFile?: string;
    proxyJump?: string;
  }

  const blocks: Block[] = [];
  let current: Block | null = null;

  for (const line of lines) {
    // Strip inline comments outside quotes (simple heuristic)
    const noComment = line.replace(/\s+#.*$/, '').trim();
    if (!noComment) continue;

    const m = noComment.match(/^(\S+)[\s=]+(.+)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = m[2].trim().replace(/^["']|["']$/g, '');

    if (key === 'host') {
      current = { patterns: val.split(/\s+/).filter(Boolean) };
      blocks.push(current);
      continue;
    }

    if (key === 'match') {
      current = null;
      continue;
    }

    if (!current) continue;

    if (key === 'hostname' && !current.hostName) {
      current.hostName = val;
    } else if (key === 'port' && !current.port) {
      const p = parseInt(val, 10);
      if (p > 0 && p <= 65535) current.port = p;
    } else if (key === 'user' && !current.user) {
      current.user = val;
    } else if (key === 'identityfile' && !current.identityFile) {
      current.identityFile = expandHome(val);
    } else if (key === 'proxyjump' && !current.proxyJump) {
      current.proxyJump = val;
    }
  }

  // Extract global wildcard defaults (Host *)
  const globalDefaults: Partial<Block> = {};
  for (const b of blocks) {
    if (b.patterns.includes('*')) {
      if (!globalDefaults.port && b.port) globalDefaults.port = b.port;
      if (!globalDefaults.user && b.user) globalDefaults.user = b.user;
      if (!globalDefaults.identityFile && b.identityFile) {
        globalDefaults.identityFile = b.identityFile;
      }
    }
  }

  const seen = new Set<string>();
  const results: ParsedSshConfigHost[] = [];

  for (const b of blocks) {
    for (const alias of b.patterns) {
      if (!alias || alias.includes('*') || alias.includes('?') || alias.startsWith('!')) {
        continue;
      }
      if (seen.has(alias)) continue;
      seen.add(alias);

      const host = b.hostName || alias;
      const port = b.port || globalDefaults.port || 22;
      const username = b.user || globalDefaults.user || 'root';
      const identityFile = b.identityFile || globalDefaults.identityFile;
      const authType: AuthType = identityFile ? 'privateKey' : 'password';
      const notes = b.proxyJump ? `ProxyJump: ${b.proxyJump}` : undefined;

      results.push({
        alias,
        host,
        port,
        username,
        authType,
        privateKeyPath: identityFile,
        notes,
      });
    }
  }

  return { filePath: target, exists: true, hosts: results };
}
