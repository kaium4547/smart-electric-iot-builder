import JSZip from 'jszip';
import { z } from 'zod';
import { MCU_COMPATIBILITY_REGISTRY, McuBoardRegistryEntry } from '../data/mcuCompatibilityRegistry';
import { computeSha256 } from './firmwareGenerator';
import {
  HARDWARE_CONFIG_SCHEMA_VERSION,
  HardwareProjectConfig,
  createDefaultSensorModule,
} from './hardwareConfigModel';
import {
  FeasibilityReport,
  GpioAllocationEntry,
  evaluateHardwareFeasibility,
} from './hardwareFeasibilityEngine';
import {
  CURRENT_PROTOCOL_VERSION,
  ProductFamilyCode,
  ProductIdentityRecord,
} from './productIdentity';
import {
  FirmwarePipelineOptions,
  FirmwarePipelineResult,
  runFirmwareBuildPipeline,
} from './universalFirmwareEngine';

export const DESIGNER_PROJECT_SCHEMA = 'smart-electric-studio/visual-designer-project' as const;
export const DESIGNER_PROJECT_VERSION = '1.0.0' as const;

export type DesignerTemplateCode =
  | 'SES-SW4'
  | 'SES-SW6'
  | 'SES-FAN1'
  | 'SES-PUMP1'
  | 'SES-DIM1'
  | 'SES-SENSOR1'
  | 'SES-CUSTOM';

export type DesignerFirmwareModuleName =
  | 'device_identity'
  | 'device_protocol'
  | 'channel_manager'
  | 'relay_controller'
  | 'button_handler'
  | 'sensor_manager'
  | 'wifi_manager'
  | 'local_comm'
  | 'safe_boot'
  | 'error_logging';

export type DesignerWifiMode = 'ap_sta_fallback' | 'sta_only' | 'softap_only' | 'disabled';
export type DesignerButtonMode = 'momentary_push' | 'toggle_latch' | 'rocker_low_voltage' | 'touch';
export type DesignerCommMode = 'local_serial_http' | 'local_http_only' | 'usb_serial_only' | 'local_plus_optional_mqtt';

export interface SmartFirmwareSettings {
  deviceName: string;
  deviceId: string;
  productId: string;
  serialNumber: string;
  hardwareRevision: string;
  firmwareVersion: string;
  protocolVersion: string;
  channelNames: string[];
  defaultStates: Array<'off' | 'on'>;
  allowUnsafePowerRestore: boolean;
  safeBootEnforced: boolean;
  buttonMode: DesignerButtonMode;
  relayActiveLevel: 'active_low' | 'active_high';
  wifiProvisioningMode: DesignerWifiMode;
  commMode: DesignerCommMode;
  mainsFrequencyHz: 50 | 60;
  preferredFramework: 'arduino' | 'espidf';
}

export interface DesignerTemplatePreset {
  code: DesignerTemplateCode;
  name: string;
  familyCode: ProductFamilyCode;
  description: string;
  defaultMcuId: string;
  inputVoltage: string;
  outputSpec: string;
  buildConfig: () => HardwareProjectConfig;
}

export interface DesignerGeneratedFile {
  path: string;
  module: DesignerFirmwareModuleName | 'config' | 'entrypoint';
  language: 'cpp' | 'ini' | 'json' | 'txt';
  content: string;
}

export interface DesignerPowerBreakdown {
  mcuPeakMa: number;
  relaysMa: number;
  triacOptoMa: number;
  sensorsMa: number;
  expanderMa: number;
  statusLedMa: number;
  totalEstimatedMa: number;
  recommendedRailMa: number;
  recommendedSupplyNote: string;
  mainsDomainNote: string;
}

export interface DesignerBuildBundle {
  blocked: boolean;
  blockReasons: string[];
  safetyWarnings: string[];
  targetFamily: 'esp8266' | 'esp32';
  boardId: string;
  mcuFamily: string;
  framework: 'arduino' | 'espidf';
  report: FeasibilityReport;
  pipeline: FirmwarePipelineResult;
  includedModules: DesignerFirmwareModuleName[];
  powerBreakdown: DesignerPowerBreakdown;
  files: DesignerGeneratedFile[];
  stages: {
    validated: 'passed' | 'warning' | 'blocked';
    generated: 'complete' | 'blocked';
    compiled: 'not_run';
    flashed: 'not_run';
    verified: 'pending';
  };
  binarySizeBytes: null;
  binarySha256: null;
}

export interface DesignerCanvasNode {
  id: string;
  kind: 'mcu' | 'relay' | 'button' | 'led' | 'sensor' | 'expander' | 'power' | 'gnd';
  label: string;
  sublabel: string;
  x: number;
  y: number;
  gpioLabel?: string;
  signalId?: string;
  status: 'valid' | 'warning' | 'conflict' | 'power';
  isolation: 'low_voltage' | 'isolated_ac_driver';
}

function makeBaseConfig(projectName: string, mcuId: string): HardwareProjectConfig {
  return {
    schema_version: HARDWARE_CONFIG_SCHEMA_VERSION,
    project_name: projectName,
    mcu_id: mcuId,
    products: {
      light: {
        enabled: false,
        channels: 0,
        relayModuleId: 'relay-opto-5v-4ch',
        relayType: 'electromechanical',
        manualSwitchCount: 0,
        manualSwitchSynced: true,
        manualSwitchType: 'momentary_push',
        touchInput: false,
        statusLed: true,
        expansionMode: 'auto',
      },
      fan: {
        enabled: false,
        channels: 0,
        controlType: 'capacitor_step',
        onOffControl: true,
        speedControl: true,
        zeroCrossRequired: false,
        triacDriverId: 'triac-moc3021-bta16',
        manualControl: 'push_button',
        motorCompatibilityConfirmed: false,
        zeroCrossFailSafeState: 'off',
        minFireUs: 1200,
        maxFireUs: 8500,
      },
      pump: {
        enabled: false,
        channels: 0,
        relayOutputCount: 0,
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
      sensors: { enabled: false, modules: [] },
      custom_gpio: { enabled: false, modules: [] },
    },
    selected_components: [
      { componentId: 'psu-hlk-5m05', quantity: 1 },
      { componentId: 'reg-ams1117-33', quantity: 1 },
      { componentId: 'conn-terminal-508', quantity: 1 },
    ],
    manual_pin_overrides: {},
  };
}

export const DESIGNER_TEMPLATES: DesignerTemplatePreset[] = [
  {
    code: 'SES-SW4',
    name: 'Smart 4 Channel Light Switch',
    familyCode: 'SW',
    description: '4 relay outputs with synced wall switches, status LED, and safe-OFF boot defaults.',
    defaultMcuId: 'esp32-s3-n16r8-board',
    inputVoltage: '100-240V AC 50/60Hz',
    outputSpec: '4× Relay · 10A/ch resistive',
    buildConfig: () => {
      const cfg = makeBaseConfig('SES-SW4 Smart 4ch Light Switch', 'esp32-s3-n16r8-board');
      cfg.products.light = {
        ...cfg.products.light,
        enabled: true,
        channels: 4,
        manualSwitchCount: 4,
        manualSwitchSynced: true,
        statusLed: true,
      };
      cfg.selected_components.push(
        { componentId: 'relay-opto-5v-4ch', quantity: 1 },
        { componentId: 'switch-wall-momentary', quantity: 4 },
      );
      return cfg;
    },
  },
  {
    code: 'SES-SW6',
    name: 'Smart 6 Channel Light Switch',
    familyCode: 'SW',
    description: '6 independent relay channels with synced manual switches and expansion support.',
    defaultMcuId: 'esp32-s3-n16r8-board',
    inputVoltage: '100-240V AC 50/60Hz',
    outputSpec: '6× Relay · 10A/ch resistive',
    buildConfig: () => {
      const cfg = makeBaseConfig('SES-SW6 Smart 6ch Light Switch', 'esp32-s3-n16r8-board');
      cfg.products.light = {
        ...cfg.products.light,
        enabled: true,
        channels: 6,
        manualSwitchCount: 6,
        manualSwitchSynced: true,
        statusLed: true,
      };
      cfg.selected_components.push(
        { componentId: 'relay-opto-5v-4ch', quantity: 2 },
        { componentId: 'switch-wall-momentary', quantity: 6 },
      );
      return cfg;
    },
  },
  {
    code: 'SES-FAN1',
    name: 'Smart Fan Controller',
    familyCode: 'FN',
    description: 'Single ceiling fan controller using isolated TRIAC + zero-cross detector (bench test required).',
    defaultMcuId: 'esp32-s3-n16r8-board',
    inputVoltage: '100-240V AC 50/60Hz',
    outputSpec: '1× Fan Speed · TRIAC/Zero-Cross',
    buildConfig: () => {
      const cfg = makeBaseConfig('SES-FAN1 Smart Fan Controller', 'esp32-s3-n16r8-board');
      cfg.products.fan = {
        ...cfg.products.fan,
        enabled: true,
        channels: 1,
        controlType: 'triac_phase_angle',
        zeroCrossRequired: true,
        manualControl: 'touch',
        zeroCrossFailSafeState: 'off',
      };
      cfg.selected_components.push(
        { componentId: 'triac-moc3021-bta16', quantity: 1 },
        { componentId: 'zcd-h11aa1', quantity: 1 },
        { componentId: 'touch-ttp223', quantity: 1 },
      );
      return cfg;
    },
  },
  {
    code: 'SES-PUMP1',
    name: 'Water Pump Controller',
    familyCode: 'PM',
    description: 'Pump relay/contactor controller with dual float sensors, dry-run guard, and mandatory OFF boot.',
    defaultMcuId: 'esp32-s3-n16r8-board',
    inputVoltage: '220-240V AC 50Hz',
    outputSpec: '1× Pilot Relay / Contactor',
    buildConfig: () => {
      const cfg = makeBaseConfig('SES-PUMP1 Water Pump Controller', 'esp32-s3-n16r8-board');
      cfg.products.pump = {
        ...cfg.products.pump,
        enabled: true,
        channels: 1,
        relayOutputCount: 1,
        floatSensorEnabled: true,
        floatSensorMode: 'dual',
        floatSensorCount: 2,
        safeStartupState: 'off',
      };
      cfg.selected_components.push(
        { componentId: 'relay-opto-5v-4ch', quantity: 1 },
        { componentId: 'sensor-float-switch', quantity: 2 },
      );
      return cfg;
    },
  },
  {
    code: 'SES-DIM1',
    name: 'Smart Dimmer Controller',
    familyCode: 'DM',
    description: 'Single-channel DC PWM dimmer template (safe low-voltage LED load default).',
    defaultMcuId: 'esp32-s3-n16r8-board',
    inputVoltage: '12-24V DC / 5V Logic',
    outputSpec: '1× PWM Dimmer · 0-100%',
    buildConfig: () => {
      const cfg = makeBaseConfig('SES-DIM1 Smart Dimmer', 'esp32-s3-n16r8-board');
      cfg.products.dimmer = {
        ...cfg.products.dimmer,
        enabled: true,
        channels: 1,
        dimmerType: 'dc_pwm',
        driverType: 'mosfet_dc',
        supportedLoadType: 'dimmable_led_dc',
      };
      cfg.selected_components.push({ componentId: 'touch-ttp223', quantity: 1 });
      return cfg;
    },
  },
  {
    code: 'SES-SENSOR1',
    name: 'Smart Environmental Sensor',
    familyCode: 'SN',
    description: 'Compact ESP32-C3 sensor node using I2C temperature & humidity sensing.',
    defaultMcuId: 'esp32-c3-devkitm-1',
    inputVoltage: '5V DC USB-C / 3.3V',
    outputSpec: 'I2C / Digital Telemetry',
    buildConfig: () => {
      const cfg = makeBaseConfig('SES-SENSOR1 Smart Sensor', 'esp32-c3-devkitm-1');
      cfg.products.sensors = {
        enabled: true,
        modules: [createDefaultSensorModule('temperature'), createDefaultSensorModule('motion')],
      };
      cfg.selected_components = [
        { componentId: 'sensor-bme280', quantity: 1 },
        { componentId: 'sensor-pir-hcsr501', quantity: 1 },
      ];
      return cfg;
    },
  },
  {
    code: 'SES-CUSTOM',
    name: 'Custom IoT Product',
    familyCode: 'CU',
    description: 'Blank custom GPIO hardware prototype ready for mixed relays, sensors, or R&D circuits.',
    defaultMcuId: 'esp32-s3-n16r8-board',
    inputVoltage: '5V DC USB-C / External Buck',
    outputSpec: 'Configurable Custom GPIO',
    buildConfig: () => {
      const cfg = makeBaseConfig('SES-CUSTOM IoT Prototype', 'esp32-s3-n16r8-board');
      cfg.products.custom_gpio = {
        enabled: true,
        modules: [
          {
            id: 'custom-io-1',
            label: 'AUX_OUT',
            direction: 'output',
            peripheral: 'gpio',
            count: 2,
            note: 'General purpose 3.3V control output',
          },
        ],
      };
      return cfg;
    },
  },
];

export function buildDefaultChannelNames(config: HardwareProjectConfig): string[] {
  const names: string[] = [];
  if (config.products.light.enabled) {
    for (let i = 1; i <= config.products.light.channels; i++) names.push(`Light ${i}`);
  }
  if (config.products.fan.enabled) {
    for (let i = 1; i <= config.products.fan.channels; i++) names.push(`Fan ${i}`);
  }
  if (config.products.pump.enabled) {
    for (let i = 1; i <= config.products.pump.channels; i++) names.push(`Pump ${i}`);
  }
  if (config.products.dimmer.enabled) {
    for (let i = 1; i <= config.products.dimmer.channels; i++) names.push(`Dimmer ${i}`);
  }
  if (config.products.custom_gpio.enabled) {
    for (const m of config.products.custom_gpio.modules) {
      for (let i = 1; i <= m.count; i++) names.push(`${m.label} ${i}`);
    }
  }
  return names.length > 0 ? names : ['Status'];
}

export function createDefaultFirmwareSettings(
  config: HardwareProjectConfig,
  identity?: Partial<Pick<ProductIdentityRecord, 'device_uuid' | 'product_id' | 'serial_number' | 'hardware_revision' | 'firmware_version'>>,
): SmartFirmwareSettings {
  const channelNames = buildDefaultChannelNames(config);
  return {
    deviceName: config.project_name || 'SMART ELECTRIC Device',
    deviceId: identity?.device_uuid || 'pending-uuid',
    productId: identity?.product_id || 'SE-CUSTOM-000001',
    serialNumber: identity?.serial_number || 'SES26CUSTOM000001',
    hardwareRevision: identity?.hardware_revision || 'REV 1.0',
    firmwareVersion: identity?.firmware_version || '1.0.0',
    protocolVersion: CURRENT_PROTOCOL_VERSION,
    channelNames,
    defaultStates: channelNames.map(() => 'off'),
    allowUnsafePowerRestore: false,
    safeBootEnforced: true,
    buttonMode: config.products.light.manualSwitchType || 'momentary_push',
    relayActiveLevel: 'active_low',
    wifiProvisioningMode: 'ap_sta_fallback',
    commMode: 'local_serial_http',
    mainsFrequencyHz: 50,
    preferredFramework: 'arduino',
  };
}

export function calculateDesignerPowerBudget(
  config: HardwareProjectConfig,
  report: FeasibilityReport,
): DesignerPowerBreakdown {
  const board = report.board;
  const mcuPeakMa = board.connectivity.wifi ? 240 : 120;
  const relayCount =
    (config.products.light.enabled ? config.products.light.channels : 0) +
    (config.products.pump.enabled ? config.products.pump.relayOutputCount : 0);
  const relaysMa = relayCount * 75;
  const triacChannels =
    (config.products.fan.enabled && config.products.fan.controlType === 'triac_phase_angle'
      ? config.products.fan.channels
      : 0) +
    (config.products.dimmer.enabled && config.products.dimmer.dimmerType !== 'dc_pwm'
      ? config.products.dimmer.channels
      : 0);
  const triacOptoMa = triacChannels * 15;
  const sensorCount = config.products.sensors.enabled
    ? config.products.sensors.modules.reduce((acc, m) => acc + Math.max(0, m.quantity), 0)
    : 0;
  const sensorsMa = sensorCount * 25 + (config.products.pump.enabled && config.products.pump.floatSensorEnabled ? 5 : 0);
  const expanderMa = report.resources.mcp23017ChipsNeeded * 15;
  const statusLedMa = config.products.light.enabled && config.products.light.statusLed ? 12 : 8;

  const totalEstimatedMa = mcuPeakMa + relaysMa + triacOptoMa + sensorsMa + expanderMa + statusLedMa;
  const recommendedRailMa = Math.ceil((totalEstimatedMa * 1.4) / 100) * 100;

  return {
    mcuPeakMa,
    relaysMa,
    triacOptoMa,
    sensorsMa,
    expanderMa,
    statusLedMa,
    totalEstimatedMa,
    recommendedRailMa,
    recommendedSupplyNote: `Use isolated 5V DC rail rated ≥ ${recommendedRailMa} mA (${(recommendedRailMa / 1000).toFixed(1)} A) with separate 3.3V regulator ≥ 600 mA for MCU peaks.`,
    mainsDomainNote: 'AC mains relay/TRIAC load current is isolated from the low-voltage 3.3V/5V DC logic power budget.',
  };
}

export function selectDesignerFirmwareModules(
  config: HardwareProjectConfig,
  report: FeasibilityReport,
  settings: SmartFirmwareSettings,
): DesignerFirmwareModuleName[] {
  const modules: DesignerFirmwareModuleName[] = [
    'device_identity',
    'device_protocol',
    'channel_manager',
    'safe_boot',
    'error_logging',
    'local_comm',
  ];

  const hasRelays =
    (config.products.light.enabled && config.products.light.channels > 0) ||
    (config.products.pump.enabled && config.products.pump.channels > 0) ||
    (config.products.fan.enabled && config.products.fan.channels > 0);
  if (hasRelays) modules.push('relay_controller');

  const hasButtons =
    (config.products.light.enabled && (config.products.light.manualSwitchCount > 0 || config.products.light.touchInput)) ||
    (config.products.fan.enabled && config.products.fan.channels > 0) ||
    (config.products.pump.enabled && config.products.pump.manualControl) ||
    (config.products.dimmer.enabled && config.products.dimmer.channels > 0);
  if (hasButtons) modules.push('button_handler');

  const hasSensors =
    (config.products.sensors.enabled && config.products.sensors.modules.length > 0) ||
    (config.products.pump.enabled && config.products.pump.floatSensorEnabled);
  if (hasSensors) modules.push('sensor_manager');

  if (report.board.connectivity.wifi && settings.wifiProvisioningMode !== 'disabled') {
    modules.push('wifi_manager');
  }

  return modules;
}

/**
 * Generates clean, honest, modular C++ firmware files isolated per MCU target
 * without ever faking binary compilation or flashing.
 */
export function generateDesignerFirmwareBundle(
  config: HardwareProjectConfig,
  settings: SmartFirmwareSettings,
): DesignerBuildBundle {
  const report = evaluateHardwareFeasibility(config);
  const powerBreakdown = calculateDesignerPowerBudget(config, report);

  const pipelineOptions: FirmwarePipelineOptions = {
    firmwareVersion: settings.firmwareVersion.trim() || '1.0.0',
    includeMqtt: settings.commMode === 'local_plus_optional_mqtt',
    includeLocalApi: settings.commMode !== 'usb_serial_only',
    includeProvisioning: settings.wifiProvisioningMode !== 'disabled',
    includeOta: false,
    relayActiveLow: settings.relayActiveLevel === 'active_low',
    mainsFrequencyHz: settings.mainsFrequencyHz,
    preferredFramework: settings.preferredFramework,
  };

  const pipeline = runFirmwareBuildPipeline(config, pipelineOptions);
  const includedModules = selectDesignerFirmwareModules(config, report, settings);
  const safetyWarnings: string[] = [];
  const blockReasons = [...pipeline.blockReasons];

  const anyDefaultOn = settings.defaultStates.some((s) => s === 'on');
  if (anyDefaultOn && !settings.allowUnsafePowerRestore) {
    blockReasons.push(
      'Safe Boot Policy violation: one or more output channels default to ON without explicit safety override confirmation.',
    );
  } else if (anyDefaultOn && settings.allowUnsafePowerRestore) {
    safetyWarnings.push(
      'WARNING: Default ON output enabled under explicit user override. Verify physical fail-safe behavior on bench before mains use.',
    );
  }

  if (config.products.pump.enabled && config.products.pump.safeStartupState !== 'off' && !settings.allowUnsafePowerRestore) {
    blockReasons.push('Water pump safeStartupState must remain "off" after power restoration.');
  }

  const blocked = blockReasons.length > 0;
  const activeLow = settings.relayActiveLevel === 'active_low';
  const files: DesignerGeneratedFile[] = [];

  const sanitizedChannelLines = settings.channelNames
    .map((name, i) => {
      const defState = settings.defaultStates[i] === 'on' && settings.allowUnsafePowerRestore ? 'true' : 'false';
      const safeName = name.replace(/["\\]/g, '').slice(0, 32);
      return `  { ${i + 1}, "${safeName}", ${defState} },`;
    })
    .join('\n');

  files.push({
    path: 'include/device_identity.h',
    module: 'device_identity',
    language: 'cpp',
    content: `#pragma once
// Public product identity only — NEVER store private pairing tokens or Wi-Fi passwords here.
#define SE_DEVICE_NAME       "${settings.deviceName.replace(/["\\]/g, '').slice(0, 48)}"
#define SE_DEVICE_ID         "${settings.deviceId}"
#define SE_PRODUCT_ID        "${settings.productId}"
#define SE_SERIAL_NUMBER     "${settings.serialNumber}"
#define SE_HARDWARE_REV      "${settings.hardwareRevision}"
#define SE_FIRMWARE_VERSION  "${settings.firmwareVersion}"
#define SE_PROTOCOL_VERSION  "${settings.protocolVersion}"
#define SE_MCU_TARGET        "${pipeline.targetFamily}"
#define SE_BOARD_ID          "${pipeline.boardId}"
`,
  });

  files.push({
    path: 'include/safe_boot.h',
    module: 'safe_boot',
    language: 'cpp',
    content: `#pragma once
#include <Arduino.h>

#define SE_RELAY_ACTIVE_LOW  ${activeLow ? 'true' : 'false'}
#define SE_SAFE_BOOT_OFF     ${settings.allowUnsafePowerRestore ? 'false' : 'true'}

inline int seRelayOffLevel() { return SE_RELAY_ACTIVE_LOW ? HIGH : LOW; }
inline int seRelayOnLevel()  { return SE_RELAY_ACTIVE_LOW ? LOW  : HIGH; }

inline void seApplySafeBootPins(const int8_t* pins, size_t count) {
  for (size_t i = 0; i < count; i++) {
    if (pins[i] >= 0) {
      // Preload OFF level before switching direction to minimize relay boot glitch.
      digitalWrite(pins[i], seRelayOffLevel());
      pinMode(pins[i], OUTPUT);
      digitalWrite(pins[i], seRelayOffLevel());
    }
  }
}
`,
  });

  files.push({
    path: 'include/error_logging.h',
    module: 'error_logging',
    language: 'cpp',
    content: `#pragma once
#include <Arduino.h>

enum class SeLogLevel { INFO, WARN, ERR };

inline void seLog(SeLogLevel lvl, const char* tag, const char* msg) {
  const char* p = (lvl == SeLogLevel::ERR) ? "ERROR" : (lvl == SeLogLevel::WARN ? "WARN" : "INFO");
  Serial.printf("[%lu][%s][%s] %s\\n", (unsigned long)millis(), p, tag, msg);
}
`,
  });

  files.push({
    path: 'include/device_protocol.h',
    module: 'device_protocol',
    language: 'cpp',
    content: `#pragma once
// Shared SMART ELECTRIC Universal Device Protocol v${settings.protocolVersion}
// Commands: GET_DEVICE_INFO, GET_STATUS, GET_CAPABILITIES, SET_STATE, SET_SPEED, SET_MODE, GET_SENSOR_DATA, UPDATE_CONFIG, OTA_UPDATE
#define SE_PROTO_MAJOR 1
#define SE_PROTO_VERSION "${settings.protocolVersion}"
#define SE_COMM_MODE "${settings.commMode}"
`,
  });

  files.push({
    path: 'include/channel_manager.h',
    module: 'channel_manager',
    language: 'cpp',
    content: `#pragma once
#include <stdint.h>

struct SeChannelConfig {
  uint8_t index;
  const char* name;
  bool bootDefaultOn;
};

static const SeChannelConfig SE_CHANNELS[] = {
${sanitizedChannelLines}
};
static const uint8_t SE_CHANNEL_COUNT = sizeof(SE_CHANNELS) / sizeof(SE_CHANNELS[0]);
`,
  });

  if (includedModules.includes('relay_controller')) {
    const relayPins = report.allocations
      .filter((a) => /relay|pilot|triac/i.test(a.function) && a.gpio !== null)
      .map((a) => a.gpio as number);
    files.push({
      path: 'include/relay_controller.h',
      module: 'relay_controller',
      language: 'cpp',
      content: `#pragma once
#include "safe_boot.h"

static const int8_t SE_RELAY_PINS[] = { ${relayPins.length > 0 ? relayPins.join(', ') : '-1'} };
static const size_t SE_RELAY_COUNT = ${relayPins.length};

inline void seRelayInit() {
  seApplySafeBootPins(SE_RELAY_PINS, SE_RELAY_COUNT);
}

inline void seRelayWrite(size_t idx, bool turnOn) {
  if (idx >= SE_RELAY_COUNT || SE_RELAY_PINS[idx] < 0) return;
  digitalWrite(SE_RELAY_PINS[idx], turnOn ? seRelayOnLevel() : seRelayOffLevel());
}
`,
    });
  }

  if (includedModules.includes('button_handler')) {
    const btnPins = report.allocations
      .filter((a) => /button|switch|touch/i.test(a.function) && a.gpio !== null)
      .map((a) => a.gpio as number);
    files.push({
      path: 'include/button_handler.h',
      module: 'button_handler',
      language: 'cpp',
      content: `#pragma once
#include <Arduino.h>

#define SE_BUTTON_MODE "${settings.buttonMode}"
#define SE_BUTTON_DEBOUNCE_MS 45
static const int8_t SE_BUTTON_PINS[] = { ${btnPins.length > 0 ? btnPins.join(', ') : '-1'} };
static const size_t SE_BUTTON_COUNT = ${btnPins.length};

inline void seButtonsInit() {
  for (size_t i = 0; i < SE_BUTTON_COUNT; i++) {
    if (SE_BUTTON_PINS[i] >= 0) pinMode(SE_BUTTON_PINS[i], INPUT_PULLUP);
  }
}
`,
    });
  }

  if (includedModules.includes('sensor_manager')) {
    files.push({
      path: 'include/sensor_manager.h',
      module: 'sensor_manager',
      language: 'cpp',
      content: `#pragma once
#include "error_logging.h"

inline void seSensorsInit() {
  seLog(SeLogLevel::INFO, "SENSOR", "Sensor manager initialized (verify I2C/digital wiring on bench).");
}
`,
    });
  }

  if (includedModules.includes('wifi_manager')) {
    files.push({
      path: 'include/wifi_manager.h',
      module: 'wifi_manager',
      language: 'cpp',
      content: `#pragma once
// Target Wi-Fi module excluded automatically on non-Wi-Fi MCUs.
// Credentials must be provisioned at runtime (never hardcoded in source).
#define SE_WIFI_PROVISIONING_MODE "${settings.wifiProvisioningMode}"
`,
    });
  }

  files.push({
    path: 'include/local_comm.h',
    module: 'local_comm',
    language: 'cpp',
    content: `#pragma once
#include "device_identity.h"
#include "device_protocol.h"
#include "error_logging.h"

inline void seLocalCommPrintInfo() {
  Serial.printf("{\\"product_id\\":\\"%s\\",\\"serial\\":\\"%s\\",\\"fw\\":\\"%s\\",\\"proto\\":\\"%s\\",\\"mcu\\":\\"%s\\"}\\n",
                SE_PRODUCT_ID, SE_SERIAL_NUMBER, SE_FIRMWARE_VERSION, SE_PROTOCOL_VERSION, SE_MCU_TARGET);
}
`,
  });

  // Include PlatformIO ini from the Phase 3 engine (strictly isolates esp8266 vs esp32)
  const pioIni = pipeline.files.find((f) => f.path === 'platformio.ini');
  files.push({
    path: 'platformio.ini',
    module: 'config',
    language: 'ini',
    content:
      pioIni?.content ||
      `; Target isolated: ${pipeline.targetFamily}\n[env:${pipeline.targetFamily}]\nplatform = ${pipeline.targetFamily === 'esp8266' ? 'espressif8266' : 'espressif32'}\nframework = ${pipeline.framework}\nmonitor_speed = 115200\n`,
  });

  files.push({
    path: 'src/main.cpp',
    module: 'entrypoint',
    language: 'cpp',
    content: `#include <Arduino.h>
#include "device_identity.h"
#include "device_protocol.h"
#include "channel_manager.h"
#include "safe_boot.h"
#include "error_logging.h"
#include "local_comm.h"
${includedModules.includes('relay_controller') ? '#include "relay_controller.h"\n' : ''}${includedModules.includes('button_handler') ? '#include "button_handler.h"\n' : ''}${includedModules.includes('sensor_manager') ? '#include "sensor_manager.h"\n' : ''}${includedModules.includes('wifi_manager') ? '#include "wifi_manager.h"\n' : ''}
void setup() {
  Serial.begin(115200);
  delay(150);
  ${includedModules.includes('relay_controller') ? 'seRelayInit();' : '// No relay outputs configured.'}
  ${includedModules.includes('button_handler') ? 'seButtonsInit();' : '// No manual button inputs configured.'}
  ${includedModules.includes('sensor_manager') ? 'seSensorsInit();' : '// No sensors configured.'}
  seLog(SeLogLevel::INFO, "BOOT", "Smart Electric Studio firmware ready (safe boot applied).");
  seLocalCommPrintInfo();
}

void loop() {
  // Handle local serial commands & button polling without blocking watchdog.
  delay(20);
}
`,
  });

  return {
    blocked,
    blockReasons,
    safetyWarnings,
    targetFamily: pipeline.targetFamily,
    boardId: pipeline.boardId,
    mcuFamily: pipeline.mcuFamily,
    framework: pipeline.framework,
    report,
    pipeline,
    includedModules,
    powerBreakdown,
    files,
    stages: {
      validated: blocked ? 'blocked' : report.issues.length > 0 || safetyWarnings.length > 0 ? 'warning' : 'passed',
      generated: blocked ? 'blocked' : 'complete',
      compiled: 'not_run',
      flashed: 'not_run',
      verified: 'pending',
    },
    binarySizeBytes: null,
    binarySha256: null,
  };
}

/**
 * Derives visual canvas nodes strictly from the authoritative allocation table.
 * Never invents pins or draws misleading mains wiring.
 */
export function buildInitialCanvasNodes(
  board: McuBoardRegistryEntry,
  allocations: GpioAllocationEntry[],
): DesignerCanvasNode[] {
  const nodes: DesignerCanvasNode[] = [
    {
      id: 'node-mcu',
      kind: 'mcu',
      label: board.name,
      sublabel: `${board.mcuFamily} · ${board.operatingVoltage}`,
      x: 340,
      y: 150,
      status: 'valid',
      isolation: 'low_voltage',
    },
    {
      id: 'node-power',
      kind: 'power',
      label: '5V / 3.3V Supply',
      sublabel: 'Isolated DC Logic Rail',
      x: 340,
      y: 28,
      status: 'power',
      isolation: 'low_voltage',
    },
    {
      id: 'node-gnd',
      kind: 'gnd',
      label: 'GND Reference',
      sublabel: 'Common Low-Voltage GND',
      x: 340,
      y: 300,
      status: 'power',
      isolation: 'low_voltage',
    },
  ];

  let leftRow = 0;
  let rightRow = 0;
  const maxDisplayed = 12;

  allocations.slice(0, maxDisplayed).forEach((alloc) => {
    const fn = alloc.function.toLowerCase();
    const isOutputSide =
      alloc.direction === 'output' || fn.includes('relay') || fn.includes('triac') || fn.includes('dimmer') || fn.includes('led');

    const kind: DesignerCanvasNode['kind'] = fn.includes('led')
      ? 'led'
      : fn.includes('sensor') || fn.includes('float') || fn.includes('zero')
        ? 'sensor'
        : fn.includes('button') || fn.includes('switch') || fn.includes('touch')
          ? 'button'
          : fn.includes('mcp') || alloc.expanderPin
            ? 'expander'
            : 'relay';

    const node: DesignerCanvasNode = {
      id: `node-${alloc.signalId}`,
      kind,
      label: alloc.function,
      sublabel: alloc.product.toUpperCase(),
      x: isOutputSide ? 640 : 28,
      y: isOutputSide ? 24 + rightRow * 72 : 24 + leftRow * 72,
      gpioLabel: alloc.expanderPin ? `EXP ${alloc.expanderPin}` : alloc.gpio !== null ? `GPIO${alloc.gpio}` : 'UNASSIGNED',
      signalId: alloc.signalId,
      status:
        alloc.validationStatus === 'conflict'
          ? 'conflict'
          : alloc.validationStatus === 'warning' || alloc.validationStatus === 'unassigned'
            ? 'warning'
            : 'valid',
      isolation: alloc.isolationDomain === 'isolated_ac_driver' ? 'isolated_ac_driver' : 'low_voltage',
    };

    if (isOutputSide) rightRow += 1;
    else leftRow += 1;

    nodes.push(node);
  });

  return nodes;
}

export async function downloadDesignerFirmwareZip(
  modelCode: string,
  bundle: DesignerBuildBundle,
): Promise<{ filename: string; sha256: string }> {
  const zip = new JSZip();
  for (const file of bundle.files) {
    zip.file(file.path, file.content);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const digest = await computeSha256(bundle.files.map((f) => `${f.path}:${f.content}`).join('\n'));
  const safeModel = modelCode.toLowerCase().replace(/[^a-z0-9-]+/g, '-') || 'product';
  const filename = `${safeModel}-firmware-src.zip`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return { filename, sha256: digest };
}

export const DesignerExportSchema = z.object({
  schema: z.literal(DESIGNER_PROJECT_SCHEMA),
  schema_version: z.literal(DESIGNER_PROJECT_VERSION),
  exported_at: z.string(),
  template_code: z.string(),
  hardware_config: z.record(z.string(), z.unknown()),
  firmware_settings: z.record(z.string(), z.unknown()),
  contains_private_secrets: z.literal(false),
});

export function exportDesignerProjectJson(
  templateCode: string,
  config: HardwareProjectConfig,
  settings: SmartFirmwareSettings,
): string {
  // Never embed pairing secrets or Wi-Fi passwords in exported designer project JSON.
  const payload = {
    schema: DESIGNER_PROJECT_SCHEMA,
    schema_version: DESIGNER_PROJECT_VERSION,
    exported_at: new Date().toISOString(),
    template_code: templateCode,
    hardware_config: config,
    firmware_settings: settings,
    contains_private_secrets: false as const,
  };
  return JSON.stringify(payload, null, 2);
}

export function importDesignerProjectJson(rawJson: string): {
  valid: boolean;
  error?: string;
  templateCode?: string;
  hardwareConfig?: HardwareProjectConfig;
  firmwareSettings?: SmartFirmwareSettings;
} {
  try {
    const parsed = JSON.parse(rawJson);
    const checked = DesignerExportSchema.safeParse(parsed);
    if (!checked.success) {
      return {
        valid: false,
        error: checked.error.issues.map((i) => `${i.path.join('.') || 'root'}: ${i.message}`).join(' | '),
      };
    }
    return {
      valid: true,
      templateCode: checked.data.template_code,
      hardwareConfig: checked.data.hardware_config as unknown as HardwareProjectConfig,
      firmwareSettings: checked.data.firmware_settings as unknown as SmartFirmwareSettings,
    };
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : 'Invalid JSON file.' };
  }
}

export function getDesignerMcuOptions(): McuBoardRegistryEntry[] {
  return MCU_COMPATIBILITY_REGISTRY;
}
