import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  FileDown,
  FolderOpen,
  KeyRound,
  Lock,
  RefreshCw,
  Square,
  X,
} from 'lucide-react';
import { HostPublic, HostSaveInput, ParsedSshConfigHost } from '../types';

interface SshConfigImportModalProps {
  existingHosts: HostPublic[];
  groups: string[];
  onImport: (inputs: HostSaveInput[]) => Promise<void>;
  onClose: () => void;
}

export const SshConfigImportModal: React.FC<SshConfigImportModalProps> = ({
  existingHosts,
  groups,
  onImport,
  onClose,
}) => {
  const [configPath, setConfigPath] = useState('');
  const [exists, setExists] = useState(true);
  const [parsedHosts, setParsedHosts] = useState<ParsedSshConfigHost[]>([]);
  const [selectedAliases, setSelectedAliases] = useState<Set<string>>(new Set());
  const [targetGroup, setTargetGroup] = useState(groups[0] || '默认分组');
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);

  const existingKeys = useMemo(() => {
    const set = new Set<string>();
    for (const h of existingHosts) {
      set.add(`${h.username}@${h.host}:${h.port}`.toLowerCase());
      set.add(h.name.toLowerCase());
    }
    return set;
  }, [existingHosts]);

  const isDuplicate = useCallback(
    (item: ParsedSshConfigHost) =>
      existingKeys.has(`${item.username}@${item.host}:${item.port}`.toLowerCase()) ||
      existingKeys.has(item.alias.toLowerCase()),
    [existingKeys]
  );

  const loadConfig = useCallback(
    async (customPath?: string) => {
      setLoading(true);
      try {
        const res = await window.liteterm.sshConfig.parse(customPath);
        setConfigPath(res.filePath);
        setExists(res.exists);
        setParsedHosts(res.hosts);
        const initialSelected = new Set<string>();
        for (const h of res.hosts) {
          if (!isDuplicate(h)) {
            initialSelected.add(h.alias);
          }
        }
        setSelectedAliases(initialSelected);
      } finally {
        setLoading(false);
      }
    },
    [isDuplicate]
  );

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleBrowse = async () => {
    const picked = await window.liteterm.dialog.selectSshConfig();
    if (picked) {
      await loadConfig(picked);
    }
  };

  const toggleAlias = (alias: string) => {
    setSelectedAliases((prev) => {
      const next = new Set(prev);
      if (next.has(alias)) next.delete(alias);
      else next.add(alias);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedAliases.size === parsedHosts.length) {
      setSelectedAliases(new Set());
    } else {
      setSelectedAliases(new Set(parsedHosts.map((h) => h.alias)));
    }
  };

  const handleConfirmImport = async () => {
    const chosen = parsedHosts.filter((h) => selectedAliases.has(h.alias));
    if (chosen.length === 0) return;
    setImporting(true);
    try {
      const inputs: HostSaveInput[] = chosen.map((h) => ({
        name: h.alias,
        group: targetGroup.trim() || '默认分组',
        host: h.host,
        port: h.port,
        username: h.username,
        authType: h.authType,
        privateKeyPath: h.privateKeyPath,
        notes: h.notes,
        color: '#38bdf8',
      }));
      await onImport(inputs);
      onClose();
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" style={{ width: 640 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileDown size={16} color="var(--accent)" />
            <span>从 SSH Config 导入服务器</span>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ gap: 10 }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input
              className="form-input"
              style={{ fontFamily: 'Consolas, monospace', fontSize: 12 }}
              value={configPath}
              onChange={(e) => setConfigPath(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void loadConfig(configPath);
              }}
              placeholder="~/.ssh/config 路径"
            />
            <button className="btn btn-secondary btn-sm" onClick={() => void handleBrowse()}>
              <FolderOpen size={13} /> 选择文件
            </button>
            <button
              className="icon-btn"
              title="重新解析"
              onClick={() => void loadConfig(configPath || undefined)}
            >
              <RefreshCw size={14} />
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>导入到分组：</span>
              <input
                className="form-input"
                style={{ width: 150, padding: '4px 8px', fontSize: 12 }}
                list="ssh-import-groups"
                value={targetGroup}
                onChange={(e) => setTargetGroup(e.target.value)}
              />
              <datalist id="ssh-import-groups">
                {groups.map((g) => (
                  <option key={g} value={g} />
                ))}
                <option value="SSH Config" />
              </datalist>
            </div>

            {parsedHosts.length > 0 && (
              <button className="btn btn-secondary btn-sm" onClick={toggleAll}>
                {selectedAliases.size === parsedHosts.length ? '取消全选' : '全选'} (
                {selectedAliases.size}/{parsedHosts.length})
              </button>
            )}
          </div>

          <div className="ssh-import-list">
            {loading ? (
              <div style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                正在解析 SSH Config...
              </div>
            ) : !exists ? (
              <div style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                未找到配置文件：{configPath}
                <div style={{ marginTop: 6, fontSize: 11.5 }}>
                  可点击上方「选择文件」导入任意 OpenSSH config 文件
                </div>
              </div>
            ) : parsedHosts.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                该文件中未解析到有效主机条目（已自动跳过 Host * 通配符块）
              </div>
            ) : (
              parsedHosts.map((item) => {
                const checked = selectedAliases.has(item.alias);
                const dup = isDuplicate(item);
                return (
                  <div
                    key={item.alias}
                    className={`ssh-import-row ${checked ? 'selected' : ''}`}
                    onClick={() => toggleAlias(item.alias)}
                  >
                    {checked ? (
                      <CheckSquare size={15} color="var(--accent)" />
                    ) : (
                      <Square size={15} color="var(--text-muted)" />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <strong style={{ fontSize: 12.5 }}>{item.alias}</strong>
                        {dup && (
                          <span
                            className="theme-mode-pill"
                            style={{ marginLeft: 0, color: 'var(--yellow)', borderColor: 'var(--yellow)' }}
                          >
                            已存在
                          </span>
                        )}
                        <span className="theme-mode-pill" style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          {item.authType === 'privateKey' ? (
                            <>
                              <KeyRound size={10} /> 私钥
                            </>
                          ) : (
                            <>
                              <Lock size={10} /> 密码
                            </>
                          )}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: 11.5,
                          color: 'var(--text-secondary)',
                          fontFamily: 'Consolas, monospace',
                          marginTop: 2,
                        }}
                      >
                        {item.username}@{item.host}:{item.port}
                        {item.privateKeyPath ? ` · ${item.privateKeyPath}` : ''}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>
            取消
          </button>
          <button
            className="btn btn-primary"
            disabled={importing || selectedAliases.size === 0}
            onClick={() => void handleConfirmImport()}
          >
            {importing ? '导入中...' : `导入选中的 ${selectedAliases.size} 台主机`}
          </button>
        </div>
      </div>
    </div>
  );
};
