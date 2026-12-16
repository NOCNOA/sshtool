import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Columns2,
  Edit3,
  FileDown,
  FolderPlus,
  GripVertical,
  Play,
  Plus,
  RefreshCw,
  Search,
  Server,
  Terminal,
  Trash2,
} from 'lucide-react';
import { HostPublic, LocalShellType } from '../types';

interface SidebarProps {
  width: number;
  hosts: HostPublic[];
  groups: string[];
  hasActiveTab: boolean;
  onConnectHost: (host: HostPublic) => void;
  onConnectHostInSplit: (host: HostPublic) => void;
  onAddHost: () => void;
  onImportSshConfig: () => void;
  onEditHost: (host: HostPublic) => void;
  onDeleteHost: (host: HostPublic) => void;
  onMoveHost: (hostId: string, targetGroup: string, beforeHostId?: string) => void;
  onAddGroup: (name: string) => void;
  onOpenLocalShell: (shellType: LocalShellType) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  width,
  hosts,
  groups,
  hasActiveTab,
  onConnectHost,
  onConnectHostInSplit,
  onAddHost,
  onImportSshConfig,
  onEditHost,
  onDeleteHost,
  onMoveHost,
  onAddGroup,
  onOpenLocalShell,
}) => {
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [addingGroup, setAddingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [selectedHostId, setSelectedHostId] = useState<string | null>(null);

  const [draggingHostId, setDraggingHostId] = useState<string | null>(null);
  const [dragOverGroup, setDragOverGroup] = useState<string | null>(null);
  const [dragOverHostId, setDragOverHostId] = useState<string | null>(null);
  const [latencies, setLatencies] = useState<
    Record<string, { ok: boolean; latencyMs: number | null }>
  >({});
  const [probing, setProbing] = useState(false);

  const probeAllHosts = useCallback(async () => {
    if (hosts.length === 0) {
      setLatencies({});
      return;
    }
    setProbing(true);
    try {
      const targets = hosts.map((h) => ({ id: h.id, host: h.host, port: h.port }));
      const res = await window.liteterm.ssh.probeLatencies(targets);
      setLatencies(res);
    } finally {
      setProbing(false);
    }
  }, [hosts]);

  useEffect(() => {
    void probeAllHosts();
    const timer = window.setInterval(() => {
      void probeAllHosts();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [probeAllHosts]);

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

  const clearDragState = () => {
    setDraggingHostId(null);
    setDragOverGroup(null);
    setDragOverHostId(null);
  };

  return (
    <aside className="sidebar" style={{ width }}>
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
            title="从 ~/.ssh/config 导入服务器"
            onClick={onImportSshConfig}
          >
            <FileDown size={14} />
          </button>
          <button
            className="btn btn-secondary btn-sm"
            title="新建分组"
            onClick={() => setAddingGroup((v) => !v)}
          >
            <FolderPlus size={14} />
          </button>
          <button
            className="btn btn-secondary btn-sm"
            title="立即检测所有主机延迟"
            disabled={probing}
            onClick={() => void probeAllHosts()}
          >
            <RefreshCw size={13} className={probing ? 'spin-icon' : undefined} />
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
          const isGroupTarget = dragOverGroup === groupName && !dragOverHostId;
          return (
            <div
              key={groupName}
              className={`group-section ${isGroupTarget ? 'drop-target' : ''}`}
              onDragOver={(e) => {
                if (!draggingHostId) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverGroup !== groupName) setDragOverGroup(groupName);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  if (dragOverGroup === groupName) setDragOverGroup(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                const draggedId = e.dataTransfer.getData('text/plain') || draggingHostId;
                if (draggedId) {
                  onMoveHost(draggedId, groupName);
                }
                clearDragState();
              }}
            >
              <div className="group-header" onClick={() => toggleGroup(groupName)}>
                {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {groupName}
                </span>
                <span className="group-count">{list.length}</span>
              </div>

              {!isCollapsed &&
                list.map((host) => {
                  const isDragging = draggingHostId === host.id;
                  const isDropBefore = dragOverHostId === host.id && draggingHostId !== host.id;
                  return (
                    <div
                      key={host.id}
                      draggable
                      className={`host-card ${selectedHostId === host.id ? 'selected' : ''} ${
                        isDragging ? 'dragging' : ''
                      } ${isDropBefore ? 'drop-before' : ''}`}
                      onDragStart={(e) => {
                        setDraggingHostId(host.id);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', host.id);
                      }}
                      onDragOver={(e) => {
                        if (!draggingHostId || draggingHostId === host.id) return;
                        e.preventDefault();
                        e.stopPropagation();
                        e.dataTransfer.dropEffect = 'move';
                        setDragOverGroup(groupName);
                        setDragOverHostId(host.id);
                      }}
                      onDragLeave={() => {
                        if (dragOverHostId === host.id) setDragOverHostId(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const draggedId = e.dataTransfer.getData('text/plain') || draggingHostId;
                        if (draggedId && draggedId !== host.id) {
                          onMoveHost(draggedId, groupName, host.id);
                        }
                        clearDragState();
                      }}
                      onDragEnd={clearDragState}
                      onClick={() => setSelectedHostId(host.id)}
                      onDoubleClick={() => onConnectHost(host)}
                      title={`双击连接 ${host.username}@${host.host}:${host.port}（可拖拽调整分组/排序）`}
                    >
                      <span className="host-drag-grip" title="拖拽移动分组或排序">
                        <GripVertical size={12} />
                      </span>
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
                      {(() => {
                        const lat = latencies[host.id];
                        if (!lat) {
                          return probing ? (
                            <span className="host-latency pending">...</span>
                          ) : null;
                        }
                        if (!lat.ok || lat.latencyMs === null) {
                          return (
                            <span className="host-latency offline" title="端口连接超时或不可达">
                              超时
                            </span>
                          );
                        }
                        const tier =
                          lat.latencyMs < 80
                            ? 'fast'
                            : lat.latencyMs < 200
                            ? 'medium'
                            : 'slow';
                        return (
                          <span
                            className={`host-latency ${tier}`}
                            title={`TCP 端口握手延迟: ${lat.latencyMs} ms`}
                          >
                            {lat.latencyMs}ms
                          </span>
                        );
                      })()}
                      <div className="host-actions" onClick={(e) => e.stopPropagation()}>
                        <button
                          className="icon-btn"
                          style={{ width: 22, height: 22, color: 'var(--green)' }}
                          title="连接主机"
                          onClick={() => onConnectHost(host)}
                        >
                          <Play size={11} />
                        </button>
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
                  );
                })}

              {!isCollapsed && list.length === 0 && (
                <div style={{ padding: '4px 18px 8px', fontSize: 11, color: 'var(--text-muted)' }}>
                  暂无主机（可拖入）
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
