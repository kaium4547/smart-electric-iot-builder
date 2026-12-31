import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  MCU_COMPATIBILITY_REGISTRY,
  McuBoardRegistryEntry,
} from '../data/mcuCompatibilityRegistry';
import {
  CUSTOM_BOARDS_STORAGE_KEY,
  mergeRegistryEntries,
} from '../lib/customBoardRegistry';
import {
  CUSTOM_GPIO_PROFILES_KEY,
  CustomGpioPinConfig,
  CustomGpioProfile,
  GPIO_FUNCTIONS,
  GpioFunctionId,
  autoAllocateGpioPins,
  createDefaultGpioProfile,
  createDefaultPinConfig,
  exportGpioProfileJson,
  importGpioProfileJson,
  validateGpioProfile,
} from '../lib/customGpioManager';
import { loadStudioJson, saveStudioJson, triggerFileDownload } from '../lib/studioStorage';

export function PinManagerView() {
  const [customBoards, setCustomBoards] = useState<McuBoardRegistryEntry[]>([]);
  const [savedProfiles, setSavedProfiles] = useState<CustomGpioProfile[]>([]);
  const [boardId, setBoardId] = useState<string>('esp32-s3-n16r8-board');
  const [profileName, setProfileName] = useState<string>('ESP32-S3 Custom Map');
  const [pinConfigs, setPinConfigs] = useState<CustomGpioPinConfig[]>([]);
  const [filter, setFilter] = useState<'all' | 'assigned' | 'usable' | 'strapping' | 'reserved'>('all');
  const [statusMessage, setStatusMessage] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const allBoards = useMemo(() => mergeRegistryEntries(customBoards), [customBoards]);
  const boardsWithPins = useMemo(() => allBoards.filter((b) => b.pinMap.length > 0), [allBoards]);

  const selectedBoard = useMemo(
    () => allBoards.find((b) => b.id === boardId) ?? boardsWithPins[0] ?? MCU_COMPATIBILITY_REGISTRY[0],
    [allBoards, boardId, boardsWithPins],
  );

  useEffect(() => {
    void (async () => {
      const [cb, gp] = await Promise.all([
        loadStudioJson<McuBoardRegistryEntry[]>(CUSTOM_BOARDS_STORAGE_KEY),
        loadStudioJson<CustomGpioProfile[]>(CUSTOM_GPIO_PROFILES_KEY),
      ]);
      if (Array.isArray(cb)) setCustomBoards(cb);
      if (Array.isArray(gp)) setSavedProfiles(gp);
    })();
  }, []);

  useEffect(() => {
    setPinConfigs(selectedBoard.pinMap.map(createDefaultPinConfig));
    setProfileName(`${selectedBoard.name} Custom Map`);
    setStatusMessage(null);
  }, [selectedBoard.id]);

  const validation = useMemo(
    () => validateGpioProfile(selectedBoard, pinConfigs),
    [selectedBoard, pinConfigs],
  );

  const errorCount = validation.messages.filter((m) => m.severity === 'error').length;
  const warningCount = validation.messages.filter((m) => m.severity === 'warning').length;
  const assignedCount = pinConfigs.filter((c) => c.fn !== 'unassigned').length;

  const pinSpecMap = useMemo(
    () => new Map(selectedBoard.pinMap.map((p) => [p.gpio, p])),
    [selectedBoard],
  );

  const visibleRows = useMemo(() => {
    return pinConfigs.filter((cfg) => {
      const spec = pinSpecMap.get(cfg.gpio);
      if (!spec) return false;
      if (filter === 'assigned') return cfg.fn !== 'unassigned';
      if (filter === 'usable') return spec.usable;
      if (filter === 'strapping') return spec.strapping;
      if (filter === 'reserved') return !spec.usable;
      return true;
    });
  }, [pinConfigs, pinSpecMap, filter]);

  const updatePin = (gpio: number, patch: Partial<CustomGpioPinConfig>) => {
    setPinConfigs((prev) =>
      prev.map((c) => {
        if (c.gpio !== gpio) return c;
        const next = { ...c, ...patch };
        if (patch.fn) {
          const meta = GPIO_FUNCTIONS.find((f) => f.id === patch.fn);
          if (meta) {
            next.direction = meta.defaultDirection;
            next.ioMode = meta.requiresPwm
              ? 'pwm'
              : meta.requiresAdc
                ? 'analog'
                : meta.requiresInterrupt
                  ? 'interrupt'
                  : 'digital';
            if (meta.id === 'relay' || meta.id === 'external_driver' || meta.id === 'buzzer') {
              next.initialState = 'OFF';
              next.safeBootState = 'OFF';
              next.externalDriverRequired = true;
            }
          }
        }
        return next;
      }),
    );
  };

  const handleAutoAllocate = (preset: '4l_btn' | 'combo' | 'sensor') => {
    const requests =
      preset === '4l_btn'
        ? [
            { fn: 'relay' as GpioFunctionId, channelId: 'light_01', customLabel: 'Light 1 Relay' },
            { fn: 'relay' as GpioFunctionId, channelId: 'light_02', customLabel: 'Light 2 Relay' },
            { fn: 'relay' as GpioFunctionId, channelId: 'light_03', customLabel: 'Light 3 Relay' },
            { fn: 'relay' as GpioFunctionId, channelId: 'light_04', customLabel: 'Light 4 Relay' },
            { fn: 'push_button' as GpioFunctionId, channelId: 'btn_01', customLabel: 'Button 1' },
            { fn: 'push_button' as GpioFunctionId, channelId: 'btn_02', customLabel: 'Button 2' },
            { fn: 'status_led' as GpioFunctionId, channelId: 'led_01', customLabel: 'Status LED' },
          ]
        : preset === 'combo'
          ? [
              { fn: 'relay' as GpioFunctionId, channelId: 'light_01', customLabel: 'Light 1' },
              { fn: 'relay' as GpioFunctionId, channelId: 'light_02', customLabel: 'Light 2' },
              { fn: 'pwm_output' as GpioFunctionId, channelId: 'fan_01', customLabel: 'Fan PWM' },
              { fn: 'relay' as GpioFunctionId, channelId: 'pump_01', customLabel: 'Pump Pilot' },
              { fn: 'float_sensor' as GpioFunctionId, channelId: 'float_low', customLabel: 'Float Low' },
              { fn: 'buzzer' as GpioFunctionId, channelId: 'buz_01', customLabel: 'Alert Buzzer' },
            ]
          : [
              { fn: 'i2c' as GpioFunctionId, channelId: 'i2c_sda', customLabel: 'BME280 SDA' },
              { fn: 'i2c' as GpioFunctionId, channelId: 'i2c_scl', customLabel: 'BME280 SCL' },
              { fn: 'motion_sensor' as GpioFunctionId, channelId: 'pir_01', customLabel: 'PIR Motion' },
              { fn: 'status_led' as GpioFunctionId, channelId: 'led_01', customLabel: 'Status LED' },
            ];

    const res = autoAllocateGpioPins(selectedBoard, requests);
    setPinConfigs(res.pins);
    setStatusMessage(
      res.unassigned.length > 0
        ? { tone: 'err', text: `Auto-allocated with ${res.unassigned.length} unassigned request(s): ${res.unassigned.join(', ')}` }
        : { tone: 'ok', text: `Safely auto-allocated ${requests.length} pin(s) avoiding reserved pins.` },
    );
  };

  const handleSaveProfile = () => {
    const profile: CustomGpioProfile = {
      ...createDefaultGpioProfile(selectedBoard, profileName.trim() || `${selectedBoard.name} Custom`),
      pins: pinConfigs,
    };
    const next = [profile, ...savedProfiles.slice(0, 19)];
    setSavedProfiles(next);
    void saveStudioJson(CUSTOM_GPIO_PROFILES_KEY, next);
    setStatusMessage({ tone: 'ok', text: `Saved profile "${profile.name}" locally.` });
  };

  const handleExport = () => {
    const profile: CustomGpioProfile = {
      ...createDefaultGpioProfile(selectedBoard, profileName),
      pins: pinConfigs,
    };
    triggerFileDownload(`${selectedBoard.id}-gpio-profile.json`, exportGpioProfileJson(profile));
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importGpioProfileJson(String(reader.result || ''));
      if (!res.valid || !res.profile) {
        setStatusMessage({ tone: 'err', text: res.error || 'Import failed.' });
        return;
      }
      setBoardId(res.profile.boardId);
      setProfileName(res.profile.name);
      setPinConfigs(res.profile.pins);
      setStatusMessage({ tone: 'ok', text: `Imported GPIO profile "${res.profile.name}".` });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const inputCls =
    'px-2 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Custom GPIO Configuration Manager
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Assign any supported pin manually or auto-allocate from the versioned MCU Registry. Invalid mappings block unsafe builds.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
          <span className="text-slate-600 dark:text-slate-300">Assigned: {assignedCount}</span>
          <span className={errorCount > 0 ? 'text-red-600 dark:text-red-400 font-semibold' : 'text-emerald-700 dark:text-emerald-400'}>
            {errorCount > 0 ? `${errorCount} Error(s)` : '0 Errors'}
          </span>
          <span className={warningCount > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500'}>
            {warningCount} Warning(s)
          </span>
        </div>
      </div>

      {/* Board & Profile Toolbar */}
      <div className="bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[230px] flex-1">
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Target Board (Registry)</label>
            <select
              value={selectedBoard.id}
              onChange={(e) => setBoardId(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {boardsWithPins.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.familyGroup} · {b.revision})
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[200px] flex-1">
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Profile Name</label>
            <input
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleSaveProfile}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-sky-700 text-white hover:bg-sky-800 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" /> Save Profile
            </button>
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" /> Import
            </button>
            <input ref={fileRef} type="file" accept=".json" onChange={handleImport} className="hidden" />
            <button
              type="button"
              onClick={() => {
                setPinConfigs(selectedBoard.pinMap.map(createDefaultPinConfig));
                setStatusMessage({ tone: 'ok', text: 'Reset all pins to unassigned default.' });
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          </div>
        </div>

        {/* Auto-Allocate & Filter Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 text-slate-500 mr-1">
              <Sparkles className="w-3.5 h-3.5 text-sky-600" /> Auto-Allocate:
            </span>
            <button
              type="button"
              onClick={() => handleAutoAllocate('4l_btn')}
              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              4 Lights + 2 Buttons + LED
            </button>
            <button
              type="button"
              onClick={() => handleAutoAllocate('combo')}
              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              2L + Fan + Pump + Float + Buzzer
            </button>
            <button
              type="button"
              onClick={() => handleAutoAllocate('sensor')}
              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Sensor Node (I2C + PIR)
            </button>
          </div>

          <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-900 rounded">
            {(['all', 'assigned', 'usable', 'strapping', 'reserved'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded capitalize cursor-pointer ${
                  filter === tab
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {/* Saved Profiles quick loader */}
        {savedProfiles.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
            <span className="text-slate-500">Saved Profiles:</span>
            {savedProfiles.slice(0, 6).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setBoardId(p.boardId);
                  setProfileName(p.name);
                  setPinConfigs(p.pins);
                  setStatusMessage({ tone: 'ok', text: `Loaded "${p.name}".` });
                }}
                className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 hover:border-sky-500 text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                {p.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Status & Validation Banner */}
      {(statusMessage || validation.messages.length > 0) && (
        <div className="space-y-2">
          {statusMessage && (
            <div
              className={`px-3.5 py-2 text-xs rounded border ${
                statusMessage.tone === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
                  : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-800 dark:text-red-300'
              }`}
            >
              {statusMessage.text}
            </div>
          )}
          {validation.messages.length > 0 && (
            <div className="bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-1.5 max-h-40 overflow-y-auto">
              {validation.messages.map((m, idx) => (
                <div key={idx} className="flex items-start gap-2 text-xs">
                  {m.severity === 'error' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <span className="font-mono text-[11px] text-slate-500 shrink-0">[{m.code}]</span>
                  <span className={m.severity === 'error' ? 'text-red-700 dark:text-red-300' : 'text-amber-800 dark:text-amber-300'}>
                    {m.message}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Electrical Notice */}
      <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
        <ShieldCheck className="w-3.5 h-3.5 text-sky-600 shrink-0" />
        <span>
          Logic voltage: <strong>{selectedBoard.operatingVoltage}</strong>. Never wire 5V signals or AC mains directly to MCU pins. Use opto-isolators, MOSFETs, or level shifters as required.
        </span>
      </div>

      {/* Interactive Pin Table */}
      <div className="bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
        <table className="w-full text-left text-[11px]">
          <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
            <tr>
              <th className="py-2.5 px-3 font-medium">Pin</th>
              <th className="py-2.5 px-2 font-medium">Board Role</th>
              <th className="py-2.5 px-2 font-medium">Function</th>
              <th className="py-2.5 px-2 font-medium">Dir / Pull</th>
              <th className="py-2.5 px-2 font-medium">Active / Boot</th>
              <th className="py-2.5 px-2 font-medium">Channel ID</th>
              <th className="py-2.5 px-2 font-medium">Logic</th>
              <th className="py-2.5 px-3 font-medium">Label / Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {visibleRows.map((cfg) => {
              const spec = pinSpecMap.get(cfg.gpio)!;
              const rowErr = validation.messages.some((m) => m.gpio === cfg.gpio && m.severity === 'error');
              const rowWarn = !rowErr && validation.messages.some((m) => m.gpio === cfg.gpio && m.severity === 'warning');
              return (
                <tr
                  key={cfg.gpio}
                  className={
                    rowErr
                      ? 'bg-red-50/70 dark:bg-red-950/25'
                      : rowWarn
                        ? 'bg-amber-50/60 dark:bg-amber-950/20'
                        : !spec.usable
                          ? 'bg-slate-50/60 dark:bg-slate-900/30 opacity-80'
                          : ''
                  }
                >
                  <td className="py-2 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap tabular-nums">
                    GPIO{cfg.gpio}
                    {spec.boardLabel && <span className="ml-1 text-slate-400 font-normal">({spec.boardLabel})</span>}
                  </td>
                  <td className="py-2 px-2 whitespace-nowrap">
                    <span
                      className={`font-mono ${
                        !spec.usable
                          ? 'text-red-700 dark:text-red-400'
                          : spec.strapping
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {spec.role.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="py-2 px-2">
                    <select
                      value={cfg.fn}
                      onChange={(e) => updatePin(cfg.gpio, { fn: e.target.value as GpioFunctionId })}
                      className={`${inputCls} min-w-[140px]`}
                    >
                      <option value="unassigned">Unassigned</option>
                      <optgroup label="Input">
                        {GPIO_FUNCTIONS.filter((f) => f.category === 'Input').map((f) => (
                          <option key={f.id} value={f.id}>{f.label}</option>
                        ))}
                      </optgroup>
                      <optgroup label="Output">
                        {GPIO_FUNCTIONS.filter((f) => f.category === 'Output').map((f) => (
                          <option key={f.id} value={f.id}>{f.label}</option>
                        ))}
                      </optgroup>
                      <optgroup label="Advanced">
                        {GPIO_FUNCTIONS.filter((f) => f.category === 'Advanced').map((f) => (
                          <option key={f.id} value={f.id}>{f.label}</option>
                        ))}
                      </optgroup>
                    </select>
                  </td>
                  <td className="py-2 px-2 whitespace-nowrap space-x-1">
                    <select
                      value={cfg.direction}
                      onChange={(e) => updatePin(cfg.gpio, { direction: e.target.value as CustomGpioPinConfig['direction'] })}
                      className={inputCls}
                    >
                      <option value="input">IN</option>
                      <option value="output">OUT</option>
                      <option value="bidirectional">BI</option>
                    </select>
                    <select
                      value={cfg.pullMode}
                      onChange={(e) => updatePin(cfg.gpio, { pullMode: e.target.value as CustomGpioPinConfig['pullMode'] })}
                      className={inputCls}
                    >
                      <option value="none">No Pull</option>
                      <option value="pullup">PU</option>
                      <option value="pulldown">PD</option>
                    </select>
                  </td>
                  <td className="py-2 px-2 whitespace-nowrap space-x-1">
                    <select
                      value={cfg.activeLevel}
                      onChange={(e) => updatePin(cfg.gpio, { activeLevel: e.target.value as 'HIGH' | 'LOW' })}
                      className={inputCls}
                    >
                      <option value="HIGH">Active HI</option>
                      <option value="LOW">Active LO</option>
                    </select>
                    <select
                      value={cfg.initialState}
                      onChange={(e) => updatePin(cfg.gpio, { initialState: e.target.value as CustomGpioPinConfig['initialState'] })}
                      className={inputCls}
                    >
                      <option value="OFF">Boot OFF</option>
                      <option value="ON">Boot ON</option>
                      <option value="FLOAT">Float</option>
                    </select>
                  </td>
                  <td className="py-2 px-2">
                    <input
                      value={cfg.channelId}
                      onChange={(e) => updatePin(cfg.gpio, { channelId: e.target.value })}
                      placeholder="light_01"
                      className={`${inputCls} w-24 font-mono`}
                    />
                  </td>
                  <td className="py-2 px-2">
                    <select
                      value={cfg.logicVoltage}
                      onChange={(e) => updatePin(cfg.gpio, { logicVoltage: e.target.value as '3.3V' | '5V_shifted' })}
                      className={inputCls}
                    >
                      <option value="3.3V">3.3V</option>
                      <option value="5V_shifted">5V (Shift)</option>
                    </select>
                  </td>
                  <td className="py-2 px-3">
                    <input
                      value={cfg.customLabel}
                      onChange={(e) => updatePin(cfg.gpio, { customLabel: e.target.value })}
                      placeholder={spec.note.slice(0, 26)}
                      className={`${inputCls} w-36`}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
