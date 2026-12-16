import path from 'path';
import { SFTPWrapper, FileEntryWithStats } from 'ssh2';
import { SshManager } from './sshManager';
import { SftpEntry } from '../types';

function formatPermissions(mode: number): string {
  const perms = [
    mode & 0o400 ? 'r' : '-',
    mode & 0o200 ? 'w' : '-',
    mode & 0o100 ? 'x' : '-',
    mode & 0o040 ? 'r' : '-',
    mode & 0o020 ? 'w' : '-',
    mode & 0o010 ? 'x' : '-',
    mode & 0o004 ? 'r' : '-',
    mode & 0o002 ? 'w' : '-',
    mode & 0o001 ? 'x' : '-',
  ];
  return perms.join('');
}

function joinPosix(base: string, name: string): string {
  if (base === '/') return `/${name}`;
  return `${base.replace(/\/+$/, '')}/${name}`;
}

export class SftpManager {
  private sftpCache = new Map<string, SFTPWrapper>();
  private pendingCache = new Map<string, Promise<SFTPWrapper>>();
  private sshManager: SshManager;

  constructor(sshManager: SshManager) {
    this.sshManager = sshManager;
    this.sshManager.onSessionClosed((sessionId) => {
      this.closeSession(sessionId);
    });
  }

  public closeSession(sessionId: string): void {
    const sftp = this.sftpCache.get(sessionId);
    if (sftp) {
      try {
        sftp.end();
      } catch {
        // ignore
      }
      this.sftpCache.delete(sessionId);
    }
    this.pendingCache.delete(sessionId);
  }

  private async getSftp(sessionId: string): Promise<SFTPWrapper> {
    const existing = this.sftpCache.get(sessionId);
    if (existing) return existing;

    const pending = this.pendingCache.get(sessionId);
    if (pending) return pending;

    const client = this.sshManager.getClient(sessionId);
    if (!client) {
      throw new Error('SSH 会话尚未连接，无法打开 SFTP');
    }

    const promise = new Promise<SFTPWrapper>((resolve, reject) => {
      client.sftp((err, sftp) => {
        this.pendingCache.delete(sessionId);
        if (err) {
          reject(err);
          return;
        }
        sftp.on('close', () => {
          this.sftpCache.delete(sessionId);
        });
        sftp.on('error', () => {
          this.sftpCache.delete(sessionId);
        });
        this.sftpCache.set(sessionId, sftp);
        resolve(sftp);
      });
    });

    this.pendingCache.set(sessionId, promise);
    return promise;
  }

  public async realpath(sessionId: string, targetPath = '.'): Promise<string> {
    const sftp = await this.getSftp(sessionId);
    return new Promise((resolve, reject) => {
      sftp.realpath(targetPath, (err, absPath) => {
        if (err) reject(err);
        else resolve(absPath);
      });
    });
  }

  public async list(sessionId: string, dirPath: string): Promise<{ path: string; entries: SftpEntry[] }> {
    const sftp = await this.getSftp(sessionId);
    let resolvedPath = dirPath;
    if (!resolvedPath || resolvedPath === '~' || resolvedPath === '.') {
      resolvedPath = await this.realpath(sessionId, '.');
    }

    const rawList: FileEntryWithStats[] = await new Promise((resolve, reject) => {
      sftp.readdir(resolvedPath, (err, list) => {
        if (err) reject(err);
        else resolve(list);
      });
    });

    const entries: SftpEntry[] = rawList.map((item) => {
      const mode = item.attrs.mode || 0;
      const isDirectory = (mode & 0o170000) === 0o040000 || item.longname.startsWith('d');
      const isSymlink = (mode & 0o170000) === 0o120000 || item.longname.startsWith('l');
      return {
        name: item.filename,
        path: joinPosix(resolvedPath, item.filename),
        isDirectory,
        isSymlink,
        size: item.attrs.size || 0,
        modifyTime: (item.attrs.mtime || 0) * 1000,
        permissions: formatPermissions(mode),
        mode: mode & 0o777,
        owner: item.attrs.uid || 0,
        group: item.attrs.gid || 0,
      };
    });

    entries.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });

    return { path: resolvedPath, entries };
  }

  public async upload(
    sessionId: string,
    localPath: string,
    remoteDirOrPath: string,
    onProgress?: (percent: number, transferred: number, total: number) => void
  ): Promise<string> {
    const sftp = await this.getSftp(sessionId);
    const fileName = path.basename(localPath);
    const remotePath = joinPosix(remoteDirOrPath, fileName);

    return new Promise((resolve, reject) => {
      sftp.fastPut(
        localPath,
        remotePath,
        {
          step: (totalTransferred, _chunk, total) => {
            if (onProgress && total > 0) {
              const percent = Math.min(100, Math.round((totalTransferred / total) * 100));
              onProgress(percent, totalTransferred, total);
            }
          },
        },
        (err) => {
          if (err) reject(err);
          else resolve(remotePath);
        }
      );
    });
  }

  public async download(
    sessionId: string,
    remotePath: string,
    localPath: string,
    onProgress?: (percent: number, transferred: number, total: number) => void
  ): Promise<void> {
    const sftp = await this.getSftp(sessionId);
    return new Promise((resolve, reject) => {
      sftp.fastGet(
        remotePath,
        localPath,
        {
          step: (totalTransferred, _chunk, total) => {
            if (onProgress && total > 0) {
              const percent = Math.min(100, Math.round((totalTransferred / total) * 100));
              onProgress(percent, totalTransferred, total);
            }
          },
        },
        (err) => {
          if (err) reject(err);
          else resolve();
        }
      );
    });
  }

  public async mkdir(sessionId: string, remotePath: string): Promise<void> {
    const sftp = await this.getSftp(sessionId);
    return new Promise((resolve, reject) => {
      sftp.mkdir(remotePath, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  public async createFile(sessionId: string, remotePath: string): Promise<void> {
    await this.writeTextFile(sessionId, remotePath, '');
  }

  public async rename(sessionId: string, oldPath: string, newPath: string): Promise<void> {
    const sftp = await this.getSftp(sessionId);
    return new Promise((resolve, reject) => {
      sftp.rename(oldPath, newPath, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  public async delete(sessionId: string, targetPath: string, isDirectory: boolean): Promise<void> {
    const sftp = await this.getSftp(sessionId);
    if (!isDirectory) {
      return new Promise((resolve, reject) => {
        sftp.unlink(targetPath, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });
    }

    const { entries } = await this.list(sessionId, targetPath);
    for (const child of entries) {
      await this.delete(sessionId, child.path, child.isDirectory && !child.isSymlink);
    }
    return new Promise((resolve, reject) => {
      sftp.rmdir(targetPath, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  public async readTextFile(sessionId: string, remotePath: string, maxBytes = 2 * 1024 * 1024): Promise<string> {
    const sftp = await this.getSftp(sessionId);
    const stats = await new Promise<{ size: number }>((resolve, reject) => {
      sftp.stat(remotePath, (err, st) => {
        if (err) reject(err);
        else resolve(st);
      });
    });

    if (stats.size > maxBytes) {
      throw new Error(`文件过大 (${(stats.size / 1024 / 1024).toFixed(2)} MB)，在线编辑仅支持 2MB 以内的文本文件`);
    }

    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      const stream = sftp.createReadStream(remotePath);
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('error', (err: Error) => reject(err));
      stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    });
  }

  public async readImageFile(
    sessionId: string,
    remotePath: string,
    maxBytes = 15 * 1024 * 1024
  ): Promise<{ dataUrl: string; mimeType: string; size: number }> {
    const sftp = await this.getSftp(sessionId);
    const stats = await new Promise<{ size: number }>((resolve, reject) => {
      sftp.stat(remotePath, (err, st) => {
        if (err) reject(err);
        else resolve(st);
      });
    });

    if (stats.size > maxBytes) {
      throw new Error(
        `图片过大 (${(stats.size / 1024 / 1024).toFixed(2)} MB)，在线预览仅支持 15MB 以内的图像`
      );
    }

    const ext = path.posix.extname(remotePath).toLowerCase();
    const mimeMap: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.svg': 'image/svg+xml',
      '.bmp': 'image/bmp',
      '.ico': 'image/x-icon',
      '.avif': 'image/avif',
    };
    const mimeType = mimeMap[ext] || 'application/octet-stream';

    const buffer = await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      const stream = sftp.createReadStream(remotePath);
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('error', (err: Error) => reject(err));
      stream.on('end', () => resolve(Buffer.concat(chunks)));
    });

    return {
      dataUrl: `data:${mimeType};base64,${buffer.toString('base64')}`,
      mimeType,
      size: buffer.length,
    };
  }

  public async writeTextFile(sessionId: string, remotePath: string, content: string): Promise<void> {
    const sftp = await this.getSftp(sessionId);
    return new Promise((resolve, reject) => {
      const stream = sftp.createWriteStream(remotePath, { encoding: 'utf8' });
      stream.on('error', (err: Error) => reject(err));
      stream.on('close', () => resolve());
      stream.end(content, 'utf8');
    });
  }
}
