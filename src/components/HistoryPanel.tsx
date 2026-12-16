import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  Copy,
  CornerDownLeft,
  Play,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { CommandHistoryItem, SnippetItem, TerminalSession } from '../types';
import { getSessionHostKey } from './NotesPanel';

interface HistoryPanelProps {
  session: TerminalSession | null;
  localHistory: CommandHistoryItem[];
  snippets: SnippetItem[];
  canSend: boolean;
  isBroadcast: boolean;
  onSendCommand: (command: string, autoEnter: boolean) => void;
  onSaveSnippet: (item: Omit<SnippetItem, 'id'> & { id?: string }) => Promise<void>;
  onClearLocalHistory: (hostKey: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

interface UnifiedHistoryRow {
  key: string;
  command: string;
  source: 'remote' | 'local';
  timestamp?: number;
}

export const HistoryPanel: React.FC<HistoryPanelProps> = ({
  session,
  localHistory,
  snippets,
  canSend,
  isBroadcast,
  onSendCommand,
  onSaveSnippet,
  onClearLocalHistory,
  onNotify,
}) => {
  const hostKey = getSessionHostKey(session);
  const isConnectedSsh = session?.kind === 'ssh' && session.status === 'connected';
  const sessionId = session?.id || '';

  const [remoteCommands, setRemoteCommands] = useState<string[]>([]);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [remoteError, setRemoteError] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<'all' | 'remote' | 'local'>('all');
  const [query, setQuery] = useState('');

  // Inline "Add to Snippets" dialog state
  const [addingSnippet, setAddingSnippet] = useState<{
    name: string;
    category: string;
    command: string;
    autoEnter: boolean;
  } | null>(null);

  const loadRemoteHistory = useCallback(async () => {
    if (!isConnectedSsh || !sessionId) {
      setRemoteCommands([]);
      setRemoteError(null);
      return;
    }
    setLoadingRemote(true);
    setRemoteError(null);
    try {
      const list = await window.liteterm.ssh.fetchRemoteHistory(sessionId);
      setRemoteCommands(list);
    } catch (err) {
      setRemoteError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingRemote(false);
    }
  }, [isConnectedSsh, sessionId]);

  useEffect(() => {
    void loadRemoteHistory();
  }, [loadRemoteHistory]);

  const savedSnippetCommands = useMemo(
    () => new Set(snippets.map((s) => s.command.trim())),
    [snippets]
  );

  const hostLocalHistory = useMemo(
    () => localHistory.filter((item) => item.hostKey === hostKey),
    [localHistory, hostKey]
  );

  const mergedRows = useMemo(() => {
    const rows: UnifiedHistoryRow[] = [];
    const seen = new Set<string>();

    if (sourceFilter === 'all' || sourceFilter === 'local') {
      for (const item of hostLocalHistory) {
        if (seen.has(item.command)) continue;
        seen.add(item.command);
        rows.push({
          key: `local-${item.id}`,
          command: item.command,
          source: 'local',
          timestamp: item.timestamp,
        });
      }
    }

    if (sourceFilter === 'all' || sourceFilter === 'remote') {
      remoteCommands.forEach((cmd, idx) => {
        if (seen.has(cmd)) return;
        seen.add(cmd);
        rows.push({
          key: `remote-${idx}-${cmd.slice(0, 24)}`,
          command: cmd,
          source: 'remote',
        });
      });
    }

    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => r.command.toLowerCase().includes(q));
  }, [hostLocalHistory, remoteCommands, sourceFilter, query]);

  const handleOpenAddSnippet = (cmd: string) => {
    const suggestedName =
      cmd.length > 26 ? `${cmd.slice(0, 26).trim()}...` : cmd;
    setAddingSnippet({
      name: suggestedName,
      category: '常用命令',
      command: cmd,
      autoEnter: true,
    });
  };

  const handleConfirmAddSnippet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addingSnippet?.name.trim() || !addingSnippet.command.trim()) return;
    await onSaveSnippet({
      name: addingSnippet.name.trim(),
      category: addingSnippet.category.trim() || '常用命令',
      command: addingSnippet.command.trim(),
      autoEnter: addingSnippet.autoEnter,
    });
    setAddingSnippet(null);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Search + Refresh + Clear */}
      <div style={{ display: 'flex', gap: 6 }}>
        <div className="search-box" style={{ flex: 1 }}>
          <Search size={13} />
          <input
            type="text"
            placeholder="搜索历史命令..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {isConnectedSsh && (
          <button
            className="btn btn-secondary btn-sm"
            title="刷新服务器 Shell 历史 (.bash_history / .zsh_history)"
            disabled={loadingRemote}
            onClick={() => void loadRemoteHistory()}
          >
            <RefreshCw size={13} />
          </button>
        )}
        {hostLocalHistory.length > 0 && (
          <button
            className="btn btn-secondary btn-sm"
            title="清空当前主机的本机命令记录"
            onClick={() => {
              if (window.confirm('确定清空当前主机的本机命令历史记录吗？（不会删除服务器上的 .bash_history）')) {
                void onClearLocalHistory(hostKey);
              }
            }}
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>

      {/* Source filter tabs */}
      <div style={{ display: 'flex', gap: 4 }}>
        <button
          className={`btn btn-sm ${sourceFilter === 'all' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ flex: 1, padding: '3px 6px', fontSize: 11 }}
          onClick={() => setSourceFilter('all')}
        >
          全部 ({mergedRows.length})
        </button>
        <button
          className={`btn btn-sm ${sourceFilter === 'remote' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ flex: 1, padding: '3px 6px', fontSize: 11 }}
          onClick={() => setSourceFilter('remote')}
        >
          远程 ({remoteCommands.length})
        </button>
        <button
          className={`btn btn-sm ${sourceFilter === 'local' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ flex: 1, padding: '3px 6px', fontSize: 11 }}
          onClick={() => setSourceFilter('local')}
        >
          本机记录 ({hostLocalHistory.length})
        </button>
      </div>

      {isBroadcast && (
        <div
          style={{
            fontSize: 11,
            color: 'var(--orange)',
            background: 'rgba(249,115,22,0.12)',
            padding: '5px 8px',
            borderRadius: 6,
          }}
        >
          广播模式已开启：执行历史命令将同步发送到所有分屏窗格
        </div>
      )}

      {/* Inline Add-to-Snippet Form */}
      {addingSnippet && (
        <form
          onSubmit={handleConfirmAddSnippet}
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--accent)',
            borderRadius: 8,
            padding: 10,
            display: 'flex',
            flexDirection: 'column',
            gap: 7,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 600, fontSize: 12, color: 'var(--accent)' }}>
              加入快捷指令
            </span>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 20, height: 20 }}
              onClick={() => setAddingSnippet(null)}
            >
              <X size={13} />
            </button>
          </div>
          <input
            className="form-input"
            placeholder="指令名称"
            value={addingSnippet.name}
            required
            autoFocus
            onChange={(e) => setAddingSnippet({ ...addingSnippet, name: e.target.value })}
          />
          <input
            className="form-input"
            placeholder="分类（如：常用命令 / Docker）"
            value={addingSnippet.category}
            onChange={(e) => setAddingSnippet({ ...addingSnippet, category: e.target.value })}
          />
          <textarea
            className="form-textarea"
            rows={2}
            style={{ fontFamily: 'Consolas, monospace', fontSize: 11.5 }}
            value={addingSnippet.command}
            required
            onChange={(e) => setAddingSnippet({ ...addingSnippet, command: e.target.value })}
          />
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={addingSnippet.autoEnter}
              onChange={(e) => setAddingSnippet({ ...addingSnippet, autoEnter: e.target.checked })}
            />
            <span>点击执行时自动附加回车</span>
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setAddingSnippet(null)}
            >
              取消
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              保存为快捷指令
            </button>
          </div>
        </form>
      )}

      {remoteError && (
        <div style={{ fontSize: 11.5, color: 'var(--yellow)', padding: '4px 6px' }}>
          远程历史读取提示：{remoteError}
        </div>
      )}

      {loadingRemote && mergedRows.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)', fontSize: 12 }}>
          正在读取远程 Shell 历史记录...
        </div>
      ) : mergedRows.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)', fontSize: 12 }}>
          {session
            ? '暂无历史命令，在终端中执行命令后将自动记录，或点击刷新读取远程历史'
            : '请先连接主机或打开本地终端以查看历史命令'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {mergedRows.map((row) => {
            const alreadySaved = savedSnippetCommands.has(row.command.trim());
            return (
              <div key={row.key} className="snippet-card" style={{ marginBottom: 0, padding: '7px 9px' }}>
                <div
                  className="snippet-cmd"
                  style={{ margin: '0 0 6px', fontSize: 11.5, color: 'var(--text-primary)' }}
                >
                  {row.command}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                  <span className="theme-mode-pill" style={{ marginLeft: 0 }}>
                    {row.source === 'remote' ? '远程' : '本机'}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                    <button
                      className="btn btn-primary btn-sm"
                      style={{ padding: '2px 7px', fontSize: 11 }}
                      disabled={!canSend}
                      title="立即执行该命令"
                      onClick={() => onSendCommand(row.command, true)}
                    >
                      <Play size={10} /> 执行
                    </button>
                    <button
                      className="btn btn-secondary btn-sm"
                      style={{ padding: '2px 7px', fontSize: 11 }}
                      disabled={!canSend}
                      title="填入终端命令行（不按回车）"
                      onClick={() => onSendCommand(row.command, false)}
                    >
                      <CornerDownLeft size={10} /> 填入
                    </button>
                    <button
                      className="icon-btn"
                      style={{
                        width: 24,
                        height: 24,
                        color: alreadySaved ? 'var(--green)' : 'var(--accent)',
                      }}
                      title={alreadySaved ? '已在快捷指令中（点击可另存为新指令）' : '加入快捷指令'}
                      onClick={() => handleOpenAddSnippet(row.command)}
                    >
                      {alreadySaved ? <BookmarkCheck size={13} /> : <BookmarkPlus size={13} />}
                    </button>
                    <button
                      className="icon-btn"
                      style={{ width: 24, height: 24 }}
                      title="复制命令"
                      onClick={() => {
                        void navigator.clipboard.writeText(row.command);
                        onNotify('已复制命令');
                      }}
                    >
                      <Copy size={12} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
