import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Columns2,
  Edit3,
  FolderPlus,
  Plus,
  Search,
  Server,
  Terminal,
  Trash2,
} from 'lucide-react';
import { HostPublic, LocalShellType } from '../types';

interface SidebarProps {
  hosts: HostPublic[];
  groups: string[];
  hasActiveTab: boolean;
  onConnectHost: (host: HostPublic) => void;
  onConnectHostInSplit: (host: HostPublic) => void;
  onAddHost: () => void;
  onEditHost: (host: HostPublic) => void;
  onDeleteHost: (host: HostPublic) => void;
  onAddGroup: (name: string) => void;
  onOpenLocalShell: (shellType: LocalShellType) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  hosts,
  groups,
  hasActiveTab,
  onConnectHost,
  onConnectHostInSplit,
  onAddHost,
  onEditHost,
  onDeleteHost,
  onAddGroup,
  onOpenLocalShell,
}) => {
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [addingGroup, setAddingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');

  const filteredHosts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return hosts;
    return hosts.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        h.host.toLowerCase().includes(q) ||
        h.username.toLowerCase().includes(q) ||
        h.group.toLowerCase().includes(q)
    );
  }, [hosts, query]);

  const groupedHosts = useMemo(() => {
    const map = new Map<string, HostPublic[]>();
    for (const g of groups) {
      map.set(g, []);
    }
    for (const h of filteredHosts) {
      const g = h.group || '默认分组';
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(h);
    }
    return Array.from(map.entries()).filter(
      ([, list]) => !query.trim() || list.length > 0
    );
  }, [groups, filteredHosts, query]);

  const toggleGroup = (g: string) => {
    setCollapsed((prev) => ({ ...prev, [g]: !prev[g] }));
  };

  const handleCreateGroup = () => {
    const trimmed = newGroupName.trim();
    if (trimmed) {
      onAddGroup(trimmed);
      setNewGroupName('');
    }
    setAddingGroup(false);
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <div className="search-box">
          <Search size={13} />
          <input
            type="text"
            placeholder="搜索主机名 / IP / 分组..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="sidebar-toolbar">
          <button className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={onAddHost}>
            <Plus size={14} /> 新建主机
          </button>
          <button
            className="btn btn-secondary btn-sm"
            title="新建分组"
            onClick={() => setAddingGroup((v) => !v)}
          >
            <FolderPlus size={14} />
          </button>
        </div>

        {addingGroup && (
          <div style={{ display: 'flex', gap: 4 }}>
            <input
              className="form-input"
              style={{ padding: '4px 8px', fontSize: 12 }}
              placeholder="输入分组名称..."
              value={newGroupName}
              autoFocus
              onChange={(e) => setNewGroupName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreateGroup();
                if (e.key === 'Escape') setAddingGroup(false);
              }}
            />
            <button className="btn btn-primary btn-sm" onClick={handleCreateGroup}>
              确定
            </button>
          </div>
        )}
      </div>

      <div className="sidebar-content">
        {groupedHosts.map(([groupName, list]) => {
          const isCollapsed = collapsed[groupName];
          return (
            <div key={groupName} className="group-section">
              <div className="group-header" onClick={() => toggleGroup(groupName)}>
                {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                <span>{groupName}</span>
                <span className="group-count">{list.length}</span>
              </div>

              {!isCollapsed &&
                list.map((host) => (
                  <div
                    key={host.id}
                    className="host-card"
                    onDoubleClick={() => onConnectHost(host)}
                    onClick={() => onConnectHost(host)}
                    title={`点击连接 ${host.username}@${host.host}:${host.port}`}
                  >
                    <div
                      className="host-color-bar"
                      style={{ background: host.color || '#3b82f6' }}
                    />
                    <Server size={14} color="var(--text-secondary)" style={{ flexShrink: 0 }} />
                    <div className="host-info">
                      <div className="host-name">{host.name}</div>
                      <div className="host-meta">
                        {host.username}@{host.host}:{host.port}
                      </div>
                    </div>
                    <div className="host-actions" onClick={(e) => e.stopPropagation()}>
                      {hasActiveTab && (
                        <button
                          className="icon-btn"
                          style={{ width: 22, height: 22 }}
                          title="在当前标签页分屏打开"
                          onClick={() => onConnectHostInSplit(host)}
                        >
                          <Columns2 size={12} />
                        </button>
                      )}
                      <button
                        className="icon-btn"
                        style={{ width: 22, height: 22 }}
                        title="编辑主机"
                        onClick={() => onEditHost(host)}
                      >
                        <Edit3 size={12} />
                      </button>
                      <button
                        className="icon-btn"
                        style={{ width: 22, height: 22 }}
                        title="删除主机"
                        onClick={() => onDeleteHost(host)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}

              {!isCollapsed && list.length === 0 && (
                <div style={{ padding: '4px 18px 8px', fontSize: 11, color: 'var(--text-muted)' }}>
                  暂无主机
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="sidebar-footer">
        <div className="sidebar-footer-label">本地终端</div>
        <div className="local-shell-row">
          <button
            className="btn btn-secondary"
            onClick={() => onOpenLocalShell('powershell')}
            title="打开本地 PowerShell"
          >
            <Terminal size={13} /> PowerShell
          </button>
          <button
            className="btn btn-secondary"
            onClick={() => onOpenLocalShell('cmd')}
            title="打开本地 CMD"
          >
            <Terminal size={13} /> CMD
          </button>
        </div>
      </div>
    </aside>
  );
};
