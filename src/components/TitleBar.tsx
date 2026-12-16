import React from 'react';
import {
  Activity,
  Code2,
  Columns2,
  FolderOpen,
  Minus,
  Moon,
  Palette,
  PanelLeft,
  Plus,
  Radio,
  Rows2,
  Settings,
  Square,
  Sun,
  Terminal,
  X,
} from 'lucide-react';
import { TerminalSession, WorkspaceTab } from '../types';

interface TitleBarProps {
  tabs: WorkspaceTab[];
  activeTabId: string | null;
  sessions: Record<string, TerminalSession>;
  sidebarOpen: boolean;
  sftpOpen: boolean;
  rightDrawerTab: 'monitor' | 'snippets' | null;
  appTheme: 'dark' | 'light';
  isMaximized: boolean;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onNewLocalTab: () => void;
  onToggleSidebar: () => void;
  onToggleSftp: () => void;
  onToggleRightDrawer: (tab: 'monitor' | 'snippets') => void;
  onSplitPane: (direction: 'vertical' | 'horizontal') => void;
  onToggleBroadcast: () => void;
  onToggleTheme: () => void;
  onOpenThemePicker: () => void;
  onOpenSettings: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  tabs,
  activeTabId,
  sessions,
  sidebarOpen,
  sftpOpen,
  rightDrawerTab,
  appTheme,
  isMaximized,
  onSelectTab,
  onCloseTab,
  onNewLocalTab,
  onToggleSidebar,
  onToggleSftp,
  onToggleRightDrawer,
  onSplitPane,
  onToggleBroadcast,
  onToggleTheme,
  onOpenThemePicker,
  onOpenSettings,
}) => {
  const activeTab = tabs.find((t) => t.id === activeTabId) || null;
  const hasMultiplePanes = (activeTab?.paneIds.length || 0) > 1;

  return (
    <div className="titlebar">
      <div className="titlebar-brand">
        <button
          className={`icon-btn ${sidebarOpen ? 'active' : ''}`}
          title="切换主机侧边栏 (Ctrl+Shift+B)"
          onClick={onToggleSidebar}
        >
          <PanelLeft size={15} />
        </button>
        <div className="brand-badge">
          <Terminal size={13} />
        </div>
        <span>LiteTerm</span>
      </div>

      <div className="tab-strip">
        {tabs.map((tab) => {
          const primarySession = sessions[tab.activePaneId] || sessions[tab.paneIds[0]];
          const status = primarySession?.status || 'disconnected';
          return (
            <div
              key={tab.id}
              className={`tab-item ${tab.id === activeTabId ? 'active' : ''}`}
              onClick={() => onSelectTab(tab.id)}
              onMouseDown={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  onCloseTab(tab.id);
                }
              }}
              title={primarySession?.subtitle || tab.title}
            >
              <span className={`status-dot ${status}`} />
              <span className="tab-title">
                {tab.title}
                {tab.paneIds.length > 1 ? ` (${tab.paneIds.length})` : ''}
              </span>
              {tab.broadcast && <Radio size={12} color="var(--orange)" />}
              <button
                className="tab-close"
                title="关闭标签页"
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(tab.id);
                }}
              >
                <X size={12} />
              </button>
            </div>
          );
        })}

        <button
          className="icon-btn"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
          title="新建本地终端 (Ctrl+T)"
          onClick={onNewLocalTab}
        >
          <Plus size={15} />
        </button>
      </div>

      <div className="titlebar-actions">
        {activeTab && (
          <>
            <button
              className="icon-btn"
              title="左右分屏（添加终端窗格）"
              onClick={() => onSplitPane('vertical')}
            >
              <Columns2 size={15} />
            </button>
            <button
              className="icon-btn"
              title="上下分屏（添加终端窗格）"
              onClick={() => onSplitPane('horizontal')}
            >
              <Rows2 size={15} />
            </button>
            {hasMultiplePanes && (
              <button
                className={`icon-btn ${activeTab.broadcast ? 'broadcast-active' : ''}`}
                title="广播输入到当前标签页所有分屏窗格"
                onClick={onToggleBroadcast}
              >
                <Radio size={15} />
              </button>
            )}
          </>
        )}

        <button
          className={`icon-btn ${sftpOpen ? 'active' : ''}`}
          title="SFTP 文件管理 (Ctrl+Shift+F)"
          onClick={onToggleSftp}
        >
          <FolderOpen size={15} />
        </button>
        <button
          className={`icon-btn ${rightDrawerTab === 'monitor' ? 'active' : ''}`}
          title="服务器状态监控 (Ctrl+Shift+M)"
          onClick={() => onToggleRightDrawer('monitor')}
        >
          <Activity size={15} />
        </button>
        <button
          className={`icon-btn ${rightDrawerTab === 'snippets' ? 'active' : ''}`}
          title="快捷命令片段 (Ctrl+Shift+S)"
          onClick={() => onToggleRightDrawer('snippets')}
        >
          <Code2 size={15} />
        </button>
        <button
          className="icon-btn"
          title="主题配色中心（14 套精选皮肤）"
          onClick={onOpenThemePicker}
        >
          <Palette size={15} />
        </button>
        <button
          className="icon-btn"
          title={appTheme === 'dark' ? '快速切换浅色主题' : '快速切换深色主题'}
          onClick={onToggleTheme}
        >
          {appTheme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>
        <button className="icon-btn" title="终端与外观设置" onClick={onOpenSettings}>
          <Settings size={15} />
        </button>
      </div>

      <div className="window-controls">
        <button className="win-btn" onClick={() => void window.liteterm.window.minimize()} title="最小化">
          <Minus size={14} />
        </button>
        <button
          className="win-btn"
          onClick={() => void window.liteterm.window.maximize()}
          title={isMaximized ? '还原' : '最大化'}
        >
          <Square size={12} />
        </button>
        <button className="win-btn close" onClick={() => void window.liteterm.window.close()} title="关闭">
          <X size={14} />
        </button>
      </div>
    </div>
  );
};
