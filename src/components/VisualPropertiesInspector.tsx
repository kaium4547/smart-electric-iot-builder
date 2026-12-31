import React from 'react';
import { Copy, Trash2 } from 'lucide-react';
import {
  DimmerProps,
  FanProps,
  GenericIoProps,
  LightProps,
  PumpProps,
  SensorProps,
  VISUAL_COMPONENT_LIBRARY,
  VisualProductComponent,
} from '../lib/visualProductModel';
import { SensorKind } from '../lib/hardwareConfigModel';

interface VisualPropertiesInspectorProps {
  component: VisualProductComponent | null;
  onUpdate: (patch: {
    displayName?: string;
    quantity?: number;
    props?: Partial<VisualProductComponent['props']>;
  }) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}

export function VisualPropertiesInspector({
  component,
  onUpdate,
  onDuplicate,
  onRemove,
}: VisualPropertiesInspectorProps) {
  if (!component) {
    return (
      <div className="p-4 text-xs text-slate-500 dark:text-slate-400 space-y-2">
        <p className="font-semibold text-slate-700 dark:text-slate-300">Properties Inspector</p>
        <p>Select any component card on the Product Canvas to edit its hardware and firmware properties.</p>
      </div>
    );
  }

  const meta = VISUAL_COMPONENT_LIBRARY.find((m) => m.type === component.type)!;
  const inputCls =
    'w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100';
  const labelCls = 'block text-[11px] text-slate-500 dark:text-slate-400 mb-1';

  return (
    <div className="p-4 space-y-4 text-xs overflow-y-auto h-full">
      <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="min-w-0">
          <p className="text-[11px] font-mono text-sky-700 dark:text-sky-400">{meta.label}</p>
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {component.displayName}
          </p>
          <p className="mt-0.5 text-[10px] font-mono text-slate-400" title="Stable ID preserved across renames">
            ID: {component.id}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onDuplicate}
            title="Duplicate component"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            title="Remove component"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Common Identity & Channel Count */}
      <div className="space-y-3">
        <div>
          <label className={labelCls}>Display Name (preserves ID)</label>
          <input
            value={component.displayName}
            onChange={(e) => onUpdate({ displayName: e.target.value })}
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>Channel / Unit Count (1–{meta.maxQuantity})</label>
          <input
            type="number"
            min={1}
            max={meta.maxQuantity}
            value={component.quantity}
            onChange={(e) =>
              onUpdate({
                quantity: Math.max(1, Math.min(meta.maxQuantity, Math.floor(Number(e.target.value) || 1))),
              })
            }
            className={`${inputCls} font-mono tabular-nums`}
          />
        </div>
      </div>

      {/* Type-Specific Controls */}
      <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
        {component.type === 'light' && (() => {
          const p = component.props as LightProps;
          return (
            <>
              <div>
                <label className={labelCls}>Channel Prefix / Name</label>
                <input
                  value={p.channelName}
                  onChange={(e) => onUpdate({ props: { channelName: e.target.value } })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Relay Assignment</label>
                <select
                  value={p.relayAssignment}
                  onChange={(e) => onUpdate({ props: { relayAssignment: e.target.value as LightProps['relayAssignment'] } })}
                  className={inputCls}
                >
                  <option value="auto">Auto (Direct or MCP23017)</option>
                  <option value="direct_gpio">Direct MCU GPIO</option>
                  <option value="mcp23017">MCP23017 I2C Expander</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Button Assignment</label>
                <select
                  value={p.buttonAssignment}
                  onChange={(e) => onUpdate({ props: { buttonAssignment: e.target.value as LightProps['buttonAssignment'] } })}
                  className={inputCls}
                >
                  <option value="synced_button">Synced Physical Button</option>
                  <option value="touch">Capacitive Touch Pad</option>
                  <option value="none">None (Software only)</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Initial Safe State</label>
                <select
                  value={p.initialSafeState}
                  onChange={(e) => onUpdate({ props: { initialSafeState: e.target.value as 'off' | 'on' } })}
                  className={inputCls}
                >
                  <option value="off">OFF (Safe Boot Default)</option>
                  <option value="on">ON (Requires Safety Override)</option>
                </select>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={p.relayActiveLow}
                  onChange={(e) => onUpdate({ props: { relayActiveLow: e.target.checked } })}
                />
                <span>Active-LOW optocoupler trigger</span>
              </label>
            </>
          );
        })()}

        {component.type === 'fan' && (() => {
          const p = component.props as FanProps;
          return (
            <>
              <div>
                <label className={labelCls}>Fan Name</label>
                <input
                  value={p.fanName}
                  onChange={(e) => onUpdate({ props: { fanName: e.target.value } })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>ON/OFF Method</label>
                <select
                  value={p.onOffMethod}
                  onChange={(e) => onUpdate({ props: { onOffMethod: e.target.value as FanProps['onOffMethod'] } })}
                  className={inputCls}
                >
                  <option value="triac_gate">TRIAC Gate</option>
                  <option value="relay">Pilot Relay</option>
                  <option value="dc_pwm">DC PWM Stage</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Speed Control Method</label>
                <select
                  value={p.speedControlMethod}
                  onChange={(e) => {
                    const method = e.target.value as FanProps['speedControlMethod'];
                    onUpdate({
                      props: {
                        speedControlMethod: method,
                        zeroCrossRequired: method === 'triac_phase_angle',
                      },
                    });
                  }}
                  className={inputCls}
                >
                  <option value="triac_phase_angle">TRIAC Phase-Angle (Requires ZCD)</option>
                  <option value="capacitor_step">Capacitor Step Relays</option>
                  <option value="dc_pwm">DC PWM Motor</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Supported Control Hardware</label>
                <select
                  value={p.supportedHardware}
                  onChange={(e) => onUpdate({ props: { supportedHardware: e.target.value as FanProps['supportedHardware'] } })}
                  className={inputCls}
                >
                  <option value="triac-moc3021-bta16">MOC3021 + BTA16 + Snubber</option>
                  <option value="relay-opto-5v-4ch">Opto Relay Bank</option>
                  <option value="mosfet_dc">DC MOSFET Stage</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Speed Levels (2–10)</label>
                <input
                  type="number"
                  min={2}
                  max={10}
                  value={p.speedLevels}
                  onChange={(e) => onUpdate({ props: { speedLevels: Math.max(2, Math.min(10, Number(e.target.value) || 5)) } })}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={p.zeroCrossRequired}
                  onChange={(e) => onUpdate({ props: { zeroCrossRequired: e.target.checked } })}
                />
                <span>Require Zero-Cross Detector (H11AA1)</span>
              </label>
            </>
          );
        })()}

        {component.type === 'pump' && (() => {
          const p = component.props as PumpProps;
          return (
            <>
              <div>
                <label className={labelCls}>Pump Name</label>
                <input
                  value={p.pumpName}
                  onChange={(e) => onUpdate({ props: { pumpName: e.target.value } })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Operating Mode</label>
                <select
                  value={p.controlMode}
                  onChange={(e) => onUpdate({ props: { controlMode: e.target.value as PumpProps['controlMode'] } })}
                  className={inputCls}
                >
                  <option value="manual_and_auto">Manual + Automatic</option>
                  <option value="manual">Manual Only</option>
                  <option value="automatic">Automatic Only</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Float Sensor Configuration</label>
                <select
                  value={p.floatSensorMode}
                  onChange={(e) => onUpdate({ props: { floatSensorMode: e.target.value as PumpProps['floatSensorMode'] } })}
                  className={inputCls}
                >
                  <option value="dual">Dual Float (Low + High)</option>
                  <option value="single">Single Float</option>
                  <option value="multi_level">Multi-Level (3 Inputs)</option>
                  <option value="none">None (Manual Switch)</option>
                </select>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={p.dryRunProtection}
                  onChange={(e) => onUpdate({ props: { dryRunProtection: e.target.checked } })}
                />
                <span>Dry-run protection</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={p.overflowProtection}
                  onChange={(e) => onUpdate({ props: { overflowProtection: e.target.checked } })}
                />
                <span>Overflow protection</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={p.contactorInterface}
                  onChange={(e) => onUpdate({ props: { contactorInterface: e.target.checked } })}
                />
                <span>Use external AC contactor</span>
              </label>
              <div>
                <label className={labelCls}>Safe Boot State</label>
                <select
                  value={p.safeBootState}
                  onChange={(e) => onUpdate({ props: { safeBootState: e.target.value as 'off' | 'resume_if_safe' } })}
                  className={inputCls}
                >
                  <option value="off">OFF (Recommended Safe Default)</option>
                  <option value="resume_if_safe">Resume if Safe (Requires Override)</option>
                </select>
              </div>
            </>
          );
        })()}

        {component.type === 'dimmer' && (() => {
          const p = component.props as DimmerProps;
          return (
            <>
              <div>
                <label className={labelCls}>Dimmer Name</label>
                <input
                  value={p.dimmerName}
                  onChange={(e) => onUpdate({ props: { dimmerName: e.target.value } })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Dimmer Type</label>
                <select
                  value={p.dimmerType}
                  onChange={(e) => onUpdate({ props: { dimmerType: e.target.value as DimmerProps['dimmerType'] } })}
                  className={inputCls}
                >
                  <option value="dc_pwm">DC PWM (Safe Low-Voltage)</option>
                  <option value="leading_edge_triac">AC Leading-Edge TRIAC</option>
                  <option value="trailing_edge">AC Trailing-Edge MOSFET</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Load Type</label>
                <select
                  value={p.loadType}
                  onChange={(e) => onUpdate({ props: { loadType: e.target.value as DimmerProps['loadType'] } })}
                  className={inputCls}
                >
                  <option value="dimmable_led_dc">Dimmable DC LED</option>
                  <option value="dimmable_ac_led">Dimmable AC LED</option>
                  <option value="incandescent_halogen">Incandescent / Halogen</option>
                </select>
              </div>
            </>
          );
        })()}

        {(component.type === 'temp_sensor' ||
          component.type === 'humidity_sensor' ||
          component.type === 'motion_sensor' ||
          component.type === 'float_sensor') && (() => {
          const p = component.props as SensorProps;
          return (
            <>
              <div>
                <label className={labelCls}>Sensor Type</label>
                <select
                  value={p.sensorType}
                  onChange={(e) => onUpdate({ props: { sensorType: e.target.value as SensorKind } })}
                  className={inputCls}
                >
                  <option value="temperature">Temperature</option>
                  <option value="humidity">Humidity</option>
                  <option value="motion">Motion (PIR/mmWave)</option>
                  <option value="current">Current</option>
                  <option value="voltage">Voltage</option>
                  <option value="water_level">Water Level</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Interface</label>
                <select
                  value={p.interfaceType}
                  onChange={(e) => onUpdate({ props: { interfaceType: e.target.value as SensorProps['interfaceType'] } })}
                  className={inputCls}
                >
                  <option value="i2c">I2C</option>
                  <option value="onewire">1-Wire</option>
                  <option value="digital_in">Digital Input</option>
                  <option value="adc">ADC Analog</option>
                  <option value="uart">UART</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Logic Voltage</label>
                <select
                  value={p.operatingVoltage}
                  onChange={(e) => onUpdate({ props: { operatingVoltage: e.target.value as '3.3V' | '5V' } })}
                  className={inputCls}
                >
                  <option value="3.3V">3.3V (Direct Safe)</option>
                  <option value="5V">5V (Requires Level Shifter)</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Sampling Interval (ms)</label>
                <input
                  type="number"
                  min={50}
                  step={50}
                  value={p.samplingIntervalMs}
                  onChange={(e) => onUpdate({ props: { samplingIntervalMs: Math.max(50, Number(e.target.value) || 1000) } })}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Low Threshold</label>
                  <input
                    type="number"
                    value={p.lowThreshold}
                    onChange={(e) => onUpdate({ props: { lowThreshold: Number(e.target.value) } })}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>High Threshold</label>
                  <input
                    type="number"
                    value={p.highThreshold}
                    onChange={(e) => onUpdate({ props: { highThreshold: Number(e.target.value) } })}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>
              </div>
            </>
          );
        })()}

        {(component.type === 'relay' ||
          component.type === 'button' ||
          component.type === 'touch_input' ||
          component.type === 'led' ||
          component.type === 'buzzer' ||
          component.type === 'custom_gpio') && (() => {
          const p = component.props as GenericIoProps;
          return (
            <>
              <div>
                <label className={labelCls}>Signal Label</label>
                <input
                  value={p.label}
                  onChange={(e) => onUpdate({ props: { label: e.target.value } })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>GPIO Direction</label>
                <select
                  value={p.direction}
                  onChange={(e) => onUpdate({ props: { direction: e.target.value as GenericIoProps['direction'] } })}
                  className={inputCls}
                >
                  <option value="output">Output</option>
                  <option value="input">Input</option>
                  <option value="bidirectional">Bidirectional</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>IO Mode</label>
                <select
                  value={p.ioMode}
                  onChange={(e) => onUpdate({ props: { ioMode: e.target.value as GenericIoProps['ioMode'] } })}
                  className={inputCls}
                >
                  <option value="digital">Digital</option>
                  <option value="pwm">PWM</option>
                  <option value="adc">ADC</option>
                  <option value="interrupt">Interrupt</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Pull Mode</label>
                <select
                  value={p.pullMode}
                  onChange={(e) => onUpdate({ props: { pullMode: e.target.value as GenericIoProps['pullMode'] } })}
                  className={inputCls}
                >
                  <option value="none">None</option>
                  <option value="pullup">Internal Pull-Up</option>
                  <option value="pulldown">Internal Pull-Down</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Logic Level</label>
                <select
                  value={p.logicLevel}
                  onChange={(e) => onUpdate({ props: { logicLevel: e.target.value as GenericIoProps['logicLevel'] } })}
                  className={inputCls}
                >
                  <option value="3.3V">3.3V Native</option>
                  <option value="5V_shifted">5V (Level Shifter Req.)</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Safety Restriction</label>
                <input
                  value={p.safetyRestriction}
                  onChange={(e) => onUpdate({ props: { safetyRestriction: e.target.value } })}
                  className={inputCls}
                />
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={p.activeLow}
                  onChange={(e) => onUpdate({ props: { activeLow: e.target.checked } })}
                />
                <span>Active-LOW logic</span>
              </label>
            </>
          );
        })()}
      </div>

      {/* Derived Channel IDs & Hardware Requirements */}
      <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2 text-[11px]">
        <p className="font-medium text-slate-600 dark:text-slate-300">
          Channel IDs ({component.channelIds.length})
        </p>
        <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 break-all leading-relaxed">
          {component.channelIds.join(' · ')}
        </div>
        <p className="font-medium text-slate-600 dark:text-slate-300 pt-1">Hardware Requirements</p>
        <ul className="space-y-1 text-slate-500 dark:text-slate-400 list-disc pl-4">
          {component.hardwareRequirements.map((r, idx) => (
            <li key={idx}>{r}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
