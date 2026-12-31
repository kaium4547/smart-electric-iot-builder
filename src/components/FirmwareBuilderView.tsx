import { useMemo, useState } from 'react';
import { CheckCircle2, AlertTriangle, Download, FileCode2, Send, ShieldAlert } from 'lucide-react';
import {
  BOARD_PROFILES,
  DEFAULT_DEVICE_MODELS,
  PRODUCT_TYPES,
  generateSafePinMap,
  validatePinConfiguration,
} from '../data/boardRegistry';
import {
  computeSha256,
  downloadConfigBundleZip,
  downloadSingleFile,
  generateFirmwareFiles,
} from '../lib/firmwareGenerator';
import { saveLocalBuildMetadata, saveLocalRecord } from '../lib/localStore';
import { useAuth } from '../contexts/AuthContext';
import { BoardId, FirmwareConfigInput, ProductTypeId } from '../types/iot';

interface FirmwareBuilderViewProps {
  onBuildQueued: () => Promise<void>;
}

const STEPS = [
  '1. Board',
  '2. Product',
  '3. Model',
  '4. Channels',
  '5. Hardware',
  '6. Pin Map',
  '7. Config Files',
  '8. Build Queue',
];

export function FirmwareBuilderView({ onBuildQueued }: FirmwareBuilderViewProps) {
  const { user } = useAuth();
  const [step, setStep] = useState(0);
  const [boardId, setBoardId] = useState<BoardId>('esp32-s3-n16r8');
  const [productType, setProductType] = useState<ProductTypeId>('smart_light_switch');
  const [modelCode, setModelCode] = useState('SES-SW04');
  const [channelCount, setChannelCount] = useState(4);
  const [projectName, setProjectName] = useState('Smart Electric Home Node');
  const [firmwareVersion, setFirmwareVersion] = useState('1.0.0');
  const [relayType, setRelayType] = useState<'mechanical' | 'solid_state'>('mechanical');
  const [relayPolarity, setRelayPolarity] = useState<'active_low' | 'active_high'>('active_low');
  const [driverMode, setDriverMode] = useState<'direct_gpio' | 'mcp23017'>('direct_gpio');
  const [includeButtons, setIncludeButtons] = useState(true);
  const [includeStatusLed, setIncludeStatusLed] = useState(true);
  const [includeI2cSensor, setIncludeI2cSensor] = useState(false);
  const [powerRestorePolicy, setPowerRestorePolicy] = useState<'last_state' | 'always_off' | 'always_on'>('last_state');
  const [wifiMode, setWifiMode] = useState<'ap_sta_fallback' | 'ble_provisioning' | 'sta_only'>('ap_sta_fallback');
  const [mcpAddress, setMcpAddress] = useState('0x20');
  const [activeFileIdx, setActiveFileIdx] = useState(0);
  const [manualPins, setManualPins] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const board = BOARD_PROFILES[boardId];
  const product = PRODUCT_TYPES.find((p) => p.id === productType) ?? PRODUCT_TYPES[0];
  const compatibleChannels = product.supportedChannels.filter((ch) => board.supportedChannels.includes(ch));

  const generatedMap = useMemo(() => {
    const base = generateSafePinMap(boardId, channelCount, {
      driverMode,
      includeButtons,
      includeStatusLed,
      includeI2cSensor,
      productType,
    });
    const patched = base.assignments.map((a) =>
      manualPins[a.id] !== undefined && a.expanderPin === undefined
        ? { ...a, gpio: manualPins[a.id] }
        : a,
    );
    return { ...base, assignments: patched };
  }, [boardId, channelCount, driverMode, includeButtons, includeStatusLed, includeI2cSensor, productType, manualPins]);

  const configInput: FirmwareConfigInput = useMemo(
    () => ({
      projectName,
      boardId,
      productType,
      model: modelCode,
      channelCount,
      firmwareVersion,
      protocolVersion: '1.0',
      hardwareVersion: 'rev2.0',
      relayType,
      relayPolarity,
      driverMode: generatedMap.effectiveDriverMode,
      includeButtons,
      includeStatusLed,
      includeI2cSensor,
      powerRestorePolicy,
      wifiMode,
      i2cSda: generatedMap.i2cSda,
      i2cScl: generatedMap.i2cScl,
      mcpAddress,
      assignments: generatedMap.assignments,
    }),
    [
      projectName,
      boardId,
      productType,
      modelCode,
      channelCount,
      firmwareVersion,
      relayType,
      relayPolarity,
      generatedMap,
      includeButtons,
      includeStatusLed,
      includeI2cSensor,
      powerRestorePolicy,
      wifiMode,
      mcpAddress,
    ],
  );

  const issues = useMemo(() => validatePinConfiguration(configInput), [configInput]);
  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const generatedFiles = useMemo(() => generateFirmwareFiles(configInput), [configInput]);

  const selectModel = (code: string) => {
    setModelCode(code);
    const m = DEFAULT_DEVICE_MODELS.find((item) => item.modelCode === code);
    if (m) {
      setProductType(m.productType);
      setChannelCount(m.channelCount);
      setBoardId(m.recommendedBoard);
      setDriverMode(m.useMcp23017Recommended ? 'mcp23017' : 'direct_gpio');
      setManualPins({});
    }
  };

  const handleDownloadZip = async () => {
    setFeedback(null);
    const sha = await downloadConfigBundleZip(modelCode, generatedFiles);
    setFeedback({ type: 'ok', text: `Downloaded ${modelCode.toLowerCase()}-config-bundle.zip (SHA-256: ${sha.slice(0, 16)}...).` });
  };

  const handleQueueBuild = async () => {
    if (!user) return;
    if (errorCount > 0) {
      setFeedback({ type: 'err', text: `Resolve ${errorCount} validation error(s) before queuing a build.` });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const combined = generatedFiles.map((f) => `${f.filename}:${f.content}`).join('\n');
      const configSha256 = await computeSha256(combined);

      const cfg = await saveLocalRecord('hardware_configurations', {
        ownerId: user.uid,
        name: projectName.slice(0, 80),
        boardId,
        productType,
        model: modelCode,
        channelCount,
        configMode: 'universal_profile',
        relayType,
        relayPolarity,
        powerRestorePolicy,
        wifiMode,
        useMcp23017: configInput.driverMode === 'mcp23017',
        i2cSda: configInput.i2cSda,
        i2cScl: configInput.i2cScl,
        pinMap: configInput.assignments.map((a) => ({
          id: a.id,
          function: a.function,
          component: a.component,
          gpio: a.gpio,
          expanderPin: a.expanderPin || '',
          direction: a.direction,
        })),
        configSha256,
      });

      await saveLocalBuildMetadata({
        ownerId: user.uid,
        configId: cfg.id,
        boardId,
        chip_target: boardId.includes('c3') ? 'esp32c3' : 'esp32s3',
        model: modelCode,
        productType,
        channelCount,
        firmwareVersion,
        protocolVersion: '1.0',
        status: 'pending_local_compile',
        configSha256,
        notes: 'Saved locally. Compile via local PlatformIO CLI to generate a real .bin image.',
      });

      await onBuildQueued();
      setFeedback({
        type: 'ok',
        text: 'Configuration and build metadata saved locally (status: pending_local_compile). Download the config bundle ZIP to compile with PlatformIO CLI.',
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Could not save build request locally.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-1 overflow-x-auto pb-2 border-b border-slate-200">
        {STEPS.map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={() => setStep(idx)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              step === idx
                ? 'bg-sky-700 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-6">
        {step === 0 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-slate-900">Select Target Board</h2>
            <div className="grid md:grid-cols-2 gap-4">
              {Object.values(BOARD_PROFILES).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setBoardId(b.id);
                    setManualPins({});
                  }}
                  className={`text-left border rounded-lg overflow-hidden transition-colors cursor-pointer ${
                    boardId === b.id ? 'border-sky-700 ring-1 ring-sky-700' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="aspect-[16/9] bg-slate-100 overflow-hidden">
                    <img src={b.imagePath} alt={b.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  </div>
                  <div className="p-4">
                    <p className="font-semibold text-sm text-slate-900">{b.name}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{b.mcuFamily}</p>
                    <p className="text-xs font-mono text-slate-600 mt-2">
                      Flash {b.flashSizeMb}MB · PSRAM {b.psramSizeMb}MB · Safe Direct Max {b.directSafeMaxChannels} ch
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-slate-900">Select Product Type</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {PRODUCT_TYPES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setProductType(p.id);
                    if (!p.supportedChannels.includes(channelCount)) {
                      setChannelCount(p.supportedChannels[0]);
                    }
                  }}
                  className={`text-left p-4 border rounded-lg transition-colors cursor-pointer ${
                    productType === p.id ? 'border-sky-700 bg-sky-50/40' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <p className="text-sm font-semibold text-slate-900">{p.label}</p>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">{p.description}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-slate-900">Select Device Model</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {DEFAULT_DEVICE_MODELS.map((m) => (
                <button
                  key={m.modelCode}
                  type="button"
                  onClick={() => selectModel(m.modelCode)}
                  className={`text-left p-4 border rounded-lg transition-colors cursor-pointer ${
                    modelCode === m.modelCode ? 'border-sky-700 bg-sky-50/40' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <p className="font-mono text-xs text-sky-700 font-medium">{m.modelCode}</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">{m.name}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {m.channelCount} ch · {m.hardwareRevision}
                    {m.useMcp23017Recommended ? ' · MCP23017' : ''}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-slate-900">Select Channel Count</h2>
            <p className="text-sm text-slate-500">
              Showing counts supported by {board.name} and {product.label}. Channels above {board.directSafeMaxChannels} automatically use an MCP23017 I2C GPIO expander.
            </p>
            <div className="flex flex-wrap gap-3">
              {compatibleChannels.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => {
                    setChannelCount(ch);
                    if (ch > board.directSafeMaxChannels || ch >= 16) setDriverMode('mcp23017');
                    setManualPins({});
                  }}
                  className={`px-6 py-4 rounded-lg border text-left transition-colors cursor-pointer ${
                    channelCount === ch ? 'border-sky-700 bg-sky-700 text-white' : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-900'
                  }`}
                >
                  <p className="text-xl font-semibold tabular-nums">{ch}</p>
                  <p className={`text-xs ${channelCount === ch ? 'text-sky-100' : 'text-slate-500'}`}>
                    {ch > board.directSafeMaxChannels ? 'MCP23017' : 'Direct GPIO'}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-5">
            <h2 className="text-lg font-semibold text-slate-900">Hardware Configuration</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Project Name</label>
                <input
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Firmware Version</label>
                <input
                  value={firmwareVersion}
                  onChange={(e) => setFirmwareVersion(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Driver Mode</label>
                <select
                  value={generatedMap.effectiveDriverMode}
                  disabled={channelCount > board.directSafeMaxChannels}
                  onChange={(e) => setDriverMode(e.target.value as 'direct_gpio' | 'mcp23017')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white disabled:bg-slate-100"
                >
                  <option value="direct_gpio">Direct GPIO</option>
                  <option value="mcp23017">MCP23017 I2C Expander</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Relay Type</label>
                <select value={relayType} onChange={(e) => setRelayType(e.target.value as 'mechanical' | 'solid_state')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                  <option value="mechanical">Mechanical Relay</option>
                  <option value="solid_state">Solid State Relay (SSR)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Relay Polarity</label>
                <select value={relayPolarity} onChange={(e) => setRelayPolarity(e.target.value as 'active_low' | 'active_high')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                  <option value="active_low">Active LOW (Optocoupler)</option>
                  <option value="active_high">Active HIGH (Transistor)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Power Restoration</label>
                <select value={powerRestorePolicy} onChange={(e) => setPowerRestorePolicy(e.target.value as 'last_state' | 'always_off' | 'always_on')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                  <option value="last_state">Restore Last State (NVS)</option>
                  <option value="always_off">Always OFF on Boot</option>
                  <option value="always_on">Always ON on Boot</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Wi-Fi Provisioning Mode</label>
                <select value={wifiMode} onChange={(e) => setWifiMode(e.target.value as 'ap_sta_fallback' | 'ble_provisioning' | 'sta_only')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                  <option value="ap_sta_fallback">AP Setup Fallback + STA</option>
                  <option value="ble_provisioning">BLE Provisioning</option>
                  <option value="sta_only">Station Only</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">MCP23017 I2C Address</label>
                <select value={mcpAddress} onChange={(e) => setMcpAddress(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md bg-white">
                  <option value="0x20">0x20 (A0-A2 GND)</option>
                  <option value="0x21">0x21</option>
                  <option value="0x22">0x22</option>
                  <option value="0x24">0x24</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-6 pt-2">
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input type="checkbox" checked={includeButtons} onChange={(e) => setIncludeButtons(e.target.checked)} className="rounded border-slate-300" />
                <span>Physical Push Buttons</span>
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input type="checkbox" checked={includeStatusLed} onChange={(e) => setIncludeStatusLed(e.target.checked)} className="rounded border-slate-300" />
                <span>Status Indicator LED</span>
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input type="checkbox" checked={includeI2cSensor} onChange={(e) => setIncludeI2cSensor(e.target.checked)} className="rounded border-slate-300" />
                <span>Enable I2C Sensor Bus</span>
              </label>
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Validated Pin Manager</h2>
                <p className="text-sm text-slate-500">
                  {errorCount === 0
                    ? `Pin map passes safety registry checks (${warningCount} warning${warningCount === 1 ? '' : 's'}).`
                    : `${errorCount} blocking conflict(s) detected.`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManualPins({})}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Reset to Safe Defaults
              </button>
            </div>

            {issues.length > 0 && (
              <div className="space-y-2">
                {issues.map((issue, idx) => (
                  <div
                    key={idx}
                    className={`flex items-start gap-2.5 p-3 rounded-md border text-xs ${
                      issue.severity === 'error'
                        ? 'bg-red-50 border-red-200 text-red-800'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                    }`}
                  >
                    {issue.severity === 'error' ? (
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{issue.message}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">Function</th>
                    <th className="py-2.5 px-3 font-medium">Connected Component</th>
                    <th className="py-2.5 px-3 font-medium">Direction</th>
                    <th className="py-2.5 px-3 font-medium">Assigned Pin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {configInput.assignments.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono font-medium text-slate-700">{row.function}</td>
                      <td className="py-2.5 px-3 text-slate-800">{row.component}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-500">{row.direction}</td>
                      <td className="py-2.5 px-3">
                        {row.expanderPin ? (
                          <span className="font-mono text-sky-700">MCP23017 · {row.expanderPin}</span>
                        ) : (
                          <select
                            value={row.gpio ?? ''}
                            onChange={(e) =>
                              setManualPins((prev) => ({
                                ...prev,
                                [row.id]: Number(e.target.value),
                              }))
                            }
                            className="px-2 py-1 font-mono text-xs border border-slate-300 rounded bg-white"
                          >
                            {board.pins
                              .filter((p) => p.restriction === 'safe' || p.restriction === 'strapping' || p.gpio === row.gpio)
                              .map((p) => (
                                <option key={p.gpio} value={p.gpio}>
                                  {p.label}{p.restriction === 'strapping' ? ' (strapping)' : ''}
                                </option>
                              ))}
                          </select>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {step === 6 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Generated Firmware Configuration Files</h2>
                <p className="text-sm text-slate-500">Drop directly into firmware/esp32_universal/include/ to compile real firmware.</p>
              </div>
              <button
                type="button"
                onClick={() => void handleDownloadZip()}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-700 rounded-md hover:bg-sky-800 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download Config Bundle (.zip)</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-md">
              {generatedFiles.map((file, idx) => (
                <button
                  key={file.filename}
                  type="button"
                  onClick={() => setActiveFileIdx(idx)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded transition-colors cursor-pointer ${
                    activeFileIdx === idx ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  <span>{file.filename}</span>
                </button>
              ))}
            </div>

            <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-950 text-slate-100">
              <div className="flex items-center justify-between px-4 py-2 bg-slate-900 border-b border-slate-800 text-xs">
                <span className="font-mono text-slate-300">{generatedFiles[activeFileIdx].filename}</span>
                <button
                  type="button"
                  onClick={() => downloadSingleFile(generatedFiles[activeFileIdx])}
                  className="text-sky-300 hover:text-sky-200 cursor-pointer"
                >
                  Download file
                </button>
              </div>
              <pre className="p-4 text-xs font-mono overflow-x-auto leading-relaxed max-h-96">
                {generatedFiles[activeFileIdx].content}
              </pre>
            </div>
          </div>
        )}

        {step === 7 && (
          <div className="space-y-5">
            <h2 className="text-lg font-semibold text-slate-900">Validate &amp; Queue External Firmware Build</h2>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 space-y-2">
              <p className="font-medium text-slate-900">Honest Build Architecture</p>
              <p>
                This platform never fakes ESP32 binary compilation. Saving a build writes a verified configuration hash and build record to your local offline workspace for PlatformIO CLI compilation (<code className="font-mono text-xs">firmware/github-actions/platformio-build.yml</code>).
              </p>
            </div>

            <div className="grid sm:grid-cols-3 gap-4 border border-slate-200 rounded-lg p-4 text-xs">
              <div>
                <p className="text-slate-500">Model &amp; Board</p>
                <p className="mt-1 font-mono font-medium text-slate-900">{modelCode} · {board.name}</p>
              </div>
              <div>
                <p className="text-slate-500">Channels &amp; Driver</p>
                <p className="mt-1 font-mono font-medium text-slate-900">
                  {channelCount} ch · {configInput.driverMode === 'mcp23017' ? 'MCP23017 I2C' : 'Direct GPIO'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Safety Validation</p>
                <p className={`mt-1 font-medium flex items-center gap-1 ${errorCount === 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                  {errorCount === 0 ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
                  <span>{errorCount === 0 ? 'Passed registry rules' : `${errorCount} blocking errors`}</span>
                </p>
              </div>
            </div>

            {feedback && (
              <div
                className={`p-3 rounded-md border text-xs ${
                  feedback.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                {feedback.text}
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={submitting || errorCount > 0}
                onClick={() => void handleQueueBuild()}
                className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-sky-700 rounded-md hover:bg-sky-800 disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>{submitting ? 'Saving Build...' : 'Save Build Metadata Locally'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadZip()}
                className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download Config Bundle (.zip)</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between">
        <button
          type="button"
          disabled={step === 0}
          onClick={() => setStep((s) => Math.max(0, s - 1))}
          className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
        >
          Previous Step
        </button>
        <button
          type="button"
          disabled={step === STEPS.length - 1}
          onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
          className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
        >
          Next Step
        </button>
      </div>
    </div>
  );
}
