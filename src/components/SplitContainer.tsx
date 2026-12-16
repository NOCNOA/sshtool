import React from 'react';
import { Radio, X } from 'lucide-react';
import { AppSettings, TerminalSession, WorkspaceTab } from '../types';
import { TerminalPane } from './TerminalPane';

interface SplitContainerProps {
  tab: WorkspaceTab;
  sessions: Record<string, TerminalSession>;
  settings: AppSettings;
  isVisible: boolean;
  onFocusPane: (tabId: string, sessionId: string) => void;
  onUserInput: (tabId: string, sessionId: string, data: string) => void;
  onReconnect: (sessionId: string) => void;
  onClosePane: (tabId: string, sessionId: string) => void;
  onDisableBroadcast: (tabId: string) => void;
}

export const SplitContainer: React.FC<SplitContainerProps> = ({
  tab,
  sessions,
  settings,
  isVisible,
  onFocusPane,
  onUserInput,
  onReconnect,
  onClosePane,
  onDisableBroadcast,
}) => {
  const showPaneHeader = tab.paneIds.length > 1;
  const gridClass =
    tab.layout === 'horizontal' ? 'split-grid horizontal' : 'split-grid vertical';

  return (
    <div
      style={{
        display: isVisible ? 'flex' : 'none',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0,
        minWidth: 0,
      }}
    >
      {tab.broadcast && tab.paneIds.length > 1 && (
        <div className="broadcast-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Radio size={14} />
            <span>
              <strong>广播输入已开启</strong> — 当前键盘输入与快捷命令将同步发送至本标签页全部{' '}
              {tab.paneIds.length} 个分屏终端
            </span>
          </div>
          <button
            className="btn btn-sm"
            style={{ color: 'var(--orange)', padding: '2px 6px' }}
            onClick={() => onDisableBroadcast(tab.id)}
          >
            <X size={13} /> 关闭广播
          </button>
        </div>
      )}

      <div className={gridClass}>
        {tab.paneIds.map((paneId) => {
          const session = sessions[paneId];
          if (!session) return null;
          return (
            <TerminalPane
              key={paneId}
              session={session}
              settings={settings}
              isActive={tab.activePaneId === paneId}
              isVisible={isVisible}
              showPaneHeader={showPaneHeader}
              canClosePane={tab.paneIds.length > 1}
              onFocus={() => onFocusPane(tab.id, paneId)}
              onUserInput={(sid, data) => onUserInput(tab.id, sid, data)}
              onReconnect={onReconnect}
              onClosePane={(sid) => onClosePane(tab.id, sid)}
            />
          );
        })}
      </div>
    </div>
  );
};
