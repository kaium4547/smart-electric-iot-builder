import React, { useState } from 'react';
import { Database, Download, ShieldCheck } from 'lucide-react';
import {
  INTEGRATION_STATUS_LABELS,
  IntegrationDescriptor,
  IntegrationStatus,
  getInitialIntegrations,
} from '../lib/envConfig';
import { checkAgentHealth } from '../lib/usbDeviceClient';
import { exportLocalWorkspaceSnapshot, saveLocalRecord } from '../lib/localStore';
import { computeSha256 } from '../lib/firmwareGenerator';
import { useAuth } from '../contexts/AuthContext';
import { AdminLogRecord, DeviceModelRecord, UserProfile } from '../types/iot';

const STATUS_CLASS: Record<IntegrationStatus, string> = {
  not_configured: 'text-slate-600',
  configured: 'text-sky-700',
  connected: 'text-emerald-700',
  connection_failed: 'text-red-700',
};

export function SecurityCenterView() {
  const {
    backendMode,
    dbHealth,
    agentUrl,
    connectSqliteAgent,
    disconnectSqliteAgent,
  } = useAuth();
  const [urlInput, setUrlInput] = useState(agentUrl);
  const [tokenInput, setTokenInput] = useState('');
  const [hashInput, setHashInput] = useState('');
  const [computedHash, setComputedHash] = useState('');
  const [checking, setChecking] = useState(false);
  const [integrations, setIntegrations] = useState<IntegrationDescriptor[]>(() => getInitialIntegrations());
  const [lastCheckMessage, setLastCheckMessage] = useState<string>('');

  const handleConnectAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setChecking(true);
    setLastCheckMessage('');
    try {
      const [agentHealth, sqlite] = await Promise.all([
        checkAgentHealth(urlInput),
        connectSqliteAgent(urlInput, tokenInput),
      ]);
      setIntegrations((prev) =>
        prev.map((item) => {
          if (item.id === 'local_sqlite_agent') {
            return {
              ...item,
              status: 'connected',
              detail: `SQLite v${sqlite.sqlite_version} schema v${sqlite.schema_version} (${sqlite.db_filename}, ${sqlite.db_size_bytes.toLocaleString()} B).`,
            };
          }
          if (item.id === 'platformio_cli') {
            return {
              ...item,
              status: agentHealth.platformio_available ? 'connected' : 'not_configured',
              detail: agentHealth.platformio_available
                ? 'PlatformIO CLI detected by Local Agent.'
                : 'PlatformIO CLI not found in PATH. Run local-agent/check_environment.bat.',
            };
          }
          if (item.id === 'esptool_usb') {
            return {
              ...item,
              status: agentHealth.esptool_available ? 'connected' : 'connection_failed',
              detail: agentHealth.esptool_available
                ? `esptool available inside Python ${agentHealth.python_version}.`
                : 'esptool missing inside Local Agent Python environment.',
            };
          }
          return item;
        }),
      );
      setLastCheckMessage(`Connected to Local SQLite Agent v${agentHealth.agent_version} on ${agentHealth.host}:${agentHealth.port}.`);
    } catch (err) {
      setLastCheckMessage(err instanceof Error ? err.message : 'Failed to connect to Local SQLite Agent.');
      setIntegrations((prev) =>
        prev.map((item) =>
          item.id === 'local_sqlite_agent'
            ? { ...item, status: 'connection_failed', detail: 'Could not reach local agent or invalid session token.' }
            : item,
        ),
      );
    } finally {
      setChecking(false);
    }
  };

  const handleExportBackup = async () => {
    const snap = await exportLocalWorkspaceSnapshot();
    const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smart-electric-local-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFileHash = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setComputedHash(await computeSha256(await file.arrayBuffer()));
  };

  const handleTextHash = async () => {
    if (!hashInput) return;
    setComputedHash(await computeSha256(hashInput));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Local Settings, SQLite &amp; Security</h2>
          <p className="text-sm text-slate-500">
            Zero cloud runtime dependencies. Connect the localhost SQLite agent for disk persistence and real PlatformIO builds.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleExportBackup()}
          className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-md hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Export Local JSON Backup
        </button>
      </div>

      {/* Local SQLite Agent Connection */}
      <form onSubmit={(e) => void handleConnectAgent(e)} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Database className="w-4 h-4 text-sky-700" />
            Local SQLite Database &amp; Device Agent (127.0.0.1 only)
          </h3>
          <span className={`text-xs font-semibold ${backendMode === 'sqlite_agent' ? 'text-emerald-700' : 'text-slate-600'}`}>
            Mode: {backendMode === 'sqlite_agent' ? 'SQLite Disk DB Connected' : 'Browser Offline Storage'}
          </span>
        </div>

        <div className="grid md:grid-cols-3 gap-3 text-xs">
          <input
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="http://127.0.0.1:17842"
            className="px-3 py-2 border border-slate-300 rounded-md font-mono"
          />
          <input
            type="password"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="Session token from start_local.bat"
            className="px-3 py-2 border border-slate-300 rounded-md font-mono"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={checking || !tokenInput.trim()}
              className="flex-1 px-3 py-2 font-medium text-white bg-sky-700 rounded-md hover:bg-sky-800 disabled:opacity-50 cursor-pointer"
            >
              {checking ? 'Connecting...' : 'Connect SQLite Agent'}
            </button>
            {backendMode === 'sqlite_agent' && (
              <button
                type="button"
                onClick={disconnectSqliteAgent}
                className="px-3 py-2 border border-slate-300 text-slate-700 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Disconnect
              </button>
            )}
          </div>
        </div>

        {lastCheckMessage && <p className="text-xs font-mono text-slate-600">{lastCheckMessage}</p>}

        {dbHealth && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100 text-[11px]">
            <div className="p-2 bg-slate-50 rounded border border-slate-200">
              <div className="text-slate-500">SQLite</div>
              <div className="font-mono font-semibold text-slate-900">v{dbHealth.sqlite_version}</div>
            </div>
            <div className="p-2 bg-slate-50 rounded border border-slate-200">
              <div className="text-slate-500">Schema</div>
              <div className="font-mono font-semibold text-slate-900">v{dbHealth.schema_version}</div>
            </div>
            <div className="p-2 bg-slate-50 rounded border border-slate-200">
              <div className="text-slate-500">Projects / Devices</div>
              <div className="font-mono font-semibold text-slate-900">
                {dbHealth.table_counts.projects ?? 0} / {dbHealth.table_counts.connected_devices ?? 0}
              </div>
            </div>
            <div className="p-2 bg-slate-50 rounded border border-slate-200">
              <div className="text-slate-500">Firmware Metadata</div>
              <div className="font-mono font-semibold text-slate-900">{dbHealth.table_counts.firmware_builds ?? 0}</div>
            </div>
          </div>
        )}
      </form>

      {/* Integration Status Matrix */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-sky-700" />
          <h3 className="text-sm font-semibold text-slate-900">Local &amp; Optional Integrations</h3>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
            <tr>
              <th className="py-3 px-4 font-medium">Integration</th>
              <th className="py-3 px-4 font-medium">Scope</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {integrations.map((item) => (
              <tr key={item.id} className="hover:bg-slate-50 align-top">
                <td className="py-3 px-4 font-semibold text-slate-900">{item.name}</td>
                <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">{item.scope}</td>
                <td className={`py-3 px-4 font-semibold whitespace-nowrap ${STATUS_CLASS[item.status]}`}>
                  {INTEGRATION_STATUS_LABELS[item.status]}
                </td>
                <td className="py-3 px-4 space-y-1 text-slate-600">
                  <p>{item.detail}</p>
                  <p className="text-[11px] text-slate-500">{item.setupHint}</p>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* SHA-256 Tool */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
        <h3 className="text-sm font-semibold text-slate-900">Local SHA-256 Firmware Integrity Verifier</h3>
        <p className="text-slate-600">Select a compiled <code className="font-mono">.bin</code> or ZIP archive to verify its SHA-256 digest offline.</p>
        <input type="file" onChange={(e) => void handleFileHash(e)} className="block w-full text-xs text-slate-600" />
        <div className="flex gap-2">
          <input value={hashInput} onChange={(e) => setHashInput(e.target.value)} placeholder="Or hash text/config string..." className="flex-1 px-3 py-1.5 border border-slate-300 rounded-md font-mono" />
          <button type="button" onClick={() => void handleTextHash()} className="px-3 py-1.5 bg-slate-900 text-white rounded-md cursor-pointer">Hash</button>
        </div>
        {computedHash && (
          <div className="p-2.5 bg-slate-950 text-sky-300 rounded font-mono break-all">
            {computedHash}
          </div>
        )}
      </div>
    </div>
  );
}

export function ProductManagementView({
  models,
  onRefresh,
}: {
  models: DeviceModelRecord[];
  onRefresh: () => Promise<void>;
}) {
  const [modelCode, setModelCode] = useState('SES-SW08');
  const [name, setName] = useState('8-Gang Smart Switch');
  const [productType, setProductType] = useState('smart_light_switch');
  const [boardFamily, setBoardFamily] = useState('ESP32-S3');
  const [channelCount, setChannelCount] = useState(8);

  const handleAddModel = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveLocalRecord('device_models', {
      modelCode: modelCode.trim().toUpperCase(),
      name: name.trim(),
      productType,
      boardFamily,
      channelCount: Number(channelCount),
      hardwareRevision: 'rev2.0',
      active: true,
    });
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Product Model Catalog</h2>
        <p className="text-sm text-slate-500">Local Smart Electric hardware model definitions (SQLite / offline storage).</p>
      </div>

      <form onSubmit={(e) => void handleAddModel(e)} className="bg-white border border-slate-200 rounded-lg p-5 grid sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <input value={modelCode} onChange={(e) => setModelCode(e.target.value)} placeholder="Model Code" className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-md" required />
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Display Name" className="px-3 py-2 text-xs border border-slate-300 rounded-md lg:col-span-2" required />
        <select value={boardFamily} onChange={(e) => setBoardFamily(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
          <option value="ESP32-S3">ESP32-S3</option>
          <option value="ESP32-C3">ESP32-C3</option>
          <option value="ESP8266">ESP8266</option>
        </select>
        <input type="number" min={1} max={16} value={channelCount} onChange={(e) => setChannelCount(Number(e.target.value))} className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-md" required />
        <button type="submit" className="px-3 py-2 text-xs font-medium text-white bg-sky-700 rounded-md hover:bg-sky-800 cursor-pointer">
          Add Model
        </button>
        <input value={productType} onChange={(e) => setProductType(e.target.value)} placeholder="Product Type" className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-md lg:col-span-2" required />
      </form>

      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
            <tr>
              <th className="py-3 px-4 font-medium">Model Code</th>
              <th className="py-3 px-4 font-medium">Name</th>
              <th className="py-3 px-4 font-medium">Board</th>
              <th className="py-3 px-4 font-medium">Channels</th>
              <th className="py-3 px-4 font-medium">Revision</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {models.length === 0 ? (
              <tr><td colSpan={5} className="py-8 text-center text-slate-500">No custom catalog records yet. Built-in profiles are active in Hardware Configurator.</td></tr>
            ) : (
              models.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono font-semibold text-slate-900">{m.modelCode}</td>
                  <td className="py-3 px-4 text-slate-800">{m.name}</td>
                  <td className="py-3 px-4 text-slate-600">{m.boardFamily}</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-700">{m.channelCount}</td>
                  <td className="py-3 px-4 font-mono text-slate-500">{m.hardwareRevision}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminPortalView({
  users,
  logs,
}: {
  users: UserProfile[];
  logs: AdminLogRecord[];
  onRefresh: () => Promise<void>;
}) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Private Local Workspace Mode</h2>
        <p className="text-sm text-slate-500">
          Public accounts, multi-user roles, and cloud administration were removed in Phase 5. This workspace runs solely for your local engineering machine.
        </p>
      </div>
      <div className="bg-white border border-slate-200 rounded-lg p-5 text-xs text-slate-600 space-y-2">
        <p><strong>Active Owner:</strong> {users[0]?.displayName || 'Local Engineer'} ({users[0]?.email || 'local@device.offline'})</p>
        <p><strong>Recorded local audit entries:</strong> {logs.length}</p>
      </div>
    </div>
  );
}
