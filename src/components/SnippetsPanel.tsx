import React, { useMemo, useState } from 'react';
import { CornerDownLeft, Edit3, Play, Plus, Search, Trash2, X } from 'lucide-react';
import { SnippetItem } from '../types';

interface SnippetsPanelProps {
  snippets: SnippetItem[];
  canSend: boolean;
  isBroadcast: boolean;
  onSendCommand: (command: string, autoEnter: boolean) => void;
  onSaveSnippet: (item: Omit<SnippetItem, 'id'> & { id?: string }) => Promise<void>;
  onDeleteSnippet: (id: string) => Promise<void>;
}

export const SnippetsPanel: React.FC<SnippetsPanelProps> = ({
  snippets,
  canSend,
  isBroadcast,
  onSendCommand,
  onSaveSnippet,
  onDeleteSnippet,
}) => {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('全部');
  const [editing, setEditing] = useState<Partial<SnippetItem> | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>(['全部']);
    for (const s of snippets) {
      set.add(s.category || '常用命令');
    }
    return Array.from(set);
  }, [snippets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return snippets.filter((s) => {
      if (selectedCategory !== '全部' && s.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.command.toLowerCase().includes(q) ||
        (s.description || '').toLowerCase().includes(q)
      );
    });
  }, [snippets, selectedCategory, query]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing?.name?.trim() || !editing?.command?.trim()) return;
    await onSaveSnippet({
      id: editing.id,
      name: editing.name.trim(),
      category: editing.category?.trim() || '常用命令',
      command: editing.command,
      autoEnter: editing.autoEnter ?? true,
      description: editing.description?.trim() || undefined,
    });
    setEditing(null);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', gap: 6 }}>
        <div className="search-box" style={{ flex: 1 }}>
          <Search size={13} />
          <input
            type="text"
            placeholder="搜索命令片段..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <button
          className="btn btn-primary btn-sm"
          title="新增快捷命令"
          onClick={() =>
            setEditing({
              name: '',
              category: selectedCategory === '全部' ? '常用命令' : selectedCategory,
              command: '',
              autoEnter: true,
              description: '',
            })
          }
        >
          <Plus size={14} />
        </button>
      </div>

      {/* Category pills */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {categories.map((cat) => (
          <button
            key={cat}
            className={`btn btn-sm ${selectedCategory === cat ? 'btn-primary' : 'btn-secondary'}`}
            style={{ padding: '2px 8px', fontSize: 11 }}
            onClick={() => setSelectedCategory(cat)}
          >
            {cat}
          </button>
        ))}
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
          广播模式已启用：点击发送将同步执行到当前所有分屏终端
        </div>
      )}

      {editing && (
        <form
          onSubmit={handleSave}
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--accent)',
            borderRadius: 8,
            padding: 10,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 600, fontSize: 12 }}>
              {editing.id ? '编辑命令片段' : '新增命令片段'}
            </span>
            <button type="button" className="icon-btn" style={{ width: 22, height: 22 }} onClick={() => setEditing(null)}>
              <X size={13} />
            </button>
          </div>
          <input
            className="form-input"
            placeholder="名称（如：重启 Docker 服务）"
            value={editing.name || ''}
            required
            onChange={(e) => setEditing({ ...editing, name: e.target.value })}
          />
          <input
            className="form-input"
            placeholder="分类（如：Docker / 系统监控）"
            value={editing.category || ''}
            onChange={(e) => setEditing({ ...editing, category: e.target.value })}
          />
          <textarea
            className="form-textarea"
            rows={3}
            style={{ fontFamily: 'Consolas, monospace', fontSize: 12 }}
            placeholder="输入命令内容..."
            value={editing.command || ''}
            required
            onChange={(e) => setEditing({ ...editing, command: e.target.value })}
          />
          <input
            className="form-input"
            placeholder="简介说明（可选）"
            value={editing.description || ''}
            onChange={(e) => setEditing({ ...editing, description: e.target.value })}
          />
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={editing.autoEnter ?? true}
              onChange={(e) => setEditing({ ...editing, autoEnter: e.target.checked })}
            />
            <span>点击执行时自动附加回车</span>
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(null)}>
              取消
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              保存
            </button>
          </div>
        </form>
      )}

      <div>
        {filtered.map((snip) => (
          <div key={snip.id} className="snippet-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 12.5 }}>{snip.name}</div>
                {snip.description && (
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{snip.description}</div>
                )}
              </div>
              <div style={{ display: 'flex', gap: 2, flexShrink: 0 }}>
                <button
                  className="icon-btn"
                  style={{ width: 22, height: 22 }}
                  title="编辑"
                  onClick={() => setEditing({ ...snip })}
                >
                  <Edit3 size={12} />
                </button>
                <button
                  className="icon-btn"
                  style={{ width: 22, height: 22, color: 'var(--red)' }}
                  title="删除"
                  onClick={() => void onDeleteSnippet(snip.id)}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>

            <div className="snippet-cmd">{snip.command}</div>

            <div style={{ display: 'flex', gap: 6 }}>
              <button
                className="btn btn-primary btn-sm"
                style={{ flex: 1, padding: '4px 8px', fontSize: 11.5 }}
                disabled={!canSend}
                onClick={() => onSendCommand(snip.command, snip.autoEnter)}
                title={snip.autoEnter ? '发送并立即回车执行' : '发送到终端'}
              >
                <Play size={11} /> {snip.autoEnter ? '执行' : '发送'}
              </button>
              <button
                className="btn btn-secondary btn-sm"
                style={{ padding: '4px 8px', fontSize: 11.5 }}
                disabled={!canSend}
                onClick={() => onSendCommand(snip.command, false)}
                title="仅填入终端命令行（不按回车）"
              >
                <CornerDownLeft size={11} /> 仅填入
              </button>
            </div>
          </div>
        ))}

        {filtered.length === 0 && (
          <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 20, fontSize: 12 }}>
            没有匹配的命令片段
          </div>
        )}
      </div>
    </div>
  );
};
