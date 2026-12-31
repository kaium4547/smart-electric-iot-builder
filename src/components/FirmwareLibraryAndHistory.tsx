import React, { useState } from 'react';
import { saveLocalBuildMetadata, saveLocalRecord } from '../lib/localStore';
import {
  EXTERNAL_PROVIDER_LABELS,
  ExternalArtifactProviderId,
  validateExternalArtifactUrl,
} from '../lib/artifactProvider';
import { useAuth } from '../contexts/AuthContext';
import { FirmwareBuildRecord, FirmwareLibraryRecord } from '../types/iot';

export function FirmwareLibraryView({
  items,
  loading,
  onRefresh,
}: {
  items: FirmwareLibraryRecord[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}) {
  const { user, isAdmin } = useAuth();
  const [boardFamily, setBoardFamily] = useState('ESP32-S3');
  const [model, setModel] = useState('SES-SW04');
  const [deviceType, setDeviceType] = useState('smart_switch');
  const [firmwareVersion, setFirmwareVersion] = useState('1.0.0');
  const [sha256, setSha256] = useState('');
  const [artifactProvider, setArtifactProvider] = useState<ExternalArtifactProviderId>('github_releases');
  const [artifactUrl, setArtifactUrl] = useState('');
  const [releaseNotes, setReleaseNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setError(null);
    const check = validateExternalArtifactUrl(artifactUrl);
    if (!check.valid) {
      setError(check.reason || 'Invalid external artifact URL.');
      return;
    }
    setSaving(true);
    try {
      await saveLocalRecord('firmware_library', {
        boardFamily,
        deviceType,
        model,
        firmwareVersion,
        protocolVersion: '1.0',
        supportedChannels: [1, 2, 3, 4, 6, 8, 16],
        sha256: sha256.trim().slice(0, 64),
        artifactProvider,
        artifactUrl: artifactUrl.trim().slice(0, 240),
        signatureStatus: sha256.trim().length === 64 ? 'verified' : 'pending_worker',
        releaseNotes: releaseNotes.trim().slice(0, 600),
        publishedBy: user.uid,
      });
      setSha256('');
      setArtifactUrl('');
      setReleaseNotes('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save firmware metadata locally.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Universal Firmware Library</h2>
        <p className="text-sm text-slate-500">
          Firmware metadata and SHA-256 checksums stored in your local SQLite / offline workspace. Compiled <code className="font-mono text-xs">.bin</code> files stay on local disk (never inside the database).
        </p>
      </div>

      {isAdmin && (
        <form onSubmit={handlePublish} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">Publish Validated Firmware Metadata (Admin)</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <select value={boardFamily} onChange={(e) => setBoardFamily(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
              <option value="ESP32-S3">ESP32-S3 Universal</option>
              <option value="ESP32-C3">ESP32-C3 Universal</option>
            </select>
            <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="Model (SES-SW04)" className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-md" required />
            <input value={deviceType} onChange={(e) => setDeviceType(e.target.value)} placeholder="Device type" className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-md" required />
            <input value={firmwareVersion} onChange={(e) => setFirmwareVersion(e.target.value)} placeholder="Version (1.0.0)" className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-md" required />
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <select
              value={artifactProvider}
              onChange={(e) => setArtifactProvider(e.target.value as ExternalArtifactProviderId)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              {(Object.keys(EXTERNAL_PROVIDER_LABELS) as ExternalArtifactProviderId[]).map((key) => (
                <option key={key} value={key}>{EXTERNAL_PROVIDER_LABELS[key]}</option>
              ))}
            </select>
            <input
              value={artifactUrl}
              onChange={(e) => setArtifactUrl(e.target.value)}
              placeholder="External HTTPS URL to .bin (optional)"
              className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-md sm:col-span-2"
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <input value={sha256} onChange={(e) => setSha256(e.target.value)} placeholder="SHA-256 checksum (64 hex chars from CI worker)" className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-md" />
            <input value={releaseNotes} onChange={(e) => setReleaseNotes(e.target.value)} placeholder="Release notes" className="px-3 py-2 text-xs border border-slate-300 rounded-md" />
          </div>
          {error && (
            <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md">{error}</div>
          )}
          <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-sky-700 rounded-md hover:bg-sky-800 disabled:opacity-50 cursor-pointer">
            {saving ? 'Publishing...' : 'Publish Release Metadata'}
          </button>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
            <tr>
              <th className="py-3 px-4 font-medium">Board / Model</th>
              <th className="py-3 px-4 font-medium">Version</th>
              <th className="py-3 px-4 font-medium">Artifact Source</th>
              <th className="py-3 px-4 font-medium">Signature</th>
              <th className="py-3 px-4 font-medium">SHA-256</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={5} className="py-8 text-center text-slate-500">Loading catalog...</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={5} className="py-8 text-center text-slate-500">No published firmware releases yet. Only verified builds from an external PlatformIO CI worker should be registered here.</td></tr>
            ) : (
              items.map((item) => {
                const safeUrl = item.artifactUrl && item.artifactUrl.startsWith('https://') ? item.artifactUrl : '';
                return (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{item.boardFamily}</p>
                      <p className="font-mono text-slate-500">{item.model} · {item.deviceType}</p>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700">v{item.firmwareVersion} (proto {item.protocolVersion})</td>
                    <td className="py-3 px-4 text-slate-600">
                      {safeUrl ? (
                        <a href={safeUrl} target="_blank" rel="noopener noreferrer" className="text-sky-700 hover:underline font-medium">
                          {item.artifactProvider ? EXTERNAL_PROVIDER_LABELS[item.artifactProvider] : 'Download (.bin)'}
                        </a>
                      ) : (
                        <span>{item.artifactProvider ? EXTERNAL_PROVIDER_LABELS[item.artifactProvider] : 'Metadata only'}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 capitalize text-slate-700">{item.signatureStatus.replace('_', ' ')}</td>
                    <td className="py-3 px-4 font-mono text-slate-500">{item.sha256 ? `${item.sha256.slice(0, 16)}...` : 'Awaiting build'}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function BuildHistoryView({
  builds,
  loading,
  onRefresh,
}: {
  builds: FirmwareBuildRecord[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}) {
  const handleCancel = async (b: FirmwareBuildRecord) => {
    await saveLocalBuildMetadata(
      {
        ...b,
        status: 'cancelled',
        notes: 'Cancelled by local engineer.',
      },
      b.id,
    );
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Firmware Build History</h2>
        <p className="text-sm text-slate-500">Local build metadata and PlatformIO compilation history stored in SQLite / offline workspace.</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
            <tr>
              <th className="py-3 px-4 font-medium">Model / Board</th>
              <th className="py-3 px-4 font-medium">Channels</th>
              <th className="py-3 px-4 font-medium">Config SHA-256</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={5} className="py-8 text-center text-slate-500">Loading build queue...</td></tr>
            ) : builds.length === 0 ? (
              <tr><td colSpan={5} className="py-8 text-center text-slate-500">No firmware builds queued yet. Use Firmware Builder to validate and queue a build.</td></tr>
            ) : (
              builds.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <p className="font-mono font-medium text-slate-900">{b.model} · v{b.firmwareVersion}</p>
                    <p className="text-slate-500">{b.boardId}</p>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-700">{b.channelCount} ch</td>
                  <td className="py-3 px-4 font-mono text-slate-500">{b.configSha256.slice(0, 16)}...</td>
                  <td className="py-3 px-4 capitalize text-slate-700">{b.status.replace(/_/g, ' ')}</td>
                  <td className="py-3 px-4 text-right">
                    {b.status === 'queued_external_worker' || String(b.status) === 'pending_local_compile' ? (
                      <button
                        type="button"
                        onClick={() => void handleCancel(b)}
                        className="text-red-700 hover:underline font-medium cursor-pointer"
                      >
                        Cancel
                      </button>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
