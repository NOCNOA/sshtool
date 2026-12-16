import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Cpu,
  FileCode2,
  KeyRound,
  Play,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { HostPublic, McpAuditEntry, McpConfig, McpStatus } from '../types';

interface McpModalProps {
  status: McpStatus;
  logs: McpAuditEntry[];
  hosts: HostPublic[];
  onStart: () => Promise<void>;
  onStop: () => Promise<void>;
  onUpdateConfig: (partial: Partial<McpConfig>) => Promise<void>;
  onRegenerateToken: () => Promise<void>;
  onClearLogs: () => Promise<void>;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

const TOOL_DOCS = [
  { name: 'list_hosts', desc: '列出允许访问的 SSH 主机（不含明文凭据）', write: false },
  { name: 'list_snippets', desc: '获取 LiteTerm 中保存的运维命令片段', write: false },
  { name: 'ssh_exec', desc: '在指定主机上执行 Shell 命令并返回输出', write: true },
  { name: 'server_metrics', desc: '采集主机实时 CPU、内存、负载、磁盘指标', write: false },
  { name: 'sftp_list', desc: '列出远程目录下的文件与子目录', write: false },
  { name: 'sftp_read', desc: '读取远程文本/日志文件内容（支持按行分页）', write: false },
  { name: 'sftp_write', desc: '写入或创建远程文本文件', write: true },
  { name: 'sftp_upload', desc: '上传本机文件到远程主机目录', write: true },
  { name: 'sftp_download', desc: '下载远程文件到本机路径', write: false },
  { name: 'sftp_delete', desc: '删除远程文件或目录（受系统路径保护）', write: true },
];

function formatTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export const McpModal: React.FC<McpModalProps> = ({
  status,
  logs,
  hosts,
  onStart,
  onStop,
  onUpdateConfig,
  onRegenerateToken,
  onClearLogs,
  onNotify,
  onClose,
}) => {
  const [tab, setTab] = useState<'control' | 'connect' | 'logs'>('control');
  const [portInput, setPortInput] = useState(String(status.config.port));
  const [busy, setBusy] = useState(false);

  const cfg = status.config;

  const httpConfigJson = useMemo(() => {
    const serverObj: Record<string, unknown> = {
      url: status.url,
    };
    if (cfg.requireAuth) {
      serverObj.headers = {
        Authorization: `Bearer ${cfg.token}`,
      };
    }
    return JSON.stringify({ mcpServers: { liteterm: serverObj } }, null, 2);
  }, [status.url, cfg.requireAuth, cfg.token]);

  const stdioConfigJson = useMemo(() => {
    const env: Record<string, string> = {
      LITETERM_MCP_URL: status.url,
    };
    if (cfg.requireAuth) {
      env.LITETERM_MCP_TOKEN = cfg.token;
    }
    return JSON.stringify(
      {
        mcpServers: {
          liteterm: {
            command: 'node',
            args: [status.stdioBridgePath],
            env,
          },
        },
      },
      null,
      2
    );
  }, [status.url, status.stdioBridgePath, cfg.requireAuth, cfg.token]);

  const copyText = (text: string, label: string) => {
    void navigator.clipboard.writeText(text);
    onNotify(`已复制 ${label}`);
  };

  const handleToggleServer = async () => {
    setBusy(true);
    try {
      if (status.running) {
        await onStop();
      } else {
        const p = Number(portInput) || 38472;
        if (p !== cfg.port) {
          await onUpdateConfig({ port: p });
        }
        await onStart();
      }
    } catch (err) {
      onNotify(`操作失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleApplyPort = async () => {
    const p = Math.max(1024, Math.min(65535, Number(portInput) || 38472));
    setPortInput(String(p));
    try {
      await onUpdateConfig({ port: p });
      onNotify(`MCP 端口已更新为 ${p}`);
    } catch (err) {
      onNotify(`更新端口失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const toggleAllowedHost = (hostId: string) => {
    const cur = cfg.allowedHostIds;
    const next = cur.includes(hostId) ? cur.filter((id) => id !== hostId) : [...cur, hostId];
    void onUpdateConfig({ allowedHostIds: next });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box mcp-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Cpu size={17} color="var(--accent)" />
            <span>LiteTerm MCP 服务中心</span>
            <span
              className="theme-mode-pill"
              style={{
                marginLeft: 4,
                color: status.running ? 'var(--green)' : 'var(--text-muted)',
                borderColor: status.running ? 'var(--green)' : 'var(--border)',
              }}
            >
              {status.running ? '运行中' : '未启动'}
            </span>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {/* Status Banner */}
        <div className="mcp-status-banner">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className={`status-dot ${status.running ? 'connected' : 'disconnected'}`} />
              <strong style={{ fontSize: 13 }}>
                {status.running ? `监听中：${status.url}` : '本地 MCP Server 未启动（仅监听 127.0.0.1）'}
              </strong>
            </div>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              已暴露 {status.toolCount} 个 SSH/SFTP/监控工具 · 当前复用 SSH 连接池：{status.activeConnections} ·{' '}
              {cfg.readOnly ? '只读模式' : '读写模式'}
            </span>
          </div>

          <button
            className={`btn ${status.running ? 'btn-danger' : 'btn-primary'}`}
            disabled={busy}
            onClick={() => void handleToggleServer()}
          >
            {status.running ? (
              <>
                <Square size={13} /> 停止服务
              </>
            ) : (
              <>
                <Play size={13} /> 启动 MCP 服务
              </>
            )}
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="theme-modal-toolbar" style={{ padding: '8px 16px' }}>
          <div className="theme-segmented">
            <button
              className={`seg-btn ${tab === 'control' ? 'active' : ''}`}
              onClick={() => setTab('control')}
            >
              <ShieldCheck size={13} /> 服务与安全策略
            </button>
            <button
              className={`seg-btn ${tab === 'connect' ? 'active' : ''}`}
              onClick={() => setTab('connect')}
            >
              <FileCode2 size={13} /> 客户端接入配置
            </button>
            <button
              className={`seg-btn ${tab === 'logs' ? 'active' : ''}`}
              onClick={() => setTab('logs')}
            >
              <ScrollText size={13} /> 调用审计日志 ({logs.length})
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ flex: 1 }}>
          {tab === 'control' && (
            <>
              <div className="metric-card" style={{ marginBottom: 0 }}>
                <div className="metric-title" style={{ marginBottom: 10 }}>
                  <strong style={{ color: 'var(--text-primary)' }}>基础服务配置</strong>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <label style={{ fontSize: 12, color: 'var(--text-secondary)' }}>本地端口 (127.0.0.1)</label>
                  <input
                    className="form-input"
                    type="number"
                    style={{ width: 100, padding: '5px 8px' }}
                    min={1024}
                    max={65535}
                    value={portInput}
                    onChange={(e) => setPortInput(e.target.value)}
                  />
                  <button className="btn btn-secondary btn-sm" onClick={() => void handleApplyPort()}>
                    应用端口
                  </button>
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      marginLeft: 'auto',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={cfg.autoStart}
                      onChange={(e) => void onUpdateConfig({ autoStart: e.target.checked })}
                    />
                    <span>启动 LiteTerm 时自动开启 MCP</span>
                  </label>
                </div>
              </div>

              <div className="metric-card" style={{ marginBottom: 0 }}>
                <div className="metric-title" style={{ marginBottom: 10 }}>
                  <strong style={{ color: 'var(--text-primary)' }}>安全防护开关</strong>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <label className="mcp-toggle-row">
                    <div>
                      <div style={{ fontWeight: 500 }}>只读巡检模式（Read-Only）</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        禁用 sftp_write / sftp_upload / sftp_delete，并拦截可能修改系统状态的写操作命令
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={cfg.readOnly}
                      onChange={(e) => void onUpdateConfig({ readOnly: e.target.checked })}
                    />
                  </label>

                  <label className="mcp-toggle-row">
                    <div>
                      <div style={{ fontWeight: 500 }}>高危命令防火墙（推荐开启）</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        自动拦截 rm -rf /、mkfs、dd 覆写磁盘、shutdown/reboot、Fork 炸弹等破坏性指令
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={cfg.blockDangerousCommands}
                      onChange={(e) =>
                        void onUpdateConfig({ blockDangerousCommands: e.target.checked })
                      }
                    />
                  </label>

                  <label className="mcp-toggle-row">
                    <div>
                      <div style={{ fontWeight: 500 }}>启用 Bearer Token 鉴权</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        要求客户端携带 Authorization: Bearer 令牌才能调用 MCP 工具
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={cfg.requireAuth}
                      onChange={(e) => void onUpdateConfig({ requireAuth: e.target.checked })}
                    />
                  </label>

                  {cfg.requireAuth && (
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <KeyRound size={14} color="var(--accent)" />
                      <input
                        className="form-input"
                        readOnly
                        style={{ fontFamily: 'Consolas, monospace', fontSize: 12 }}
                        value={cfg.token}
                      />
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => copyText(cfg.token, 'Bearer Token')}
                      >
                        <Copy size={13} /> 复制
                      </button>
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => void onRegenerateToken()}
                        title="重新生成随机 Token"
                      >
                        <RefreshCw size={13} /> 重置
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="metric-card" style={{ marginBottom: 0 }}>
                <div className="metric-title" style={{ marginBottom: 8 }}>
                  <strong style={{ color: 'var(--text-primary)' }}>
                    允许 AI 访问的主机范围（不勾选任何项 = 允许全部 {hosts.length} 台）
                  </strong>
                  {cfg.allowedHostIds.length > 0 && (
                    <button
                      className="btn btn-secondary btn-sm"
                      style={{ padding: '2px 7px', fontSize: 11 }}
                      onClick={() => void onUpdateConfig({ allowedHostIds: [] })}
                    >
                      恢复全部放行
                    </button>
                  )}
                </div>

                {hosts.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    尚未在左侧栏添加 SSH 主机，添加后即可在这里精细控制访问权限。
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {hosts.map((h) => {
                      const checked = cfg.allowedHostIds.includes(h.id);
                      return (
                        <button
                          key={h.id}
                          type="button"
                          className={`btn btn-sm ${checked ? 'btn-primary' : 'btn-secondary'}`}
                          onClick={() => toggleAllowedHost(h.id)}
                          title={`${h.username}@${h.host}:${h.port}`}
                        >
                          {h.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'connect' && (
            <>
              <div className="metric-card" style={{ marginBottom: 0 }}>
                <div className="metric-title">
                  <strong style={{ color: 'var(--text-primary)' }}>
                    方式一：Streamable HTTP 直连（推荐 · Antigravity / Cursor 等）
                  </strong>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => copyText(httpConfigJson, 'HTTP MCP 配置')}
                  >
                    <Copy size={12} /> 复制 JSON
                  </button>
                </div>
                <pre className="mcp-code-block">{httpConfigJson}</pre>
              </div>

              <div className="metric-card" style={{ marginBottom: 0 }}>
                <div className="metric-title">
                  <strong style={{ color: 'var(--text-primary)' }}>
                    方式二：Stdio 桥接模式（通用 · Claude Desktop / 仅支持 Stdio 的客户端）
                  </strong>
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => copyText(stdioConfigJson, 'Stdio MCP 配置')}
                  >
                    <Copy size={12} /> 复制 JSON
                  </button>
                </div>
                <pre className="mcp-code-block">{stdioConfigJson}</pre>
              </div>

              <div className="metric-card" style={{ marginBottom: 0 }}>
                <div className="metric-title" style={{ marginBottom: 8 }}>
                  <strong style={{ color: 'var(--text-primary)' }}>
                    内置 MCP 工具列表（共 {TOOL_DOCS.length} 个）
                  </strong>
                </div>
                <div className="mcp-tools-grid">
                  {TOOL_DOCS.map((t) => (
                    <div key={t.name} className="mcp-tool-item">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <code style={{ color: 'var(--accent)', fontWeight: 600 }}>{t.name}</code>
                        {t.write && cfg.readOnly && (
                          <span style={{ fontSize: 10, color: 'var(--orange)' }}>只读限制</span>
                        )}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                        {t.desc}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'logs' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  记录最近 200 次 AI 工具调用（实时刷新）
                </span>
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={logs.length === 0}
                  onClick={() => void onClearLogs()}
                >
                  <Trash2 size={12} /> 清空日志
                </button>
              </div>

              {logs.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 36, color: 'var(--text-muted)', fontSize: 12.5 }}>
                  暂无 MCP 调用记录。启动服务并从 AI 客户端调用工具后将实时显示在这里。
                </div>
              ) : (
                <div className="mcp-log-list">
                  {logs.map((entry) => (
                    <div key={entry.id} className="mcp-log-item">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {entry.status === 'ok' ? (
                          <CheckCircle2 size={14} color="var(--green)" />
                        ) : entry.status === 'blocked' ? (
                          <ShieldAlert size={14} color="var(--orange)" />
                        ) : (
                          <XCircle size={14} color="var(--red)" />
                        )}
                        <code style={{ fontWeight: 600, color: 'var(--accent)' }}>{entry.tool}</code>
                        {entry.targetHost && (
                          <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                            @ {entry.targetHost}
                          </span>
                        )}
                        <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-muted)' }}>
                          {entry.durationMs}ms · {formatTime(entry.timestamp)}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: 11.5,
                          color: entry.status === 'ok' ? 'var(--text-secondary)' : 'var(--red)',
                          marginTop: 4,
                          fontFamily: 'Consolas, monospace',
                          wordBreak: 'break-all',
                        }}
                      >
                        {entry.error || entry.summary}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-primary" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </div>
  );
};
