import { SshManager } from './sshManager';
import { ServerMetrics } from '../types';

interface PrevSample {
  cpuTotal: number;
  cpuIdle: number;
  netRx: number;
  netTx: number;
  timestamp: number;
}

const MONITOR_CMD = [
  'echo "===HOST==="; hostname 2>/dev/null || echo unknown',
  'echo "===KERNEL==="; uname -r 2>/dev/null || echo unknown',
  'echo "===OS==="; (grep -E "^PRETTY_NAME=" /etc/os-release 2>/dev/null | head -n1 | cut -d= -f2- | tr -d \'"\') || uname -s',
  'echo "===CORES==="; nproc 2>/dev/null || grep -c ^processor /proc/cpuinfo 2>/dev/null || echo 1',
  'echo "===UPTIME==="; cat /proc/uptime 2>/dev/null || echo "0 0"',
  'echo "===LOAD==="; cat /proc/loadavg 2>/dev/null || echo "0 0 0"',
  'echo "===CPU==="; head -n1 /proc/stat 2>/dev/null',
  'echo "===MEM==="; grep -E "^(MemTotal|MemAvailable|MemFree|Buffers|Cached|SwapTotal|SwapFree):" /proc/meminfo 2>/dev/null',
  'echo "===NET==="; cat /proc/net/dev 2>/dev/null',
  'echo "===DISK==="; df -P -h 2>/dev/null',
].join('; ');

export class MonitorManager {
  private sshManager: SshManager;
  private timers = new Map<string, NodeJS.Timeout>();
  private prevSamples = new Map<string, PrevSample>();
  private inFlight = new Set<string>();
  private onMetrics: (sessionId: string, metrics: ServerMetrics) => void;

  constructor(
    sshManager: SshManager,
    onMetrics: (sessionId: string, metrics: ServerMetrics) => void
  ) {
    this.sshManager = sshManager;
    this.onMetrics = onMetrics;
    this.sshManager.onSessionClosed((sessionId) => {
      this.stop(sessionId);
    });
  }

  public start(sessionId: string, intervalMs = 2500): void {
    this.stop(sessionId);
    const poll = async () => {
      if (this.inFlight.has(sessionId)) return;
      if (!this.sshManager.getClient(sessionId)) {
        this.stop(sessionId);
        return;
      }
      this.inFlight.add(sessionId);
      try {
        const raw = await this.sshManager.exec(sessionId, MONITOR_CMD, 6000);
        const metrics = this.parseOutput(sessionId, raw);
        if (metrics) {
          this.onMetrics(sessionId, metrics);
        }
      } catch {
        // skip transient poll error
      } finally {
        this.inFlight.delete(sessionId);
      }
    };

    void poll();
    const timer = setInterval(() => {
      void poll();
    }, intervalMs);
    this.timers.set(sessionId, timer);
  }

  public stop(sessionId: string): void {
    const timer = this.timers.get(sessionId);
    if (timer) {
      clearInterval(timer);
      this.timers.delete(sessionId);
    }
    this.prevSamples.delete(sessionId);
    this.inFlight.delete(sessionId);
  }

  public stopAll(): void {
    for (const sessionId of Array.from(this.timers.keys())) {
      this.stop(sessionId);
    }
  }

  private parseOutput(sessionId: string, raw: string): ServerMetrics | null {
    const sections: Record<string, string[]> = {};
    let current = '';
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^===([A-Z]+)===$/);
      if (m) {
        current = m[1];
        sections[current] = [];
      } else if (current) {
        sections[current].push(line);
      }
    }

    const now = Date.now();
    const hostname = (sections.HOST?.[0] || 'unknown').trim();
    const kernel = (sections.KERNEL?.[0] || '').trim();
    const os = (sections.OS?.[0] || 'Linux').trim();
    const cpuCores = Math.max(1, parseInt(sections.CORES?.[0] || '1', 10) || 1);

    const uptimeParts = (sections.UPTIME?.[0] || '0').trim().split(/\s+/);
    const uptimeSeconds = Math.floor(parseFloat(uptimeParts[0]) || 0);

    const loadParts = (sections.LOAD?.[0] || '0 0 0').trim().split(/\s+/);
    const loadAvg: [number, number, number] = [
      parseFloat(loadParts[0]) || 0,
      parseFloat(loadParts[1]) || 0,
      parseFloat(loadParts[2]) || 0,
    ];

    // CPU from /proc/stat
    let cpuTotal = 0;
    let cpuIdle = 0;
    const cpuLine = (sections.CPU?.[0] || '').trim();
    if (cpuLine.startsWith('cpu')) {
      const nums = cpuLine
        .split(/\s+/)
        .slice(1)
        .map((n) => parseInt(n, 10) || 0);
      cpuTotal = nums.reduce((acc, v) => acc + v, 0);
      cpuIdle = (nums[3] || 0) + (nums[4] || 0); // idle + iowait
    }

    // Memory from /proc/meminfo
    const memMap: Record<string, number> = {};
    for (const line of sections.MEM || []) {
      const m = line.match(/^(\w+):\s+(\d+)/);
      if (m) {
        memMap[m[1]] = parseInt(m[2], 10) || 0;
      }
    }
    const memTotalKB = memMap.MemTotal || 0;
    const memAvailableKB =
      memMap.MemAvailable ??
      (memMap.MemFree || 0) + (memMap.Buffers || 0) + (memMap.Cached || 0);
    const memUsedKB = Math.max(0, memTotalKB - memAvailableKB);
    const swapTotalKB = memMap.SwapTotal || 0;
    const swapUsedKB = Math.max(0, swapTotalKB - (memMap.SwapFree || 0));

    // Network from /proc/net/dev
    let netRx = 0;
    let netTx = 0;
    for (const line of sections.NET || []) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      const iface = line.slice(0, idx).trim();
      if (!iface || iface === 'lo') continue;
      const fields = line
        .slice(idx + 1)
        .trim()
        .split(/\s+/);
      if (fields.length >= 9) {
        netRx += parseInt(fields[0], 10) || 0;
        netTx += parseInt(fields[8], 10) || 0;
      }
    }

    // Delta calculations
    const prev = this.prevSamples.get(sessionId);
    let cpuPercent = 0;
    let netRxBytesPerSec = 0;
    let netTxBytesPerSec = 0;

    if (prev) {
      const totalDelta = cpuTotal - prev.cpuTotal;
      const idleDelta = cpuIdle - prev.cpuIdle;
      if (totalDelta > 0) {
        cpuPercent = Math.max(0, Math.min(100, ((totalDelta - idleDelta) / totalDelta) * 100));
      }
      const dtSec = Math.max(0.2, (now - prev.timestamp) / 1000);
      netRxBytesPerSec = Math.max(0, (netRx - prev.netRx) / dtSec);
      netTxBytesPerSec = Math.max(0, (netTx - prev.netTx) / dtSec);
    }

    this.prevSamples.set(sessionId, {
      cpuTotal,
      cpuIdle,
      netRx,
      netTx,
      timestamp: now,
    });

    // Disks from df -P -h
    const disks: ServerMetrics['disks'] = [];
    const seenMounts = new Set<string>();
    for (const line of (sections.DISK || []).slice(1)) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 6) continue;
      const [filesystem, size, used, avail, pctStr, ...mountParts] = parts;
      const mount = mountParts.join(' ');
      if (
        filesystem.startsWith('tmpfs') ||
        filesystem.startsWith('devtmpfs') ||
        filesystem.startsWith('udev') ||
        filesystem === 'none' ||
        mount.startsWith('/snap') ||
        mount.startsWith('/run') ||
        mount.startsWith('/sys') ||
        mount.startsWith('/proc') ||
        mount.startsWith('/dev')
      ) {
        continue;
      }
      if (seenMounts.has(mount)) continue;
      seenMounts.add(mount);
      const usePercent = parseInt(pctStr.replace('%', ''), 10) || 0;
      disks.push({ filesystem, mount, size, used, avail, usePercent });
    }

    return {
      timestamp: now,
      hostname,
      os,
      kernel,
      uptimeSeconds,
      loadAvg,
      cpuPercent: Math.round(cpuPercent * 10) / 10,
      cpuCores,
      memTotalKB,
      memUsedKB,
      memAvailableKB,
      swapTotalKB,
      swapUsedKB,
      netRxBytesPerSec,
      netTxBytesPerSec,
      disks: disks.slice(0, 8),
    };
  }
}
