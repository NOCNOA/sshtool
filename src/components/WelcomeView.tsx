import React, { useState } from 'react';
import { Clock, Keyboard, Plus, Server, Terminal, Zap } from 'lucide-react';
import { HostPublic, LocalShellType } from '../types';

interface WelcomeViewProps {
  hosts: HostPublic[];
  onQuickConnect: (params: {
    host: string;
    port: number;
    username: string;
    password?: string;
  }) => void;
  onConnectHost: (host: HostPublic) => void;
  onAddHost: () => void;
  onOpenLocalShell: (shell: LocalShellType) => void;
}

export const WelcomeView: React.FC<WelcomeViewProps> = ({
  hosts,
  onQuickConnect,
  onConnectHost,
  onAddHost,
  onOpenLocalShell,
}) => {
  const [host, setHost] = useState('');
  const [port, setPort] = useState('22');
  const [username, setUsername] = useState('root');
  const [password, setPassword] = useState('');

  const recentHosts = [...hosts]
    .sort((a, b) => (b.lastConnectedAt || b.createdAt) - (a.lastConnectedAt || a.createdAt))
    .slice(0, 5);

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!host.trim()) return;
    onQuickConnect({
      host: host.trim(),
      port: Number(port) || 22,
      username: username.trim() || 'root',
      password: password || undefined,
    });
  };

  return (
    <div className="welcome-view">
      <div className="welcome-hero">
        <h1>LiteTerm SSH 工作台</h1>
        <p>
          轻量、现代的桌面端 SSH 客户端 — 集成多标签终端、分屏广播、SFTP 文件管理、实时状态监控与快捷命令片段
        </p>
      </div>

      <form className="quick-connect-card" onSubmit={handleQuickSubmit}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13 }}>
          <Zap size={15} color="var(--accent)" />
          <span>快速连接 SSH</span>
        </div>
        <div className="quick-connect-row">
          <input
            className="form-input"
            placeholder="主机 IP 或域名"
            value={host}
            onChange={(e) => setHost(e.target.value)}
            required
          />
          <input
            className="form-input"
            type="number"
            placeholder="22"
            value={port}
            onChange={(e) => setPort(e.target.value)}
          />
          <input
            className="form-input"
            placeholder="用户名 (root)"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
          <input
            className="form-input"
            type="password"
            placeholder="密码（可选）"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button type="submit" className="btn btn-primary">
            立即连接
          </button>
        </div>
      </form>

      <div className="welcome-grid">
        <div className="welcome-panel">
          <h3>
            <Clock size={14} /> 最近主机
          </h3>
          {recentHosts.length === 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '8px 0' }}>
              <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                尚未保存任何 SSH 主机配置
              </span>
              <button className="btn btn-secondary btn-sm" onClick={onAddHost} style={{ width: 'fit-content' }}>
                <Plus size={13} /> 添加第一台主机
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {recentHosts.map((h) => (
                <div
                  key={h.id}
                  className="host-card"
                  style={{ paddingLeft: 8 }}
                  onClick={() => onConnectHost(h)}
                >
                  <div className="host-color-bar" style={{ background: h.color || '#3b82f6' }} />
                  <Server size={14} color="var(--text-secondary)" />
                  <div className="host-info">
                    <div className="host-name">{h.name}</div>
                    <div className="host-meta">
                      {h.username}@{h.host}:{h.port}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="welcome-panel">
          <h3>
            <Terminal size={14} /> 本地终端与快捷键
          </h3>
          <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            <button
              className="btn btn-secondary btn-sm"
              style={{ flex: 1 }}
              onClick={() => onOpenLocalShell('powershell')}
            >
              <Terminal size={13} /> PowerShell
            </button>
            <button
              className="btn btn-secondary btn-sm"
              style={{ flex: 1 }}
              onClick={() => onOpenLocalShell('cmd')}
            >
              <Terminal size={13} /> CMD
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span><Keyboard size={12} style={{ verticalAlign: -2, marginRight: 4 }} />新建本地终端</span>
              <span className="kbd">Ctrl + T</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>终端内搜索</span>
              <span className="kbd">Ctrl + F</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>切换 SFTP 文件面板</span>
              <span className="kbd">Ctrl + Shift + F</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>切换服务器监控</span>
              <span className="kbd">Ctrl + Shift + M</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>切换快捷命令片段</span>
              <span className="kbd">Ctrl + Shift + S</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
