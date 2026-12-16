import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ArrowLeftRight, Code2, Cpu, FileText, History, Radio, Terminal, X } from 'lucide-react';
import {
  AppSettings,
  CommandHistoryItem,
  HostNote,
  HostPublic,
  HostSaveInput,
  LocalShellType,
  McpAuditEntry,
  McpStatus,
  SnippetItem,
  TerminalSession,
  TunnelRule,
  TunnelRuntimeState,
  WorkspaceTab,
} from './types';
import { RightDrawerFeature, TitleBar } from './components/TitleBar';
import { ServerSubTabBar } from './components/ServerSubTabBar';
import { Sidebar } from './components/Sidebar';
import { WelcomeView } from './components/WelcomeView';
import { SplitContainer } from './components/SplitContainer';
import { SftpPanel } from './components/SftpPanel';
import { MonitorPanel } from './components/MonitorPanel';
import { SnippetsPanel } from './components/SnippetsPanel';
import { getSessionHostKey, NotesPanel } from './components/NotesPanel';
import { TunnelsPanel } from './components/TunnelsPanel';
import { HistoryPanel } from './components/HistoryPanel';
import { HostModal } from './components/HostModal';
import { SshConfigImportModal } from './components/SshConfigImportModal';
import { SettingsModal } from './components/SettingsModal';
import { McpModal } from './components/McpModal';
import { terminalBus } from './utils/terminalBus';
import { applyAppThemeToDocument } from './themes/themes';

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

interface LayoutSizes {
  sidebarWidth: number;
  rightDrawerWidth: number;
  sftpHeight: number;
}

const DEFAULT_LAYOUT: LayoutSizes = {
  sidebarWidth: 260,
  rightDrawerWidth: 310,
  sftpHeight: 270,
};

function loadLayoutSizes(): LayoutSizes {
  try {
    const raw = localStorage.getItem('liteterm:layout');
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LayoutSizes>;
      return {
        sidebarWidth: Math.min(520, Math.max(180, Number(parsed.sidebarWidth) || DEFAULT_LAYOUT.sidebarWidth)),
        rightDrawerWidth: Math.min(540, Math.max(240, Number(parsed.rightDrawerWidth) || DEFAULT_LAYOUT.rightDrawerWidth)),
        sftpHeight: Math.min(600, Math.max(140, Number(parsed.sftpHeight) || DEFAULT_LAYOUT.sftpHeight)),
      };
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_LAYOUT };
}

export const App: React.FC = () => {
  const [hosts, setHosts] = useState<HostPublic[]>([]);
  const [groups, setGroups] = useState<string[]>(['默认分组']);
  const [snippets, setSnippets] = useState<SnippetItem[]>([]);
  const [notes, setNotes] = useState<HostNote[]>([]);
  const [tunnels, setTunnels] = useState<TunnelRule[]>([]);
  const [tunnelStates, setTunnelStates] = useState<TunnelRuntimeState[]>([]);
  const [localHistory, setLocalHistory] = useState<CommandHistoryItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const cmdBufferRef = useRef<Record<string, string>>({});
  const lastActiveTabByServerRef = useRef<Record<string, string>>({});
  const serverTabCounterRef = useRef<Record<string, number>>({});

  const [sessions, setSessions] = useState<Record<string, TerminalSession>>({});
  const [tabs, setTabs] = useState<WorkspaceTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sftpOpen, setSftpOpen] = useState(false);
  const [rightDrawerTab, setRightDrawerTab] = useState<RightDrawerFeature>(null);
  const [isMaximized, setIsMaximized] = useState(false);

  const [layout, setLayout] = useState<LayoutSizes>(loadLayoutSizes);
  const [resizingTarget, setResizingTarget] = useState<'sidebar' | 'right' | 'sftp' | null>(null);

  const [hostModal, setHostModal] = useState<{ open: boolean; host: HostPublic | null }>({
    open: false,
    host: null,
  });
  const [sshImportOpen, setSshImportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mcpOpen, setMcpOpen] = useState(false);
  const [mcpStatus, setMcpStatus] = useState<McpStatus | null>(null);
  const [mcpLogs, setMcpLogs] = useState<McpAuditEntry[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Persist layout panel sizes
  useEffect(() => {
    try {
      localStorage.setItem('liteterm:layout', JSON.stringify(layout));
    } catch {
      // ignore
    }
  }, [layout]);

  const startPanelResize = useCallback(
    (target: 'sidebar' | 'right' | 'sftp', e: React.MouseEvent) => {
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const startVal =
        target === 'sidebar'
          ? layout.sidebarWidth
          : target === 'right'
          ? layout.rightDrawerWidth
          : layout.sftpHeight;

      setResizingTarget(target);
      const prevCursor = document.body.style.cursor;
      const prevSelect = document.body.style.userSelect;
      document.body.style.cursor = target === 'sftp' ? 'row-resize' : 'col-resize';
      document.body.style.userSelect = 'none';

      let rafId = 0;
      const onMouseMove = (ev: MouseEvent) => {
        cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          if (target === 'sidebar') {
            const next = Math.min(520, Math.max(180, startVal + (ev.clientX - startX)));
            setLayout((prev) => ({ ...prev, sidebarWidth: next }));
          } else if (target === 'right') {
            const next = Math.min(540, Math.max(240, startVal + (startX - ev.clientX)));
            setLayout((prev) => ({ ...prev, rightDrawerWidth: next }));
          } else {
            const maxH = Math.max(260, Math.floor(window.innerHeight * 0.65));
            const next = Math.min(maxH, Math.max(140, startVal + (startY - ev.clientY)));
            setLayout((prev) => ({ ...prev, sftpHeight: next }));
          }
        });
      };

      const onMouseUp = () => {
        cancelAnimationFrame(rafId);
        setResizingTarget(null);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    },
    [layout]
  );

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
      window.liteterm.store.getNotes(),
      window.liteterm.store.getTunnels(),
      window.liteterm.tunnels.getStates(),
      window.liteterm.store.getHistory(),
      window.liteterm.store.getSettings(),
      window.liteterm.window.isMaximized(),
      window.liteterm.mcp.getStatus(),
      window.liteterm.mcp.getLogs(),
    ]).then(([h, g, sn, nt, tn, tnStates, hist, st, max, mcpSt, logs]) => {
      setHosts(h);
      setGroups(g);
      setSnippets(sn);
      setNotes(nt);
      setTunnels(tn);
      setTunnelStates(tnStates);
      setLocalHistory(hist);
      setSettings(st);
      setIsMaximized(max);
      setMcpStatus(mcpSt);
      setMcpLogs(logs);
    });

    const unsubMax = window.liteterm.window.onMaximizedChange(setIsMaximized);
    const unsubMcpStatus = window.liteterm.mcp.onStatusChange(setMcpStatus);
    const unsubMcpAudit = window.liteterm.mcp.onAuditLog((entry) => {
      setMcpLogs((prev) => [entry, ...prev].slice(0, 200));
    });
    const unsubTunnels = window.liteterm.tunnels.onStateChange(setTunnelStates);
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
      unsubMcpStatus();
      unsubMcpAudit();
      unsubTunnels();
      unsubStatus();
    };
  }, []);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || null,
    [tabs, activeTabId]
  );

  const activeServerTabs = useMemo(() => {
    if (!activeTab) return [];
    return tabs.filter((t) => t.serverKey === activeTab.serverKey);
  }, [tabs, activeTab]);

  useEffect(() => {
    if (activeTab) {
      lastActiveTabByServerRef.current[activeTab.serverKey] = activeTab.id;
    }
  }, [activeTab]);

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
        const serverKey =
          session.kind === 'local'
            ? 'local'
            : session.hostId || `quick:${session.subtitle}`;
        const serverTitle = session.kind === 'local' ? '本地终端' : session.title;
        const nextNum = (serverTabCounterRef.current[serverKey] || 0) + 1;
        serverTabCounterRef.current[serverKey] = nextNum;
        const subTitle =
          session.kind === 'local' ? `${session.title} ${nextNum}` : `终端 ${nextNum}`;

        const newTab: WorkspaceTab = {
          id: tabId,
          serverKey,
          serverTitle,
          serverColor: session.color,
          title: subTitle,
          layout: 'single',
          paneIds: [session.id],
          activePaneId: session.id,
          broadcast: false,
        };
        setTabs((prev) => [...prev, newTab]);
        setActiveTabId(tabId);
        lastActiveTabByServerRef.current[serverKey] = tabId;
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
          // Prefer staying on another sub-tab of the same server
          const sameServerTabs = next.filter((t) => t.serverKey === tab.serverKey);
          if (sameServerTabs.length > 0) {
            setActiveTabId(sameServerTabs[sameServerTabs.length - 1].id);
          } else {
            setActiveTabId(next.length > 0 ? next[next.length - 1].id : null);
          }
        }
        return next;
      });
    },
    [tabs, activeTabId, disposeSession]
  );

  const handleSelectServer = useCallback(
    (serverKey: string) => {
      const serverTabs = tabs.filter((t) => t.serverKey === serverKey);
      if (serverTabs.length === 0) return;
      const remembered = lastActiveTabByServerRef.current[serverKey];
      const target = serverTabs.find((t) => t.id === remembered) || serverTabs[serverTabs.length - 1];
      setActiveTabId(target.id);
    },
    [tabs]
  );

  const handleCloseServer = useCallback(
    (serverKey: string) => {
      const toClose = tabs.filter((t) => t.serverKey === serverKey);
      if (toClose.length === 0) return;
      for (const t of toClose) {
        for (const pid of t.paneIds) {
          disposeSession(pid);
        }
      }
      delete lastActiveTabByServerRef.current[serverKey];
      setTabs((prev) => {
        const next = prev.filter((t) => t.serverKey !== serverKey);
        if (toClose.some((t) => t.id === activeTabId)) {
          setActiveTabId(next.length > 0 ? next[next.length - 1].id : null);
        }
        return next;
      });
    },
    [tabs, activeTabId, disposeSession]
  );

  const handleRenameTab = useCallback((tabId: string, newTitle: string) => {
    setTabs((prev) =>
      prev.map((t) => (t.id === tabId ? { ...t, title: newTitle } : t))
    );
  }, []);

  const handleNewSubTabForActiveServer = useCallback(() => {
    if (!activeTab) return;
    if (activeTab.serverKey === 'local') {
      handleOpenLocalShell(activeSession?.shellType || 'powershell', false);
      return;
    }
    const savedHost = hosts.find((h) => h.id === activeTab.serverKey);
    if (savedHost) {
      handleConnectHost(savedHost, false);
      return;
    }
    if (activeSession?.quickConnect) {
      handleQuickConnect(activeSession.quickConnect);
    }
  }, [activeTab, activeSession, hosts, handleOpenLocalShell, handleConnectHost, handleQuickConnect]);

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

  const recordCommandHistory = useCallback((sessionId: string, command: string) => {
    const cleaned = command.trim();
    if (!cleaned) return;
    const s = sessions[sessionId];
    const hostKey = getSessionHostKey(s || null);
    void window.liteterm.store.addHistory(hostKey, cleaned).then((added) => {
      if (added) {
        setLocalHistory((prev) => [
          added,
          ...prev.filter((h) => !(h.hostKey === hostKey && h.command === cleaned)),
        ]);
      }
    });
  }, [sessions]);

  const trackTypedCommand = useCallback(
    (sessionId: string, data: string) => {
      // Ignore ANSI escape sequences (arrows, home/end, etc.)
      if (data.startsWith('\x1b')) return;
      let buf = cmdBufferRef.current[sessionId] || '';
      for (let i = 0; i < data.length; i++) {
        const ch = data[i];
        if (ch === '\r' || ch === '\n') {
          if (buf.trim()) {
            recordCommandHistory(sessionId, buf);
          }
          buf = '';
        } else if (ch === '\x7f' || ch === '\b') {
          buf = buf.slice(0, -1);
        } else if (ch === '\x03' || ch === '\x15') {
          buf = '';
        } else if (ch >= ' ') {
          buf += ch;
        }
      }
      cmdBufferRef.current[sessionId] = buf.slice(-1000);
    },
    [recordCommandHistory]
  );

  const handleUserInput = useCallback(
    (tabId: string, sessionId: string, data: string) => {
      const tab = tabs.find((t) => t.id === tabId);
      if (tab?.broadcast && tab.paneIds.length > 1) {
        for (const pid of tab.paneIds) {
          writeToSession(pid, data);
          trackTypedCommand(pid, data);
        }
      } else {
        writeToSession(sessionId, data);
        trackTypedCommand(sessionId, data);
      }
    },
    [tabs, writeToSession, trackTypedCommand]
  );

  const handleSendSnippet = useCallback(
    (command: string, autoEnter: boolean) => {
      if (!activeTab) return;
      const payload = autoEnter ? `${command}\r` : command;
      if (activeTab.broadcast && activeTab.paneIds.length > 1) {
        for (const pid of activeTab.paneIds) {
          writeToSession(pid, payload);
          if (autoEnter) recordCommandHistory(pid, command);
        }
      } else {
        writeToSession(activeTab.activePaneId, payload);
        if (autoEnter) recordCommandHistory(activeTab.activePaneId, command);
      }
    },
    [activeTab, writeToSession, recordCommandHistory]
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
      } else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setRightDrawerTab((prev) => (prev === 'notes' ? null : 'notes'));
      } else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setRightDrawerTab((prev) => (prev === 'tunnels' ? null : 'tunnels'));
      } else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        setRightDrawerTab((prev) => (prev === 'history' ? null : 'history'));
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

  const handleImportSshConfigHosts = async (inputs: HostSaveInput[]) => {
    for (const input of inputs) {
      await window.liteterm.store.saveHost(input);
    }
    const [updatedHosts, updatedGroups] = await Promise.all([
      window.liteterm.store.getHosts(),
      window.liteterm.store.getGroups(),
    ]);
    setHosts(updatedHosts);
    setGroups(updatedGroups);
    showToast(`已成功导入 ${inputs.length} 台 SSH 主机`);
  };

  const handleClearLocalHistory = async (hostKey: string) => {
    await window.liteterm.store.clearHistory(hostKey);
    setLocalHistory(await window.liteterm.store.getHistory());
    showToast('已清空本机命令记录');
  };

  const handleDeleteHost = async (host: HostPublic) => {
    if (!window.confirm(`确定删除主机 "${host.name}" (${host.host}) 吗？`)) return;
    await window.liteterm.store.deleteHost(host.id);
    setHosts(await window.liteterm.store.getHosts());
    showToast('已删除主机');
  };

  const handleMoveHost = async (hostId: string, targetGroup: string, beforeHostId?: string) => {
    const updated = await window.liteterm.store.moveHost(hostId, targetGroup, beforeHostId);
    setHosts(updated);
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

  const handleSaveNote = async (
    note: Omit<HostNote, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => {
    const saved = await window.liteterm.store.saveNote(note);
    setNotes(await window.liteterm.store.getNotes());
    return saved;
  };

  const handleDeleteNote = async (id: string) => {
    await window.liteterm.store.deleteNote(id);
    setNotes(await window.liteterm.store.getNotes());
    showToast('已删除笔记');
  };

  const handleSaveTunnel = async (rule: Omit<TunnelRule, 'id' | 'createdAt'> & { id?: string }) => {
    await window.liteterm.store.saveTunnel(rule);
    setTunnels(await window.liteterm.store.getTunnels());
    showToast('端口映射规则已保存');
  };

  const handleDeleteTunnel = async (id: string) => {
    await window.liteterm.store.deleteTunnel(id);
    setTunnels(await window.liteterm.store.getTunnels());
    showToast('已删除端口映射规则');
  };

  const handleStartTunnel = async (sessionId: string, ruleId: string) => {
    try {
      await window.liteterm.tunnels.start(sessionId, ruleId);
      showToast('端口映射已启动');
    } catch (err) {
      showToast(`启动映射失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleStopTunnel = async (ruleId: string) => {
    await window.liteterm.tunnels.stop(ruleId);
    showToast('端口映射已停止');
  };

  const runningTunnelsCount = useMemo(
    () => tunnelStates.filter((s) => s.status === 'running').length,
    [tunnelStates]
  );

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
        isMaximized={isMaximized}
        mcpRunning={Boolean(mcpStatus?.running)}
        runningTunnelsCount={runningTunnelsCount}
        onSelectServer={handleSelectServer}
        onCloseServer={handleCloseServer}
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
        onOpenMcp={() => setMcpOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <div className="app-body">
        {sidebarOpen && (
          <>
            <Sidebar
              width={layout.sidebarWidth}
              hosts={hosts}
              groups={groups}
              hasActiveTab={Boolean(activeTabId)}
              onConnectHost={(h) => handleConnectHost(h, false)}
              onConnectHostInSplit={(h) => handleConnectHost(h, true)}
              onAddHost={() => setHostModal({ open: true, host: null })}
              onImportSshConfig={() => setSshImportOpen(true)}
              onEditHost={(h) => setHostModal({ open: true, host: h })}
              onDeleteHost={(h) => void handleDeleteHost(h)}
              onMoveHost={(id, g, beforeId) => void handleMoveHost(id, g, beforeId)}
              onAddGroup={(name) => void handleAddGroup(name)}
              onOpenLocalShell={(sh) => handleOpenLocalShell(sh)}
            />
            <div
              className={`resize-handle-v ${resizingTarget === 'sidebar' ? 'active' : ''}`}
              title="拖动调整侧边栏宽度（双击恢复默认）"
              onMouseDown={(e) => startPanelResize('sidebar', e)}
              onDoubleClick={() =>
                setLayout((prev) => ({ ...prev, sidebarWidth: DEFAULT_LAYOUT.sidebarWidth }))
              }
            />
          </>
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
                <>
                  {activeTab && (
                    <ServerSubTabBar
                      serverTitle={activeTab.serverTitle}
                      serverSubtitle={activeSession?.subtitle || activeTab.serverTitle}
                      serverTabs={activeServerTabs}
                      activeTabId={activeTab.id}
                      sessions={sessions}
                      onSelectTab={setActiveTabId}
                      onCloseTab={handleCloseTab}
                      onRenameTab={handleRenameTab}
                      onNewSubTab={handleNewSubTabForActiveServer}
                    />
                  )}
                  {tabs.map((tab) => (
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
                  ))}
                </>
              )}

              {sftpOpen && (
                <>
                  <div
                    className={`resize-handle-h ${resizingTarget === 'sftp' ? 'active' : ''}`}
                    title="拖动调整 SFTP 面板高度（双击恢复默认）"
                    onMouseDown={(e) => startPanelResize('sftp', e)}
                    onDoubleClick={() =>
                      setLayout((prev) => ({ ...prev, sftpHeight: DEFAULT_LAYOUT.sftpHeight }))
                    }
                  />
                  <SftpPanel
                    height={layout.sftpHeight}
                    session={activeSession}
                    onClose={() => setSftpOpen(false)}
                    onNotify={showToast}
                  />
                </>
              )}
            </div>

            {rightDrawerTab && (
              <>
                <div
                  className={`resize-handle-v ${resizingTarget === 'right' ? 'active' : ''}`}
                  title="拖动调整右侧面板宽度（双击恢复默认）"
                  onMouseDown={(e) => startPanelResize('right', e)}
                  onDoubleClick={() =>
                    setLayout((prev) => ({ ...prev, rightDrawerWidth: DEFAULT_LAYOUT.rightDrawerWidth }))
                  }
                />
                <aside className="right-drawer" style={{ width: layout.rightDrawerWidth }}>
                  <div className="drawer-header">
                    <div className="drawer-header-title">
                      {rightDrawerTab === 'monitor' ? (
                        <>
                          <Activity size={14} color="var(--accent)" />
                          <span>服务器状态监控</span>
                        </>
                      ) : rightDrawerTab === 'snippets' ? (
                        <>
                          <Code2 size={14} color="var(--accent)" />
                          <span>快捷指令</span>
                        </>
                      ) : rightDrawerTab === 'notes' ? (
                        <>
                          <FileText size={14} color="var(--accent)" />
                          <span>主机笔记</span>
                        </>
                      ) : rightDrawerTab === 'history' ? (
                        <>
                          <History size={14} color="var(--accent)" />
                          <span>历史命令</span>
                        </>
                      ) : (
                        <>
                          <ArrowLeftRight size={14} color="var(--accent)" />
                          <span>端口映射</span>
                        </>
                      )}
                    </div>
                    <button
                      className="icon-btn"
                      style={{ width: 24, height: 24 }}
                      title="关闭右侧边栏"
                      onClick={() => setRightDrawerTab(null)}
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <div className="drawer-body">
                    {rightDrawerTab === 'monitor' ? (
                      <MonitorPanel session={activeSession} />
                    ) : rightDrawerTab === 'snippets' ? (
                      <SnippetsPanel
                        snippets={snippets}
                        canSend={Boolean(activeSession && activeSession.status === 'connected')}
                        isBroadcast={Boolean(activeTab?.broadcast && (activeTab?.paneIds.length || 0) > 1)}
                        onSendCommand={handleSendSnippet}
                        onSaveSnippet={handleSaveSnippet}
                        onDeleteSnippet={handleDeleteSnippet}
                      />
                    ) : rightDrawerTab === 'notes' ? (
                      <NotesPanel
                        session={activeSession}
                        hosts={hosts}
                        notes={notes}
                        canSendToTerminal={Boolean(activeSession && activeSession.status === 'connected')}
                        onSaveNote={handleSaveNote}
                        onDeleteNote={handleDeleteNote}
                        onSendToTerminal={(text) => handleSendSnippet(text, false)}
                        onNotify={showToast}
                      />
                    ) : rightDrawerTab === 'history' ? (
                      <HistoryPanel
                        session={activeSession}
                        localHistory={localHistory}
                        snippets={snippets}
                        canSend={Boolean(activeSession && activeSession.status === 'connected')}
                        isBroadcast={Boolean(activeTab?.broadcast && (activeTab?.paneIds.length || 0) > 1)}
                        onSendCommand={handleSendSnippet}
                        onSaveSnippet={handleSaveSnippet}
                        onClearLocalHistory={handleClearLocalHistory}
                        onNotify={showToast}
                      />
                    ) : (
                      <TunnelsPanel
                        session={activeSession}
                        hosts={hosts}
                        tunnels={tunnels}
                        runtimeStates={tunnelStates}
                        onSaveTunnel={handleSaveTunnel}
                        onDeleteTunnel={handleDeleteTunnel}
                        onStartTunnel={handleStartTunnel}
                        onStopTunnel={handleStopTunnel}
                        onNotify={showToast}
                      />
                    )}
                  </div>
                </aside>
              </>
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
          <button
            type="button"
            className="statusbar-theme-btn"
            title="打开 MCP 服务中心"
            onClick={() => setMcpOpen(true)}
            style={mcpStatus?.running ? { color: 'var(--green)' } : undefined}
          >
            <Cpu size={11} />
            <span>{mcpStatus?.running ? `MCP :${mcpStatus.config.port}` : 'MCP 未启动'}</span>
          </button>
          <span>字号 {settings.fontSize}px</span>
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

      {sshImportOpen && (
        <SshConfigImportModal
          existingHosts={hosts}
          groups={groups}
          onImport={handleImportSshConfigHosts}
          onClose={() => setSshImportOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onSave={handleSaveSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {mcpOpen && mcpStatus && (
        <McpModal
          status={mcpStatus}
          logs={mcpLogs}
          hosts={hosts}
          onStart={async () => {
            const st = await window.liteterm.mcp.start();
            setMcpStatus(st);
            showToast(`MCP 服务已启动: ${st.url}`);
          }}
          onStop={async () => {
            const st = await window.liteterm.mcp.stop();
            setMcpStatus(st);
            showToast('MCP 服务已停止');
          }}
          onUpdateConfig={async (partial) => {
            const st = await window.liteterm.mcp.updateConfig(partial);
            setMcpStatus(st);
          }}
          onRegenerateToken={async () => {
            const st = await window.liteterm.mcp.regenerateToken();
            setMcpStatus(st);
            showToast('已重新生成 Bearer Token');
          }}
          onClearLogs={async () => {
            await window.liteterm.mcp.clearLogs();
            setMcpLogs([]);
          }}
          onNotify={showToast}
          onClose={() => setMcpOpen(false)}
        />
      )}

      {toast && <div className="toast-banner">{toast}</div>}
    </div>
  );
};
