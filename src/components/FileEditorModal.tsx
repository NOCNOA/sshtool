import React, { useEffect, useState } from 'react';
import { FileCode2, Save, X } from 'lucide-react';

interface FileEditorModalProps {
  remotePath: string;
  initialContent: string;
  onSave: (content: string) => Promise<void>;
  onClose: () => void;
}

export const FileEditorModal: React.FC<FileEditorModalProps> = ({
  remotePath,
  initialContent,
  onSave,
  onClose,
}) => {
  const [content, setContent] = useState(initialContent);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isDirty = content !== initialContent;

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave(content);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSave();
      } else if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const lineCount = content.split('\n').length;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box editor-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <FileCode2 size={16} color="var(--accent)" />
            <span
              style={{
                fontFamily: 'Consolas, monospace',
                fontSize: 13,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {remotePath}
              {isDirty ? ' *' : ''}
            </span>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <textarea
          className="code-editor-area"
          value={content}
          spellCheck={false}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Tab') {
              e.preventDefault();
              const target = e.currentTarget;
              const start = target.selectionStart;
              const end = target.selectionEnd;
              const next = content.slice(0, start) + '  ' + content.slice(end);
              setContent(next);
              requestAnimationFrame(() => {
                target.selectionStart = target.selectionEnd = start + 2;
              });
            }
          }}
        />

        {error && (
          <div style={{ padding: '6px 14px', color: 'var(--red)', fontSize: 12, background: 'rgba(239,68,68,0.12)' }}>
            保存失败：{error}
          </div>
        )}

        <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            共 {lineCount} 行 · {content.length} 字符 · 按 <span className="kbd">Ctrl+S</span> 快速保存
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-secondary" onClick={onClose}>
              取消
            </button>
            <button className="btn btn-primary" disabled={saving} onClick={handleSave}>
              <Save size={14} /> {saving ? '保存中...' : '保存到服务器'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
