import React, { useMemo, useState } from 'react';
import { Check, Link2, Moon, Palette, Sparkles, Sun, Terminal, Unlink2, X } from 'lucide-react';
import { AppSettings } from '../types';
import { APP_THEMES, FullTheme } from '../themes/themes';

interface ThemePickerModalProps {
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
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
      {/* Mini window preview */}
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
          <span className="theme-mode-pill">
            {theme.mode === 'dark' ? '暗色' : '浅色'}
          </span>
        </div>
      </div>
    </button>
  );
};

export const ThemePickerModal: React.FC<ThemePickerModalProps> = ({
  settings,
  onUpdateSettings,
  onClose,
}) => {
  const [filter, setFilter] = useState<'all' | 'dark' | 'light'>('all');
  const [activeSection, setActiveSection] = useState<'ui' | 'terminal'>('ui');

  const filteredThemes = useMemo(() => {
    if (filter === 'all') return APP_THEMES;
    return APP_THEMES.filter((t) => t.mode === filter);
  }, [filter]);

  const darkCount = APP_THEMES.filter((t) => t.mode === 'dark').length;
  const lightCount = APP_THEMES.filter((t) => t.mode === 'light').length;

  const handleSelectUiTheme = (theme: FullTheme) => {
    const patch: Partial<AppSettings> = {
      uiTheme: theme.id,
      appTheme: theme.mode,
    };
    if (settings.syncTerminalTheme) {
      patch.terminalTheme = theme.id;
    }
    void onUpdateSettings(patch);
  };

  const handleSelectTerminalTheme = (theme: FullTheme) => {
    void onUpdateSettings({
      terminalTheme: theme.id,
      syncTerminalTheme: false,
    });
  };

  const handleToggleSync = () => {
    const nextSync = !settings.syncTerminalTheme;
    void onUpdateSettings({
      syncTerminalTheme: nextSync,
      ...(nextSync ? { terminalTheme: settings.uiTheme } : {}),
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box theme-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Palette size={17} color="var(--accent)" />
            <span>主题配色中心</span>
            <span style={{ fontSize: 11.5, fontWeight: 400, color: 'var(--text-muted)' }}>
              点击卡片实时生效 · 共 {APP_THEMES.length} 套精选方案
            </span>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="theme-modal-toolbar">
          <div className="theme-segmented">
            <button
              className={`seg-btn ${activeSection === 'ui' ? 'active' : ''}`}
              onClick={() => setActiveSection('ui')}
            >
              <Sparkles size={13} /> 整套界面皮肤
            </button>
            <button
              className={`seg-btn ${activeSection === 'terminal' ? 'active' : ''}`}
              onClick={() => setActiveSection('terminal')}
            >
              <Terminal size={13} /> 独立终端配色
            </button>
          </div>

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
        </div>

        <div className="theme-sync-bar">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleToggleSync}
          >
            {settings.syncTerminalTheme ? (
              <>
                <Link2 size={13} color="var(--accent)" /> 界面与终端联动配色：已开启
              </>
            ) : (
              <>
                <Unlink2 size={13} color="var(--text-muted)" /> 界面与终端联动配色：已关闭（可自由混搭）
              </>
            )}
          </button>
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            当前界面：<strong>{APP_THEMES.find((t) => t.id === settings.uiTheme)?.zhName || settings.uiTheme}</strong>
            {' · '}
            当前终端：<strong>{APP_THEMES.find((t) => t.id === settings.terminalTheme)?.zhName || settings.terminalTheme}</strong>
          </span>
        </div>

        <div className="theme-grid-scroll">
          <div className="theme-grid">
            {filteredThemes.map((theme) => (
              <ThemePreviewCard
                key={theme.id}
                theme={theme}
                target={activeSection}
                selected={
                  activeSection === 'ui'
                    ? settings.uiTheme === theme.id
                    : settings.terminalTheme === theme.id
                }
                onSelect={() =>
                  activeSection === 'ui'
                    ? handleSelectUiTheme(theme)
                    : handleSelectTerminalTheme(theme)
                }
              />
            ))}
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn btn-primary" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </div>
  );
};
