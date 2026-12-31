export const HARDWARE_CONFIG_SCHEMA_VERSION = '2.0.0';

export type RelayType = 'electromechanical' | 'solid_state';
export type ExpansionMode = 'auto' | 'direct_gpio' | 'mcp23017';
export type ManualSwitchType = 'momentary_push' | 'toggle_latch' | 'rocker_low_voltage';
export type FanControlType = 'triac_phase_angle' | 'capacitor_step' | 'dc_pwm';
export type FanManualControl = 'touch' | 'touch_slider' | 'rotary_encoder' | 'potentiometer' | 'push_button';
export type FloatSensorMode = 'single' | 'dual' | 'multi_level';
export type DimmerType = 'leading_edge_triac' | 'trailing_edge' | 'dc_pwm';
export type DimmerLoadType = 'dimmable_led_dc' | 'dimmable_ac_led' | 'incandescent_halogen';
export type SensorKind =
  | 'temperature'
  | 'humidity'
  | 'current'
  | 'voltage'
  | 'energy_meter'
  | 'motion'
  | 'water_level';

export interface LightProductConfig {
  enabled: boolean;
  channels: number;
  relayModuleId: string;
  relayType: RelayType;
  manualSwitchCount: number;
  manualSwitchSynced: boolean;
  manualSwitchType: ManualSwitchType;
  touchInput: boolean;
  statusLed: boolean;
  expansionMode: ExpansionMode;
}

export interface FanProductConfig {
  enabled: boolean;
  channels: number;
  controlType: FanControlType;
  onOffControl: boolean;
  speedControl: boolean;
  zeroCrossRequired: boolean;
  triacDriverId: string;
  manualControl: FanManualControl;
  motorCompatibilityConfirmed: boolean;
  zeroCrossFailSafeState: 'off' | 'last_safe_off';
  minFireUs: number;
  maxFireUs: number;
}

export interface PumpProductConfig {
  enabled: boolean;
  channels: number;
  relayOutputCount: number;
  contactorInterface: boolean;
  controlType: 'relay' | 'contactor';
  floatSensorEnabled: boolean;
  floatSensorMode: FloatSensorMode;
  floatSensorCount: number;
  manualControl: boolean;
  autoControl: boolean;
  startThresholdPct: number;
  stopThresholdPct: number;
  hysteresisPct: number;
  dryRunProtection: boolean;
  overflowProtection: boolean;
  sensorFaultDetection: boolean;
  manualOverride: boolean;
  safeStartupState: 'off' | 'resume_if_safe';
}

export interface DimmerProductConfig {
  enabled: boolean;
  channels: number;
  dimmerType: DimmerType;
  manualControl: FanManualControl;
  driverType: 'mosfet_dc' | 'opto_triac_ac' | 'trailing_edge_mosfet';
  supportedLoadType: DimmerLoadType;
}

export interface SensorModuleConfig {
  id: string;
  kind: SensorKind;
  componentId: string;
  quantity: number;
  interfaceType: 'i2c' | 'onewire' | 'uart' | 'adc' | 'digital_in';
  operatingVoltage: '3.3V' | '5V';
}

export interface CustomGpioModuleConfig {
  id: string;
  label: string;
  direction: 'input' | 'output' | 'bidirectional';
  peripheral: 'gpio' | 'pwm' | 'adc' | 'interrupt' | 'i2c' | 'spi' | 'uart';
  count: number;
  note: string;
}

export interface SelectedHardwareComponent {
  componentId: string;
  quantity: number;
}

export interface HardwareProjectConfig {
  schema_version: string;
  project_name: string;
  mcu_id: string;
  products: {
    light: LightProductConfig;
    fan: FanProductConfig;
    pump: PumpProductConfig;
    dimmer: DimmerProductConfig;
    sensors: {
      enabled: boolean;
      modules: SensorModuleConfig[];
    };
    custom_gpio: {
      enabled: boolean;
      modules: CustomGpioModuleConfig[];
    };
  };
  selected_components: SelectedHardwareComponent[];
  manual_pin_overrides: Record<string, number | null>;
}

export function createDefaultSensorModule(kind: SensorKind = 'temperature'): SensorModuleConfig {
  const defaults: Record<SensorKind, Omit<SensorModuleConfig, 'id' | 'kind'>> = {
    temperature: { componentId: 'sensor-bme280', quantity: 1, interfaceType: 'i2c', operatingVoltage: '3.3V' },
    humidity: { componentId: 'sensor-bme280', quantity: 1, interfaceType: 'i2c', operatingVoltage: '3.3V' },
    current: { componentId: 'sensor-acs712', quantity: 1, interfaceType: 'adc', operatingVoltage: '5V' },
    voltage: { componentId: 'sensor-pzem004t', quantity: 1, interfaceType: 'uart', operatingVoltage: '5V' },
    energy_meter: { componentId: 'sensor-pzem004t', quantity: 1, interfaceType: 'uart', operatingVoltage: '5V' },
    motion: { componentId: 'sensor-pir-hcsr501', quantity: 1, interfaceType: 'digital_in', operatingVoltage: '3.3V' },
    water_level: { componentId: 'sensor-float-switch', quantity: 1, interfaceType: 'digital_in', operatingVoltage: '3.3V' },
  };
  return {
    id: `${kind}-${Math.random().toString(36).slice(2, 7)}`,
    kind,
    ...defaults[kind],
  };
}

export function createExampleConfig4L2F1P(mcuId = 'esp32-s3-n16r8-board'): HardwareProjectConfig {
  return {
    schema_version: HARDWARE_CONFIG_SCHEMA_VERSION,
    project_name: 'Smart Switch 4L + 2F + 1P Prototype',
    mcu_id: mcuId,
    products: {
      light: {
        enabled: true,
        channels: 4,
        relayModuleId: 'relay-opto-5v-4ch',
        relayType: 'electromechanical',
        manualSwitchCount: 4,
        manualSwitchSynced: true,
        manualSwitchType: 'momentary_push',
        touchInput: false,
        statusLed: true,
        expansionMode: 'auto',
      },
      fan: {
        enabled: true,
        channels: 2,
        controlType: 'triac_phase_angle',
        onOffControl: true,
        speedControl: true,
        zeroCrossRequired: true,
        triacDriverId: 'triac-moc3021-bta16',
        manualControl: 'touch',
        motorCompatibilityConfirmed: false,
        zeroCrossFailSafeState: 'off',
        minFireUs: 1200,
        maxFireUs: 8500,
      },
      pump: {
        enabled: true,
        channels: 1,
        relayOutputCount: 1,
        contactorInterface: false,
        controlType: 'relay',
        floatSensorEnabled: true,
        floatSensorMode: 'dual',
        floatSensorCount: 2,
        manualControl: true,
        autoControl: true,
        startThresholdPct: 25,
        stopThresholdPct: 90,
        hysteresisPct: 10,
        dryRunProtection: true,
        overflowProtection: true,
        sensorFaultDetection: true,
        manualOverride: true,
        safeStartupState: 'off',
      },
      dimmer: {
        enabled: false,
        channels: 0,
        dimmerType: 'dc_pwm',
        manualControl: 'touch',
        driverType: 'mosfet_dc',
        supportedLoadType: 'dimmable_led_dc',
      },
      sensors: {
        enabled: false,
        modules: [],
      },
      custom_gpio: {
        enabled: false,
        modules: [],
      },
    },
    selected_components: [
      { componentId: 'relay-opto-5v-4ch', quantity: 2 },
      { componentId: 'triac-moc3021-bta16', quantity: 2 },
      { componentId: 'zcd-h11aa1', quantity: 1 },
      { componentId: 'touch-ttp223', quantity: 2 },
      { componentId: 'sensor-float-switch', quantity: 2 },
      { componentId: 'switch-wall-momentary', quantity: 4 },
      { componentId: 'psu-hlk-5m05', quantity: 1 },
      { componentId: 'reg-ams1117-33', quantity: 1 },
      { componentId: 'prot-mov-fuse-rc', quantity: 1 },
      { componentId: 'conn-terminal-508', quantity: 1 },
    ],
    manual_pin_overrides: {},
  };
}

export function applyPresetToConfig(
  preset: '4L2F1P' | '2L3F2P' | '8L_ONLY' | '6F_ONLY' | '4P_ONLY',
  current: HardwareProjectConfig,
): HardwareProjectConfig {
  const next = structuredClone(current);
  next.manual_pin_overrides = {};

  const disableAll = () => {
    next.products.light.enabled = false;
    next.products.light.channels = 0;
    next.products.light.manualSwitchCount = 0;
    next.products.fan.enabled = false;
    next.products.fan.channels = 0;
    next.products.pump.enabled = false;
    next.products.pump.channels = 0;
    next.products.pump.relayOutputCount = 0;
    next.products.dimmer.enabled = false;
    next.products.dimmer.channels = 0;
  };

  disableAll();

  if (preset === '4L2F1P') {
    next.products.light.enabled = true;
    next.products.light.channels = 4;
    next.products.light.manualSwitchSynced = true;
    next.products.light.manualSwitchCount = 4;
    next.products.fan.enabled = true;
    next.products.fan.channels = 2;
    next.products.fan.controlType = 'triac_phase_angle';
    next.products.fan.zeroCrossRequired = true;
    next.products.pump.enabled = true;
    next.products.pump.channels = 1;
    next.products.pump.relayOutputCount = 1;
    next.products.pump.floatSensorEnabled = true;
    next.products.pump.floatSensorMode = 'dual';
    next.products.pump.floatSensorCount = 2;
  } else if (preset === '2L3F2P') {
    next.products.light.enabled = true;
    next.products.light.channels = 2;
    next.products.light.manualSwitchSynced = true;
    next.products.light.manualSwitchCount = 2;
    next.products.fan.enabled = true;
    next.products.fan.channels = 3;
    next.products.pump.enabled = true;
    next.products.pump.channels = 2;
    next.products.pump.relayOutputCount = 2;
    next.products.pump.contactorInterface = true;
    next.products.pump.controlType = 'contactor';
    next.products.pump.floatSensorEnabled = true;
    next.products.pump.floatSensorMode = 'dual';
    next.products.pump.floatSensorCount = 4;
  } else if (preset === '8L_ONLY') {
    next.products.light.enabled = true;
    next.products.light.channels = 8;
    next.products.light.manualSwitchSynced = true;
    next.products.light.manualSwitchCount = 8;
  } else if (preset === '6F_ONLY') {
    next.products.fan.enabled = true;
    next.products.fan.channels = 6;
    next.products.fan.controlType = 'triac_phase_angle';
    next.products.fan.zeroCrossRequired = true;
  } else if (preset === '4P_ONLY') {
    next.products.pump.enabled = true;
    next.products.pump.channels = 4;
    next.products.pump.relayOutputCount = 4;
    next.products.pump.contactorInterface = true;
    next.products.pump.controlType = 'contactor';
    next.products.pump.floatSensorEnabled = true;
    next.products.pump.floatSensorMode = 'dual';
    next.products.pump.floatSensorCount = 8;
  }

  return next;
}

export function exportLogicalConfigJson(config: HardwareProjectConfig) {
  const light = config.products.light;
  const fan = config.products.fan;
  const pump = config.products.pump;
  const dimmer = config.products.dimmer;
  return {
    schema_version: config.schema_version,
    project_name: config.project_name,
    mcu_id: config.mcu_id,
    light: {
      enabled: light.enabled && light.channels > 0,
      channels: light.enabled ? light.channels : 0,
      manual_switches: light.enabled ? (light.manualSwitchSynced ? light.channels : light.manualSwitchCount) : 0,
      relay_type: light.relayType,
      manual_switch_type: light.manualSwitchType,
      touch_input: light.touchInput,
      status_led: light.statusLed,
      expansion_mode: light.expansionMode,
    },
    fan: {
      enabled: fan.enabled && fan.channels > 0,
      channels: fan.enabled ? fan.channels : 0,
      control_type: fan.controlType,
      on_off_control: fan.onOffControl,
      speed_control: fan.speedControl,
      zero_cross: fan.zeroCrossRequired,
      triac_driver: fan.controlType === 'triac_phase_angle' ? fan.triacDriverId : null,
      manual_control: fan.manualControl,
      motor_compatibility_confirmed: fan.motorCompatibilityConfirmed,
      zero_cross_failsafe_state: fan.zeroCrossFailSafeState,
      safe_firing_window_us: { min: fan.minFireUs, max: fan.maxFireUs },
    },
    pump: {
      enabled: pump.enabled && pump.channels > 0,
      channels: pump.enabled ? pump.channels : 0,
      control_type: pump.contactorInterface ? 'contactor' : pump.controlType,
      relay_outputs: pump.enabled ? pump.relayOutputCount : 0,
      float_sensor: pump.floatSensorEnabled,
      float_sensor_mode: pump.floatSensorMode,
      float_sensor_count: pump.floatSensorEnabled ? pump.floatSensorCount : 0,
      manual_control: pump.manualControl,
      auto_control: pump.autoControl,
      start_threshold_pct: pump.startThresholdPct,
      stop_threshold_pct: pump.stopThresholdPct,
      hysteresis_pct: pump.hysteresisPct,
      dry_run_protection: pump.dryRunProtection,
      overflow_protection: pump.overflowProtection,
      sensor_fault_detection: pump.sensorFaultDetection,
      manual_override: pump.manualOverride,
      safe_startup_state: pump.safeStartupState,
    },
    dimmer: {
      enabled: dimmer.enabled && dimmer.channels > 0,
      channels: dimmer.enabled ? dimmer.channels : 0,
      dimmer_type: dimmer.dimmerType,
      driver_type: dimmer.driverType,
      supported_load_type: dimmer.supportedLoadType,
      manual_control: dimmer.manualControl,
    },
    sensors: config.products.sensors,
    custom_gpio: config.products.custom_gpio,
    selected_components: config.selected_components,
    manual_pin_overrides: config.manual_pin_overrides,
  };
}
