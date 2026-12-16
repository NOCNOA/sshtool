import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Edit3,
  Globe,
  Play,
  Plus,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  HostPublic,
  TerminalSession,
  TunnelRule,
  TunnelRuntimeState,
  TunnelType,
} from '../types';

interface TunnelsPanelProps {
  session: TerminalSession | null;
  hosts: HostPublic[];
  tunnels: TunnelRule[];
  runtimeStates: TunnelRuntimeState[];
  onSaveTunnel: (rule: Omit<TunnelRule, 'id' | 'createdAt'> & { id?: string }) => Promise<void>;
  onDeleteTunnel: (id: string) => Promise<void>;
  onStartTunnel: (sessionId: string, ruleId: string) => Promise<void>;
  onStopTunnel: (ruleId: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

const TYPE_META: Record<TunnelType, { label: string; tag: string; desc: string }> = {
  local: {
    label: '本地转发 (-L)',
    tag: '本地 -L',
    desc: '将远程内网服务端口映射到本机端口（如访问远程 MySQL / Redis）',
  },
  remote: {
    label: '远程转发 (-R)',
    tag: '远程 -R',
    desc: '将本机端口暴露到远程服务器端口（如内网穿透联调）',
  },
  dynamic: {
    label: '动态代理 (-D)',
    tag: 'SOCKS5 -D',
    desc: '在本机开启 SOCKS5 加密代理端口，流量经由当前 SSH 主机转发',
  },
};

export const TunnelsPanel: React.FC<TunnelsPanelProps> = ({
  session,
  hosts,
  tunnels,
  runtimeStates,
  onSaveTunnel,
  onDeleteTunnel,
  onStartTunnel,
  onStopTunnel,
  onNotify,
}) => {
  const isConnectedSsh = session?.kind === 'ssh' && session.status === 'connected';
  const currentHostId = session?.kind === 'ssh' ? session.hostId || `quick:${session.subtitle}` : '';
  const currentHostObj = hosts.find((h) => h.id === session?.hostId);

  const [editing, setEditing] = useState<{
    id?: string;
    name: string;
    type: TunnelType;
    localHost: string;
    localPort: string;
    remoteHost: string;
    remotePort: string;
    autoStart: boolean;
  } | null>(null);
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);

  const stateMap = useMemo(() => {
    const map = new Map<string, TunnelRuntimeState>();
    for (const st of runtimeStates) {
      map.set(st.ruleId, st);
    }
    return map;
  }, [runtimeStates]);

  const hostRules = useMemo(() => {
    if (!currentHostId) return [];
    return tunnels.filter((t) => t.hostId === currentHostId);
  }, [tunnels, currentHostId]);

  const openNewForm = () => {
    setEditing({
      name: '',
      type: 'local',
      localHost: '127.0.0.1',
      localPort: '13306',
      remoteHost: '127.0.0.1',
      remotePort: '3306',
      autoStart: false,
    });
  };

  const openEditForm = (rule: TunnelRule) => {
    setEditing({
      id: rule.id,
      name: rule.name,
      type: rule.type,
      localHost: rule.localHost,
      localPort: String(rule.localPort),
      remoteHost: rule.remoteHost,
      remotePort: String(rule.remotePort),
      autoStart: rule.autoStart,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !currentHostId) return;
    const lp = Number(editing.localPort);
    const rp = editing.type === 'dynamic' ? 0 : Number(editing.remotePort);
    if (!lp || lp < 1 || lp > 65535) {
      onNotify('请输入有效的本机端口 (1-65535)');
      return;
    }
    if (editing.type !== 'dynamic' && (!rp || rp < 1 || rp > 65535)) {
      onNotify('请输入有效的远程端口 (1-65535)');
      return;
    }

    await onSaveTunnel({
      id: editing.id,
      hostId: currentHostId,
      name:
        editing.name.trim() ||
        (editing.type === 'dynamic'
          ? `SOCKS5 :${lp}`
          : `${editing.type === 'local' ? '本地' : '远程'} :${lp} -> :${rp}`),
      type: editing.type,
      localHost: editing.localHost.trim() || '127.0.0.1',
      localPort: lp,
      remoteHost: editing.type === 'dynamic' ? '' : editing.remoteHost.trim() || '127.0.0.1',
      remotePort: rp,
      autoStart: editing.autoStart,
    });
    setEditing(null);
  };

  const handleToggleRule = async (rule: TunnelRule) => {
    if (!session || !isConnectedSsh) return;
    const runtime = stateMap.get(rule.id);
    setBusyRuleId(rule.id);
    try {
      if (runtime?.status === 'running') {
        await onStopTunnel(rule.id);
      } else {
        await onStartTunnel(session.id, rule.id);
      }
    } finally {
      setBusyRuleId(null);
    }
  };

  if (!session || session.kind !== 'ssh') {
    return (
      <div style={{ padding: '24px 10px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
        请先连接并选中一个 SSH 会话标签页，即可为该主机配置本地转发 (-L)、远程转发 (-R) 或 SOCKS5 动态代理 (-D)。
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          background: 'var(--bg-surface)',
          border: '1px solid var(--border)',
          borderRadius: 8,
          padding: '8px 10px',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {currentHostObj?.name || session.title}
          </div>
          <div style={{ fontSize: 11, color: isConnectedSsh ? 'var(--green)' : 'var(--text-muted)' }}>
            {isConnectedSsh ? 'SSH 已连接 · 可启停映射' : 'SSH 未连接'}
          </div>
        </div>
        <button className="btn btn-primary btn-sm" onClick={openNewForm}>
          <Plus size={13} /> 新增映射
        </button>
      </div>

      {editing && (
        <form
          onSubmit={handleSubmit}
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--accent)',
            borderRadius: 8,
            padding: 10,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 600, fontSize: 12 }}>
              {editing.id ? '编辑端口映射规则' : '新增端口映射规则'}
            </span>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 22, height: 22 }}
              onClick={() => setEditing(null)}
            >
              <X size={13} />
            </button>
          </div>

          <input
            className="form-input"
            placeholder="规则名称（如：远程 MySQL / 内网代理）"
            value={editing.name}
            onChange={(e) => setEditing({ ...editing, name: e.target.value })}
          />

          <div style={{ display: 'flex', gap: 4 }}>
            {(['local', 'remote', 'dynamic'] as TunnelType[]).map((t) => (
              <button
                key={t}
                type="button"
                className={`btn btn-sm ${editing.type === t ? 'btn-primary' : 'btn-secondary'}`}
                style={{ flex: 1, padding: '4px 4px', fontSize: 11 }}
                onClick={() =>
                  setEditing({
                    ...editing,
                    type: t,
                    localPort: t === 'dynamic' ? '10808' : editing.localPort,
                  })
                }
              >
                {TYPE_META[t].tag}
              </button>
            ))}
          </div>

          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{TYPE_META[editing.type].desc}</div>

          <div className="form-grid-host">
            <div className="form-row">
              <label className="form-label">本机地址</label>
              <input
                className="form-input"
                value={editing.localHost}
                onChange={(e) => setEditing({ ...editing, localHost: e.target.value })}
              />
            </div>
            <div className="form-row">
              <label className="form-label">本机端口</label>
              <input
                className="form-input"
                type="number"
                min={1}
                max={65535}
                required
                value={editing.localPort}
                onChange={(e) => setEditing({ ...editing, localPort: e.target.value })}
              />
            </div>
          </div>

          {editing.type !== 'dynamic' && (
            <div className="form-grid-host">
              <div className="form-row">
                <label className="form-label">
                  {editing.type === 'local' ? '目标内网地址' : '远程监听地址'}
                </label>
                <input
                  className="form-input"
                  value={editing.remoteHost}
                  onChange={(e) => setEditing({ ...editing, remoteHost: e.target.value })}
                />
              </div>
              <div className="form-row">
                <label className="form-label">远程端口</label>
                <input
                  className="form-input"
                  type="number"
                  min={1}
                  max={65535}
                  required
                  value={editing.remotePort}
                  onChange={(e) => setEditing({ ...editing, remotePort: e.target.value })}
                />
              </div>
            </div>
          )}

          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={editing.autoStart}
              onChange={(e) => setEditing({ ...editing, autoStart: e.target.checked })}
            />
            <span>连接此主机时自动启动映射</span>
          </label>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(null)}>
              取消
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              保存规则
            </button>
          </div>
        </form>
      )}

      {hostRules.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '24px 8px', color: 'var(--text-muted)', fontSize: 12 }}>
          该主机暂无端口映射规则，点击右上角「新增映射」添加。
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {hostRules.map((rule) => {
            const rt = stateMap.get(rule.id);
            const isRunning = rt?.status === 'running';
            const isError = rt?.status === 'error';
            const addrToCopy =
              rule.type === 'dynamic'
                ? `socks5://${rule.localHost}:${rule.localPort}`
                : rule.type === 'local'
                ? `${rule.localHost}:${rule.localPort}`
                : `${rule.remoteHost}:${rule.remotePort}`;

            return (
              <div key={rule.id} className="snippet-card" style={{ marginBottom: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                    <span className={`status-dot ${isRunning ? 'connected' : isError ? 'error' : 'disconnected'}`} />
                    <span style={{ fontWeight: 600, fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {rule.name}
                    </span>
                  </div>
                  <span className="theme-mode-pill">{TYPE_META[rule.type].tag}</span>
                </div>

                <div className="tunnel-route-box">
                  <span>
                    {rule.localHost}:{rule.localPort}
                  </span>
                  {rule.type === 'local' ? (
                    <ArrowRight size={12} color="var(--accent)" />
                  ) : rule.type === 'remote' ? (
                    <ArrowLeft size={12} color="var(--orange)" />
                  ) : (
                    <Globe size={12} color="var(--green)" />
                  )}
                  <span>
                    {rule.type === 'dynamic'
                      ? 'SOCKS5 动态代理'
                      : `${rule.remoteHost}:${rule.remotePort}`}
                  </span>
                </div>

                {isError && rt?.error && (
                  <div style={{ fontSize: 11, color: 'var(--red)', marginBottom: 6 }}>
                    错误：{rt.error}
                  </div>
                )}

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <span style={{ fontSize: 11, color: isRunning ? 'var(--green)' : 'var(--text-muted)' }}>
                    {isRunning
                      ? `运行中 · ${rt.activeConnections} 连接`
                      : rule.autoStart
                      ? '已停止 (自动启动)'
                      : '已停止'}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                    <button
                      className={`btn btn-sm ${isRunning ? 'btn-danger' : 'btn-primary'}`}
                      style={{ padding: '3px 8px', fontSize: 11 }}
                      disabled={!isConnectedSsh || busyRuleId === rule.id}
                      onClick={() => void handleToggleRule(rule)}
                    >
                      {isRunning ? (
                        <>
                          <Square size={10} /> 停止
                        </>
                      ) : (
                        <>
                          <Play size={10} /> 启动
                        </>
                      )}
                    </button>
                    <button
                      className="icon-btn"
                      style={{ width: 24, height: 24 }}
                      title={`复制地址 (${addrToCopy})`}
                      onClick={() => {
                        void navigator.clipboard.writeText(addrToCopy);
                        onNotify(`已复制 ${addrToCopy}`);
                      }}
                    >
                      <Copy size={12} />
                    </button>
                    <button
                      className="icon-btn"
                      style={{ width: 24, height: 24 }}
                      title="编辑规则"
                      onClick={() => openEditForm(rule)}
                    >
                      <Edit3 size={12} />
                    </button>
                    <button
                      className="icon-btn"
                      style={{ width: 24, height: 24, color: 'var(--red)' }}
                      title="删除规则"
                      onClick={() => void onDeleteTunnel(rule.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
