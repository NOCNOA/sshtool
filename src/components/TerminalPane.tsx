import React, { useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { SearchAddon } from '@xterm/addon-search';
import { WebLinksAddon } from '@xterm/addon-web-links';
import '@xterm/xterm/css/xterm.css';
import { ChevronDown, ChevronUp, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { AppSettings, TerminalSession } from '../types';
import { getTerminalTheme } from '../themes/terminalThemes';
import { terminalBus } from '../utils/terminalBus';

interface TerminalPaneProps {
  session: TerminalSession;
  settings: AppSettings;
  isActive: boolean;
  isVisible: boolean;
  showPaneHeader: boolean;
  canClosePane: boolean;
  onFocus: () => void;
  onUserInput: (sessionId: string, data: string) => void;
  onReconnect: (sessionId: string) => void;
  onClosePane: (sessionId: string) => void;
  onReadyDimensions?: (sessionId: string, cols: number, rows: number) => void;
}

export const TerminalPane: React.FC<TerminalPaneProps> = ({
  session,
  settings,
  isActive,
  isVisible,
  showPaneHeader,
  canClosePane,
  onFocus,
  onUserInput,
  onReconnect,
  onClosePane,
  onReadyDimensions,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const searchRef = useRef<SearchAddon | null>(null);
  const onUserInputRef = useRef(onUserInput);
  const settingsRef = useRef(settings);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    onUserInputRef.current = onUserInput;
  }, [onUserInput]);

  useEffect(() => {
    settingsRef.current = settings;
    const term = termRef.current;
    if (!term) return;
    term.options.fontSize = settings.fontSize;
    term.options.fontFamily = settings.fontFamily;
    term.options.scrollback = settings.scrollback;
    term.options.theme = getTerminalTheme(settings.terminalTheme);
    try {
      fitRef.current?.fit();
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const term = new Terminal({
      cursorBlink: true,
      cursorStyle: 'bar',
      fontSize: settingsRef.current.fontSize,
      fontFamily: settingsRef.current.fontFamily,
      scrollback: settingsRef.current.scrollback,
      theme: getTerminalTheme(settingsRef.current.terminalTheme),
      allowProposedApi: true,
    });

    const fitAddon = new FitAddon();
    const searchAddon = new SearchAddon();
    const webLinksAddon = new WebLinksAddon();

    term.loadAddon(fitAddon);
    term.loadAddon(searchAddon);
    term.loadAddon(webLinksAddon);
    term.open(container);

    termRef.current = term;
    fitRef.current = fitAddon;
    searchRef.current = searchAddon;

    const syncResize = () => {
      if (!container.offsetWidth || !container.offsetHeight) return;
      try {
        fitAddon.fit();
        const cols = term.cols;
        const rows = term.rows;
        if (cols > 0 && rows > 0) {
          if (session.kind === 'ssh') {
            window.liteterm.ssh.resize(session.id, cols, rows);
          } else {
            window.liteterm.local.resize(session.id, cols, rows);
          }
        }
      } catch {
        // ignore layout transitions
      }
    };

    // Initial fit
    requestAnimationFrame(() => {
      syncResize();
      onReadyDimensions?.(session.id, term.cols || 100, term.rows || 30);
    });

    // Keyboard shortcuts inside terminal
    term.attachCustomKeyEventHandler((ev) => {
      if (ev.type !== 'keydown') return true;

      // Ctrl+F -> open terminal search
      if (ev.ctrlKey && !ev.shiftKey && ev.key.toLowerCase() === 'f') {
        ev.preventDefault();
        setSearchOpen(true);
        setTimeout(() => searchInputRef.current?.focus(), 30);
        return false;
      }

      // Ctrl+C with selection -> copy; without selection -> pass SIGINT
      if (ev.ctrlKey && !ev.shiftKey && ev.key.toLowerCase() === 'c') {
        const sel = term.getSelection();
        if (sel) {
          void navigator.clipboard.writeText(sel);
          term.clearSelection();
          return false;
        }
        return true;
      }

      // Ctrl+Shift+C -> copy
      if (ev.ctrlKey && ev.shiftKey && ev.key.toLowerCase() === 'c') {
        const sel = term.getSelection();
        if (sel) void navigator.clipboard.writeText(sel);
        return false;
      }

      // Ctrl+V or Ctrl+Shift+V -> paste
      if (ev.ctrlKey && ev.key.toLowerCase() === 'v') {
        ev.preventDefault();
        void navigator.clipboard.readText().then((text) => {
          if (text) onUserInputRef.current(session.id, text);
        });
        return false;
      }

      return true;
    });

    const dataDisposable = term.onData((data) => {
      onUserInputRef.current(session.id, data);
    });

    const selectionDisposable = term.onSelectionChange(() => {
      if (settingsRef.current.copyOnSelect) {
        const sel = term.getSelection();
        if (sel) {
          void navigator.clipboard.writeText(sel);
        }
      }
    });

    const unsubscribeBus = terminalBus.subscribe(session.id, (chunk) => {
      term.write(chunk);
    });

    let rafId = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(syncResize);
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      unsubscribeBus();
      dataDisposable.dispose();
      selectionDisposable.dispose();
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
      searchRef.current = null;
    };
  }, [session.id, session.kind]);

  // Refit & focus when tab becomes visible or active
  useEffect(() => {
    if (isVisible && fitRef.current && termRef.current) {
      const id = requestAnimationFrame(() => {
        try {
          fitRef.current?.fit();
          const cols = termRef.current?.cols || 100;
          const rows = termRef.current?.rows || 30;
          if (session.kind === 'ssh') {
            window.liteterm.ssh.resize(session.id, cols, rows);
          } else {
            window.liteterm.local.resize(session.id, cols, rows);
          }
          if (isActive) {
            termRef.current?.focus();
          }
        } catch {
          // ignore
        }
      });
      return () => cancelAnimationFrame(id);
    }
  }, [isVisible, isActive, session.id, session.kind]);

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const term = termRef.current;
    if (!term) return;
    const sel = term.getSelection();
    if (sel) {
      void navigator.clipboard.writeText(sel);
      term.clearSelection();
      return;
    }
    if (settings.rightClickPaste) {
      void navigator.clipboard.readText().then((text) => {
        if (text) onUserInputRef.current(session.id, text);
      });
    }
  };

  const handleClear = () => {
    termRef.current?.clear();
  };

  const termBg = getTerminalTheme(settings.terminalTheme).background || '#131620';

  return (
    <div
      className={`split-pane ${isActive && showPaneHeader ? 'active-pane' : ''}`}
      style={{ background: termBg }}
      onMouseDown={onFocus}
    >
      {showPaneHeader && (
        <div className="pane-header">
          <div className="pane-header-left">
            <span className={`status-dot ${session.status}`} />
            <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{session.title}</span>
            <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>{session.subtitle}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <button
              className="icon-btn"
              style={{ width: 20, height: 20 }}
              title="搜索 (Ctrl+F)"
              onClick={(e) => {
                e.stopPropagation();
                setSearchOpen((v) => !v);
                setTimeout(() => searchInputRef.current?.focus(), 30);
              }}
            >
              <Search size={11} />
            </button>
            <button
              className="icon-btn"
              style={{ width: 20, height: 20 }}
              title="清屏"
              onClick={(e) => {
                e.stopPropagation();
                handleClear();
              }}
            >
              <Trash2 size={11} />
            </button>
            {canClosePane && (
              <button
                className="icon-btn"
                style={{ width: 20, height: 20 }}
                title="关闭此分屏窗格"
                onClick={(e) => {
                  e.stopPropagation();
                  onClosePane(session.id);
                }}
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>
      )}

      <div
        className="terminal-host-container"
        ref={containerRef}
        onContextMenu={handleContextMenu}
      >
        {searchOpen && (
          <div className="terminal-search-bar" onMouseDown={(e) => e.stopPropagation()}>
            <Search size={13} color="var(--text-muted)" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder="搜索终端内容..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (e.target.value) searchRef.current?.findNext(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  if (e.shiftKey) searchRef.current?.findPrevious(searchQuery);
                  else searchRef.current?.findNext(searchQuery);
                } else if (e.key === 'Escape') {
                  setSearchOpen(false);
                  termRef.current?.focus();
                }
              }}
            />
            <button
              className="icon-btn"
              style={{ width: 22, height: 22 }}
              title="上一个"
              onClick={() => searchRef.current?.findPrevious(searchQuery)}
            >
              <ChevronUp size={13} />
            </button>
            <button
              className="icon-btn"
              style={{ width: 22, height: 22 }}
              title="下一个"
              onClick={() => searchRef.current?.findNext(searchQuery)}
            >
              <ChevronDown size={13} />
            </button>
            <button
              className="icon-btn"
              style={{ width: 22, height: 22 }}
              title="关闭搜索"
              onClick={() => {
                setSearchOpen(false);
                termRef.current?.focus();
              }}
            >
              <X size={13} />
            </button>
          </div>
        )}

        {(session.status === 'disconnected' || session.status === 'error') && (
          <div className="terminal-overlay">
            <div style={{ fontSize: 14, fontWeight: 600 }}>
              {session.status === 'error' ? '连接发生错误' : '会话已断开'}
            </div>
            {session.statusMessage && (
              <div style={{ fontSize: 12, color: '#cbd5e1', maxWidth: 380, textAlign: 'center' }}>
                {session.statusMessage}
              </div>
            )}
            <button className="btn btn-primary" onClick={() => onReconnect(session.id)}>
              <RefreshCw size={14} /> 重新连接
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
