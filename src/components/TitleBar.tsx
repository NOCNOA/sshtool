import React, { useMemo } from 'react';
import {
  Activity,
  ArrowLeftRight,
  Code2,
  Columns2,
  Cpu,
  FileText,
  FolderOpen,
  History,
  Minus,
  PanelLeft,
  Plus,
  Radio,
  Rows2,
  Server,
  Settings,
  Square,
  Terminal,
  X,
} from 'lucide-react';
import { SessionStatus, TerminalSession, WorkspaceTab } from '../types';

export type RightDrawerFeature = 'monitor' | 'snippets' | 'notes' | 'tunnels' | 'history' | null;

interface ServerTabGroup {
  serverKey: string;
  serverTitle: string;
  serverColor?: string;
  isLocal: boolean;
  tabs: WorkspaceTab[];
  status: SessionStatus;
  hasBroadcast: boolean;
  subtitle: string;
}

interface TitleBarProps {
  tabs: WorkspaceTab[];
  activeTabId: string | null;
  sessions: Record<string, TerminalSession>;
  sidebarOpen: boolean;
  sftpOpen: boolean;
  rightDrawerTab: RightDrawerFeature;
  isMaximized: boolean;
  mcpRunning: boolean;
  runningTunnelsCount: number;
  onSelectServer: (serverKey: string) => void;
  onCloseServer: (serverKey: string) => void;
  onNewLocalTab: () => void;
  onToggleSidebar: () => void;
  onToggleSftp: () => void;
  onToggleRightDrawer: (tab: Exclude<RightDrawerFeature, null>) => void;
  onSplitPane: (direction: 'vertical' | 'horizontal') => void;
  onToggleBroadcast: () => void;
  onOpenMcp: () => void;
  onOpenSettings: () => void;
}

function aggregateStatus(statuses: SessionStatus[]): SessionStatus {
  if (statuses.includes('connected')) return 'connected';
  if (statuses.includes('connecting')) return 'connecting';
  if (statuses.includes('error')) return 'error';
  return 'disconnected';
}

export const TitleBar: React.FC<TitleBarProps> = ({
  tabs,
  activeTabId,
  sessions,
  sidebarOpen,
  sftpOpen,
  rightDrawerTab,
  isMaximized,
  mcpRunning,
  runningTunnelsCount,
  onSelectServer,
  onCloseServer,
  onNewLocalTab,
  onToggleSidebar,
  onToggleSftp,
  onToggleRightDrawer,
  onSplitPane,
  onToggleBroadcast,
  onOpenMcp,
  onOpenSettings,
}) => {
  const activeTab = tabs.find((t) => t.id === activeTabId) || null;
  const activeServerKey = activeTab?.serverKey || null;
  const hasMultiplePanes = (activeTab?.paneIds.length || 0) > 1;

  const serverGroups = useMemo<ServerTabGroup[]>(() => {
    const order: string[] = [];
    const map = new Map<string, WorkspaceTab[]>();
    for (const t of tabs) {
      if (!map.has(t.serverKey)) {
        order.push(t.serverKey);
        map.set(t.serverKey, []);
      }
      map.get(t.serverKey)!.push(t);
    }

    return order.map((serverKey) => {
      const groupTabs = map.get(serverKey)!;
      const first = groupTabs[0];
      const statuses: SessionStatus[] = [];
      let subtitle = first.serverTitle;
      for (const gt of groupTabs) {
        for (const pid of gt.paneIds) {
          const s = sessions[pid];
          if (s) {
            statuses.push(s.status);
            if (subtitle === first.serverTitle && s.subtitle) subtitle = s.subtitle;
          }
        }
      }
      return {
        serverKey,
        serverTitle: first.serverTitle,
        serverColor: first.serverColor,
        isLocal: serverKey === 'local',
        tabs: groupTabs,
        status: aggregateStatus(statuses),
        hasBroadcast: groupTabs.some((gt) => gt.broadcast && gt.paneIds.length > 1),
        subtitle,
      };
    });
  }, [tabs, sessions]);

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
        {serverGroups.map((group) => {
          const isActive = group.serverKey === activeServerKey;
          return (
            <div
              key={group.serverKey}
              className={`tab-item ${isActive ? 'active' : ''}`}
              onClick={() => onSelectServer(group.serverKey)}
              onMouseDown={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  onCloseServer(group.serverKey);
                }
              }}
              title={`${group.serverTitle} (${group.subtitle}) · 共 ${group.tabs.length} 个终端窗口`}
            >
              <span className={`status-dot ${group.status}`} />
              {group.isLocal ? (
                <Terminal size={12} color="var(--text-secondary)" style={{ flexShrink: 0 }} />
              ) : (
                <Server
                  size={12}
                  color={group.serverColor || 'var(--text-secondary)'}
                  style={{ flexShrink: 0 }}
                />
              )}
              <span className="tab-title">{group.serverTitle}</span>
              {group.tabs.length > 1 && (
                <span className="server-count-badge">{group.tabs.length}</span>
              )}
              {group.hasBroadcast && <Radio size={11} color="var(--orange)" />}
              <button
                className="tab-close"
                title={
                  group.tabs.length > 1
                    ? `关闭 ${group.serverTitle} 的全部 ${group.tabs.length} 个窗口`
                    : '关闭标签页'
                }
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseServer(group.serverKey);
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
                title="广播输入到当前窗口所有分屏窗格"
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
          title="快捷指令 (Ctrl+Shift+S)"
          onClick={() => onToggleRightDrawer('snippets')}
        >
          <Code2 size={15} />
        </button>
        <button
          className={`icon-btn ${rightDrawerTab === 'history' ? 'active' : ''}`}
          title="历史命令查看与收藏 (Ctrl+Shift+H)"
          onClick={() => onToggleRightDrawer('history')}
        >
          <History size={15} />
        </button>
        <button
          className={`icon-btn ${rightDrawerTab === 'notes' ? 'active' : ''}`}
          title="主机笔记 (Ctrl+Shift+N)"
          onClick={() => onToggleRightDrawer('notes')}
        >
          <FileText size={15} />
        </button>
        <button
          className={`icon-btn ${rightDrawerTab === 'tunnels' ? 'active' : ''}`}
          style={{ position: 'relative' }}
          title={
            runningTunnelsCount > 0
              ? `端口映射 (Ctrl+Shift+P) · ${runningTunnelsCount} 条运行中`
              : '端口映射 / SSH 隧道 (Ctrl+Shift+P)'
          }
          onClick={() => onToggleRightDrawer('tunnels')}
        >
          <ArrowLeftRight size={15} />
          {runningTunnelsCount > 0 && (
            <span
              style={{
                position: 'absolute',
                top: 4,
                right: 4,
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: 'var(--green)',
                boxShadow: '0 0 6px var(--green)',
              }}
            />
          )}
        </button>
        <button
          className={`icon-btn ${mcpRunning ? 'active' : ''}`}
          style={{ position: 'relative' }}
          title={mcpRunning ? 'MCP 服务运行中（点击管理与查看审计日志）' : 'MCP 服务中心（将 SSH 能力暴露给 AI 客户端）'}
          onClick={onOpenMcp}
        >
          <Cpu size={15} />
          {mcpRunning && (
            <span
              style={{
                position: 'absolute',
                top: 4,
                right: 4,
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: 'var(--green)',
                boxShadow: '0 0 6px var(--green)',
              }}
            />
          )}
        </button>
        <button className="icon-btn" title="设置（主题配色与终端偏好）" onClick={onOpenSettings}>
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
