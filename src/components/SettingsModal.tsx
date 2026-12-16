import React, { useMemo, useState } from 'react';
import {
  Check,
  Link2,
  Moon,
  Palette,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Terminal,
  Unlink2,
  X,
} from 'lucide-react';
import { AppSettings } from '../types';
import { APP_THEMES, FullTheme } from '../themes/themes';

interface SettingsModalProps {
  settings: AppSettings;
  onSave: (partial: Partial<AppSettings>) => Promise<void>;
  onClose: () => void;
}

const ThemePreviewCard: React.FC<{
  theme: FullTheme;
  selected: boolean;
  target: 'ui' | 'terminal';
  onSelect: () => void;
}> = ({ theme, selected, target, onSelect }) => {
  const { ui, terminal } = theme;
  return (
    <button
      type="button"
      className={`theme-card ${selected ? 'selected' : ''}`}
      onClick={onSelect}
    >
      <div
        className="theme-preview-window"
        style={{
          background: target === 'terminal' ? terminal.background : ui.bgRoot,
          borderColor: ui.borderStrong,
        }}
      >
        {target === 'ui' ? (
          <>
            <div
              className="theme-preview-titlebar"
              style={{ background: ui.bgTitlebar, borderBottomColor: ui.border }}
            >
              <span className="tp-dot" style={{ background: ui.red }} />
              <span className="tp-dot" style={{ background: ui.yellow }} />
              <span className="tp-dot" style={{ background: ui.green }} />
              <span
                className="tp-tab"
                style={{ background: ui.bgRoot, borderColor: ui.border, color: ui.textPrimary }}
              />
            </div>
            <div className="theme-preview-body">
              <div
                className="theme-preview-sidebar"
                style={{ background: ui.bgSidebar, borderRightColor: ui.border }}
              >
                <div className="tp-bar" style={{ background: ui.accent, width: '75%' }} />
                <div className="tp-bar" style={{ background: ui.borderStrong, width: '60%' }} />
                <div className="tp-bar" style={{ background: ui.borderStrong, width: '82%' }} />
                <div className="tp-bar" style={{ background: ui.borderStrong, width: '50%' }} />
              </div>
              <div
                className="theme-preview-term"
                style={{ background: terminal.background, color: terminal.foreground }}
              >
                <div>
                  <span style={{ color: terminal.green }}>➜</span>{' '}
                  <span style={{ color: terminal.cyan }}>~/app</span>{' '}
                  <span style={{ color: terminal.blue }}>git status</span>
                </div>
                <div style={{ color: terminal.yellow, opacity: 0.9 }}>M server.ts</div>
                <div>
                  <span style={{ color: terminal.magenta }}>[ok]</span>{' '}
                  <span style={{ color: terminal.foreground, opacity: 0.85 }}>ready 22ms</span>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div
            className="theme-preview-term full"
            style={{ background: terminal.background, color: terminal.foreground }}
          >
            <div>
              <span style={{ color: terminal.green }}>root@node</span>
              <span style={{ color: terminal.white }}>:</span>
              <span style={{ color: terminal.blue }}>~</span># docker ps
            </div>
            <div>
              <span style={{ color: terminal.cyan }}>nginx-gw</span>{' '}
              <span style={{ color: terminal.green }}>Up 14d</span>{' '}
              <span style={{ color: terminal.yellow }}>:443</span>
            </div>
            <div>
              <span style={{ color: terminal.magenta }}>api-core</span>{' '}
              <span style={{ color: terminal.red }}>WARN</span>{' '}
              <span style={{ color: terminal.foreground }}>84% mem</span>
            </div>
          </div>
        )}

        {selected && (
          <span className="theme-check-badge" style={{ background: ui.accent }}>
            <Check size={12} color="#fff" strokeWidth={3} />
          </span>
        )}
      </div>

      <div className="theme-card-meta">
        <div className="theme-card-title-row">
          <span className="theme-card-zh">{theme.zhName}</span>
          <span className="theme-card-en">{theme.name}</span>
        </div>
        <div className="theme-card-desc">{theme.description}</div>
        <div className="theme-swatches">
          <span className="swatch" style={{ background: ui.bgPanel, borderColor: ui.borderStrong }} />
          <span className="swatch" style={{ background: ui.accent }} />
          <span className="swatch" style={{ background: terminal.green }} />
          <span className="swatch" style={{ background: terminal.yellow }} />
          <span className="swatch" style={{ background: terminal.red }} />
          <span className="swatch" style={{ background: terminal.magenta }} />
          <span className="theme-mode-pill">{theme.mode === 'dark' ? '暗色' : '浅色'}</span>
        </div>
      </div>
    </button>
  );
};

export const SettingsModal: React.FC<SettingsModalProps> = ({ settings, onSave, onClose }) => {
  const [section, setSection] = useState<'theme' | 'terminal'>('theme');
  const [themeTarget, setThemeTarget] = useState<'ui' | 'terminal'>('ui');
  const [filter, setFilter] = useState<'all' | 'dark' | 'light'>('all');

  const [fontSize, setFontSize] = useState(settings.fontSize);
  const [scrollback, setScrollback] = useState(settings.scrollback);
  const [fontFamily, setFontFamily] = useState(settings.fontFamily);
  const [copyOnSelect, setCopyOnSelect] = useState(settings.copyOnSelect);
  const [rightClickPaste, setRightClickPaste] = useState(settings.rightClickPaste);

  const filteredThemes = useMemo(() => {
    if (filter === 'all') return APP_THEMES;
    return APP_THEMES.filter((t) => t.mode === filter);
  }, [filter]);

  const darkCount = APP_THEMES.filter((t) => t.mode === 'dark').length;
  const lightCount = APP_THEMES.filter((t) => t.mode === 'light').length;

  const handleSelectUiTheme = (theme: FullTheme) => {
    void onSave({
      uiTheme: theme.id,
      appTheme: theme.mode,
      ...(settings.syncTerminalTheme ? { terminalTheme: theme.id } : {}),
    });
  };

  const handleSelectTerminalTheme = (theme: FullTheme) => {
    void onSave({
      terminalTheme: theme.id,
      syncTerminalTheme: false,
    });
  };

  const handleToggleSync = () => {
    const nextSync = !settings.syncTerminalTheme;
    void onSave({
      syncTerminalTheme: nextSync,
      ...(nextSync ? { terminalTheme: settings.uiTheme } : {}),
    });
  };

  const handleSaveAndClose = async () => {
    await onSave({
      fontSize,
      scrollback,
      fontFamily,
      copyOnSelect,
      rightClickPaste,
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box theme-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Settings size={16} color="var(--accent)" />
            <span>设置</span>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="theme-modal-toolbar">
          <div className="theme-segmented">
            <button
              className={`seg-btn ${section === 'theme' ? 'active' : ''}`}
              onClick={() => setSection('theme')}
            >
              <Palette size={13} /> 外观与主题 ({APP_THEMES.length})
            </button>
            <button
              className={`seg-btn ${section === 'terminal' ? 'active' : ''}`}
              onClick={() => setSection('terminal')}
            >
              <SlidersHorizontal size={13} /> 终端设置
            </button>
          </div>

          {section === 'theme' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                className={`btn btn-sm ${filter === 'all' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setFilter('all')}
              >
                全部 ({APP_THEMES.length})
              </button>
              <button
                className={`btn btn-sm ${filter === 'dark' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setFilter('dark')}
              >
                <Moon size={12} /> 暗色 ({darkCount})
              </button>
              <button
                className={`btn btn-sm ${filter === 'light' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setFilter('light')}
              >
                <Sun size={12} /> 浅色 ({lightCount})
              </button>
            </div>
          )}
        </div>

        {section === 'theme' ? (
          <>
            <div className="theme-sync-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${themeTarget === 'ui' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setThemeTarget('ui')}
                >
                  <Sparkles size={12} /> 整套界面皮肤
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${themeTarget === 'terminal' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setThemeTarget('terminal')}
                >
                  <Terminal size={12} /> 独立终端配色
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleToggleSync}
                >
                  {settings.syncTerminalTheme ? (
                    <>
                      <Link2 size={12} color="var(--accent)" /> 联动配色：开
                    </>
                  ) : (
                    <>
                      <Unlink2 size={12} color="var(--text-muted)" /> 联动配色：关
                    </>
                  )}
                </button>
              </div>
              <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                界面：<strong>{APP_THEMES.find((t) => t.id === settings.uiTheme)?.zhName || settings.uiTheme}</strong>
                {' · '}
                终端：<strong>{APP_THEMES.find((t) => t.id === settings.terminalTheme)?.zhName || settings.terminalTheme}</strong>
              </span>
            </div>

            <div className="theme-grid-scroll">
              <div className="theme-grid">
                {filteredThemes.map((theme) => (
                  <ThemePreviewCard
                    key={theme.id}
                    theme={theme}
                    target={themeTarget}
                    selected={
                      themeTarget === 'ui'
                        ? settings.uiTheme === theme.id
                        : settings.terminalTheme === theme.id
                    }
                    onSelect={() =>
                      themeTarget === 'ui'
                        ? handleSelectUiTheme(theme)
                        : handleSelectTerminalTheme(theme)
                    }
                  />
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="modal-body" style={{ flex: 1 }}>
            <div className="form-grid-2">
              <div className="form-row">
                <label className="form-label">终端字号 ({fontSize}px)</label>
                <input
                  type="range"
                  min={11}
                  max={22}
                  value={fontSize}
                  onChange={(e) => setFontSize(Number(e.target.value))}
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
                  value={scrollback}
                  onChange={(e) => setScrollback(Number(e.target.value) || 5000)}
                />
              </div>
            </div>

            <div className="form-row">
              <label className="form-label">终端字体族</label>
              <input
                className="form-input"
                value={fontFamily}
                onChange={(e) => setFontFamily(e.target.value)}
              />
            </div>

            <label className="mcp-toggle-row">
              <span>选中文本时自动复制到剪贴板</span>
              <input
                type="checkbox"
                checked={copyOnSelect}
                onChange={(e) => setCopyOnSelect(e.target.checked)}
              />
            </label>

            <label className="mcp-toggle-row">
              <span>终端右键快速粘贴（有选中内容时则复制）</span>
              <input
                type="checkbox"
                checked={rightClickPaste}
                onChange={(e) => setRightClickPaste(e.target.checked)}
              />
            </label>
          </div>
        )}

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>
            取消
          </button>
          <button className="btn btn-primary" onClick={() => void handleSaveAndClose()}>
            保存并关闭
          </button>
        </div>
      </div>
    </div>
  );
};
