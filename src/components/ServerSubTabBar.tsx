import React, { useState } from 'react';
import { Plus, Radio, Terminal, X } from 'lucide-react';
import { TerminalSession, WorkspaceTab } from '../types';

interface ServerSubTabBarProps {
  serverTitle: string;
  serverSubtitle: string;
  serverTabs: WorkspaceTab[];
  activeTabId: string;
  sessions: Record<string, TerminalSession>;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onRenameTab: (tabId: string, newTitle: string) => void;
  onNewSubTab: () => void;
}

export const ServerSubTabBar: React.FC<ServerSubTabBarProps> = ({
  serverTitle,
  serverSubtitle,
  serverTabs,
  activeTabId,
  sessions,
  onSelectTab,
  onCloseTab,
  onRenameTab,
  onNewSubTab,
}) => {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState('');

  const commitRename = () => {
    if (renamingId && renameVal.trim()) {
      onRenameTab(renamingId, renameVal.trim());
    }
    setRenamingId(null);
  };

  return (
    <div className="subtab-bar">
      <div className="subtab-list">
        {serverTabs.map((tab) => {
          const primarySession = sessions[tab.activePaneId] || sessions[tab.paneIds[0]];
          const status = primarySession?.status || 'disconnected';
          const isActive = tab.id === activeTabId;
          const isRenaming = renamingId === tab.id;

          return (
            <div
              key={tab.id}
              className={`subtab-item ${isActive ? 'active' : ''}`}
              onClick={() => onSelectTab(tab.id)}
              onDoubleClick={() => {
                setRenamingId(tab.id);
                setRenameVal(tab.title);
              }}
              onMouseDown={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  onCloseTab(tab.id);
                }
              }}
              title="双击可重命名此子终端窗口，中键可关闭"
            >
              <span className={`status-dot ${status}`} />
              {isRenaming ? (
                <input
                  className="subtab-rename-input"
                  value={renameVal}
                  autoFocus
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setRenameVal(e.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename();
                    if (e.key === 'Escape') setRenamingId(null);
                  }}
                />
              ) : (
                <span className="subtab-title">
                  {tab.title}
                  {tab.paneIds.length > 1 ? ` [${tab.paneIds.length}屏]` : ''}
                </span>
              )}
              {tab.broadcast && tab.paneIds.length > 1 && <Radio size={11} color="var(--orange)" />}
              <button
                className="subtab-close"
                title="关闭此终端窗口"
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(tab.id);
                }}
              >
                <X size={11} />
              </button>
            </div>
          );
        })}

        <button
          className="subtab-add-btn"
          title={`在「${serverTitle}」下再开一个新终端窗口`}
          onClick={onNewSubTab}
        >
          <Plus size={12} />
          <span>新建窗口</span>
        </button>
      </div>

      <div className="subtab-server-meta" title={serverSubtitle}>
        <Terminal size={11} />
        <span>{serverSubtitle}</span>
      </div>
    </div>
  );
};
