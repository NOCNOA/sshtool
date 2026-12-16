import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Code2, Palette, Radio, Terminal } from 'lucide-react';
import {
  AppSettings,
  HostPublic,
  HostSaveInput,
  LocalShellType,
  SnippetItem,
  TerminalSession,
  WorkspaceTab,
} from './types';
import { TitleBar } from './components/TitleBar';
import { Sidebar } from './components/Sidebar';
import { WelcomeView } from './components/WelcomeView';
import { SplitContainer } from './components/SplitContainer';
import { SftpPanel } from './components/SftpPanel';
import { MonitorPanel } from './components/MonitorPanel';
import { SnippetsPanel } from './components/SnippetsPanel';
import { HostModal } from './components/HostModal';
import { SettingsModal } from './components/SettingsModal';
import { ThemePickerModal } from './components/ThemePickerModal';
import { terminalBus } from './utils/terminalBus';
import { APP_THEMES, applyAppThemeToDocument } from './themes/themes';

const DEFAULT_SETTINGS: AppSettings = {
  appTheme: 'dark',
  uiTheme: 'obsidian-frost',
  terminalTheme: 'obsidian-frost',
  syncTerminalTheme: true,
  fontSize: 14,
  fontFamily: '"Cascadia Mono", "JetBrains Mono", Consolas, monospace',
  copyOnSelect: false,
  rightClickPaste: true,
  scrollback: 5000,
};

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export const App: React.FC = () => {
  const [hosts, setHosts] = useState<HostPublic[]>([]);
  const [groups, setGroups] = useState<string[]>(['默认分组']);
  const [snippets, setSnippets] = useState<SnippetItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  const [sessions, setSessions] = useState<Record<string, TerminalSession>>({});
  const [tabs, setTabs] = useState<WorkspaceTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sftpOpen, setSftpOpen] = useState(false);
  const [rightDrawerTab, setRightDrawerTab] = useState<'monitor' | 'snippets' | null>('snippets');
  const [isMaximized, setIsMaximized] = useState(false);

  const [hostModal, setHostModal] = useState<{ open: boolean; host: HostPublic | null }>({
    open: false,
    host: null,
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Apply dynamic full-app theme variables
  useEffect(() => {
    applyAppThemeToDocument(settings.uiTheme || (settings.appTheme === 'light' ? 'snow-minimal' : 'obsidian-frost'));
  }, [settings.uiTheme, settings.appTheme]);

  // Load persisted data & subscribe to IPC events
  useEffect(() => {
    terminalBus.init();

    void Promise.all([
      window.liteterm.store.getHosts(),
      window.liteterm.store.getGroups(),
      window.liteterm.store.getSnippets(),
      window.liteterm.store.getSettings(),
      window.liteterm.window.isMaximized(),
    ]).then(([h, g, sn, st, max]) => {
      setHosts(h);
      setGroups(g);
      setSnippets(sn);
      setSettings(st);
      setIsMaximized(max);
    });

    const unsubMax = window.liteterm.window.onMaximizedChange(setIsMaximized);
    const unsubStatus = window.liteterm.terminal.onStatus(({ sessionId, status, message }) => {
      setSessions((prev) => {
        const cur = prev[sessionId];
        if (!cur) return prev;
        return {
          ...prev,
          [sessionId]: { ...cur, status, statusMessage: message },
        };
      });
    });

    return () => {
      unsubMax();
      unsubStatus();
    };
  }, []);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || null,
    [tabs, activeTabId]
  );

  const activeSession = useMemo(() => {
    if (!activeTab) return null;
    return sessions[activeTab.activePaneId] || sessions[activeTab.paneIds[0]] || null;
  }, [activeTab, sessions]);

  const startSessionBackend = useCallback((session: TerminalSession) => {
    if (session.kind === 'ssh') {
      void window.liteterm.ssh.connect({
        sessionId: session.id,
        hostId: session.hostId,
        host: session.quickConnect?.host,
        port: session.quickConnect?.port,
        username: session.quickConnect?.username,
        password: session.quickConnect?.password,
        cols: 100,
        rows: 30,
      });
    } else {
      void window.liteterm.local.start(session.id, session.shellType || 'powershell', 100, 30);
    }
  }, []);

  const openSession = useCallback(
    (session: TerminalSession, targetTabId?: string, splitDirection?: 'vertical' | 'horizontal') => {
      setSessions((prev) => ({ ...prev, [session.id]: session }));

      if (targetTabId) {
        setTabs((prev) =>
          prev.map((t) => {
            if (t.id !== targetTabId) return t;
            if (t.paneIds.length >= 4) {
              showToast('单个标签页最多支持 4 个分屏窗格');
              return t;
            }
            return {
              ...t,
              layout: splitDirection || (t.layout === 'single' ? 'vertical' : t.layout),
              paneIds: [...t.paneIds, session.id],
              activePaneId: session.id,
            };
          })
        );
        setActiveTabId(targetTabId);
      } else {
        const tabId = makeId('tab');
        const newTab: WorkspaceTab = {
          id: tabId,
          title: session.title,
          layout: 'single',
          paneIds: [session.id],
          activePaneId: session.id,
          broadcast: false,
        };
        setTabs((prev) => [...prev, newTab]);
        setActiveTabId(tabId);
      }

      // Connect after pane state is scheduled
      setTimeout(() => startSessionBackend(session), 30);
    },
    [showToast, startSessionBackend]
  );

  const handleConnectHost = useCallback(
    (host: HostPublic, inActiveSplit = false) => {
      const session: TerminalSession = {
        id: makeId('ssh'),
        kind: 'ssh',
        title: host.name,
        subtitle: `${host.username}@${host.host}:${host.port}`,
        status: 'connecting',
        hostId: host.id,
        color: host.color,
      };
      openSession(session, inActiveSplit && activeTabId ? activeTabId : undefined, 'vertical');
    },
    [activeTabId, openSession]
  );

  const handleQuickConnect = useCallback(
    (params: { host: string; port: number; username: string; password?: string }) => {
      const session: TerminalSession = {
        id: makeId('ssh'),
        kind: 'ssh',
        title: `${params.username}@${params.host}`,
        subtitle: `${params.username}@${params.host}:${params.port}`,
        status: 'connecting',
        quickConnect: params,
      };
      openSession(session);
    },
    [openSession]
  );

  const handleOpenLocalShell = useCallback(
    (shellType: LocalShellType = 'powershell', inActiveSplit = false, dir?: 'vertical' | 'horizontal') => {
      const label = shellType === 'cmd' ? 'CMD' : shellType === 'gitbash' ? 'Git Bash' : 'PowerShell';
      const session: TerminalSession = {
        id: makeId('local'),
        kind: 'local',
        title: label,
        subtitle: `本地终端 · ${label}`,
        status: 'connecting',
        shellType,
      };
      openSession(session, inActiveSplit && activeTabId ? activeTabId : undefined, dir);
    },
    [activeTabId, openSession]
  );

  const disposeSession = useCallback(
    (sessionId: string) => {
      const s = sessions[sessionId];
      if (s?.kind === 'ssh') {
        void window.liteterm.ssh.disconnect(sessionId);
      } else {
        void window.liteterm.local.kill(sessionId);
      }
      terminalBus.clear(sessionId);
      setSessions((prev) => {
        const next = { ...prev };
        delete next[sessionId];
        return next;
      });
    },
    [sessions]
  );

  const handleCloseTab = useCallback(
    (tabId: string) => {
      const tab = tabs.find((t) => t.id === tabId);
      if (!tab) return;
      for (const pid of tab.paneIds) {
        disposeSession(pid);
      }
      setTabs((prev) => {
        const next = prev.filter((t) => t.id !== tabId);
        if (activeTabId === tabId) {
          setActiveTabId(next.length > 0 ? next[next.length - 1].id : null);
        }
        return next;
      });
    },
    [tabs, activeTabId, disposeSession]
  );

  const handleClosePane = useCallback(
    (tabId: string, sessionId: string) => {
      const tab = tabs.find((t) => t.id === tabId);
      if (!tab) return;
      if (tab.paneIds.length <= 1) {
        handleCloseTab(tabId);
        return;
      }
      disposeSession(sessionId);
      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== tabId) return t;
          const remaining = t.paneIds.filter((id) => id !== sessionId);
          return {
            ...t,
            paneIds: remaining,
            activePaneId: remaining.includes(t.activePaneId) ? t.activePaneId : remaining[0],
            layout: remaining.length === 1 ? 'single' : t.layout,
            broadcast: remaining.length > 1 ? t.broadcast : false,
          };
        })
      );
    },
    [tabs, disposeSession, handleCloseTab]
  );

  const handleSplitActiveTab = useCallback(
    (direction: 'vertical' | 'horizontal') => {
      if (!activeTab) return;
      if (activeTab.paneIds.length >= 4) {
        showToast('单个标签页最多支持 4 个分屏窗格');
        return;
      }
      const source = sessions[activeTab.activePaneId];
      if (source?.kind === 'ssh' && source.hostId) {
        const host = hosts.find((h) => h.id === source.hostId);
        if (host) {
          const cloned: TerminalSession = {
            id: makeId('ssh'),
            kind: 'ssh',
            title: host.name,
            subtitle: `${host.username}@${host.host}:${host.port}`,
            status: 'connecting',
            hostId: host.id,
            color: host.color,
          };
          openSession(cloned, activeTab.id, direction);
          return;
        }
      }
      handleOpenLocalShell(source?.shellType || 'powershell', true, direction);
    },
    [activeTab, sessions, hosts, openSession, handleOpenLocalShell, showToast]
  );

  const writeToSession = useCallback(
    (sessionId: string, data: string) => {
      const s = sessions[sessionId];
      if (!s || s.status !== 'connected') return;
      if (s.kind === 'ssh') window.liteterm.ssh.write(sessionId, data);
      else window.liteterm.local.write(sessionId, data);
    },
    [sessions]
  );

  const handleUserInput = useCallback(
    (tabId: string, sessionId: string, data: string) => {
      const tab = tabs.find((t) => t.id === tabId);
      if (tab?.broadcast && tab.paneIds.length > 1) {
        for (const pid of tab.paneIds) {
          writeToSession(pid, data);
        }
      } else {
        writeToSession(sessionId, data);
      }
    },
    [tabs, writeToSession]
  );

  const handleSendSnippet = useCallback(
    (command: string, autoEnter: boolean) => {
      if (!activeTab) return;
      const payload = autoEnter ? `${command}\r` : command;
      if (activeTab.broadcast && activeTab.paneIds.length > 1) {
        for (const pid of activeTab.paneIds) {
          writeToSession(pid, payload);
        }
      } else {
        writeToSession(activeTab.activePaneId, payload);
      }
    },
    [activeTab, writeToSession]
  );

  const handleReconnect = useCallback(
    (sessionId: string) => {
      const s = sessions[sessionId];
      if (!s) return;
      setSessions((prev) => ({
        ...prev,
        [sessionId]: { ...s, status: 'connecting', statusMessage: undefined },
      }));
      startSessionBackend(s);
    },
    [sessions, startSessionBackend]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        handleOpenLocalShell('powershell');
      } else if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'w') {
        if (activeTabId) {
          e.preventDefault();
          handleCloseTab(activeTabId);
        }
      } else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarOpen((v) => !v);
      } else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSftpOpen((v) => !v);
      } else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setRightDrawerTab((prev) => (prev === 'monitor' ? null : 'monitor'));
      } else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setRightDrawerTab((prev) => (prev === 'snippets' ? null : 'snippets'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTabId, handleCloseTab, handleOpenLocalShell]);

  const handleSaveHost = async (input: HostSaveInput) => {
    await window.liteterm.store.saveHost(input);
    const [updatedHosts, updatedGroups] = await Promise.all([
      window.liteterm.store.getHosts(),
      window.liteterm.store.getGroups(),
    ]);
    setHosts(updatedHosts);
    setGroups(updatedGroups);
    showToast(input.id ? '主机配置已更新' : '已添加新主机');
  };

  const handleDeleteHost = async (host: HostPublic) => {
    if (!window.confirm(`确定删除主机 "${host.name}" (${host.host}) 吗？`)) return;
    await window.liteterm.store.deleteHost(host.id);
    setHosts(await window.liteterm.store.getHosts());
    showToast('已删除主机');
  };

  const handleAddGroup = async (name: string) => {
    const updated = await window.liteterm.store.addGroup(name);
    setGroups(updated);
  };

  const handleSaveSnippet = async (item: Omit<SnippetItem, 'id'> & { id?: string }) => {
    await window.liteterm.store.saveSnippet(item);
    setSnippets(await window.liteterm.store.getSnippets());
    showToast('命令片段已保存');
  };

  const handleDeleteSnippet = async (id: string) => {
    await window.liteterm.store.deleteSnippet(id);
    setSnippets(await window.liteterm.store.getSnippets());
  };

  const handleSaveSettings = async (partial: Partial<AppSettings>) => {
    const updated = await window.liteterm.store.saveSettings(partial);
    setSettings(updated);
  };

  return (
    <div className="app-shell">
      <TitleBar
        tabs={tabs}
        activeTabId={activeTabId}
        sessions={sessions}
        sidebarOpen={sidebarOpen}
        sftpOpen={sftpOpen}
        rightDrawerTab={rightDrawerTab}
        appTheme={settings.appTheme}
        isMaximized={isMaximized}
        onSelectTab={setActiveTabId}
        onCloseTab={handleCloseTab}
        onNewLocalTab={() => handleOpenLocalShell('powershell')}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        onToggleSftp={() => setSftpOpen((v) => !v)}
        onToggleRightDrawer={(tab) =>
          setRightDrawerTab((prev) => (prev === tab ? null : tab))
        }
        onSplitPane={handleSplitActiveTab}
        onToggleBroadcast={() => {
          if (!activeTabId) return;
          setTabs((prev) =>
            prev.map((t) => (t.id === activeTabId ? { ...t, broadcast: !t.broadcast } : t))
          );
        }}
        onToggleTheme={() => {
          const nextId = settings.appTheme === 'dark' ? 'catppuccin-latte' : 'obsidian-frost';
          const nextMode = settings.appTheme === 'dark' ? 'light' : 'dark';
          void handleSaveSettings({
            appTheme: nextMode,
            uiTheme: nextId,
            ...(settings.syncTerminalTheme ? { terminalTheme: nextId } : {}),
          });
        }}
        onOpenThemePicker={() => setThemePickerOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <div className="app-body">
        {sidebarOpen && (
          <Sidebar
            hosts={hosts}
            groups={groups}
            hasActiveTab={Boolean(activeTabId)}
            onConnectHost={(h) => handleConnectHost(h, false)}
            onConnectHostInSplit={(h) => handleConnectHost(h, true)}
            onAddHost={() => setHostModal({ open: true, host: null })}
            onEditHost={(h) => setHostModal({ open: true, host: h })}
            onDeleteHost={(h) => void handleDeleteHost(h)}
            onAddGroup={(name) => void handleAddGroup(name)}
            onOpenLocalShell={(sh) => handleOpenLocalShell(sh)}
          />
        )}

        <div className="workspace-area">
          <div className="workspace-main-row">
            <div className="terminal-stage">
              {tabs.length === 0 ? (
                <WelcomeView
                  hosts={hosts}
                  onQuickConnect={handleQuickConnect}
                  onConnectHost={(h) => handleConnectHost(h, false)}
                  onAddHost={() => setHostModal({ open: true, host: null })}
                  onOpenLocalShell={(sh) => handleOpenLocalShell(sh)}
                />
              ) : (
                tabs.map((tab) => (
                  <SplitContainer
                    key={tab.id}
                    tab={tab}
                    sessions={sessions}
                    settings={settings}
                    isVisible={tab.id === activeTabId}
                    onFocusPane={(tid, sid) =>
                      setTabs((prev) =>
                        prev.map((t) => (t.id === tid ? { ...t, activePaneId: sid } : t))
                      )
                    }
                    onUserInput={handleUserInput}
                    onReconnect={handleReconnect}
                    onClosePane={handleClosePane}
                    onDisableBroadcast={(tid) =>
                      setTabs((prev) =>
                        prev.map((t) => (t.id === tid ? { ...t, broadcast: false } : t))
                      )
                    }
                  />
                ))
              )}

              {sftpOpen && (
                <SftpPanel
                  session={activeSession}
                  onClose={() => setSftpOpen(false)}
                  onNotify={showToast}
                />
              )}
            </div>

            {rightDrawerTab && (
              <aside className="right-drawer">
                <div className="drawer-tabs">
                  <button
                    className={`drawer-tab ${rightDrawerTab === 'monitor' ? 'active' : ''}`}
                    onClick={() => setRightDrawerTab('monitor')}
                  >
                    <Activity size={13} /> 状态监控
                  </button>
                  <button
                    className={`drawer-tab ${rightDrawerTab === 'snippets' ? 'active' : ''}`}
                    onClick={() => setRightDrawerTab('snippets')}
                  >
                    <Code2 size={13} /> 快捷命令
                  </button>
                </div>
                <div className="drawer-body">
                  {rightDrawerTab === 'monitor' ? (
                    <MonitorPanel session={activeSession} />
                  ) : (
                    <SnippetsPanel
                      snippets={snippets}
                      canSend={Boolean(activeSession && activeSession.status === 'connected')}
                      isBroadcast={Boolean(activeTab?.broadcast && (activeTab?.paneIds.length || 0) > 1)}
                      onSendCommand={handleSendSnippet}
                      onSaveSnippet={handleSaveSnippet}
                      onDeleteSnippet={handleDeleteSnippet}
                    />
                  )}
                </div>
              </aside>
            )}
          </div>
        </div>
      </div>

      <footer className="statusbar">
        <div className="statusbar-group">
          {activeSession ? (
            <>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span className={`status-dot ${activeSession.status}`} />
                <strong>{activeSession.title}</strong>
              </span>
              <span>{activeSession.subtitle}</span>
              {activeTab?.broadcast && activeTab.paneIds.length > 1 && (
                <span style={{ color: 'var(--orange)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Radio size={11} /> 广播输入中 ({activeTab.paneIds.length} 窗格)
                </span>
              )}
            </>
          ) : (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Terminal size={12} /> LiteTerm 就绪 · 已保存 {hosts.length} 台主机
            </span>
          )}
        </div>
        <div className="statusbar-group">
          <span>字号 {settings.fontSize}px</span>
          <button
            type="button"
            className="statusbar-theme-btn"
            title="点击切换主题皮肤"
            onClick={() => setThemePickerOpen(true)}
          >
            <Palette size={11} />
            <span>{APP_THEMES.find((t) => t.id === settings.uiTheme)?.zhName || settings.uiTheme}</span>
          </button>
          <span>UTF-8</span>
        </div>
      </footer>

      {hostModal.open && (
        <HostModal
          host={hostModal.host}
          groups={groups}
          onClose={() => setHostModal({ open: false, host: null })}
          onSave={handleSaveHost}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onSave={handleSaveSettings}
          onOpenThemePicker={() => setThemePickerOpen(true)}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {themePickerOpen && (
        <ThemePickerModal
          settings={settings}
          onUpdateSettings={handleSaveSettings}
          onClose={() => setThemePickerOpen(false)}
        />
      )}

      {toast && <div className="toast-banner">{toast}</div>}
    </div>
  );
};
