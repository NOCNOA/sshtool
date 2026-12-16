import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUp,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  File,
  FileCode2,
  FilePlus,
  Folder,
  FolderPlus,
  Home,
  Image as ImageIcon,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { SftpEntry, TerminalSession } from '../types';
import { FileEditorModal } from './FileEditorModal';
import { ImagePreviewModal } from './ImagePreviewModal';

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.ico', '.avif']);

function isImageFile(name: string): boolean {
  const dot = name.lastIndexOf('.');
  if (dot < 0) return false;
  return IMAGE_EXTS.has(name.slice(dot).toLowerCase());
}

interface SftpPanelProps {
  height: number;
  session: TerminalSession | null;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function formatDate(ts: number): string {
  if (!ts) return '-';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

function parentDir(p: string): string {
  if (!p || p === '/') return '/';
  const cleaned = p.replace(/\/+$/, '');
  const idx = cleaned.lastIndexOf('/');
  return idx <= 0 ? '/' : cleaned.slice(0, idx);
}

function joinRemote(base: string, name: string): string {
  return base === '/' ? `/${name}` : `${base.replace(/\/+$/, '')}/${name}`;
}

export const SftpPanel: React.FC<SftpPanelProps> = ({ height, session, onClose, onNotify }) => {
  const [pathBySession, setPathBySession] = useState<Record<string, string>>({});
  const [pathInput, setPathInput] = useState('~');
  const [entries, setEntries] = useState<SftpEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [filter, setFilter] = useState('');
  const [dragOver, setDragOver] = useState(false);

  const [progress, setProgress] = useState<{
    action: 'upload' | 'download';
    fileName: string;
    percent: number;
  } | null>(null);

  const [creatingMode, setCreatingMode] = useState<'folder' | 'file' | null>(null);
  const [newItemName, setNewItemName] = useState('');
  const [renamingEntry, setRenamingEntry] = useState<SftpEntry | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const [editorFile, setEditorFile] = useState<{ path: string; content: string } | null>(null);
  const [previewImageIndex, setPreviewImageIndex] = useState<number | null>(null);

  const isConnectedSsh = session?.kind === 'ssh' && session.status === 'connected';
  const sessionId = session?.id || '';
  const currentPath = (sessionId && pathBySession[sessionId]) || '~';

  const loadDir = useCallback(
    async (sid: string, targetPath: string) => {
      if (!sid) return;
      setLoading(true);
      setError(null);
      try {
        const res = await window.liteterm.sftp.list(sid, targetPath);
        setPathBySession((prev) => ({ ...prev, [sid]: res.path }));
        setPathInput(res.path);
        setEntries(res.entries);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (isConnectedSsh && sessionId) {
      void loadDir(sessionId, pathBySession[sessionId] || '~');
    } else {
      setEntries([]);
      setError(null);
    }
  }, [sessionId, isConnectedSsh]);

  useEffect(() => {
    return window.liteterm.sftp.onProgress((payload) => {
      if (payload.sessionId !== sessionId) return;
      setProgress({
        action: payload.action,
        fileName: payload.fileName,
        percent: payload.percent,
      });
      if (payload.percent >= 100) {
        setTimeout(() => setProgress(null), 900);
      }
    });
  }, [sessionId]);

  const visibleEntries = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return entries.filter((item) => {
      if (!showHidden && item.name.startsWith('.')) return false;
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [entries, showHidden, filter]);

  const visibleImages = useMemo(
    () => visibleEntries.filter((item) => !item.isDirectory && isImageFile(item.name)),
    [visibleEntries]
  );

  const handleOpenImagePreview = (entry: SftpEntry) => {
    const idx = visibleImages.findIndex((img) => img.path === entry.path);
    if (idx >= 0) {
      setPreviewImageIndex(idx);
    }
  };

  const handleUploadFiles = async (localPaths: string[]) => {
    if (!isConnectedSsh || !localPaths.length) return;
    try {
      for (const lp of localPaths) {
        await window.liteterm.sftp.upload(sessionId, lp, currentPath);
      }
      onNotify(`已上传 ${localPaths.length} 个文件`);
      await loadDir(sessionId, currentPath);
    } catch (err) {
      onNotify(`上传失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setProgress(null);
    }
  };

  const handlePickUpload = async () => {
    const files = await window.liteterm.dialog.selectUploadFiles();
    if (files.length > 0) {
      await handleUploadFiles(files);
    }
  };

  const handleDownload = async (entry: SftpEntry) => {
    if (!isConnectedSsh || entry.isDirectory) return;
    const savePath = await window.liteterm.dialog.selectDownloadPath(entry.name);
    if (!savePath) return;
    try {
      await window.liteterm.sftp.download(sessionId, entry.path, savePath);
      onNotify(`下载完成: ${entry.name}`);
    } catch (err) {
      onNotify(`下载失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setProgress(null);
    }
  };

  const handleOpenEditor = async (entry: SftpEntry) => {
    if (!isConnectedSsh || entry.isDirectory) return;
    try {
      const content = await window.liteterm.sftp.readText(sessionId, entry.path);
      setEditorFile({ path: entry.path, content });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCreateItem = async () => {
    const name = newItemName.trim();
    if (!name || !creatingMode || !isConnectedSsh) {
      setCreatingMode(null);
      return;
    }
    const target = joinRemote(currentPath, name);
    try {
      if (creatingMode === 'folder') {
        await window.liteterm.sftp.mkdir(sessionId, target);
      } else {
        await window.liteterm.sftp.createFile(sessionId, target);
      }
      setCreatingMode(null);
      setNewItemName('');
      await loadDir(sessionId, currentPath);
    } catch (err) {
      onNotify(`创建失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleRenameSubmit = async () => {
    if (!renamingEntry || !renameValue.trim() || !isConnectedSsh) {
      setRenamingEntry(null);
      return;
    }
    const newPath = joinRemote(parentDir(renamingEntry.path), renameValue.trim());
    try {
      await window.liteterm.sftp.rename(sessionId, renamingEntry.path, newPath);
      setRenamingEntry(null);
      await loadDir(sessionId, currentPath);
    } catch (err) {
      onNotify(`重命名失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleDelete = async (entry: SftpEntry) => {
    if (!isConnectedSsh) return;
    const confirmed = window.confirm(
      `确定删除远程${entry.isDirectory ? '目录（含子文件）' : '文件'} "${entry.name}" 吗？此操作不可撤销。`
    );
    if (!confirmed) return;
    try {
      await window.liteterm.sftp.delete(sessionId, entry.path, entry.isDirectory);
      onNotify(`已删除 ${entry.name}`);
      await loadDir(sessionId, currentPath);
    } catch (err) {
      onNotify(`删除失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (!isConnectedSsh) return;
    const dropped = Array.from(e.dataTransfer.files)
      .map((f) => window.liteterm.fs.getPathForFile(f))
      .filter(Boolean);
    if (dropped.length > 0) {
      await handleUploadFiles(dropped);
    }
  };

  return (
    <div
      className={`sftp-drawer ${dragOver ? 'drag-over' : ''}`}
      style={{ height }}
      onDragOver={(e) => {
        if (isConnectedSsh) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => void handleDrop(e)}
    >
      <div className="sftp-toolbar">
        <span style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-primary)', marginRight: 4 }}>
          SFTP
        </span>
        <button
          className="icon-btn"
          title="上一级目录"
          disabled={!isConnectedSsh}
          onClick={() => void loadDir(sessionId, parentDir(currentPath))}
        >
          <ArrowUp size={14} />
        </button>
        <button
          className="icon-btn"
          title="主目录 (~)"
          disabled={!isConnectedSsh}
          onClick={() => void loadDir(sessionId, '~')}
        >
          <Home size={14} />
        </button>
        <input
          className="sftp-path-input"
          value={pathInput}
          disabled={!isConnectedSsh}
          onChange={(e) => setPathInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && isConnectedSsh) {
              void loadDir(sessionId, pathInput.trim() || '~');
            }
          }}
        />
        <input
          className="sftp-path-input"
          style={{ flex: '0 0 140px' }}
          placeholder="过滤当前目录..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <button
          className="icon-btn"
          title="刷新目录"
          disabled={!isConnectedSsh}
          onClick={() => void loadDir(sessionId, currentPath)}
        >
          <RefreshCw size={14} />
        </button>
        <button
          className="icon-btn"
          title={showHidden ? '隐藏点文件' : '显示隐藏文件'}
          onClick={() => setShowHidden((v) => !v)}
        >
          {showHidden ? <Eye size={14} /> : <EyeOff size={14} />}
        </button>
        <button
          className="btn btn-secondary btn-sm"
          disabled={!isConnectedSsh}
          onClick={() => {
            setCreatingMode('folder');
            setNewItemName('');
          }}
          title="新建远程目录"
        >
          <FolderPlus size={13} /> 新建目录
        </button>
        <button
          className="btn btn-secondary btn-sm"
          disabled={!isConnectedSsh}
          onClick={() => {
            setCreatingMode('file');
            setNewItemName('');
          }}
          title="新建空白文件"
        >
          <FilePlus size={13} /> 新建文件
        </button>
        <button
          className="btn btn-primary btn-sm"
          disabled={!isConnectedSsh}
          onClick={() => void handlePickUpload()}
          title="选择文件上传（也支持直接拖拽文件到此区域）"
        >
          <Upload size={13} /> 上传
        </button>
        <button className="icon-btn" title="关闭 SFTP 面板" onClick={onClose}>
          <X size={15} />
        </button>
      </div>

      {creatingMode && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '6px 12px',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-surface)',
          }}
        >
          <span style={{ fontSize: 12 }}>
            {creatingMode === 'folder' ? '新建文件夹名称：' : '新建文件名称：'}
          </span>
          <input
            className="form-input"
            style={{ width: 240, padding: '4px 8px' }}
            autoFocus
            value={newItemName}
            onChange={(e) => setNewItemName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleCreateItem();
              if (e.key === 'Escape') setCreatingMode(null);
            }}
          />
          <button className="btn btn-primary btn-sm" onClick={() => void handleCreateItem()}>
            创建
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => setCreatingMode(null)}>
            取消
          </button>
        </div>
      )}

      {!isConnectedSsh ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--text-muted)',
            fontSize: 12.5,
          }}
        >
          {session?.kind === 'local'
            ? '当前焦点为本地终端，切换到已连接的 SSH 会话即可浏览远程 SFTP 文件'
            : '请先连接一台 SSH 主机以使用 SFTP 文件管理'}
        </div>
      ) : error ? (
        <div style={{ padding: 16, color: 'var(--red)', fontSize: 12.5 }}>
          加载目录失败：{error}
        </div>
      ) : (
        <div className="sftp-table-wrap">
          <table className="sftp-table">
            <thead>
              <tr>
                <th style={{ width: '44%' }}>名称</th>
                <th style={{ width: '12%' }}>大小</th>
                <th style={{ width: '13%' }}>权限</th>
                <th style={{ width: '17%' }}>修改时间</th>
                <th style={{ width: '14%' }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {loading && entries.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>
                    正在加载远程目录...
                  </td>
                </tr>
              ) : visibleEntries.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>
                    当前目录为空（可将本地文件直接拖拽到此处上传）
                  </td>
                </tr>
              ) : (
                visibleEntries.map((entry) => (
                  <tr key={entry.path}>
                    <td>
                      {renamingEntry?.path === entry.path ? (
                        <div style={{ display: 'flex', gap: 4 }}>
                          <input
                            className="form-input"
                            style={{ padding: '2px 6px', fontSize: 12 }}
                            value={renameValue}
                            autoFocus
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleRenameSubmit();
                              if (e.key === 'Escape') setRenamingEntry(null);
                            }}
                          />
                          <button className="btn btn-primary btn-sm" onClick={() => void handleRenameSubmit()}>
                            确定
                          </button>
                        </div>
                      ) : (
                        <div
                          className="sftp-name-cell"
                          onDoubleClick={() => {
                            if (entry.isDirectory) {
                              void loadDir(sessionId, entry.path);
                            } else if (isImageFile(entry.name)) {
                              handleOpenImagePreview(entry);
                            } else {
                              void handleOpenEditor(entry);
                            }
                          }}
                        >
                          {entry.isDirectory ? (
                            <Folder size={14} color="#f59e0b" />
                          ) : isImageFile(entry.name) ? (
                            <ImageIcon size={14} color="var(--accent)" />
                          ) : (
                            <File size={14} color="var(--text-secondary)" />
                          )}
                          <span>{entry.name}</span>
                        </div>
                      )}
                    </td>
                    <td style={{ color: 'var(--text-secondary)' }}>
                      {entry.isDirectory ? '-' : formatSize(entry.size)}
                    </td>
                    <td style={{ fontFamily: 'Consolas, monospace', color: 'var(--text-muted)' }}>
                      {entry.permissions}
                    </td>
                    <td style={{ color: 'var(--text-muted)' }}>{formatDate(entry.modifyTime)}</td>
                    <td>
                      <div className="sftp-row-actions">
                        {!entry.isDirectory && (
                          <>
                            {isImageFile(entry.name) ? (
                              <button
                                className="icon-btn"
                                style={{ width: 24, height: 24, color: 'var(--accent)' }}
                                title="预览图片"
                                onClick={() => handleOpenImagePreview(entry)}
                              >
                                <ImageIcon size={13} />
                              </button>
                            ) : (
                              <button
                                className="icon-btn"
                                style={{ width: 24, height: 24 }}
                                title="在线编辑"
                                onClick={() => void handleOpenEditor(entry)}
                              >
                                <FileCode2 size={13} />
                              </button>
                            )}
                            <button
                              className="icon-btn"
                              style={{ width: 24, height: 24 }}
                              title="下载到本地"
                              onClick={() => void handleDownload(entry)}
                            >
                              <Download size={13} />
                            </button>
                          </>
                        )}
                        <button
                          className="icon-btn"
                          style={{ width: 24, height: 24 }}
                          title="重命名"
                          onClick={() => {
                            setRenamingEntry(entry);
                            setRenameValue(entry.name);
                          }}
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          className="icon-btn"
                          style={{ width: 24, height: 24 }}
                          title="复制完整路径"
                          onClick={() => {
                            void navigator.clipboard.writeText(entry.path);
                            onNotify(`已复制路径: ${entry.path}`);
                          }}
                        >
                          <Copy size={13} />
                        </button>
                        <button
                          className="icon-btn"
                          style={{ width: 24, height: 24, color: 'var(--red)' }}
                          title="删除"
                          onClick={() => void handleDelete(entry)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {progress && (
        <div className="sftp-progress-bar">
          <span>
            {progress.action === 'upload' ? '正在上传' : '正在下载'}：{progress.fileName} (
            {progress.percent}%)
          </span>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${progress.percent}%` }} />
          </div>
        </div>
      )}

      {editorFile && (
        <FileEditorModal
          remotePath={editorFile.path}
          initialContent={editorFile.content}
          onSave={async (newContent) => {
            await window.liteterm.sftp.writeText(sessionId, editorFile.path, newContent);
            onNotify(`已保存 ${editorFile.path}`);
            await loadDir(sessionId, currentPath);
          }}
          onClose={() => setEditorFile(null)}
        />
      )}

      {previewImageIndex !== null && visibleImages.length > 0 && (
        <ImagePreviewModal
          sessionId={sessionId}
          images={visibleImages}
          initialIndex={Math.min(previewImageIndex, visibleImages.length - 1)}
          onDownload={(entry) => void handleDownload(entry)}
          onClose={() => setPreviewImageIndex(null)}
        />
      )}
    </div>
  );
};
