import { z } from 'zod';
import {
  HARDWARE_CONFIG_SCHEMA_VERSION,
  HardwareProjectConfig,
  SensorKind,
} from './hardwareConfigModel';
import {
  FeasibilityReport,
  evaluateHardwareFeasibility,
} from './hardwareFeasibilityEngine';
import {
  FirmwarePipelineOptions,
  FirmwarePipelineResult,
  runFirmwareBuildPipeline,
} from './universalFirmwareEngine';

export const VISUAL_PRODUCT_SCHEMA = 'smart-electric-studio/visual-product' as const;
export const VISUAL_PRODUCT_SCHEMA_VERSION = '1.0.0' as const;

export type VisualComponentType =
  | 'light'
  | 'fan'
  | 'pump'
  | 'dimmer'
  | 'temp_sensor'
  | 'humidity_sensor'
  | 'motion_sensor'
  | 'float_sensor'
  | 'relay'
  | 'button'
  | 'touch_input'
  | 'led'
  | 'buzzer'
  | 'custom_gpio';

export interface ComponentLibraryMeta {
  type: VisualComponentType;
  label: string;
  shortDesc: string;
  category: 'Load Controllers' | 'Sensors' | 'IO & Hardware';
  defaultQuantity: number;
  supportsQuantity: boolean;
  maxQuantity: number;
  defaultCapabilities: string[];
  ioSummary: string;
}

export const VISUAL_COMPONENT_LIBRARY: ComponentLibraryMeta[] = [
  {
    type: 'light',
    label: 'Smart Light',
    shortDesc: 'Switched AC/DC lighting channel with relay & optional button.',
    category: 'Load Controllers',
    defaultQuantity: 1,
    supportsQuantity: true,
    maxQuantity: 16,
    defaultCapabilities: ['relay_control', 'safe_boot_off'],
    ioSummary: '1 output/ch (+ optional 1 input/ch)',
  },
  {
    type: 'fan',
    label: 'Fan Controller',
    shortDesc: 'Ceiling or exhaust fan with step-relay or TRIAC speed control.',
    category: 'Load Controllers',
    defaultQuantity: 1,
    supportsQuantity: true,
    maxQuantity: 8,
    defaultCapabilities: ['fan_speed', 'mode_control', 'safe_boot_off'],
    ioSummary: '1–3 outputs/ch (+ ZCD if TRIAC)',
  },
  {
    type: 'pump',
    label: 'Water Pump',
    shortDesc: 'Motor/contactor pump with float sensor & dry-run protection.',
    category: 'Load Controllers',
    defaultQuantity: 1,
    supportsQuantity: true,
    maxQuantity: 4,
    defaultCapabilities: ['pump_control', 'dry_run_protection', 'overflow_protection', 'safe_boot_off'],
    ioSummary: '1 pilot relay/ch + float inputs',
  },
  {
    type: 'dimmer',
    label: 'Dimmer',
    shortDesc: 'Variable brightness DC PWM or isolated AC phase-cut dimmer.',
    category: 'Load Controllers',
    defaultQuantity: 1,
    supportsQuantity: true,
    maxQuantity: 6,
    defaultCapabilities: ['brightness_dimming', 'pwm_output', 'safe_boot_off'],
    ioSummary: '1 PWM/timer output/ch',
  },
  {
    type: 'temp_sensor',
    label: 'Temperature Sensor',
    shortDesc: 'Ambient temperature telemetry via I2C or OneWire.',
    category: 'Sensors',
    defaultQuantity: 1,
    supportsQuantity: true,
    maxQuantity: 4,
    defaultCapabilities: ['sensor_telemetry', 'temperature'],
    ioSummary: 'I2C bus or 1-Wire pin',
  },
  {
    type: 'humidity_sensor',
    label: 'Humidity Sensor',
    shortDesc: 'Relative humidity telemetry (e.g. BME280 / SHT31).',
    category: 'Sensors',
    defaultQuantity: 1,
    supportsQuantity: true,
    maxQuantity: 4,
    defaultCapabilities: ['sensor_telemetry', 'humidity'],
    ioSummary: 'I2C bus',
  },
  {
    type: 'motion_sensor',
    label: 'Motion Sensor',
    shortDesc: 'PIR or mmWave digital motion trigger input.',
    category: 'Sensors',
    defaultQuantity: 1,
    supportsQuantity: true,
    maxQuantity: 4,
    defaultCapabilities: ['sensor_telemetry', 'motion_detect'],
    ioSummary: '1 digital input/ch',
  },
  {
    type: 'float_sensor',
    label: 'Float Sensor',
    shortDesc: 'Tank level dry-contact float switch for dry-run / overflow guard.',
    category: 'Sensors',
    defaultQuantity: 1,
    supportsQuantity: true,
    maxQuantity: 4,
    defaultCapabilities: ['sensor_telemetry', 'water_level'],
    ioSummary: '1 digital input/ch (pull-up)',
  },
  {
    type: 'relay',
    label: 'Relay',
    shortDesc: 'General-purpose isolated relay driver output.',
    category: 'IO & Hardware',
    defaultQuantity: 1,
    supportsQuantity: true,
    maxQuantity: 16,
    defaultCapabilities: ['relay_control', 'safe_boot_off'],
    ioSummary: '1 digital output/ch',
  },
  {
    type: 'button',
    label: 'Button',
    shortDesc: 'Wall push button or momentary low-voltage input.',
    category: 'IO & Hardware',
    defaultQuantity: 1,
    supportsQuantity: true,
    maxQuantity: 16,
    defaultCapabilities: ['button_input'],
    ioSummary: '1 digital input/ch',
  },
  {
    type: 'touch_input',
    label: 'Touch Input',
    shortDesc: 'Capacitive touch pad (e.g. TTP223 digital module).',
    category: 'IO & Hardware',
    defaultQuantity: 1,
    supportsQuantity: true,
    maxQuantity: 8,
    defaultCapabilities: ['touch_input'],
    ioSummary: '1 digital input/ch',
  },
  {
    type: 'led',
    label: 'LED',
    shortDesc: 'Status or panel indicator LED (requires series resistor).',
    category: 'IO & Hardware',
    defaultQuantity: 1,
    supportsQuantity: true,
    maxQuantity: 8,
    defaultCapabilities: ['status_led'],
    ioSummary: '1 digital output/ch',
  },
  {
    type: 'buzzer',
    label: 'Buzzer',
    shortDesc: 'Audible alert / fault buzzer (use transistor driver if >12mA).',
    category: 'IO & Hardware',
    defaultQuantity: 1,
    supportsQuantity: true,
    maxQuantity: 2,
    defaultCapabilities: ['alert_buzzer'],
    ioSummary: '1 digital/PWM output/ch',
  },
  {
    type: 'custom_gpio',
    label: 'Custom GPIO',
    shortDesc: 'User-defined digital, PWM, or ADC signal line.',
    category: 'IO & Hardware',
    defaultQuantity: 1,
    supportsQuantity: true,
    maxQuantity: 12,
    defaultCapabilities: ['custom_gpio'],
    ioSummary: 'Configurable GPIO',
  },
];

export interface LightProps {
  channelName: string;
  relayAssignment: 'direct_gpio' | 'mcp23017' | 'auto';
  buttonAssignment: 'synced_button' | 'touch' | 'none';
  initialSafeState: 'off' | 'on';
  relayActiveLow: boolean;
}

export interface FanProps {
  fanName: string;
  onOffMethod: 'relay' | 'triac_gate' | 'dc_pwm';
  speedControlMethod: 'capacitor_step' | 'triac_phase_angle' | 'dc_pwm';
  supportedHardware: 'triac-moc3021-bta16' | 'relay-opto-5v-4ch' | 'mosfet_dc';
  speedLevels: number;
  zeroCrossRequired: boolean;
  initialSafeState: 'off';
}

export interface PumpProps {
  pumpName: string;
  controlMode: 'manual' | 'automatic' | 'manual_and_auto';
  floatSensorMode: 'none' | 'single' | 'dual' | 'multi_level';
  dryRunProtection: boolean;
  overflowProtection: boolean;
  safeBootState: 'off' | 'resume_if_safe';
  contactorInterface: boolean;
}

export interface DimmerProps {
  dimmerName: string;
  dimmerType: 'dc_pwm' | 'leading_edge_triac' | 'trailing_edge';
  loadType: 'dimmable_led_dc' | 'dimmable_ac_led' | 'incandescent_halogen';
  initialSafeState: 'off';
}

export interface SensorProps {
  sensorType: SensorKind;
  interfaceType: 'i2c' | 'onewire' | 'adc' | 'digital_in' | 'uart';
  operatingVoltage: '3.3V' | '5V';
  samplingIntervalMs: number;
  highThreshold: number;
  lowThreshold: number;
}

export interface GenericIoProps {
  label: string;
  direction: 'input' | 'output' | 'bidirectional';
  ioMode: 'digital' | 'pwm' | 'adc' | 'interrupt';
  pullMode: 'none' | 'pullup' | 'pulldown';
  logicLevel: '3.3V' | '5V_shifted';
  safetyRestriction: string;
  activeLow: boolean;
}

export interface VisualProductComponent {
  id: string; // Stable unique identity — NEVER changes when renamed!
  type: VisualComponentType;
  displayName: string;
  quantity: number;
  channelIds: string[];
  hardwareRequirements: string[];
  ioRequirements: {
    inputs: number;
    outputs: number;
    pwm: number;
    adc: number;
    i2c: boolean;
    uart: boolean;
    interrupt: number;
  };
  firmwareCapabilities: string[];
  props:
    | LightProps
    | FanProps
    | PumpProps
    | DimmerProps
    | SensorProps
    | GenericIoProps;
}

export interface VisualProductProject {
  schema: typeof VISUAL_PRODUCT_SCHEMA;
  schema_version: typeof VISUAL_PRODUCT_SCHEMA_VERSION;
  project_id: string;
  name: string;
  model_code: string;
  template_source_id: string | null;
  mcu_id: string;
  firmware_version: string;
  hardware_revision: string;
  wifi_enabled: boolean;
  include_local_api: boolean;
  include_mqtt: boolean;
  relay_active_low: boolean;
  mains_frequency_hz: 50 | 60;
  allow_unsafe_power_restore: boolean;
  manual_pin_overrides: Record<string, number | null>;
  components: VisualProductComponent[];
  product_identity?: {
    product_id: string;
    serial_number: string;
    device_uuid: string;
  };
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface VisualDesignerTemplate {
  id: string;
  code: string;
  name: string;
  description: string;
  builtIn: boolean;
  projectSnapshot: Omit<VisualProductProject, 'project_id' | 'created_at' | 'updated_at' | 'product_identity'>;
}

let fallbackCounter = 1;

export function generateStableId(prefix: string): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID().slice(0, 8)}`;
  }
  fallbackCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${fallbackCounter}`;
}

export function buildChannelIds(componentId: string, type: VisualComponentType, quantity: number): string[] {
  const short = componentId.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase();
  const tag = type.slice(0, 3).toUpperCase();
  return Array.from({ length: Math.max(1, quantity) }, (_, i) => `${tag}-${short}-CH${i + 1}`);
}

export function computeComponentIo(
  type: VisualComponentType,
  quantity: number,
  props: VisualProductComponent['props'],
): VisualProductComponent['ioRequirements'] {
  const qty = Math.max(1, quantity);
  switch (type) {
    case 'light': {
      const lp = props as LightProps;
      return {
        inputs: lp.buttonAssignment === 'none' ? 0 : qty,
        outputs: qty,
        pwm: 0,
        adc: 0,
        i2c: lp.relayAssignment === 'mcp23017',
        uart: false,
        interrupt: 0,
      };
    }
    case 'fan': {
      const fp = props as FanProps;
      const isTriac = fp.speedControlMethod === 'triac_phase_angle';
      const isPwm = fp.speedControlMethod === 'dc_pwm';
      return {
        inputs: isTriac && fp.zeroCrossRequired ? 1 : 0,
        outputs: qty,
        pwm: isPwm ? qty : 0,
        adc: 0,
        i2c: false,
        uart: false,
        interrupt: isTriac && fp.zeroCrossRequired ? 1 : 0,
      };
    }
    case 'pump': {
      const pp = props as PumpProps;
      const floats = pp.floatSensorMode === 'dual' ? 2 : pp.floatSensorMode === 'single' ? 1 : pp.floatSensorMode === 'multi_level' ? 3 : 0;
      return {
        inputs: floats,
        outputs: qty,
        pwm: 0,
        adc: 0,
        i2c: false,
        uart: false,
        interrupt: 0,
      };
    }
    case 'dimmer': {
      const dp = props as DimmerProps;
      return {
        inputs: dp.dimmerType !== 'dc_pwm' ? 1 : 0,
        outputs: qty,
        pwm: dp.dimmerType === 'dc_pwm' ? qty : 0,
        adc: 0,
        i2c: false,
        uart: false,
        interrupt: dp.dimmerType !== 'dc_pwm' ? 1 : 0,
      };
    }
    case 'temp_sensor':
    case 'humidity_sensor': {
      const sp = props as SensorProps;
      return {
        inputs: sp.interfaceType === 'digital_in' || sp.interfaceType === 'onewire' ? qty : 0,
        outputs: 0,
        pwm: 0,
        adc: sp.interfaceType === 'adc' ? qty : 0,
        i2c: sp.interfaceType === 'i2c',
        uart: sp.interfaceType === 'uart',
        interrupt: 0,
      };
    }
    case 'motion_sensor':
      return { inputs: qty, outputs: 0, pwm: 0, adc: 0, i2c: false, uart: false, interrupt: qty };
    case 'float_sensor':
      return { inputs: qty, outputs: 0, pwm: 0, adc: 0, i2c: false, uart: false, interrupt: 0 };
    case 'relay':
    case 'led':
    case 'buzzer':
      return { inputs: 0, outputs: qty, pwm: 0, adc: 0, i2c: false, uart: false, interrupt: 0 };
    case 'button':
    case 'touch_input':
      return { inputs: qty, outputs: 0, pwm: 0, adc: 0, i2c: false, uart: false, interrupt: 0 };
    case 'custom_gpio': {
      const gp = props as GenericIoProps;
      return {
        inputs: gp.direction === 'input' ? qty : 0,
        outputs: gp.direction === 'output' ? qty : 0,
        pwm: gp.ioMode === 'pwm' ? qty : 0,
        adc: gp.ioMode === 'adc' ? qty : 0,
        i2c: false,
        uart: false,
        interrupt: gp.ioMode === 'interrupt' ? qty : 0,
      };
    }
  }
}

export function createVisualComponent(
  type: VisualComponentType,
  overrides: { displayName?: string; quantity?: number; props?: Partial<VisualProductComponent['props']> } = {},
): VisualProductComponent {
  const meta = VISUAL_COMPONENT_LIBRARY.find((m) => m.type === type)!;
  const id = generateStableId('cmp');
  const quantity = Math.max(1, Math.min(meta.maxQuantity, overrides.quantity ?? meta.defaultQuantity));

  let baseProps: VisualProductComponent['props'];
  let hwReqs: string[] = [];

  switch (type) {
    case 'light':
      baseProps = {
        channelName: overrides.displayName || 'Light',
        relayAssignment: 'auto',
        buttonAssignment: 'synced_button',
        initialSafeState: 'off',
        relayActiveLow: true,
      } satisfies LightProps;
      hwReqs = ['Opto-isolated relay module (3.3V trigger)', 'Flyback protection diode on coil'];
      break;
    case 'fan':
      baseProps = {
        fanName: overrides.displayName || 'Ceiling Fan',
        onOffMethod: 'triac_gate',
        speedControlMethod: 'triac_phase_angle',
        supportedHardware: 'triac-moc3021-bta16',
        speedLevels: 5,
        zeroCrossRequired: true,
        initialSafeState: 'off',
      } satisfies FanProps;
      hwReqs = ['Random-phase opto-TRIAC (MOC3021/3052)', 'BTA16/BT136 + RC snubber', 'H11AA1 zero-cross detector'];
      break;
    case 'pump':
      baseProps = {
        pumpName: overrides.displayName || 'Water Pump',
        controlMode: 'manual_and_auto',
        floatSensorMode: 'dual',
        dryRunProtection: true,
        overflowProtection: true,
        safeBootState: 'off',
        contactorInterface: false,
      } satisfies PumpProps;
      hwReqs = ['Pilot relay or AC contactor for motor load', 'Float switch inputs (3.3V pulled-up)'];
      break;
    case 'dimmer':
      baseProps = {
        dimmerName: overrides.displayName || 'Dimmer',
        dimmerType: 'dc_pwm',
        loadType: 'dimmable_led_dc',
        initialSafeState: 'off',
      } satisfies DimmerProps;
      hwReqs = ['Logic-level MOSFET driver (DC PWM) or opto-TRIAC (AC)'];
      break;
    case 'temp_sensor':
      baseProps = {
        sensorType: 'temperature',
        interfaceType: 'i2c',
        operatingVoltage: '3.3V',
        samplingIntervalMs: 5000,
        highThreshold: 45,
        lowThreshold: 5,
      } satisfies SensorProps;
      hwReqs = ['I2C 3.3V sensor (e.g., BME280/SHT31) + 4.7k pull-ups'];
      break;
    case 'humidity_sensor':
      baseProps = {
        sensorType: 'humidity',
        interfaceType: 'i2c',
        operatingVoltage: '3.3V',
        samplingIntervalMs: 5000,
        highThreshold: 85,
        lowThreshold: 20,
      } satisfies SensorProps;
      hwReqs = ['I2C 3.3V humidity sensor + 4.7k pull-ups'];
      break;
    case 'motion_sensor':
      baseProps = {
        sensorType: 'motion',
        interfaceType: 'digital_in',
        operatingVoltage: '3.3V',
        samplingIntervalMs: 250,
        highThreshold: 1,
        lowThreshold: 0,
      } satisfies SensorProps;
      hwReqs = ['3.3V digital PIR/mmWave module (level-shift if 5V output)'];
      break;
    case 'float_sensor':
      baseProps = {
        sensorType: 'water_level',
        interfaceType: 'digital_in',
        operatingVoltage: '3.3V',
        samplingIntervalMs: 500,
        highThreshold: 1,
        lowThreshold: 0,
      } satisfies SensorProps;
      hwReqs = ['Low-voltage dry-contact float switch to GND + pull-up'];
      break;
    case 'relay':
      baseProps = {
        label: overrides.displayName || 'Relay Output',
        direction: 'output',
        ioMode: 'digital',
        pullMode: 'none',
        logicLevel: '3.3V',
        safetyRestriction: 'Preload OFF state before OUTPUT mode; isolate AC mains.',
        activeLow: true,
      } satisfies GenericIoProps;
      hwReqs = ['Opto-isolated relay channel'];
      break;
    case 'button':
      baseProps = {
        label: overrides.displayName || 'Wall Button',
        direction: 'input',
        ioMode: 'digital',
        pullMode: 'pullup',
        logicLevel: '3.3V',
        safetyRestriction: 'Low-voltage dry contact only — never connect AC mains directly.',
        activeLow: true,
      } satisfies GenericIoProps;
      hwReqs = ['Low-voltage momentary switch to GND'];
      break;
    case 'touch_input':
      baseProps = {
        label: overrides.displayName || 'Touch Input',
        direction: 'input',
        ioMode: 'digital',
        pullMode: 'none',
        logicLevel: '3.3V',
        safetyRestriction: 'Confirm module outputs 3.3V logic.',
        activeLow: false,
      } satisfies GenericIoProps;
      hwReqs = ['Capacitive touch sensor module (3.3V)'];
      break;
    case 'led':
      baseProps = {
        label: overrides.displayName || 'Status LED',
        direction: 'output',
        ioMode: 'digital',
        pullMode: 'none',
        logicLevel: '3.3V',
        safetyRestriction: 'Use 220Ω–330Ω series resistor to limit GPIO current.',
        activeLow: false,
      } satisfies GenericIoProps;
      hwReqs = ['LED + 220Ω series resistor'];
      break;
    case 'buzzer':
      baseProps = {
        label: overrides.displayName || 'Alert Buzzer',
        direction: 'output',
        ioMode: 'digital',
        pullMode: 'none',
        logicLevel: '3.3V',
        safetyRestriction: 'Use NPN/MOSFET driver transistor if buzzer draws >12mA.',
        activeLow: false,
      } satisfies GenericIoProps;
      hwReqs = ['Active/passive buzzer + NPN/MOSFET driver'];
      break;
    case 'custom_gpio':
      baseProps = {
        label: overrides.displayName || 'AUX_IO',
        direction: 'output',
        ioMode: 'digital',
        pullMode: 'none',
        logicLevel: '3.3V',
        safetyRestriction: 'Avoid boot strapping, Flash/PSRAM, and native USB pins.',
        activeLow: false,
      } satisfies GenericIoProps;
      hwReqs = ['General 3.3V interface'];
      break;
  }

  const mergedProps = { ...baseProps, ...(overrides.props || {}) } as VisualProductComponent['props'];

  return {
    id,
    type,
    displayName: overrides.displayName || meta.label,
    quantity,
    channelIds: buildChannelIds(id, type, quantity),
    hardwareRequirements: hwReqs,
    ioRequirements: computeComponentIo(type, quantity, mergedProps),
    firmwareCapabilities: [...meta.defaultCapabilities],
    props: mergedProps,
  };
}

export function duplicateVisualComponent(source: VisualProductComponent): VisualProductComponent {
  const newId = generateStableId('cmp');
  const clonedProps = structuredClone(source.props);
  return {
    ...structuredClone(source),
    id: newId,
    displayName: `${source.displayName} Copy`,
    channelIds: buildChannelIds(newId, source.type, source.quantity),
    props: clonedProps,
  };
}

export function validateVisualComponentList(components: VisualProductComponent[]): {
  valid: boolean;
  duplicateIds: string[];
  errors: string[];
  warnings: string[];
} {
  const seen = new Set<string>();
  const duplicateIds: string[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];

  for (const c of components) {
    if (seen.has(c.id)) duplicateIds.push(c.id);
    seen.add(c.id);

    if (c.quantity < 1) {
      errors.push(`Component "${c.displayName}" must have quantity ≥ 1.`);
    }
    if (
      c.type === 'temp_sensor' ||
      c.type === 'humidity_sensor' ||
      c.type === 'motion_sensor' ||
      c.type === 'float_sensor'
    ) {
      const sp = c.props as SensorProps;
      if (sp.operatingVoltage === '5V') {
        warnings.push(`Sensor "${c.displayName}" uses 5V logic — add a level shifter or divider for 3.3V MCUs.`);
      }
      if (sp.samplingIntervalMs < 50) {
        errors.push(`Sensor "${c.displayName}" sampling interval (${sp.samplingIntervalMs}ms) is too fast (min 50ms).`);
      }
    }
    if (c.type === 'custom_gpio') {
      const gp = c.props as GenericIoProps;
      if (gp.logicLevel === '5V_shifted') {
        warnings.push(`Custom GPIO "${c.displayName}" marked 5V — verify external bidirectional level shifter.`);
      }
    }
    if (c.type === 'fan') {
      const fp = c.props as FanProps;
      if (fp.speedControlMethod === 'triac_phase_angle' && !fp.zeroCrossRequired) {
        errors.push(`Fan "${c.displayName}" uses TRIAC phase-angle control without Zero-Cross Detection.`);
      }
    }
  }

  if (duplicateIds.length > 0) {
    errors.push(`Duplicate component IDs detected: ${duplicateIds.join(', ')}.`);
  }
  if (components.length === 0) {
    errors.push('Product canvas is empty. Add at least one component from the library.');
  }

  return {
    valid: errors.length === 0,
    duplicateIds,
    errors,
    warnings,
  };
}

/**
 * Translates the Visual Product Configuration Model directly into the existing
 * Phase 2 HardwareProjectConfig so the existing Feasibility Engine, GPIO Allocator,
 * and Universal Firmware Generator act as the SINGLE source of truth.
 */
export function compileVisualProductToHardwareConfig(
  project: VisualProductProject,
): HardwareProjectConfig {
  const lightComps = project.components.filter((c) => c.type === 'light' || c.type === 'relay');
  const fanComps = project.components.filter((c) => c.type === 'fan');
  const pumpComps = project.components.filter((c) => c.type === 'pump');
  const dimmerComps = project.components.filter((c) => c.type === 'dimmer');
  const buttonComps = project.components.filter((c) => c.type === 'button');
  const touchComps = project.components.filter((c) => c.type === 'touch_input');
  const ledComps = project.components.filter((c) => c.type === 'led');
  const sensorComps = project.components.filter(
    (c) =>
      c.type === 'temp_sensor' ||
      c.type === 'humidity_sensor' ||
      c.type === 'motion_sensor' ||
      c.type === 'float_sensor',
  );
  const customComps = project.components.filter((c) => c.type === 'custom_gpio');

  const totalLights = lightComps.reduce((sum, c) => sum + c.quantity, 0);
  const totalFans = fanComps.reduce((sum, c) => sum + c.quantity, 0);
  const totalPumps = pumpComps.reduce((sum, c) => sum + c.quantity, 0);
  const totalDimmers = dimmerComps.reduce((sum, c) => sum + c.quantity, 0);

  const explicitButtons = buttonComps.reduce((sum, c) => sum + c.quantity, 0);
  const syncedLightButtons = lightComps
    .filter((c) => c.type === 'light' && (c.props as LightProps).buttonAssignment === 'synced_button')
    .reduce((sum, c) => sum + c.quantity, 0);
  const totalButtons = explicitButtons + syncedLightButtons;
  const anyTouch =
    touchComps.length > 0 ||
    lightComps.some((c) => c.type === 'light' && (c.props as LightProps).buttonAssignment === 'touch');
  const anyMcp = lightComps.some((c) => c.type === 'light' && (c.props as LightProps).relayAssignment === 'mcp23017');

  const firstFanProps = fanComps[0]?.props as FanProps | undefined;
  const firstPumpProps = pumpComps[0]?.props as PumpProps | undefined;
  const firstDimmerProps = dimmerComps[0]?.props as DimmerProps | undefined;

  const selectedComponents: Array<{ componentId: string; quantity: number }> = [
    { componentId: 'psu-hlk-5m05', quantity: 1 },
    { componentId: 'reg-ams1117-33', quantity: 1 },
  ];
  if (totalLights > 0 || totalPumps > 0) {
    selectedComponents.push({ componentId: 'relay-opto-5v-4ch', quantity: Math.max(1, Math.ceil((totalLights + totalPumps) / 4)) });
  }
  if (totalFans > 0 && firstFanProps?.speedControlMethod === 'triac_phase_angle') {
    selectedComponents.push({ componentId: 'triac-moc3021-bta16', quantity: totalFans });
    selectedComponents.push({ componentId: 'zcd-h11aa1', quantity: 1 });
  }
  if (totalPumps > 0 && firstPumpProps && firstPumpProps.floatSensorMode !== 'none') {
    selectedComponents.push({
      componentId: 'sensor-float-switch',
      quantity: firstPumpProps.floatSensorMode === 'dual' ? 2 : firstPumpProps.floatSensorMode === 'multi_level' ? 3 : 1,
    });
  }
  if (totalButtons > 0) {
    selectedComponents.push({ componentId: 'switch-wall-momentary', quantity: totalButtons });
  }
  if (anyTouch) {
    selectedComponents.push({ componentId: 'touch-ttp223', quantity: Math.max(1, touchComps.reduce((s, c) => s + c.quantity, 0)) });
  }

  return {
    schema_version: HARDWARE_CONFIG_SCHEMA_VERSION,
    project_name: project.name,
    mcu_id: project.mcu_id,
    products: {
      light: {
        enabled: totalLights > 0,
        channels: totalLights,
        relayModuleId: 'relay-opto-5v-4ch',
        relayType: 'electromechanical',
        manualSwitchCount: totalButtons,
        manualSwitchSynced: explicitButtons === 0 && totalButtons === totalLights,
        manualSwitchType: 'momentary_push',
        touchInput: anyTouch,
        statusLed: ledComps.length > 0,
        expansionMode: anyMcp ? 'mcp23017' : 'auto',
      },
      fan: {
        enabled: totalFans > 0,
        channels: totalFans,
        controlType: firstFanProps?.speedControlMethod ?? 'capacitor_step',
        onOffControl: true,
        speedControl: true,
        zeroCrossRequired: firstFanProps?.speedControlMethod === 'triac_phase_angle' ? firstFanProps.zeroCrossRequired : false,
        triacDriverId: firstFanProps?.supportedHardware === 'relay-opto-5v-4ch' ? 'relay-opto-5v-4ch' : 'triac-moc3021-bta16',
        manualControl: anyTouch ? 'touch' : 'push_button',
        motorCompatibilityConfirmed: false,
        zeroCrossFailSafeState: 'off',
        minFireUs: 1200,
        maxFireUs: 8500,
      },
      pump: {
        enabled: totalPumps > 0,
        channels: totalPumps,
        relayOutputCount: totalPumps,
        contactorInterface: firstPumpProps?.contactorInterface ?? false,
        controlType: firstPumpProps?.contactorInterface ? 'contactor' : 'relay',
        floatSensorEnabled: totalPumps > 0 && (firstPumpProps?.floatSensorMode ?? 'dual') !== 'none',
        floatSensorMode:
          firstPumpProps?.floatSensorMode && firstPumpProps.floatSensorMode !== 'none'
            ? firstPumpProps.floatSensorMode
            : 'dual',
        floatSensorCount:
          firstPumpProps?.floatSensorMode === 'single'
            ? 1
            : firstPumpProps?.floatSensorMode === 'multi_level'
              ? 3
              : 2,
        manualControl: firstPumpProps?.controlMode !== 'automatic',
        autoControl: firstPumpProps?.controlMode !== 'manual',
        startThresholdPct: 25,
        stopThresholdPct: 90,
        hysteresisPct: 10,
        dryRunProtection: firstPumpProps?.dryRunProtection ?? true,
        overflowProtection: firstPumpProps?.overflowProtection ?? true,
        sensorFaultDetection: true,
        manualOverride: true,
        safeStartupState: firstPumpProps?.safeBootState ?? 'off',
      },
      dimmer: {
        enabled: totalDimmers > 0,
        channels: totalDimmers,
        dimmerType: firstDimmerProps?.dimmerType ?? 'dc_pwm',
        manualControl: anyTouch ? 'touch' : 'push_button',
        driverType:
          firstDimmerProps?.dimmerType === 'leading_edge_triac'
            ? 'opto_triac_ac'
            : firstDimmerProps?.dimmerType === 'trailing_edge'
              ? 'trailing_edge_mosfet'
              : 'mosfet_dc',
        supportedLoadType: firstDimmerProps?.loadType ?? 'dimmable_led_dc',
      },
      sensors: {
        enabled: sensorComps.length > 0,
        modules: sensorComps.map((sc) => {
          const sp = sc.props as SensorProps;
          return {
            id: sc.id,
            kind: sp.sensorType,
            componentId:
              sp.sensorType === 'motion'
                ? 'sensor-pir-hcsr501'
                : sp.interfaceType === 'i2c'
                  ? 'sensor-bme280'
                  : 'sensor-float-switch',
            quantity: sc.quantity,
            interfaceType: sp.interfaceType,
            operatingVoltage: sp.operatingVoltage,
          };
        }),
      },
      custom_gpio: {
        enabled: customComps.length > 0,
        modules: customComps.map((cc) => {
          const gp = cc.props as GenericIoProps;
          return {
            id: cc.id,
            label: gp.label || cc.displayName,
            direction: gp.direction,
            peripheral: gp.ioMode === 'digital' ? 'gpio' : gp.ioMode,
            count: cc.quantity,
            note: gp.safetyRestriction,
          };
        }),
      },
    },
    selected_components: selectedComponents,
    manual_pin_overrides: { ...project.manual_pin_overrides },
  };
}

export interface VisualProductEvaluation {
  componentValidation: ReturnType<typeof validateVisualComponentList>;
  hardwareConfig: HardwareProjectConfig;
  feasibility: FeasibilityReport;
  firmware: FirmwarePipelineResult;
  safeBootViolations: string[];
  canGenerateFirmware: boolean;
  canFlashHardware: boolean;
  flashBlockReasons: string[];
}

/**
 * Single integrated pipeline connecting:
 * Visual Product Model -> HardwareProjectConfig -> Feasibility Engine -> Universal Firmware Generator
 */
export function evaluateVisualProduct(project: VisualProductProject): VisualProductEvaluation {
  const componentValidation = validateVisualComponentList(project.components);
  const hardwareConfig = compileVisualProductToHardwareConfig(project);
  const feasibility = evaluateHardwareFeasibility(hardwareConfig);

  const safeBootViolations: string[] = [];
  for (const c of project.components) {
    if (c.type === 'light' && (c.props as LightProps).initialSafeState === 'on' && !project.allow_unsafe_power_restore) {
      safeBootViolations.push(`Light "${c.displayName}" defaults to ON without explicit safety override.`);
    }
    if (c.type === 'pump' && (c.props as PumpProps).safeBootState !== 'off' && !project.allow_unsafe_power_restore) {
      safeBootViolations.push(`Pump "${c.displayName}" must default to safeBootState="off".`);
    }
  }

  const pipelineOpts: FirmwarePipelineOptions = {
    firmwareVersion: project.firmware_version || '1.0.0',
    includeMqtt: project.include_mqtt,
    includeLocalApi: project.include_local_api,
    includeProvisioning: project.wifi_enabled,
    includeOta: false,
    relayActiveLow: project.relay_active_low,
    mainsFrequencyHz: project.mains_frequency_hz,
  };

  const firmware = runFirmwareBuildPipeline(hardwareConfig, pipelineOpts);

  const canGenerateFirmware =
    componentValidation.valid &&
    safeBootViolations.length === 0 &&
    !firmware.blocked;

  const flashBlockReasons: string[] = [];
  if (feasibility.status === 'NOT COMPATIBLE') {
    flashBlockReasons.push('Hardware compatibility status is NOT COMPATIBLE.');
  }
  if (!canGenerateFirmware) {
    flashBlockReasons.push('Resolve configuration, safe-boot, or hardware errors before flashing.');
  }
  flashBlockReasons.push('No compiled .bin image verified yet (compile locally with PlatformIO CLI first).');

  return {
    componentValidation,
    hardwareConfig,
    feasibility,
    firmware,
    safeBootViolations,
    canGenerateFirmware,
    canFlashHardware: false, // Never true without a real compiled .bin + verified target + user confirm
    flashBlockReasons,
  };
}

// ---------- Built-in Editable Templates ----------

function makeTemplateSnapshot(
  code: string,
  name: string,
  mcuId: string,
  components: VisualProductComponent[],
): VisualDesignerTemplate['projectSnapshot'] {
  return {
    schema: VISUAL_PRODUCT_SCHEMA,
    schema_version: VISUAL_PRODUCT_SCHEMA_VERSION,
    name,
    model_code: code,
    template_source_id: `tpl-${code.toLowerCase()}`,
    mcu_id: mcuId,
    firmware_version: '1.0.0',
    hardware_revision: 'REV 1.0',
    wifi_enabled: true,
    include_local_api: true,
    include_mqtt: false,
    relay_active_low: true,
    mains_frequency_hz: 50,
    allow_unsafe_power_restore: false,
    manual_pin_overrides: {},
    components,
    notes: 'Created from Visual Product Designer template. Physical hardware testing required.',
  };
}

export function getBuiltInVisualTemplates(): VisualDesignerTemplate[] {
  return [
    {
      id: 'tpl-ses-sw4',
      code: 'SES-SW4',
      name: 'Smart 4ch Light Switch',
      description: '4 relay light channels with synced buttons and status LED.',
      builtIn: true,
      projectSnapshot: makeTemplateSnapshot('SES-SW4', 'SES-SW4 Smart Light Switch', 'esp32-s3-n16r8-board', [
        createVisualComponent('light', { displayName: 'Room Lights', quantity: 4 }),
        createVisualComponent('led', { displayName: 'Status LED', quantity: 1 }),
      ]),
    },
    {
      id: 'tpl-ses-sw6',
      code: 'SES-SW6',
      name: 'Smart 6ch Light Switch',
      description: '6 independent light relays with synced buttons and status LED.',
      builtIn: true,
      projectSnapshot: makeTemplateSnapshot('SES-SW6', 'SES-SW6 Smart 6ch Switch', 'esp32-s3-n16r8-board', [
        createVisualComponent('light', { displayName: 'Switch Channels', quantity: 6 }),
        createVisualComponent('led', { displayName: 'Status LED', quantity: 1 }),
      ]),
    },
    {
      id: 'tpl-ses-fan1',
      code: 'SES-FAN1',
      name: 'Smart Fan Controller',
      description: 'TRIAC fan speed controller with zero-cross detection & touch input.',
      builtIn: true,
      projectSnapshot: makeTemplateSnapshot('SES-FAN1', 'SES-FAN1 Ceiling Fan', 'esp32-s3-n16r8-board', [
        createVisualComponent('fan', { displayName: 'Ceiling Fan', quantity: 1 }),
        createVisualComponent('touch_input', { displayName: 'Touch Control', quantity: 1 }),
      ]),
    },
    {
      id: 'tpl-ses-pump1',
      code: 'SES-PUMP1',
      name: 'Water Pump Controller',
      description: 'Automatic/manual water pump with dual float switches and dry-run protection.',
      builtIn: true,
      projectSnapshot: makeTemplateSnapshot('SES-PUMP1', 'SES-PUMP1 Water Pump', 'esp32-s3-n16r8-board', [
        createVisualComponent('pump', { displayName: 'Main Water Pump', quantity: 1 }),
        createVisualComponent('led', { displayName: 'Pump Status LED', quantity: 1 }),
      ]),
    },
    {
      id: 'tpl-ses-dim1',
      code: 'SES-DIM1',
      name: 'Smart Dimmer',
      description: 'DC PWM LED dimmer channel with touch input.',
      builtIn: true,
      projectSnapshot: makeTemplateSnapshot('SES-DIM1', 'SES-DIM1 Smart Dimmer', 'esp32-s3-n16r8-board', [
        createVisualComponent('dimmer', { displayName: 'LED Dimmer', quantity: 1 }),
        createVisualComponent('touch_input', { displayName: 'Dim Touch Pad', quantity: 1 }),
      ]),
    },
    {
      id: 'tpl-ses-sensor1',
      code: 'SES-SENSOR1',
      name: 'Smart Sensor Node',
      description: 'ESP32-C3 environmental node with temperature, humidity & motion sensors.',
      builtIn: true,
      projectSnapshot: makeTemplateSnapshot('SES-SENSOR1', 'SES-SENSOR1 Node', 'esp32-c3-devkitm-1', [
        createVisualComponent('temp_sensor', { displayName: 'Temp Sensor', quantity: 1 }),
        createVisualComponent('humidity_sensor', { displayName: 'Humidity Sensor', quantity: 1 }),
        createVisualComponent('motion_sensor', { displayName: 'PIR Motion', quantity: 1 }),
      ]),
    },
    {
      id: 'tpl-ses-custom',
      code: 'SES-CUSTOM',
      name: 'Custom IoT Product',
      description: 'Starter canvas with custom GPIO lines for R&D hardware prototypes.',
      builtIn: true,
      projectSnapshot: makeTemplateSnapshot('SES-CUSTOM', 'SES-CUSTOM Prototype', 'esp32-s3-n16r8-board', [
        createVisualComponent('custom_gpio', { displayName: 'AUX_OUT', quantity: 2 }),
        createVisualComponent('led', { displayName: 'Status LED', quantity: 1 }),
      ]),
    },
  ];
}

export function instantiateVisualProject(
  template: VisualDesignerTemplate,
  overrideName?: string,
): VisualProductProject {
  const now = new Date().toISOString();
  const cloned = structuredClone(template.projectSnapshot);
  return {
    ...cloned,
    project_id: generateStableId('vproj'),
    name: overrideName?.trim() || cloned.name,
    template_source_id: template.id,
    created_at: now,
    updated_at: now,
  };
}

// ---------- Portable JSON Export / Import / Schema Migration ----------

const VisualProjectSchema = z.object({
  schema: z.literal(VISUAL_PRODUCT_SCHEMA),
  schema_version: z.string(),
  project_id: z.string().min(1),
  name: z.string().min(1),
  model_code: z.string().min(1),
  template_source_id: z.string().nullable(),
  mcu_id: z.string().min(1),
  firmware_version: z.string().min(1),
  hardware_revision: z.string().min(1),
  wifi_enabled: z.boolean(),
  include_local_api: z.boolean(),
  include_mqtt: z.boolean(),
  relay_active_low: z.boolean(),
  mains_frequency_hz: z.union([z.literal(50), z.literal(60)]),
  allow_unsafe_power_restore: z.boolean(),
  manual_pin_overrides: z.record(z.string(), z.number().nullable()),
  components: z.array(
    z.object({
      id: z.string().min(1),
      type: z.string().min(1),
      displayName: z.string().min(1),
      quantity: z.number().int().min(1),
      channelIds: z.array(z.string()),
      hardwareRequirements: z.array(z.string()),
      ioRequirements: z.record(z.string(), z.unknown()),
      firmwareCapabilities: z.array(z.string()),
      props: z.record(z.string(), z.unknown()),
    }),
  ),
  product_identity: z
    .object({
      product_id: z.string(),
      serial_number: z.string(),
      device_uuid: z.string(),
    })
    .optional(),
  notes: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});

export function exportVisualProjectJson(project: VisualProductProject): string {
  // Never store firmware binaries or private pairing tokens inside JSON project files.
  const clean = structuredClone(project) as unknown as Record<string, unknown>;
  delete clean.binary_base64;
  delete clean.pairing_token;
  delete clean.firmware_blob;
  return JSON.stringify(clean, null, 2);
}

export function migrateAndImportVisualProjectJson(rawJson: string): {
  valid: boolean;
  error?: string;
  project?: VisualProductProject;
  migrated?: boolean;
} {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawJson) as Record<string, unknown>;
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : 'Invalid JSON syntax.' };
  }

  // Reject binary payloads embedded in configuration JSON
  if ('binary_base64' in parsed || 'firmware_blob' in parsed) {
    return { valid: false, error: 'Firmware binary payloads are not permitted inside JSON configuration files.' };
  }

  let migrated = false;
  if (!parsed.schema_version) {
    parsed.schema_version = VISUAL_PRODUCT_SCHEMA_VERSION;
    migrated = true;
  }
  if (!parsed.schema) {
    parsed.schema = VISUAL_PRODUCT_SCHEMA;
    migrated = true;
  }
  if (parsed.allow_unsafe_power_restore === undefined) {
    parsed.allow_unsafe_power_restore = false;
    migrated = true;
  }
  if (!parsed.manual_pin_overrides) {
    parsed.manual_pin_overrides = {};
    migrated = true;
  }
  if (!parsed.notes) {
    parsed.notes = '';
  }

  const checked = VisualProjectSchema.safeParse(parsed);
  if (!checked.success) {
    return {
      valid: false,
      error: checked.error.issues.map((i) => `${i.path.join('.') || 'project'}: ${i.message}`).join(' | '),
    };
  }

  return {
    valid: true,
    migrated,
    project: checked.data as unknown as VisualProductProject,
  };
}
