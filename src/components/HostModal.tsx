import React, { useState } from 'react';
import { CheckCircle2, FolderOpen, KeyRound, Lock, PlugZap, X, XCircle } from 'lucide-react';
import { AuthType, HostPublic, HostSaveInput } from '../types';

interface HostModalProps {
  host: HostPublic | null;
  groups: string[];
  onClose: () => void;
  onSave: (input: HostSaveInput) => Promise<void>;
}

const COLOR_PRESETS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899'];

export const HostModal: React.FC<HostModalProps> = ({ host, groups, onClose, onSave }) => {
  const [name, setName] = useState(host?.name || '');
  const [group, setGroup] = useState(host?.group || groups[0] || '默认分组');
  const [hostname, setHostname] = useState(host?.host || '');
  const [port, setPort] = useState(String(host?.port || 22));
  const [username, setUsername] = useState(host?.username || 'root');
  const [authType, setAuthType] = useState<AuthType>(host?.authType || 'password');
  const [password, setPassword] = useState('');
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [privateKeyPath, setPrivateKeyPath] = useState(host?.privateKeyPath || '');
  const [passphrase, setPassphrase] = useState('');
  const [passphraseTouched, setPassphraseTouched] = useState(false);
  const [color, setColor] = useState(host?.color || '#3b82f6');
  const [notes, setNotes] = useState(host?.notes || '');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const handleBrowseKey = async () => {
    const selected = await window.liteterm.dialog.selectPrivateKey();
    if (selected) {
      setPrivateKeyPath(selected);
    }
  };

  const handleTest = async () => {
    if (!hostname.trim()) {
      setTestResult({ ok: false, message: '请填写主机地址' });
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await window.liteterm.ssh.test({
        sessionId: 'test',
        hostId: host && !passwordTouched && !passphraseTouched ? host.id : undefined,
        host: hostname.trim(),
        port: Number(port) || 22,
        username: username.trim() || 'root',
        authType,
        password: passwordTouched ? password : undefined,
        privateKeyPath: privateKeyPath.trim() || undefined,
        passphrase: passphraseTouched ? passphrase : undefined,
      });
      setTestResult({ ok: res.ok, message: res.message });
    } catch (err) {
      setTestResult({ ok: false, message: err instanceof Error ? err.message : String(err) });
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hostname.trim()) return;
    setSaving(true);
    try {
      await onSave({
        id: host?.id,
        name: name.trim() || `${username.trim() || 'root'}@${hostname.trim()}`,
        group: group.trim() || '默认分组',
        host: hostname.trim(),
        port: Number(port) || 22,
        username: username.trim() || 'root',
        authType,
        password: host ? (passwordTouched ? password : undefined) : password,
        privateKeyPath: privateKeyPath.trim() || undefined,
        passphrase: host ? (passphraseTouched ? passphrase : undefined) : passphrase,
        color,
        notes: notes.trim() || undefined,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>{host ? '编辑 SSH 主机' : '新建 SSH 主机'}</span>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-grid-2">
              <div className="form-row">
                <label className="form-label">名称（备注）</label>
                <input
                  className="form-input"
                  placeholder="例如：阿里云生产节点"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="form-row">
                <label className="form-label">所属分组</label>
                <input
                  className="form-input"
                  list="liteterm-group-list"
                  value={group}
                  onChange={(e) => setGroup(e.target.value)}
                />
                <datalist id="liteterm-group-list">
                  {groups.map((g) => (
                    <option key={g} value={g} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="form-grid-host">
              <div className="form-row">
                <label className="form-label">主机地址 / IP *</label>
                <input
                  className="form-input"
                  placeholder="192.168.1.100 或 example.com"
                  value={hostname}
                  required
                  autoFocus
                  onChange={(e) => setHostname(e.target.value)}
                />
              </div>
              <div className="form-row">
                <label className="form-label">端口</label>
                <input
                  className="form-input"
                  type="number"
                  min={1}
                  max={65535}
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                />
              </div>
            </div>

            <div className="form-grid-2">
              <div className="form-row">
                <label className="form-label">用户名</label>
                <input
                  className="form-input"
                  placeholder="root"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
              <div className="form-row">
                <label className="form-label">认证方式</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${authType === 'password' ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ flex: 1 }}
                    onClick={() => setAuthType('password')}
                  >
                    <Lock size={12} /> 密码
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${authType === 'privateKey' ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ flex: 1 }}
                    onClick={() => setAuthType('privateKey')}
                  >
                    <KeyRound size={12} /> 私钥
                  </button>
                </div>
              </div>
            </div>

            {authType === 'password' ? (
              <div className="form-row">
                <label className="form-label">
                  登录密码（本机安全加密存储）
                </label>
                <input
                  className="form-input"
                  type="password"
                  placeholder={
                    host?.hasPassword && !passwordTouched
                      ? '••••••••（留空保持原密码不变）'
                      : '输入 SSH 登录密码'
                  }
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setPasswordTouched(true);
                  }}
                />
              </div>
            ) : (
              <>
                <div className="form-row">
                  <label className="form-label">私钥文件路径</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      className="form-input"
                      placeholder="~/.ssh/id_rsa 或 id_ed25519"
                      value={privateKeyPath}
                      onChange={(e) => setPrivateKeyPath(e.target.value)}
                    />
                    <button type="button" className="btn btn-secondary" onClick={handleBrowseKey}>
                      <FolderOpen size={14} /> 浏览
                    </button>
                  </div>
                </div>
                <div className="form-row">
                  <label className="form-label">私钥口令（Passphrase，可选）</label>
                  <input
                    className="form-input"
                    type="password"
                    placeholder={
                      host?.hasPassphrase && !passphraseTouched
                        ? '••••••••（留空保持不变）'
                        : '若私钥无加密口令可留空'
                    }
                    value={passphrase}
                    onChange={(e) => {
                      setPassphrase(e.target.value);
                      setPassphraseTouched(true);
                    }}
                  />
                </div>
              </>
            )}

            <div className="form-row">
              <label className="form-label">标签颜色</label>
              <div style={{ display: 'flex', gap: 8 }}>
                {COLOR_PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: '50%',
                      background: c,
                      border: color === c ? '2px solid var(--text-primary)' : '2px solid transparent',
                    }}
                  />
                ))}
              </div>
            </div>

            <div className="form-row">
              <label className="form-label">备注</label>
              <input
                className="form-input"
                placeholder="可选备注信息..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            {testResult && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 7,
                  fontSize: 12,
                  background: testResult.ok ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.14)',
                  color: testResult.ok ? 'var(--green)' : 'var(--red)',
                }}
              >
                {testResult.ok ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                <span>{testResult.message}</span>
              </div>
            )}
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-secondary"
              style={{ marginRight: 'auto' }}
              disabled={testing}
              onClick={handleTest}
            >
              <PlugZap size={14} /> {testing ? '测试中...' : '测试连接'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? '保存中...' : '保存主机'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
