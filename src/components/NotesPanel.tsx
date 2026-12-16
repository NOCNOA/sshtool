import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  FileText,
  Pin,
  Plus,
  Search,
  Send,
  Server,
  Trash2,
} from 'lucide-react';
import { HostNote, HostPublic, TerminalSession } from '../types';

interface NotesPanelProps {
  session: TerminalSession | null;
  hosts: HostPublic[];
  notes: HostNote[];
  canSendToTerminal: boolean;
  onSaveNote: (
    note: Omit<HostNote, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<HostNote>;
  onDeleteNote: (id: string) => Promise<void>;
  onSendToTerminal: (text: string) => void;
  onNotify: (msg: string) => void;
}

export function getSessionHostKey(session: TerminalSession | null): string {
  if (!session) return 'global';
  if (session.kind === 'local') return 'local';
  if (session.hostId) return session.hostId;
  return `quick:${session.subtitle}`;
}

function formatShortTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const NotesPanel: React.FC<NotesPanelProps> = ({
  session,
  hosts,
  notes,
  canSendToTerminal,
  onSaveNote,
  onDeleteNote,
  onSendToTerminal,
  onNotify,
}) => {
  const activeHostKey = getSessionHostKey(session);
  const [selectedHostKey, setSelectedHostKey] = useState<string>(activeHostKey);
  const [followActive, setFollowActive] = useState(true);
  const [query, setQuery] = useState('');

  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');

  const saveTimerRef = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Automatically follow active SSH host when switching tabs/panes
  useEffect(() => {
    if (followActive) {
      setSelectedHostKey(activeHostKey);
    }
  }, [activeHostKey, followActive]);

  const hostOptions = useMemo(() => {
    const opts: Array<{ key: string; label: string }> = [];
    if (session && session.kind === 'ssh' && !session.hostId) {
      opts.push({ key: `quick:${session.subtitle}`, label: `当前临时主机 (${session.title})` });
    }
    for (const h of hosts) {
      opts.push({ key: h.id, label: `${h.name} (${h.host})` });
    }
    opts.push({ key: 'local', label: '本地终端笔记' });
    opts.push({ key: 'global', label: '通用全局笔记' });
    return opts;
  }, [hosts, session]);

  const hostNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes
      .filter((n) => n.hostKey === selectedHostKey)
      .filter(
        (n) =>
          !q ||
          n.title.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q)
      );
  }, [notes, selectedHostKey, query]);

  const activeNote = useMemo(
    () => hostNotes.find((n) => n.id === activeNoteId) || hostNotes[0] || null,
    [hostNotes, activeNoteId]
  );

  // Sync draft editor when selected note changes
  useEffect(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (activeNote) {
      setActiveNoteId(activeNote.id);
      setDraftTitle(activeNote.title);
      setDraftContent(activeNote.content);
      setSaveState('saved');
    } else {
      setActiveNoteId(null);
      setDraftTitle('');
      setDraftContent('');
      setSaveState('saved');
    }
  }, [activeNote?.id, selectedHostKey]);

  const scheduleAutoSave = (note: HostNote, nextTitle: string, nextContent: string) => {
    setSaveState('saving');
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      void onSaveNote({
        id: note.id,
        hostKey: note.hostKey,
        title: nextTitle || '未命名笔记',
        content: nextContent,
        pinned: note.pinned,
      }).then(() => setSaveState('saved'));
    }, 350);
  };

  const handleCreateNote = async () => {
    const created = await onSaveNote({
      hostKey: selectedHostKey,
      title: `运维笔记 ${hostNotes.length + 1}`,
      content: '',
      pinned: false,
    });
    setActiveNoteId(created.id);
    setDraftTitle(created.title);
    setDraftContent('');
    setTimeout(() => textareaRef.current?.focus(), 40);
  };

  const handleTogglePin = async (note: HostNote) => {
    await onSaveNote({
      id: note.id,
      hostKey: note.hostKey,
      title: note.title,
      content: note.content,
      pinned: !note.pinned,
    });
  };

  const handleDelete = async (note: HostNote) => {
    if (!window.confirm(`确定删除笔记 "${note.title}" 吗？`)) return;
    await onDeleteNote(note.id);
    if (activeNoteId === note.id) {
      setActiveNoteId(null);
    }
  };

  const handleSendSelectedToTerminal = () => {
    if (!canSendToTerminal) return;
    const el = textareaRef.current;
    let text = '';
    if (el && el.selectionStart !== el.selectionEnd) {
      text = draftContent.slice(el.selectionStart, el.selectionEnd);
    } else {
      text = draftContent;
    }
    const trimmed = text.trim();
    if (!trimmed) return;
    onSendToTerminal(trimmed);
    onNotify('已将选中文本填入终端');
  };

  const currentHostLabel =
    hostOptions.find((o) => o.key === selectedHostKey)?.label || selectedHostKey;

  return (
    <div className="notes-panel">
      {/* Host Scope Bar */}
      <div className="notes-host-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
          <Server size={13} color="var(--accent)" />
          <span style={{ fontSize: 11.5, color: 'var(--text-secondary)', fontWeight: 600 }}>
            当前绑定主机
          </span>
          <label
            style={{
              marginLeft: 'auto',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 11,
              color: 'var(--text-muted)',
              cursor: 'pointer',
            }}
            title="切换标签页时自动切换到对应主机的笔记"
          >
            <input
              type="checkbox"
              checked={followActive}
              onChange={(e) => {
                setFollowActive(e.target.checked);
                if (e.target.checked) setSelectedHostKey(activeHostKey);
              }}
            />
            跟随会话
          </label>
        </div>

        <select
          className="form-select"
          style={{ padding: '5px 8px', fontSize: 12 }}
          value={selectedHostKey}
          onChange={(e) => {
            setFollowActive(false);
            setSelectedHostKey(e.target.value);
          }}
        >
          {hostOptions.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      {/* Search & New Note */}
      <div style={{ display: 'flex', gap: 6 }}>
        <div className="search-box" style={{ flex: 1 }}>
          <Search size={13} />
          <input
            type="text"
            placeholder="搜索该主机笔记..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <button className="btn btn-primary btn-sm" title="为当前主机新建笔记" onClick={() => void handleCreateNote()}>
          <Plus size={14} /> 新建
        </button>
      </div>

      {/* Note List for This Host */}
      {hostNotes.length === 0 ? (
        <div className="notes-empty">
          <FileText size={26} color="var(--text-muted)" />
          <div style={{ fontWeight: 500, color: 'var(--text-secondary)' }}>
            「{currentHostLabel}」暂无笔记
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', textAlign: 'center' }}>
            不同 SSH 主机的笔记相互隔离保存，适合记录该服务器的部署路径、账号说明与排障记录
          </div>
          <button className="btn btn-primary btn-sm" onClick={() => void handleCreateNote()}>
            <Plus size={13} /> 写第一条笔记
          </button>
        </div>
      ) : (
        <>
          <div className="notes-list">
            {hostNotes.map((note) => (
              <div
                key={note.id}
                className={`note-list-item ${activeNote?.id === note.id ? 'active' : ''}`}
                onClick={() => setActiveNoteId(note.id)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                  {note.pinned && <Pin size={11} color="var(--accent)" />}
                  <span className="note-item-title">{note.title}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <span style={{ fontSize: 10.5, color: 'var(--text-muted)', marginRight: 4 }}>
                    {formatShortTime(note.updatedAt)}
                  </span>
                  <button
                    className="icon-btn"
                    style={{ width: 20, height: 20 }}
                    title={note.pinned ? '取消置顶' : '置顶'}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleTogglePin(note);
                    }}
                  >
                    <Pin size={11} color={note.pinned ? 'var(--accent)' : undefined} />
                  </button>
                  <button
                    className="icon-btn"
                    style={{ width: 20, height: 20, color: 'var(--red)' }}
                    title="删除笔记"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDelete(note);
                    }}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {activeNote && (
            <div className="note-editor-card">
              <input
                className="note-title-input"
                value={draftTitle}
                placeholder="笔记标题..."
                onChange={(e) => {
                  const v = e.target.value;
                  setDraftTitle(v);
                  scheduleAutoSave(activeNote, v, draftContent);
                }}
              />
              <textarea
                ref={textareaRef}
                className="note-content-textarea"
                placeholder="在这里记录该主机的服务端口、目录路径、运维步骤或排障备注..."
                value={draftContent}
                onChange={(e) => {
                  const v = e.target.value;
                  setDraftContent(v);
                  scheduleAutoSave(activeNote, draftTitle, v);
                }}
              />
              <div className="note-editor-footer">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--text-muted)' }}>
                  <Check size={11} color={saveState === 'saved' ? 'var(--green)' : 'var(--yellow)'} />
                  {saveState === 'saved' ? '已自动保存' : '保存中...'}
                </span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    className="btn btn-secondary btn-sm"
                    style={{ padding: '2px 7px', fontSize: 11 }}
                    title="复制笔记全文"
                    onClick={() => {
                      void navigator.clipboard.writeText(draftContent);
                      onNotify('已复制笔记内容');
                    }}
                  >
                    <Copy size={11} /> 复制
                  </button>
                  <button
                    className="btn btn-secondary btn-sm"
                    style={{ padding: '2px 7px', fontSize: 11 }}
                    disabled={!canSendToTerminal || !draftContent.trim()}
                    title="将选中文本（未选中则全文）填入当前终端命令行"
                    onClick={handleSendSelectedToTerminal}
                  >
                    <Send size={11} /> 填入终端
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
