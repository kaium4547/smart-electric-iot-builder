import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileCode2, Send, ShieldAlert, Terminal } from 'lucide-react';
import { validateExternalArtifactUrl } from '../lib/artifactProvider';
import { HardwareProjectConfig } from '../lib/hardwareConfigModel';
import {
  downloadPhase3FirmwareZip,
  runFirmwareBuildPipeline,
} from '../lib/universalFirmwareEngine';
import {
  LocalBuildStatus,
  cancelLocalPioBuild,
  getLocalPioBuildStatus,
  saveLocalBuildMetadata,
  startLocalPioBuild,
} from '../lib/localStore';
import { useAuth } from '../contexts/AuthContext';

export function Phase3FirmwarePanel({
  config,
  onSaved,
}: {
  config: HardwareProjectConfig;
  onSaved: () => Promise<void>;
}) {
  const { user } = useAuth();
  const [firmwareVersion, setFirmwareVersion] = useState('1.0.0');
  const [mainsFreq, setMainsFreq] = useState<50 | 60>(50);
  const [relayActiveLow, setRelayActiveLow] = useState(true);
  const [includeMqtt, setIncludeMqtt] = useState(true);
  const [includeLocalApi, setIncludeLocalApi] = useState(true);
  const [includeProvisioning, setIncludeProvisioning] = useState(true);
  const [includeOta, setIncludeOta] = useState(true);
  const [preferredFramework, setPreferredFramework] = useState<'arduino' | 'espidf'>('arduino');
  const [activeFileIdx, setActiveFileIdx] = useState(0);
  const [externalArtifactUrl, setExternalArtifactUrl] = useState('');
  const [sourceDigest, setSourceDigest] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [localProjectDir, setLocalProjectDir] = useState('');
  const [localBuildStatus, setLocalBuildStatus] = useState<LocalBuildStatus | null>(null);
  const [localBuildError, setLocalBuildError] = useState<string | null>(null);
  const [buildingLocal, setBuildingLocal] = useState(false);

  const result = useMemo(
    () =>
      runFirmwareBuildPipeline(config, {
        firmwareVersion: firmwareVersion.trim() || '1.0.0',
        includeMqtt,
        includeLocalApi,
        includeProvisioning,
        includeOta,
        relayActiveLow,
        mainsFrequencyHz: mainsFreq,
        preferredFramework,
      }),
    [config, firmwareVersion, includeMqtt, includeLocalApi, includeProvisioning, includeOta, relayActiveLow, mainsFreq, preferredFramework],
  );

  const activeFile = result.files[activeFileIdx] || result.files[0];

  const handleDownloadZip = async () => {
    if (result.blocked) return;
    const sha = await downloadPhase3FirmwareZip(result);
    setSourceDigest(sha);
    setFeedback({
      type: 'ok',
      text: `Downloaded PlatformIO source ZIP (${result.buildId}). Source bundle SHA-256: ${sha.slice(0, 16)}... (NOT a compiled .bin hash).`,
    });
  };

  const handleQueueBuildMetadata = async () => {
    if (result.blocked) return;
    const urlCheck = validateExternalArtifactUrl(externalArtifactUrl);
    if (!urlCheck.valid) {
      setFeedback({ type: 'err', text: urlCheck.reason || 'Invalid external HTTPS artifact URL.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const digest = sourceDigest || (await downloadPhase3FirmwareZip(result));
      setSourceDigest(digest);
      const boardCode = result.boardId.includes('c3') ? 'esp32-c3-supermini' : 'esp32-s3-n16r8';
      await saveLocalBuildMetadata({
        ownerId: user.uid,
        buildId: result.buildId,
        projectName: config.project_name.trim().slice(0, 80) || 'Hardware Build',
        boardId: boardCode,
        targetBoardId: result.boardId.slice(0, 64),
        targetFamily: result.targetFamily,
        chip_target: result.targetFamily,
        framework: result.framework,
        model: `${config.products.light.enabled ? config.products.light.channels : 0}L-${config.products.fan.enabled ? config.products.fan.channels : 0}F-${config.products.pump.enabled ? config.products.pump.channels : 0}P`,
        channelCount: Math.min(
          16,
          Math.max(
            1,
            (config.products.light.enabled ? config.products.light.channels : 0) +
              (config.products.fan.enabled ? config.products.fan.channels : 0) +
              (config.products.pump.enabled ? config.products.pump.channels : 0),
          ),
        ),
        firmwareVersion: result.firmwareVersion,
        status: 'pending_local_compile',
        configSha256: digest,
        sourceDigestSha256: digest,
        binarySizeBytes: null,
        binarySha256: null,
        artifactProvider: externalArtifactUrl.trim() ? 'external_https' : 'unassigned',
        artifactUrl: externalArtifactUrl.trim() || null,
        requiresManualHardwareValidation: result.requiresManualHardwareValidation,
        notes: 'Phase 3 generated PlatformIO source metadata saved locally. Compile via local PlatformIO CLI to produce a real .bin.',
      });
      await onSaved();
      setFeedback({
        type: 'ok',
        text: `Saved build metadata (${result.buildId}) to local workspace. Status remains "pending_local_compile" until PlatformIO compiles a real .bin.`,
      });
    } catch (error) {
      setFeedback({
        type: 'err',
        text: error instanceof Error ? error.message : 'Failed to save build metadata locally.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Build Pipeline Options */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 grid md:grid-cols-12 gap-4 text-xs">
        <div className="md:col-span-2">
          <label className="block text-slate-600 mb-1">Firmware Version</label>
          <input
            value={firmwareVersion}
            onChange={(e) => setFirmwareVersion(e.target.value)}
            className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded"
          />
        </div>
        <div className="md:col-span-3">
          <label className="block text-slate-600 mb-1">Preferred Framework</label>
          <select
            value={preferredFramework}
            onChange={(e) => setPreferredFramework(e.target.value as 'arduino' | 'espidf')}
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
          >
            <option value="arduino">PlatformIO (Arduino Core)</option>
            <option value="espidf">ESP-IDF (Production ESP32)</option>
          </select>
        </div>
        <div className="md:col-span-2">
          <label className="block text-slate-600 mb-1">Mains Frequency</label>
          <select
            value={mainsFreq}
            onChange={(e) => setMainsFreq(Number(e.target.value) as 50 | 60)}
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
          >
            <option value={50}>50 Hz</option>
            <option value={60}>60 Hz</option>
          </select>
        </div>
        <div className="md:col-span-5 flex flex-wrap items-end gap-3 pb-1">
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={relayActiveLow} onChange={(e) => setRelayActiveLow(e.target.checked)} />Active-LOW Relay</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={includeMqtt} onChange={(e) => setIncludeMqtt(e.target.checked)} />MQTT</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={includeLocalApi} onChange={(e) => setIncludeLocalApi(e.target.checked)} />Local API</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={includeProvisioning} onChange={(e) => setIncludeProvisioning(e.target.checked)} />Provisioning</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={includeOta} onChange={(e) => setIncludeOta(e.target.checked)} />OTA</label>
        </div>
      </div>

      {/* Build Metadata & Separate 4-Stage Status Strip */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-mono space-y-0.5">
            <p className="text-slate-900 font-semibold">Build ID: {result.buildId}</p>
            <p className="text-slate-500">
              {result.boardName} · {result.mcuFamily} · Target: {result.targetFamily} · Framework: {result.framework} · Binary: Not compiled yet
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px] font-mono">
            <div><span className="block text-slate-400">Generated</span><span className={`font-semibold uppercase ${result.stages.generated === 'complete' ? 'text-emerald-700' : 'text-red-700'}`}>{result.stages.generated}</span></div>
            <div><span className="block text-slate-400">Compiled</span><span className="font-semibold uppercase text-slate-600">{result.stages.compiled}</span></div>
            <div><span className="block text-slate-400">HW Tested</span><span className="font-semibold uppercase text-slate-600">{result.stages.hardwareTested}</span></div>
            <div><span className="block text-slate-400">Verified</span><span className="font-semibold uppercase text-amber-700">{result.stages.verified}</span></div>
          </div>
        </div>

        {result.blocked && (
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-900 space-y-1">
            <p className="font-semibold flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 shrink-0" /> Firmware Generation Blocked — Feasibility NOT COMPATIBLE
            </p>
            <ul className="list-disc list-inside space-y-0.5">
              {result.blockReasons.map((r) => <li key={r}>{r}</li>)}
            </ul>
          </div>
        )}

        {!result.blocked && result.requiresManualHardwareValidation && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              This build targets an unverified or partially verified board profile ({result.boardName}). It is marked as <strong>requiring manual hardware validation</strong> before live mains use.
            </span>
          </div>
        )}

        {!result.blocked && (
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-sky-700" />
            <span>
              Local PlatformIO/ESP-IDF compiler is not installed in this browser sandbox. Never fakes a compiled binary. Compile using the generated <code className="font-mono">scripts/install_and_build.sh</code> or <code className="font-mono">.github/workflows/build-firmware.yml</code> to produce a verified <code className="font-mono">.bin</code> and SHA-256 checksum. USB flashing starts in Phase 4.
            </span>
          </div>
        )}
      </div>

      {/* Modules & Pinned Dependencies */}
      {!result.blocked && result.manifest && (
        <div className="grid lg:grid-cols-2 gap-5 items-start">
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-900">Selected Firmware Modules ({result.enabledModules.length})</h3>
            <p className="text-xs text-slate-500">Only modules required by your active Phase 2 configuration are generated.</p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {result.enabledModules.map((mod) => (
                <span key={mod} className="px-2 py-1 text-[11px] font-mono bg-slate-100 text-slate-800 rounded">
                  {mod}
                </span>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-900">Pinned Dependencies ({result.manifest.dependencies.length})</h3>
            {result.manifest.dependencies.length === 0 ? (
              <p className="text-xs text-slate-500">No external PlatformIO library dependencies needed (or ESP-IDF target).</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {result.manifest.dependencies.map((dep) => (
                  <div key={dep.id} className="py-1.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-mono text-slate-900">{dep.pioSpec}</p>
                      <p className="text-[11px] text-slate-500">{dep.reason}</p>
                    </div>
                    <span className="text-[10px] font-mono text-amber-700 whitespace-nowrap">Not installed locally</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Pipeline Logs */}
      <div className="bg-slate-950 text-slate-100 rounded-lg p-4 text-xs font-mono space-y-1">
        <p className="text-slate-400 flex items-center gap-1.5 pb-1 border-b border-slate-800">
          <Terminal className="w-3.5 h-3.5" /> Build Pipeline Log
        </p>
        {result.compilerLogs.map((line, i) => (
          <p key={`${i}-${line.slice(0, 12)}`} className={line.includes('ERROR') || line.includes('BLOCKED') ? 'text-red-400' : line.includes('WARNING') ? 'text-amber-300' : 'text-sky-200'}>
            {line}
          </p>
        ))}
      </div>

      {/* Generated Files Preview + Export / Save Metadata */}
      {!result.blocked && result.files.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <FileCode2 className="w-4 h-4 text-sky-700" />
              <span>Generated PlatformIO Project ({result.files.length} files)</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={externalArtifactUrl}
                onChange={(e) => setExternalArtifactUrl(e.target.value)}
                placeholder="Optional external HTTPS .bin URL"
                className="w-56 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded"
              />
              <button
                type="button"
                onClick={() => void handleDownloadZip()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Download ZIP
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleQueueBuildMetadata()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-sky-700 rounded-md hover:bg-sky-800 disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save Build Metadata'}
              </button>
            </div>
          </div>

          {feedback && (
            <div className={`mx-4 mt-3 p-2.5 rounded border text-xs ${feedback.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
              {feedback.text}
            </div>
          )}

          <div className="grid md:grid-cols-12 border-t border-slate-100 mt-3">
            <div className="md:col-span-4 border-r border-slate-200 bg-slate-50 divide-y divide-slate-200 max-h-96 overflow-auto">
              {result.files.map((file, idx) => (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setActiveFileIdx(idx)}
                  className={`w-full text-left px-3.5 py-2 text-xs font-mono cursor-pointer ${
                    idx === activeFileIdx ? 'bg-sky-50 text-sky-900 font-semibold' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {file.path}
                </button>
              ))}
            </div>
            <pre className="md:col-span-8 p-4 text-[11px] font-mono bg-slate-950 text-sky-100 overflow-auto max-h-96">
              {activeFile?.content}
            </pre>
          </div>
        </div>
      )}

      {/* Local PlatformIO CLI Compiler Trigger */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold text-slate-900 flex items-center gap-2">
            <Terminal className="w-4 h-4 text-sky-700" />
            Real Local PlatformIO Compile (via Local Device Agent)
          </div>
          <span className="text-[11px] text-slate-500">
            Target env: <code className="font-mono">{result.targetFamily}</code>
          </span>
        </div>
        <p className="text-slate-600">
          Extract your downloaded ZIP inside <code className="font-mono">data/builds/&lt;folder&gt;</code>, connect the Local SQLite Agent in Security Center, then enter the folder name below to run a real background <code className="font-mono">pio run</code> build. Source ZIP files are never flashed as binaries.
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            value={localProjectDir}
            onChange={(e) => setLocalProjectDir(e.target.value)}
            placeholder="Folder inside data/builds (e.g., esp32s3-4ch)"
            className="flex-1 min-w-[220px] px-3 py-1.5 border border-slate-300 rounded font-mono"
          />
          <button
            type="button"
            disabled={buildingLocal || !localProjectDir.trim()}
            onClick={() => {
              void (async () => {
                setBuildingLocal(true);
                setLocalBuildError(null);
                try {
                  await startLocalPioBuild({
                    project_dir: localProjectDir.trim(),
                    env_name: result.targetFamily,
                    chip_target: result.targetFamily,
                    board_profile_id: result.boardId,
                    firmware_version: result.firmwareVersion,
                  });
                  const poll = async () => {
                    const st = await getLocalPioBuildStatus();
                    setLocalBuildStatus(st);
                    if (st.status === 'compiling') {
                      globalThis.setTimeout(() => void poll(), 1200);
                    } else {
                      setBuildingLocal(false);
                      await onSaved();
                    }
                  };
                  void poll();
                } catch (err) {
                  setBuildingLocal(false);
                  setLocalBuildError(err instanceof Error ? err.message : 'Local build could not start.');
                }
              })();
            }}
            className="px-3 py-1.5 font-medium text-white bg-slate-900 rounded hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {buildingLocal ? 'Compiling...' : 'Start Local Compile'}
          </button>
          {buildingLocal && (
            <button
              type="button"
              onClick={() => void cancelLocalPioBuild().then(() => setBuildingLocal(false))}
              className="px-3 py-1.5 font-medium text-white bg-red-600 rounded cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>
        {localBuildError && (
          <div className="p-2.5 bg-red-50 border border-red-200 text-red-800 rounded">{localBuildError}</div>
        )}
        {localBuildStatus && (
          <div className="space-y-1.5">
            <div className="font-mono text-[11px] text-slate-700">
              Status: <strong>{localBuildStatus.status}</strong>
              {localBuildStatus.binary_path && ` · Output: ${localBuildStatus.binary_path}`}
              {localBuildStatus.sha256 && ` · SHA-256: ${localBuildStatus.sha256.slice(0, 16)}...`}
              {localBuildStatus.error && ` · Error: ${localBuildStatus.error}`}
            </div>
            {localBuildStatus.logs.length > 0 && (
              <pre className="p-2.5 bg-slate-950 text-sky-100 rounded text-[11px] font-mono max-h-40 overflow-y-auto">
                {localBuildStatus.logs.join('\n')}
              </pre>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
