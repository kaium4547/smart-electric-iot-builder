import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Plus, RotateCcw, Save, ShieldAlert, Trash2, Wrench } from 'lucide-react';
import {
  COMPONENT_CATEGORY_LABELS,
  HARDWARE_COMPONENTS_CATALOG,
} from '../data/hardwareComponentsCatalog';
import { MCU_COMPATIBILITY_REGISTRY } from '../data/mcuCompatibilityRegistry';
import {
  applyPresetToConfig,
  createDefaultSensorModule,
  createExampleConfig4L2F1P,
  DimmerLoadType,
  DimmerType,
  ExpansionMode,
  exportLogicalConfigJson,
  FanControlType,
  FanManualControl,
  FloatSensorMode,
  HardwareProjectConfig,
  ManualSwitchType,
  SensorKind,
} from '../lib/hardwareConfigModel';
import {
  evaluateHardwareFeasibility,
  FeasibilityStatus,
} from '../lib/hardwareFeasibilityEngine';
import { computeSha256 } from '../lib/firmwareGenerator';
import { saveLocalRecord } from '../lib/localStore';
import { useAuth } from '../contexts/AuthContext';
import { Phase3FirmwarePanel } from './Phase3FirmwarePanel';

type WorkbenchTab = 'products' | 'hardware' | 'feasibility' | 'allocation' | 'wiring' | 'firmware';

const STATUS_BANNER: Record<FeasibilityStatus, { box: string; text: string; icon: 'ok' | 'warn' | 'err' }> = {
  COMPATIBLE: {
    box: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    text: 'text-emerald-700',
    icon: 'ok',
  },
  'COMPATIBLE WITH ADDITIONAL HARDWARE': {
    box: 'bg-amber-50 border-amber-200 text-amber-900',
    text: 'text-amber-700',
    icon: 'warn',
  },
  'NOT COMPATIBLE': {
    box: 'bg-red-50 border-red-200 text-red-900',
    text: 'text-red-700',
    icon: 'err',
  },
};

export function HardwareConfiguratorView({
  lang = 'en',
  onSaved,
}: {
  lang?: 'en' | 'bn';
  onSaved: () => Promise<void>;
}) {
  const { user } = useAuth();
  const [config, setConfig] = useState<HardwareProjectConfig>(() => createExampleConfig4L2F1P());
  const [tab, setTab] = useState<WorkbenchTab>('products');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const report = useMemo(() => evaluateHardwareFeasibility(config), [config]);
  const logicalJson = useMemo(() => exportLogicalConfigJson(config), [config]);
  const jsonPreview = useMemo(() => JSON.stringify(logicalJson, null, 2), [logicalJson]);

  const setProduct = <K extends keyof HardwareProjectConfig['products']>(
    key: K,
    patch: Partial<HardwareProjectConfig['products'][K]>,
  ) => {
    setConfig((prev) => ({
      ...prev,
      products: {
        ...prev.products,
        [key]: { ...prev.products[key], ...patch },
      },
    }));
    setFeedback(null);
  };

  const updateComponentQty = (componentId: string, qty: number) => {
    const safeQty = Math.max(0, Math.min(32, Math.floor(qty) || 0));
    setConfig((prev) => {
      const rest = prev.selected_components.filter((c) => c.componentId !== componentId);
      return {
        ...prev,
        selected_components: safeQty > 0 ? [...rest, { componentId, quantity: safeQty }] : rest,
      };
    });
  };

  const getSelectedQty = (componentId: string) =>
    config.selected_components.find((c) => c.componentId === componentId)?.quantity || 0;

  const setManualOverride = (signalId: string, rawValue: string) => {
    setConfig((prev) => {
      const next = { ...prev.manual_pin_overrides };
      if (rawValue === 'auto') {
        delete next[signalId];
      } else {
        next[signalId] = Number(rawValue);
      }
      return { ...prev, manual_pin_overrides: next };
    });
  };

  const clearManualOverrides = () => {
    setConfig((prev) => ({ ...prev, manual_pin_overrides: {} }));
  };

  const handleExportJson = () => {
    const blob = new Blob([jsonPreview], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${config.project_name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'hardware'}-phase2-config.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSaveToFirestore = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const configSha256 = await computeSha256(jsonPreview);
      const { light, fan, pump, dimmer } = config.products;
      const lCh = light.enabled ? light.channels : 0;
      const fCh = fan.enabled ? fan.channels : 0;
      const pCh = pump.enabled ? pump.channels : 0;
      const dCh = dimmer.enabled ? dimmer.channels : 0;
      const totalCh = Math.min(16, Math.max(1, lCh + fCh + pCh + dCh));
      await saveLocalRecord('hardware_configurations', {
        ownerId: user.uid,
        name: config.project_name.trim().slice(0, 80) || 'Hardware Prototype',
        boardId: report.board.id.slice(0, 48),
        productType: 'universal_hardware_config',
        model: `${lCh}L-${fCh}F-${pCh}P-${dCh}D`,
        channelCount: totalCh,
        configMode: 'phase2_feasibility',
        relayType: light.relayType,
        useMcp23017: report.resources.mcp23017ChipsNeeded > 0,
        pinMap: report.allocations
          .filter((a) => a.gpio !== null || a.expanderPin)
          .slice(0, 40)
          .map((a) => ({
            id: a.signalId,
            function: a.function,
            gpio: a.gpio ?? -1,
            expanderPin: a.expanderPin || null,
            direction: a.direction.toUpperCase(),
          })),
        configSha256,
      });
      await onSaved();
      setFeedback({
        type: 'ok',
        text: `Saved Phase 2 config locally (SHA-256: ${configSha256.slice(0, 14)}...). Feasibility: ${report.status}.`,
      });
    } catch (error) {
      setFeedback({
        type: 'err',
        text: error instanceof Error ? error.message : 'Failed to save local hardware configuration.',
      });
    } finally {
      setSaving(false);
    }
  };

  const banner = STATUS_BANNER[report.status];
  const { light, fan, pump, dimmer, sensors, custom_gpio } = config.products;

  return (
    <div className="space-y-5">
      {/* Header + Presets */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {lang === 'bn' ? 'ইউনিভার্সাল হার্ডওয়্যার কনফিগারেটর ও ফিজিবিলিটি ইঞ্জিন' : 'Universal Hardware Configurator & Feasibility Engine'}
          </h2>
          <p className="text-sm text-slate-500">
            {lang === 'bn'
              ? 'Phase 2: প্রতিটি প্রোডাক্ট স্বাধীন। Phase 1 MCU রেজিস্ট্রি অনুযায়ী রিয়েল GPIO বরাদ্দ ও যাচাই।'
              : 'Phase 2: Independent products validated live against the versioned Phase 1 MCU Compatibility Registry.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {([
            ['4L2F1P', '4L + 2F + 1P'],
            ['2L3F2P', '2L + 3F + 2P'],
            ['8L_ONLY', '8L Only'],
            ['6F_ONLY', '6F Only'],
            ['4P_ONLY', '4P Only'],
          ] as const).map(([preset, label]) => (
            <button
              key={preset}
              type="button"
              onClick={() => setConfig((prev) => applyPresetToConfig(preset, prev))}
              className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-50 text-slate-700 cursor-pointer"
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Project & MCU Selector */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 grid md:grid-cols-12 gap-4">
        <div className="md:col-span-5">
          <label className="block text-xs font-medium text-slate-700 mb-1">
            {lang === 'bn' ? 'প্রজেক্টের নাম' : 'Project Name'}
          </label>
          <input
            value={config.project_name}
            onChange={(e) => setConfig((prev) => ({ ...prev, project_name: e.target.value }))}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
        </div>
        <div className="md:col-span-7">
          <label className="block text-xs font-medium text-slate-700 mb-1">
            {lang === 'bn' ? 'MCU / মডিউল / ডেভ বোর্ড (Phase 1 Registry)' : 'Target MCU / Module / Dev Board (Phase 1 Registry)'}
          </label>
          <select
            value={config.mcu_id}
            onChange={(e) => setConfig((prev) => ({ ...prev, mcu_id: e.target.value, manual_pin_overrides: {} }))}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
          >
            {MCU_COMPATIBILITY_REGISTRY.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} · {item.familyGroup} ({item.level.replace('_', ' ')}, {item.validationStatus.replace('_', ' ')})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Live Feasibility Banner + 4 Separate Verification Stages */}
      <div className={`border rounded-lg p-4 flex flex-wrap items-center justify-between gap-4 ${banner.box}`}>
        <div className="flex items-start gap-3">
          {banner.icon === 'ok' && <CheckCircle2 className="w-5 h-5 mt-0.5 shrink-0 text-emerald-700" />}
          {banner.icon === 'warn' && <Wrench className="w-5 h-5 mt-0.5 shrink-0 text-amber-700" />}
          {banner.icon === 'err' && <ShieldAlert className="w-5 h-5 mt-0.5 shrink-0 text-red-700" />}
          <div>
            <p className={`text-sm font-bold tracking-wide ${banner.text}`}>{report.status}</p>
            <p className="text-xs opacity-90 mt-0.5">
              {report.allocations.length} signal(s) · {report.issues.filter((i) => i.severity === 'error').length} error(s) ·{' '}
              {report.issues.filter((i) => i.severity === 'hardware_required').length} extra HW note(s) ·{' '}
              {report.issues.filter((i) => i.severity === 'warning').length} warning(s)
              {report.boardVerificationPending && ' · Final hardware validation pending'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px] font-mono">
          <div>
            <span className="block opacity-70">Simulated</span>
            <span className="font-semibold uppercase">{report.verificationStages.simulated}</span>
          </div>
          <div>
            <span className="block opacity-70">Compiled</span>
            <span className="font-semibold uppercase">{report.verificationStages.compiled}</span>
          </div>
          <div>
            <span className="block opacity-70">HW Tested</span>
            <span className="font-semibold uppercase">{report.verificationStages.hardwareTested}</span>
          </div>
          <div>
            <span className="block opacity-70">Verified</span>
            <span className="font-semibold uppercase">{report.verificationStages.verified}</span>
          </div>
        </div>
      </div>

      {/* Workbench Tabs */}
      <div className="flex flex-wrap border-b border-slate-200 gap-1">
        {([
          { id: 'products', label: '1. Products' },
          { id: 'hardware', label: `2. Hardware & BOM (${config.selected_components.reduce((a, b) => a + b.quantity, 0)})` },
          { id: 'feasibility', label: `3. Feasibility (${report.issues.length})` },
          { id: 'allocation', label: `4. GPIO Allocation (${report.allocations.length})` },
          { id: 'wiring', label: '5. Wiring Prep & JSON' },
          { id: 'firmware', label: '6. Firmware Build (Phase 3)' },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              tab === t.id
                ? 'border-sky-600 text-sky-800 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: PRODUCTS */}
      {tab === 'products' && (
        <div className="grid lg:grid-cols-2 gap-5 items-start">
          {/* A. Light Controller */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={light.enabled}
                  onChange={(e) => setProduct('light', { enabled: e.target.checked, channels: e.target.checked ? Math.max(1, light.channels) : 0 })}
                />
                <span className="text-sm font-semibold text-slate-900">A. Light Controller</span>
              </label>
              <input
                type="number"
                min={0}
                max={32}
                disabled={!light.enabled}
                value={light.channels}
                onChange={(e) => {
                  const ch = Math.max(0, Math.min(32, Number(e.target.value) || 0));
                  setProduct('light', {
                    channels: ch,
                    enabled: ch > 0,
                    manualSwitchCount: light.manualSwitchSynced ? ch : light.manualSwitchCount,
                  });
                }}
                className="w-20 px-2.5 py-1 text-sm font-mono text-right border border-slate-300 rounded-md disabled:bg-slate-50"
              />
            </div>

            {light.enabled && (
              <div className="grid sm:grid-cols-2 gap-3 pt-3 border-t border-slate-100 text-xs">
                <div>
                  <label className="block text-slate-600 mb-1">Relay Module</label>
                  <select
                    value={light.relayModuleId}
                    onChange={(e) => setProduct('light', { relayModuleId: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    {HARDWARE_COMPONENTS_CATALOG.filter((c) => c.category === 'relay_module').map((c) => (
                      <option key={c.id} value={c.id}>{c.model}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Relay Type</label>
                  <select
                    value={light.relayType}
                    onChange={(e) => setProduct('light', { relayType: e.target.value as 'electromechanical' | 'solid_state' })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="electromechanical">Electromechanical Relay</option>
                    <option value="solid_state">Solid-State Relay (SSR)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Manual Switch Type</label>
                  <select
                    value={light.manualSwitchType}
                    onChange={(e) => setProduct('light', { manualSwitchType: e.target.value as ManualSwitchType })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="momentary_push">Momentary Push Switch</option>
                    <option value="toggle_latch">Toggle / Latch (Low-V)</option>
                    <option value="rocker_low_voltage">Rocker (Low-V)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">GPIO Expansion</label>
                  <select
                    value={light.expansionMode}
                    onChange={(e) => setProduct('light', { expansionMode: e.target.value as ExpansionMode })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="auto">Auto (MCP23017 if needed)</option>
                    <option value="direct_gpio">Direct MCU GPIO only</option>
                    <option value="mcp23017">Force MCP23017 I2C</option>
                  </select>
                </div>
                <label className="sm:col-span-2 flex items-center gap-2 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={light.manualSwitchSynced}
                    onChange={(e) => setProduct('light', {
                      manualSwitchSynced: e.target.checked,
                      manualSwitchCount: e.target.checked ? light.channels : light.manualSwitchCount,
                    })}
                  />
                  <span>1 manual switch per light channel ({light.manualSwitchSynced ? light.channels : light.manualSwitchCount})</span>
                </label>
                {!light.manualSwitchSynced && (
                  <div>
                    <label className="block text-slate-600 mb-1">Manual Switch Count</label>
                    <input
                      type="number"
                      min={0}
                      max={32}
                      value={light.manualSwitchCount}
                      onChange={(e) => setProduct('light', { manualSwitchCount: Math.max(0, Math.min(32, Number(e.target.value) || 0)) })}
                      className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded"
                    />
                  </div>
                )}
                <div className="sm:col-span-2 flex flex-wrap gap-4">
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={light.touchInput} onChange={(e) => setProduct('light', { touchInput: e.target.checked })} />Touch Inputs</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={light.statusLed} onChange={(e) => setProduct('light', { statusLed: e.target.checked })} />Status LED</label>
                </div>
              </div>
            )}
          </section>

          {/* B. Fan Controller */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fan.enabled}
                  onChange={(e) => setProduct('fan', { enabled: e.target.checked, channels: e.target.checked ? Math.max(1, fan.channels) : 0 })}
                />
                <span className="text-sm font-semibold text-slate-900">B. Fan Controller</span>
              </label>
              <input
                type="number"
                min={0}
                max={16}
                disabled={!fan.enabled}
                value={fan.channels}
                onChange={(e) => {
                  const ch = Math.max(0, Math.min(16, Number(e.target.value) || 0));
                  setProduct('fan', { channels: ch, enabled: ch > 0 });
                }}
                className="w-20 px-2.5 py-1 text-sm font-mono text-right border border-slate-300 rounded-md disabled:bg-slate-50"
              />
            </div>

            {fan.enabled && (
              <div className="space-y-3 pt-3 border-t border-slate-100 text-xs">
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-600 mb-1">Control Type</label>
                    <select
                      value={fan.controlType}
                      onChange={(e) => setProduct('fan', { controlType: e.target.value as FanControlType })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      <option value="triac_phase_angle">AC TRIAC Phase-Angle</option>
                      <option value="capacitor_step">AC Capacitor-Step</option>
                      <option value="dc_pwm">DC PWM Fan</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Manual Speed Control</label>
                    <select
                      value={fan.manualControl}
                      onChange={(e) => setProduct('fan', { manualControl: e.target.value as FanManualControl })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      <option value="touch">Touch Buttons</option>
                      <option value="touch_slider">Touch Slider (I2C)</option>
                      <option value="rotary_encoder">Rotary Encoder</option>
                      <option value="potentiometer">Potentiometer (ADC1)</option>
                      <option value="push_button">Physical Push Buttons</option>
                    </select>
                  </div>
                </div>
                <div className="flex flex-wrap gap-4">
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={fan.onOffControl} onChange={(e) => setProduct('fan', { onOffControl: e.target.checked })} />ON/OFF Control</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={fan.speedControl} onChange={(e) => setProduct('fan', { speedControl: e.target.checked })} />Speed Control</label>
                </div>
                {fan.controlType === 'triac_phase_angle' && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded space-y-2">
                    <p className="font-medium text-slate-900">AC TRIAC Phase-Angle Safety & Timing</p>
                    <p className="text-slate-600">
                      {lang === 'bn'
                        ? 'মেইনস ভোল্টেজ কখনো সরাসরি MCU GPIO-তে সংযোগ করবেন না। সব AC ফ্যান TRIAC সাপোর্ট করে না।'
                        : 'Never connect mains directly to MCU GPIO. Confirm motor supports phase-angle control; outputs default OFF on zero-cross loss.'}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-slate-600 mb-0.5">Min fire (µs)</label>
                        <input type="number" value={fan.minFireUs} onChange={(e) => setProduct('fan', { minFireUs: Number(e.target.value) || 0 })} className="w-full px-2 py-1 font-mono bg-white border border-slate-300 rounded" />
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-0.5">Max fire (µs)</label>
                        <input type="number" value={fan.maxFireUs} onChange={(e) => setProduct('fan', { maxFireUs: Number(e.target.value) || 0 })} className="w-full px-2 py-1 font-mono bg-white border border-slate-300 rounded" />
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <label className="flex items-center gap-1.5"><input type="checkbox" checked={fan.zeroCrossRequired} onChange={(e) => setProduct('fan', { zeroCrossRequired: e.target.checked })} />Zero-Cross Input Required</label>
                      <label className="flex items-center gap-1.5"><input type="checkbox" checked={fan.motorCompatibilityConfirmed} onChange={(e) => setProduct('fan', { motorCompatibilityConfirmed: e.target.checked })} />Fan Motor Verified TRIAC-Safe</label>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* C. Pump Controller */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pump.enabled}
                  onChange={(e) => setProduct('pump', {
                    enabled: e.target.checked,
                    channels: e.target.checked ? Math.max(1, pump.channels) : 0,
                    relayOutputCount: e.target.checked ? Math.max(1, pump.relayOutputCount) : 0,
                  })}
                />
                <span className="text-sm font-semibold text-slate-900">C. Pump Controller</span>
              </label>
              <input
                type="number"
                min={0}
                max={16}
                disabled={!pump.enabled}
                value={pump.channels}
                onChange={(e) => {
                  const ch = Math.max(0, Math.min(16, Number(e.target.value) || 0));
                  setProduct('pump', { channels: ch, relayOutputCount: ch, enabled: ch > 0 });
                }}
                className="w-20 px-2.5 py-1 text-sm font-mono text-right border border-slate-300 rounded-md disabled:bg-slate-50"
              />
            </div>

            {pump.enabled && (
              <div className="grid sm:grid-cols-2 gap-3 pt-3 border-t border-slate-100 text-xs">
                <div>
                  <label className="block text-slate-600 mb-1">Float Sensor Mode</label>
                  <select
                    value={pump.floatSensorMode}
                    onChange={(e) => {
                      const mode = e.target.value as FloatSensorMode;
                      const suggestedCount = mode === 'single' ? pump.channels : mode === 'dual' ? pump.channels * 2 : pump.channels * 3;
                      setProduct('pump', { floatSensorMode: mode, floatSensorCount: suggestedCount });
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="single">Single Float</option>
                    <option value="dual">Dual Float</option>
                    <option value="multi_level">Multi-Level Float</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Float Sensor Count</label>
                  <input
                    type="number"
                    min={0}
                    max={16}
                    disabled={!pump.floatSensorEnabled}
                    value={pump.floatSensorCount}
                    onChange={(e) => setProduct('pump', { floatSensorCount: Math.max(0, Math.min(16, Number(e.target.value) || 0)) })}
                    className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Start / Stop Threshold (%)</label>
                  <div className="flex items-center gap-1.5">
                    <input type="number" min={0} max={99} value={pump.startThresholdPct} onChange={(e) => setProduct('pump', { startThresholdPct: Number(e.target.value) || 0 })} className="w-full px-2 py-1.5 font-mono border border-slate-300 rounded" />
                    <span className="text-slate-400">→</span>
                    <input type="number" min={1} max={100} value={pump.stopThresholdPct} onChange={(e) => setProduct('pump', { stopThresholdPct: Number(e.target.value) || 0 })} className="w-full px-2 py-1.5 font-mono border border-slate-300 rounded" />
                  </div>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Hysteresis (%) / Startup</label>
                  <div className="flex items-center gap-1.5">
                    <input type="number" min={1} max={50} value={pump.hysteresisPct} onChange={(e) => setProduct('pump', { hysteresisPct: Number(e.target.value) || 1 })} className="w-20 px-2 py-1.5 font-mono border border-slate-300 rounded" />
                    <select value={pump.safeStartupState} onChange={(e) => setProduct('pump', { safeStartupState: e.target.value as 'off' | 'resume_if_safe' })} className="flex-1 px-2 py-1.5 border border-slate-300 rounded bg-white">
                      <option value="off">Boot OFF</option>
                      <option value="resume_if_safe">Resume if Safe</option>
                    </select>
                  </div>
                </div>
                <div className="sm:col-span-2 grid grid-cols-2 gap-1.5">
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={pump.contactorInterface} onChange={(e) => setProduct('pump', { contactorInterface: e.target.checked, controlType: e.target.checked ? 'contactor' : 'relay' })} />Contactor Interface</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={pump.floatSensorEnabled} onChange={(e) => setProduct('pump', { floatSensorEnabled: e.target.checked })} />Float Sensors</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={pump.autoControl} onChange={(e) => setProduct('pump', { autoControl: e.target.checked })} />Auto Control</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={pump.manualOverride} onChange={(e) => setProduct('pump', { manualOverride: e.target.checked })} />Manual Override</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={pump.dryRunProtection} onChange={(e) => setProduct('pump', { dryRunProtection: e.target.checked })} />Dry-Run Protection</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={pump.overflowProtection} onChange={(e) => setProduct('pump', { overflowProtection: e.target.checked })} />Overflow Protection</label>
                  <label className="flex items-center gap-1.5 col-span-2"><input type="checkbox" checked={pump.sensorFaultDetection} onChange={(e) => setProduct('pump', { sensorFaultDetection: e.target.checked })} />Sensor Fault Detection (failsafe OFF)</label>
                </div>
              </div>
            )}
          </section>

          {/* D. Dimmer Controller */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dimmer.enabled}
                  onChange={(e) => setProduct('dimmer', { enabled: e.target.checked, channels: e.target.checked ? Math.max(1, dimmer.channels) : 0 })}
                />
                <span className="text-sm font-semibold text-slate-900">D. Light Dimmer (Separate from Fan)</span>
              </label>
              <input
                type="number"
                min={0}
                max={16}
                disabled={!dimmer.enabled}
                value={dimmer.channels}
                onChange={(e) => {
                  const ch = Math.max(0, Math.min(16, Number(e.target.value) || 0));
                  setProduct('dimmer', { channels: ch, enabled: ch > 0 });
                }}
                className="w-20 px-2.5 py-1 text-sm font-mono text-right border border-slate-300 rounded-md disabled:bg-slate-50"
              />
            </div>

            {dimmer.enabled && (
              <div className="grid sm:grid-cols-2 gap-3 pt-3 border-t border-slate-100 text-xs">
                <div>
                  <label className="block text-slate-600 mb-1">Dimmer Type</label>
                  <select value={dimmer.dimmerType} onChange={(e) => setProduct('dimmer', { dimmerType: e.target.value as DimmerType })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white">
                    <option value="dc_pwm">DC LED PWM</option>
                    <option value="trailing_edge">Trailing-Edge AC</option>
                    <option value="leading_edge_triac">Leading-Edge TRIAC</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Supported Load Type</label>
                  <select value={dimmer.supportedLoadType} onChange={(e) => setProduct('dimmer', { supportedLoadType: e.target.value as DimmerLoadType })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white">
                    <option value="dimmable_led_dc">Dimmable DC LED Strip</option>
                    <option value="dimmable_ac_led">Dimmable AC LED</option>
                    <option value="incandescent_halogen">Incandescent / Halogen</option>
                  </select>
                </div>
              </div>
            )}
          </section>

          {/* E. Sensor Modules */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sensors.enabled}
                  onChange={(e) => setProduct('sensors', { enabled: e.target.checked })}
                />
                <span className="text-sm font-semibold text-slate-900">E. Sensor Modules</span>
              </label>
              <button
                type="button"
                onClick={() => setProduct('sensors', { enabled: true, modules: [...sensors.modules, createDefaultSensorModule('temperature')] })}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Sensor
              </button>
            </div>
            {sensors.enabled && sensors.modules.length === 0 && (
              <p className="text-xs text-slate-500">Click Add Sensor to configure temperature, humidity, current, voltage, motion, or level inputs.</p>
            )}
            {sensors.enabled && sensors.modules.map((mod, idx) => (
              <div key={mod.id} className="grid grid-cols-12 gap-2 items-center text-xs border-t border-slate-100 pt-2">
                <select
                  value={mod.kind}
                  onChange={(e) => {
                    const replacement = createDefaultSensorModule(e.target.value as SensorKind);
                    const next = [...sensors.modules];
                    next[idx] = { ...replacement, id: mod.id };
                    setProduct('sensors', { modules: next });
                  }}
                  className="col-span-4 px-2 py-1 border border-slate-300 rounded bg-white"
                >
                  <option value="temperature">Temperature</option>
                  <option value="humidity">Humidity</option>
                  <option value="current">Current (ACS712)</option>
                  <option value="voltage">Voltage</option>
                  <option value="energy_meter">Energy Meter (PZEM)</option>
                  <option value="motion">Motion (PIR)</option>
                  <option value="water_level">Water Level</option>
                </select>
                <select
                  value={mod.interfaceType}
                  onChange={(e) => {
                    const next = [...sensors.modules];
                    next[idx] = { ...mod, interfaceType: e.target.value as typeof mod.interfaceType };
                    setProduct('sensors', { modules: next });
                  }}
                  className="col-span-3 px-2 py-1 border border-slate-300 rounded bg-white"
                >
                  <option value="i2c">I2C</option>
                  <option value="onewire">1-Wire</option>
                  <option value="uart">UART</option>
                  <option value="adc">ADC</option>
                  <option value="digital_in">Digital</option>
                </select>
                <select
                  value={mod.operatingVoltage}
                  onChange={(e) => {
                    const next = [...sensors.modules];
                    next[idx] = { ...mod, operatingVoltage: e.target.value as '3.3V' | '5V' };
                    setProduct('sensors', { modules: next });
                  }}
                  className="col-span-2 px-1.5 py-1 border border-slate-300 rounded bg-white font-mono"
                >
                  <option value="3.3V">3.3V</option>
                  <option value="5V">5V</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={mod.quantity}
                  onChange={(e) => {
                    const next = [...sensors.modules];
                    next[idx] = { ...mod, quantity: Math.max(1, Math.min(8, Number(e.target.value) || 1)) };
                    setProduct('sensors', { modules: next });
                  }}
                  className="col-span-2 px-2 py-1 border border-slate-300 rounded font-mono text-right"
                />
                <button
                  type="button"
                  onClick={() => setProduct('sensors', { modules: sensors.modules.filter((x) => x.id !== mod.id) })}
                  className="col-span-1 text-slate-400 hover:text-red-600 cursor-pointer flex justify-center"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </section>

          {/* F. Custom GPIO Modules */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={custom_gpio.enabled}
                  onChange={(e) => setProduct('custom_gpio', { enabled: e.target.checked })}
                />
                <span className="text-sm font-semibold text-slate-900">F. Custom GPIO Modules</span>
              </label>
              <button
                type="button"
                onClick={() =>
                  setProduct('custom_gpio', {
                    enabled: true,
                    modules: [
                      ...custom_gpio.modules,
                      {
                        id: `c${Date.now().toString(36).slice(-4)}`,
                        label: 'Buzzer',
                        direction: 'output',
                        peripheral: 'gpio',
                        count: 1,
                        note: 'Custom signal',
                      },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Signal Group
              </button>
            </div>
            {custom_gpio.enabled && custom_gpio.modules.length === 0 && (
              <p className="text-xs text-slate-500">Add arbitrary digital, PWM, ADC, interrupt, SPI, UART, or I2C requirements.</p>
            )}
            {custom_gpio.enabled && custom_gpio.modules.map((mod, idx) => (
              <div key={mod.id} className="grid grid-cols-12 gap-2 items-center text-xs border-t border-slate-100 pt-2">
                <input
                  value={mod.label}
                  onChange={(e) => {
                    const next = [...custom_gpio.modules];
                    next[idx] = { ...mod, label: e.target.value };
                    setProduct('custom_gpio', { modules: next });
                  }}
                  className="col-span-4 px-2 py-1 border border-slate-300 rounded"
                />
                <select
                  value={mod.direction}
                  onChange={(e) => {
                    const next = [...custom_gpio.modules];
                    next[idx] = { ...mod, direction: e.target.value as typeof mod.direction };
                    setProduct('custom_gpio', { modules: next });
                  }}
                  className="col-span-3 px-1.5 py-1 border border-slate-300 rounded bg-white"
                >
                  <option value="output">Output</option>
                  <option value="input">Input</option>
                  <option value="bidirectional">Bidir</option>
                </select>
                <select
                  value={mod.peripheral}
                  onChange={(e) => {
                    const next = [...custom_gpio.modules];
                    next[idx] = { ...mod, peripheral: e.target.value as typeof mod.peripheral };
                    setProduct('custom_gpio', { modules: next });
                  }}
                  className="col-span-2 px-1.5 py-1 border border-slate-300 rounded bg-white"
                >
                  <option value="gpio">GPIO</option>
                  <option value="pwm">PWM</option>
                  <option value="adc">ADC</option>
                  <option value="interrupt">INT</option>
                  <option value="spi">SPI</option>
                  <option value="uart">UART</option>
                  <option value="i2c">I2C</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={16}
                  value={mod.count}
                  onChange={(e) => {
                    const next = [...custom_gpio.modules];
                    next[idx] = { ...mod, count: Math.max(1, Math.min(16, Number(e.target.value) || 1)) };
                    setProduct('custom_gpio', { modules: next });
                  }}
                  className="col-span-2 px-2 py-1 border border-slate-300 rounded font-mono text-right"
                />
                <button
                  type="button"
                  onClick={() => setProduct('custom_gpio', { modules: custom_gpio.modules.filter((x) => x.id !== mod.id) })}
                  className="col-span-1 text-slate-400 hover:text-red-600 cursor-pointer flex justify-center"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </section>
        </div>
      )}

      {/* TAB 2: HARDWARE SELECTION */}
      {tab === 'hardware' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2.5 px-4 font-medium">Component / Model</th>
                <th className="py-2.5 px-3 font-medium">Category</th>
                <th className="py-2.5 px-3 font-medium">Voltage & Interface</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium text-right">Qty</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {HARDWARE_COMPONENTS_CATALOG.map((comp) => {
                const qty = getSelectedQty(comp.id);
                return (
                  <tr key={comp.id} className={qty > 0 ? 'bg-sky-50/40' : ''}>
                    <td className="py-2.5 px-4">
                      <p className="font-semibold text-slate-900">{comp.model}</p>
                      <p className="text-slate-500 mt-0.5">{comp.note}</p>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-700">
                      {COMPONENT_CATEGORY_LABELS[comp.category]}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                      <div>{comp.voltageReq}</div>
                      <div className="text-slate-500">{comp.interfaceType}</div>
                    </td>
                    <td className={`py-2.5 px-3 capitalize font-medium whitespace-nowrap ${
                      comp.compatibilityStatus === 'verified' ? 'text-emerald-700' : 'text-amber-700'
                    }`}>
                      {comp.compatibilityStatus.replace('_', ' ')}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <input
                        type="number"
                        min={0}
                        max={32}
                        value={qty}
                        onChange={(e) => updateComponentQty(comp.id, Number(e.target.value))}
                        className="w-16 px-2 py-1 font-mono text-right border border-slate-300 rounded bg-white"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: FEASIBILITY */}
      {tab === 'feasibility' && (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Resource Demand vs. {report.board.name}</h3>
            <dl className="divide-y divide-slate-100 text-xs">
              {[
                ['Digital Outputs', `${report.resources.gpioOutputRequired}`, `${report.resources.directUsableOutputPins} direct`],
                ['Digital Inputs', `${report.resources.gpioInputRequired}`, `${report.resources.directUsableInputPins} direct`],
                ['Bidirectional', `${report.resources.gpioBidirectionalRequired}`, '—'],
                ['PWM / Timer Outputs', `${report.resources.pwmRequired}`, `${report.resources.directPwmPins} PWM / ${report.resources.hardwareTimersAvailable} hw timers`],
                ['ADC Inputs', `${report.resources.adcRequired}`, `${report.resources.directAdc1Pins} Wi-Fi-safe ADC1`],
                ['Interrupt Inputs', `${report.resources.interruptRequired}`, `${report.resources.directInterruptPins} interrupt pins`],
                ['I2C Bus', report.resources.i2cBusRequired ? `Yes (${report.resources.i2cDeviceCount} device(s))` : 'Not needed', report.board.i2cSupport],
                ['SPI / UART Extra', `${report.resources.spiRequired ? 'SPI' : 'No SPI'} / ${report.resources.uartRequired ? 'UART' : 'No UART'}`, 'Registry verified'],
                ['MCP23017 Expanders', `${report.resources.mcp23017ChipsNeeded} needed`, '16 low-speed I/O each'],
                ['Flash / RAM', report.resources.memoryFlashEstimate, report.resources.memoryRamEstimate],
                ['Wireless', `${report.resources.wifiAvailable ? 'Wi-Fi' : 'NO Wi-Fi'} / ${report.resources.bleAvailable ? 'BLE' : 'NO BT'}`, report.board.buildTarget.platformioPlatform],
              ].map(([label, req, avail]) => (
                <div key={label} className="py-2 grid grid-cols-12 gap-2">
                  <dt className="col-span-5 text-slate-500">{label}</dt>
                  <dd className="col-span-3 font-mono font-semibold text-slate-900">{req}</dd>
                  <dd className="col-span-4 font-mono text-slate-600 text-right">{avail}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Validation Issues & Recommended Solutions</h3>
            {report.issues.length === 0 ? (
              <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md p-3.5">
                All automated Phase 2 feasibility checks passed for the selected board and hardware configuration. Hardware bench verification is still required before live mains use.
              </p>
            ) : (
              <div className="space-y-2.5">
                {report.issues.map((issue) => (
                  <div
                    key={issue.id}
                    className={`p-3 rounded-md border text-xs ${
                      issue.severity === 'error'
                        ? 'bg-red-50 border-red-200 text-red-900'
                        : issue.severity === 'hardware_required'
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : 'bg-slate-50 border-slate-200 text-slate-800'
                    }`}
                  >
                    <p className="font-mono font-semibold flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {issue.code}
                    </p>
                    <p className="mt-1"><strong>Reason:</strong> {issue.reason}</p>
                    <p className="mt-0.5"><strong>Solution:</strong> {issue.solution}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: GPIO ALLOCATION */}
      {tab === 'allocation' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-600">
              Board pinout source: <strong className="font-mono text-slate-900">{report.board.name}</strong> ({report.board.pinMap.length} datasheet pins)
            </span>
            {Object.keys(config.manual_pin_overrides).length > 0 && (
              <button
                type="button"
                onClick={clearManualOverrides}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-700 hover:bg-sky-50 rounded cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset Manual Overrides
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Signal ID</th>
                  <th className="py-2.5 px-3 font-medium">Function</th>
                  <th className="py-2.5 px-2 font-medium">Product</th>
                  <th className="py-2.5 px-2 font-medium">Dir / Periph</th>
                  <th className="py-2.5 px-3 font-medium">Assigned Pin</th>
                  <th className="py-2.5 px-2 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.allocations.map((alloc) => (
                  <tr key={alloc.signalId} className={alloc.validationStatus === 'conflict' ? 'bg-red-50/50' : ''}>
                    <td className="py-2 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">{alloc.signalId}</td>
                    <td className="py-2 px-3 text-slate-800">{alloc.function}</td>
                    <td className="py-2 px-2 capitalize font-mono text-slate-600">{alloc.product}{alloc.channel > 0 ? `#${alloc.channel}` : ''}</td>
                    <td className="py-2 px-2 font-mono text-slate-600 whitespace-nowrap">{alloc.direction} / {alloc.peripheral}</td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      {report.board.pinMap.length > 0 ? (
                        <select
                          value={alloc.manualOverride && alloc.gpio !== null ? String(alloc.gpio) : 'auto'}
                          onChange={(e) => setManualOverride(alloc.signalId, e.target.value)}
                          className="px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                        >
                          <option value="auto">
                            Auto ({alloc.expanderPin ? alloc.expanderPin : alloc.gpio !== null ? `GPIO${alloc.gpio}` : 'None'})
                          </option>
                          {report.board.pinMap.map((p) => (
                            <option key={p.gpio} value={String(p.gpio)}>
                              GPIO{p.gpio}{p.boardLabel ? ` (${p.boardLabel})` : ''}{!p.usable ? ' [RESERVED]' : p.strapping ? ' [STRAP]' : ''}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="font-mono text-slate-500">UNASSIGNED</span>
                      )}
                    </td>
                    <td className={`py-2 px-2 font-mono font-semibold uppercase whitespace-nowrap ${
                      alloc.validationStatus === 'valid' ? 'text-emerald-700' :
                        alloc.validationStatus === 'conflict' ? 'text-red-700' : 'text-amber-700'
                    }`}>
                      {alloc.validationStatus.replace('_', ' ')}
                    </td>
                    <td className="py-2 px-3 text-slate-600 leading-snug">{alloc.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: WIRING PREP & JSON */}
      {tab === 'wiring' && (
        <div className="space-y-5">
          <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900 space-y-1.5">
            <p className="font-semibold flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 shrink-0" /> High-Voltage Safety & Isolation Notice
            </p>
            <ul className="list-disc list-inside space-y-1">
              {report.wiringPrep.safetyWarnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>

          <div className="grid lg:grid-cols-2 gap-5 items-start">
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Power Budget Summary</h3>
              <dl className="space-y-1.5 text-xs">
                <div className="grid grid-cols-3 gap-2"><dt className="text-slate-500">MCU Logic Rail</dt><dd className="col-span-2 font-mono text-slate-900">{report.wiringPrep.powerBudget.mcuLogicRail}</dd></div>
                <div className="grid grid-cols-3 gap-2"><dt className="text-slate-500">Est. Low-V Current</dt><dd className="col-span-2 font-mono text-slate-900">~{report.wiringPrep.powerBudget.estimatedLowVoltageCurrentMa} mA</dd></div>
                <div className="grid grid-cols-3 gap-2"><dt className="text-slate-500">Recommended 5V PSU</dt><dd className="col-span-2 font-mono text-slate-900">≥{report.wiringPrep.powerBudget.recommended5vRailMa} mA</dd></div>
                <div className="grid grid-cols-3 gap-2"><dt className="text-slate-500">Mains Separation</dt><dd className="col-span-2 text-slate-700">{report.wiringPrep.powerBudget.mainsDomainNote}</dd></div>
              </dl>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Bill of Materials ({report.wiringPrep.bomItems.length} lines)</h3>
              <div className="max-h-56 overflow-auto divide-y divide-slate-100 text-xs">
                {report.wiringPrep.bomItems.map((item) => (
                  <div key={`${item.componentId}-${item.source}`} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-slate-900">{item.model}</p>
                      <p className="text-[11px] font-mono text-slate-500">
                        {item.voltageReq} · {item.source === 'auto_required' ? 'AUTO-REQUIRED' : 'Selected'}
                      </p>
                    </div>
                    <span className="font-mono font-semibold text-slate-900 whitespace-nowrap">×{item.quantity}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Generated Phase 2 Configuration JSON</h3>
                <p className="text-xs text-slate-500">Logical specification + manual overrides — never assumed hardware pin maps.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export JSON</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveToFirestore()}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-sky-700 rounded-md hover:bg-sky-800 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : 'Save to Firestore'}</span>
                </button>
              </div>
            </div>
            {feedback && (
              <div className={`mx-5 mt-4 p-3 rounded-md border text-xs ${feedback.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
                {feedback.text}
              </div>
            )}
            <pre className="m-5 p-4 text-xs font-mono bg-slate-950 text-sky-100 rounded-md overflow-x-auto max-h-80">
              {jsonPreview}
            </pre>
          </section>
        </div>
      )}

      {/* TAB 6: PHASE 3 FIRMWARE BUILD */}
      {tab === 'firmware' && (
        <Phase3FirmwarePanel config={config} onSaved={onSaved} />
      )}
    </div>
  );
}
