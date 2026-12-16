import React, { useState } from 'react';
import { Palette, X } from 'lucide-react';
import { AppSettings } from '../types';
import { APP_THEMES } from '../themes/themes';

interface SettingsModalProps {
  settings: AppSettings;
  onSave: (partial: Partial<AppSettings>) => Promise<void>;
  onOpenThemePicker: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onSave,
  onOpenThemePicker,
  onClose,
}) => {
  const [form, setForm] = useState<AppSettings>({ ...settings });

  const handleSave = async () => {
    await onSave(form);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>终端与外观设置</span>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="form-grid-2">
            <div className="form-row">
              <label className="form-label">界面皮肤主题</label>
              <select
                className="form-select"
                value={form.uiTheme}
                onChange={(e) => {
                  const chosen = APP_THEMES.find((t) => t.id === e.target.value);
                  setForm({
                    ...form,
                    uiTheme: e.target.value,
                    appTheme: chosen?.mode || form.appTheme,
                    ...(form.syncTerminalTheme ? { terminalTheme: e.target.value } : {}),
                  });
                }}
              >
                {APP_THEMES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.zhName} · {t.name} ({t.mode === 'dark' ? '暗' : '浅'})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-row">
              <label className="form-label">终端配色方案</label>
              <select
                className="form-select"
                value={form.terminalTheme}
                onChange={(e) =>
                  setForm({ ...form, terminalTheme: e.target.value, syncTerminalTheme: false })
                }
              >
                {APP_THEMES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.zhName} · {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={form.syncTerminalTheme}
                onChange={(e) =>
                  setForm({
                    ...form,
                    syncTerminalTheme: e.target.checked,
                    ...(e.target.checked ? { terminalTheme: form.uiTheme } : {}),
                  })
                }
              />
              <span>界面皮肤与终端配色自动联动</span>
            </label>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                onClose();
                onOpenThemePicker();
              }}
            >
              <Palette size={13} /> 打开可视化主题预览
            </button>
          </div>

          <div className="form-grid-2">
            <div className="form-row">
              <label className="form-label">终端字号 ({form.fontSize}px)</label>
              <input
                type="range"
                min={11}
                max={22}
                value={form.fontSize}
                onChange={(e) => setForm({ ...form, fontSize: Number(e.target.value) })}
              />
            </div>

            <div className="form-row">
              <label className="form-label">回滚缓冲行数</label>
              <input
                className="form-input"
                type="number"
                min={500}
                max={50000}
                step={500}
                value={form.scrollback}
                onChange={(e) => setForm({ ...form, scrollback: Number(e.target.value) || 5000 })}
              />
            </div>
          </div>

          <div className="form-row">
            <label className="form-label">终端字体族</label>
            <input
              className="form-input"
              value={form.fontFamily}
              onChange={(e) => setForm({ ...form, fontFamily: e.target.value })}
            />
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={form.copyOnSelect}
              onChange={(e) => setForm({ ...form, copyOnSelect: e.target.checked })}
            />
            <span>选中文本时自动复制到剪贴板</span>
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={form.rightClickPaste}
              onChange={(e) => setForm({ ...form, rightClickPaste: e.target.checked })}
            />
            <span>终端右键快速粘贴（有选中内容时则复制）</span>
          </label>
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>
            取消
          </button>
          <button className="btn btn-primary" onClick={handleSave}>
            保存设置
          </button>
        </div>
      </div>
    </div>
  );
};
