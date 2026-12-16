import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Cpu, HardDrive, MemoryStick, Network, Server } from 'lucide-react';
import { ServerMetrics, TerminalSession } from '../types';

interface MonitorPanelProps {
  session: TerminalSession | null;
}

function formatMemKB(kb: number): string {
  if (kb < 1024) return `${kb} KB`;
  if (kb < 1024 * 1024) return `${(kb / 1024).toFixed(0)} MB`;
  return `${(kb / 1024 / 1024).toFixed(2)} GB`;
}

function formatRate(bps: number): string {
  if (bps < 1024) return `${bps.toFixed(0)} B/s`;
  if (bps < 1024 * 1024) return `${(bps / 1024).toFixed(1)} KB/s`;
  return `${(bps / 1024 / 1024).toFixed(2)} MB/s`;
}

function formatUptime(sec: number): string {
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (days > 0) return `${days}天 ${hours}小时 ${mins}分`;
  if (hours > 0) return `${hours}小时 ${mins}分`;
  return `${mins}分钟`;
}

function usageColor(pct: number): string {
  if (pct >= 88) return 'var(--red)';
  if (pct >= 70) return 'var(--yellow)';
  return 'var(--green)';
}

const Sparkline: React.FC<{ values: number[]; color: string }> = ({ values, color }) => {
  const width = 250;
  const height = 40;
  const data = values.length > 1 ? values : [0, ...values];
  const points = data.map((v, i) => {
    const x = (i / Math.max(1, data.length - 1)) * width;
    const y = height - (Math.max(0, Math.min(100, v)) / 100) * (height - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const polyline = points.join(' ');
  const area = `0,${height} ${polyline} ${width},${height}`;

  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      <polygon points={area} fill={color} opacity="0.16" />
      <polyline points={polyline} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
};

export const MonitorPanel: React.FC<MonitorPanelProps> = ({ session }) => {
  const [metrics, setMetrics] = useState<ServerMetrics | null>(null);
  const [cpuHistory, setCpuHistory] = useState<number[]>([]);

  const isConnectedSsh = session?.kind === 'ssh' && session.status === 'connected';
  const sessionId = session?.id || '';

  useEffect(() => {
    setMetrics(null);
    setCpuHistory([]);
    if (!isConnectedSsh || !sessionId) return;

    const unsub = window.liteterm.monitor.onMetrics((payload) => {
      if (payload.sessionId !== sessionId) return;
      setMetrics(payload.metrics);
      setCpuHistory((prev) => [...prev.slice(-23), payload.metrics.cpuPercent]);
    });

    void window.liteterm.monitor.start(sessionId);

    return () => {
      unsub();
      void window.liteterm.monitor.stop(sessionId);
    };
  }, [sessionId, isConnectedSsh]);

  if (!isConnectedSsh) {
    return (
      <div style={{ padding: '24px 10px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
        {session?.kind === 'local'
          ? '本地终端不支持 Linux 远端监控，请切换到已连接的 SSH 会话。'
          : '连接 SSH 主机后将自动展示实时 CPU、内存、磁盘与网络状态。'}
      </div>
    );
  }

  if (!metrics) {
    return (
      <div style={{ padding: '24px 10px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
        正在采集服务器状态指标...
      </div>
    );
  }

  const memPct =
    metrics.memTotalKB > 0 ? Math.round((metrics.memUsedKB / metrics.memTotalKB) * 1000) / 10 : 0;
  const swapPct =
    metrics.swapTotalKB > 0 ? Math.round((metrics.swapUsedKB / metrics.swapTotalKB) * 1000) / 10 : 0;

  return (
    <div>
      {/* System Info */}
      <div className="metric-card">
        <div className="metric-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
            <Server size={13} color="var(--accent)" /> 系统信息
          </span>
          <span style={{ fontSize: 11, color: 'var(--green)' }}>在线</span>
        </div>
        <div className="info-grid">
          <span className="label">主机名</span>
          <span className="val" title={metrics.hostname}>
            {metrics.hostname}
          </span>
          <span className="label">发行版</span>
          <span className="val" title={metrics.os}>
            {metrics.os}
          </span>
          <span className="label">内核</span>
          <span className="val" title={metrics.kernel}>
            {metrics.kernel}
          </span>
          <span className="label">运行时间</span>
          <span className="val">{formatUptime(metrics.uptimeSeconds)}</span>
          <span className="label">平均负载</span>
          <span className="val">
            {metrics.loadAvg.map((v) => v.toFixed(2)).join(' / ')}
          </span>
        </div>
      </div>

      {/* CPU */}
      <div className="metric-card">
        <div className="metric-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
            <Cpu size={13} color="#60a5fa" /> CPU ({metrics.cpuCores} 核)
          </span>
          <span className="metric-value" style={{ fontSize: 15, color: usageColor(metrics.cpuPercent) }}>
            {metrics.cpuPercent.toFixed(1)}%
          </span>
        </div>
        <Sparkline values={cpuHistory} color="#60a5fa" />
      </div>

      {/* Memory */}
      <div className="metric-card">
        <div className="metric-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
            <MemoryStick size={13} color="#a78bfa" /> 内存
          </span>
          <span style={{ fontWeight: 600, color: usageColor(memPct) }}>{memPct}%</span>
        </div>
        <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
          {formatMemKB(metrics.memUsedKB)} / {formatMemKB(metrics.memTotalKB)}
        </div>
        <div className="metric-bar">
          <div
            className="metric-bar-fill"
            style={{ width: `${Math.min(100, memPct)}%`, background: usageColor(memPct) }}
          />
        </div>
        {metrics.swapTotalKB > 0 && (
          <div style={{ marginTop: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)' }}>
              <span>Swap</span>
              <span>
                {formatMemKB(metrics.swapUsedKB)} / {formatMemKB(metrics.swapTotalKB)} ({swapPct}%)
              </span>
            </div>
            <div className="metric-bar" style={{ height: 4 }}>
              <div
                className="metric-bar-fill"
                style={{ width: `${Math.min(100, swapPct)}%`, background: '#8b5cf6' }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Network */}
      <div className="metric-card">
        <div className="metric-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
            <Network size={13} color="#34d399" /> 实时网络吞吐
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <div style={{ background: 'var(--bg-input)', padding: '7px 9px', borderRadius: 6 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
              <ArrowDown size={12} color="#10b981" /> 下行 (RX)
            </div>
            <div style={{ fontWeight: 600, marginTop: 2 }}>{formatRate(metrics.netRxBytesPerSec)}</div>
          </div>
          <div style={{ background: 'var(--bg-input)', padding: '7px 9px', borderRadius: 6 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
              <ArrowUp size={12} color="#3b82f6" /> 上行 (TX)
            </div>
            <div style={{ fontWeight: 600, marginTop: 2 }}>{formatRate(metrics.netTxBytesPerSec)}</div>
          </div>
        </div>
      </div>

      {/* Disks */}
      <div className="metric-card">
        <div className="metric-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
            <HardDrive size={13} color="#f59e0b" /> 磁盘分区
          </span>
        </div>
        {metrics.disks.length === 0 ? (
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>无可用挂载点信息</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {metrics.disks.map((d) => (
              <div key={d.mount}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                  <span style={{ fontFamily: 'Consolas, monospace', fontWeight: 500 }}>{d.mount}</span>
                  <span style={{ color: 'var(--text-secondary)' }}>
                    {d.used} / {d.size} ({d.usePercent}%)
                  </span>
                </div>
                <div className="metric-bar" style={{ height: 5 }}>
                  <div
                    className="metric-bar-fill"
                    style={{
                      width: `${Math.min(100, d.usePercent)}%`,
                      background: usageColor(d.usePercent),
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
