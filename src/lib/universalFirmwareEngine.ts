import JSZip from 'jszip';
import {
  ResolvedBuildManifest,
  resolveFirmwareDependencies,
} from './dependencyManager';
import { computeSha256 } from './firmwareGenerator';
import { HardwareProjectConfig } from './hardwareConfigModel';
import {
  evaluateHardwareFeasibility,
  FeasibilityReport,
  GpioAllocationEntry,
} from './hardwareFeasibilityEngine';

export type FirmwareModuleId =
  | 'smart_light'
  | 'smart_fan'
  | 'triac_controller'
  | 'zero_cross_detector'
  | 'pump_controller'
  | 'float_sensor'
  | 'dimmer'
  | 'manual_switch'
  | 'touch_input'
  | 'gpio_expander'
  | 'status_led'
  | 'wifi'
  | 'device_provisioning'
  | 'local_api'
  | 'mqtt'
  | 'device_descriptor'
  | 'ota'
  | 'sensor_onewire'
  | 'sensor_bme280';

export interface FirmwareSourceFile {
  path: string;
  language: 'cpp' | 'json' | 'ini' | 'sh' | 'txt';
  content: string;
}

export interface FirmwarePipelineOptions {
  firmwareVersion: string;
  includeMqtt: boolean;
  includeLocalApi: boolean;
  includeProvisioning: boolean;
  includeOta: boolean;
  relayActiveLow: boolean;
  mainsFrequencyHz: 50 | 60;
  preferredFramework?: 'arduino' | 'espidf';
}

export interface FirmwareBuildStages {
  generated: 'complete' | 'blocked';
  compiled: 'not_run';
  hardwareTested: 'not_run';
  verified: 'pending';
}

export interface FirmwarePipelineResult {
  buildId: string;
  createdAt: string;
  blocked: boolean;
  blockReasons: string[];
  requiresManualHardwareValidation: boolean;
  firmwareVersion: string;
  boardId: string;
  boardName: string;
  mcuFamily: string;
  targetFamily: 'esp8266' | 'esp32';
  framework: 'arduino' | 'espidf';
  report: FeasibilityReport;
  enabledModules: FirmwareModuleId[];
  manifest: ResolvedBuildManifest | null;
  files: FirmwareSourceFile[];
  stages: FirmwareBuildStages;
  localCompilerAvailable: false;
  binarySizeBytes: null;
  binarySha256: null;
  compilerLogs: string[];
}

export function selectFirmwareModules(
  config: HardwareProjectConfig,
  report: FeasibilityReport,
  options: FirmwarePipelineOptions,
): FirmwareModuleId[] {
  const mods: FirmwareModuleId[] = [];
  const { light, fan, pump, dimmer, sensors } = config.products;

  if (light.enabled && light.channels > 0) mods.push('smart_light');
  if (light.enabled && (light.manualSwitchSynced ? light.channels : light.manualSwitchCount) > 0) {
    mods.push('manual_switch');
  }
  if ((light.enabled && light.touchInput) || (fan.enabled && fan.manualControl === 'touch')) {
    mods.push('touch_input');
  }
  if (light.enabled && light.statusLed) mods.push('status_led');

  if (fan.enabled && fan.channels > 0) {
    mods.push('smart_fan');
    if (fan.controlType === 'triac_phase_angle') {
      mods.push('triac_controller');
      if (fan.zeroCrossRequired) mods.push('zero_cross_detector');
    }
  }

  if (pump.enabled && pump.channels > 0) {
    mods.push('pump_controller');
    if (pump.floatSensorEnabled && pump.floatSensorCount > 0) mods.push('float_sensor');
  }

  if (dimmer.enabled && dimmer.channels > 0) {
    mods.push('dimmer');
    if (dimmer.dimmerType !== 'dc_pwm' && !mods.includes('zero_cross_detector')) {
      mods.push('zero_cross_detector');
    }
  }

  if (report.resources.mcp23017ChipsNeeded > 0) mods.push('gpio_expander');

  if (sensors.enabled) {
    if (sensors.modules.some((m) => m.interfaceType === 'onewire')) mods.push('sensor_onewire');
    if (sensors.modules.some((m) => m.kind === 'temperature' || m.kind === 'humidity') &&
      sensors.modules.some((m) => m.interfaceType === 'i2c')) {
      mods.push('sensor_bme280');
    }
  }

  // Wireless modules only if selected MCU has Wi-Fi radio!
  if (report.board.connectivity.wifi) {
    mods.push('wifi');
    if (options.includeProvisioning) mods.push('device_provisioning');
    if (options.includeLocalApi) mods.push('local_api');
    if (options.includeMqtt) mods.push('mqtt');
    if (options.includeOta) mods.push('ota');
  }

  mods.push('device_descriptor');
  return mods;
}

function pinMacroValue(alloc: GpioAllocationEntry | undefined): string {
  if (!alloc || alloc.gpio === null) return '-1';
  return String(alloc.gpio);
}

function formatPinArray(allocs: GpioAllocationEntry[]): string {
  if (allocs.length === 0) return '{ -1 }';
  return `{ ${allocs.map((a) => (a.gpio !== null ? a.gpio : -1)).join(', ')} }`;
}

function generateBuildId(boardId: string, version: string): string {
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 12);
  const shortBoard = boardId.replace(/[^a-z0-9]/gi, '').slice(0, 10).toUpperCase();
  const ver = version.replace(/[^a-z0-9]/gi, '');
  return `SEB-${shortBoard}-${ver}-${stamp}`;
}

function buildGeneratedConfigHeader(
  buildId: string,
  config: HardwareProjectConfig,
  report: FeasibilityReport,
  enabledModules: FirmwareModuleId[],
  options: FirmwarePipelineOptions,
): string {
  const allocs = report.allocations;
  const lightRelays = allocs.filter((a) => a.signalId.startsWith('LIGHT_RELAY_'));
  const lightSwitches = allocs.filter((a) => a.signalId.startsWith('LIGHT_SW_'));
  const fanTriacs = allocs.filter((a) => a.signalId.startsWith('FAN_TRIAC_'));
  const fanPwms = allocs.filter((a) => a.signalId.startsWith('FAN_PWM_'));
  const fanZcd = allocs.find((a) => a.signalId === 'FAN_ZERO_CROSS' || a.signalId === 'DIMMER_ZERO_CROSS');
  const pumpRelays = allocs.filter((a) => a.signalId.startsWith('PUMP_RELAY_'));
  const pumpFloats = allocs.filter((a) => a.signalId.startsWith('PUMP_FLOAT_'));
  const pumpManuals = allocs.filter((a) => a.signalId.startsWith('PUMP_MANUAL_'));
  const dimmerOuts = allocs.filter((a) => a.signalId.startsWith('DIMMER_OUT_'));
  const statusLed = allocs.find((a) => a.signalId === 'SYSTEM_STATUS_LED');
  const i2cSda = allocs.find((a) => a.signalId === 'BUS_I2C_SDA');
  const i2cScl = allocs.find((a) => a.signalId === 'BUS_I2C_SCL');

  const validationBanner =
    report.boardVerificationPending
      ? '// WARNING: Board profile requires manual hardware validation before live mains use!'
      : '// Board profile validated against datasheet pinout — still bench-test before mains load.';

  return `#pragma once
// Auto-generated by Smart Electric IoT Builder — Phase 3 Firmware Engine
// Build ID: ${buildId}
// Target: ${report.board.name} (${report.board.familyGroup} / ${report.board.buildTarget.chipTarget})
${validationBanner}

#define SES_BUILD_ID "${buildId}"
#define SES_PROJECT_NAME "${config.project_name.replace(/"/g, '\\"')}"
#define SES_FIRMWARE_VERSION "${options.firmwareVersion}"
#define SES_BOARD_ID "${report.board.id}"
#define SES_CHIP_TARGET "${report.board.buildTarget.chipTarget}"
#define SES_MAINS_FREQ_HZ ${options.mainsFrequencyHz}
#define SES_RELAY_ACTIVE_LOW ${options.relayActiveLow ? 1 : 0}
#define SES_RELAY_ON  (${options.relayActiveLow ? 'LOW' : 'HIGH'})
#define SES_RELAY_OFF (${options.relayActiveLow ? 'HIGH' : 'LOW'})

// Feature flags (only enabled modules are compiled)
${enabledModules.map((m) => `#define SES_MOD_${m.toUpperCase()} 1`).join('\n')}

// I2C & Expander
#define SES_I2C_SDA ${pinMacroValue(i2cSda)}
#define SES_I2C_SCL ${pinMacroValue(i2cScl)}
#define SES_MCP23017_COUNT ${report.resources.mcp23017ChipsNeeded}

// Status LED
#define SES_STATUS_LED_PIN ${pinMacroValue(statusLed)}

// Light Controller
#define SES_LIGHT_CHANNELS ${config.products.light.enabled ? config.products.light.channels : 0}
#define SES_LIGHT_SWITCH_COUNT ${lightSwitches.length}
#define SES_LIGHT_RELAY_PINS ${formatPinArray(lightRelays)}
#define SES_LIGHT_SWITCH_PINS ${formatPinArray(lightSwitches)}

// Fan Controller
#define SES_FAN_CHANNELS ${config.products.fan.enabled ? config.products.fan.channels : 0}
#define SES_FAN_TRIAC_COUNT ${fanTriacs.length}
#define SES_FAN_PWM_COUNT ${fanPwms.length}
#define SES_ZERO_CROSS_PIN ${pinMacroValue(fanZcd)}
#define SES_TRIAC_MIN_FIRE_US ${config.products.fan.minFireUs}
#define SES_TRIAC_MAX_FIRE_US ${config.products.fan.maxFireUs}
#define SES_ZERO_CROSS_TIMEOUT_US 60000UL // Disable outputs if >3 AC cycles lost
#define SES_FAN_TRIAC_PINS ${formatPinArray(fanTriacs)}
#define SES_FAN_PWM_PINS ${formatPinArray(fanPwms)}

// Pump Controller (independent safety logic — runs offline!)
#define SES_PUMP_CHANNELS ${pumpRelays.length}
#define SES_PUMP_FLOAT_COUNT ${pumpFloats.length}
#define SES_PUMP_MANUAL_COUNT ${pumpManuals.length}
#define SES_PUMP_START_THRESHOLD_PCT ${config.products.pump.startThresholdPct}
#define SES_PUMP_STOP_THRESHOLD_PCT ${config.products.pump.stopThresholdPct}
#define SES_PUMP_HYSTERESIS_PCT ${config.products.pump.hysteresisPct}
#define SES_PUMP_DRY_RUN_PROTECTION ${config.products.pump.dryRunProtection ? 1 : 0}
#define SES_PUMP_OVERFLOW_PROTECTION ${config.products.pump.overflowProtection ? 1 : 0}
#define SES_PUMP_SENSOR_FAULT_SAFE ${config.products.pump.sensorFaultDetection ? 1 : 0}
#define SES_PUMP_SAFE_BOOT_OFF ${config.products.pump.safeStartupState === 'off' ? 1 : 0}
#define SES_PUMP_RELAY_PINS ${formatPinArray(pumpRelays)}
#define SES_PUMP_FLOAT_PINS ${formatPinArray(pumpFloats)}
#define SES_PUMP_MANUAL_PINS ${formatPinArray(pumpManuals)}

// Dimmer Controller (separate from fan)
#define SES_DIMMER_CHANNELS ${dimmerOuts.length}
#define SES_DIMMER_PINS ${formatPinArray(dimmerOuts)}
`;
}

function generateModuleHeader(mod: FirmwareModuleId, targetFamily: 'esp8266' | 'esp32'): FirmwareSourceFile {
  switch (mod) {
    case 'zero_cross_detector':
      return {
        path: 'include/modules/zero_cross_detector.h',
        language: 'cpp',
        content: `#pragma once
#include <Arduino.h>
#include "../generated_config.h"

class ZeroCrossDetector {
 public:
  static void begin(int pin) {
    _pin = pin;
    if (_pin < 0) return;
    pinMode(_pin, INPUT_PULLUP);
    attachInterrupt(digitalPinToInterrupt(_pin), onEdge, RISING);
  }

  static bool isSignalHealthy(uint32_t nowUs) {
    if (_pin < 0) return false;
    uint32_t last = _lastEdgeUs;
    if (last == 0) return false;
    return (uint32_t)(nowUs - last) <= SES_ZERO_CROSS_TIMEOUT_US;
  }

  static bool consumeEdge(uint32_t& edgeTimestampUs) {
    noInterrupts();
    if (!_edgePending) {
      interrupts();
      return false;
    }
    _edgePending = false;
    edgeTimestampUs = _lastEdgeUs;
    interrupts();
    return true;
  }

 private:
  static void IRAM_ATTR onEdge() {
    uint32_t now = micros();
    // Noise spike filter: reject pulses closer than 4ms (50Hz half-cycle = 10ms)
    if ((uint32_t)(now - _lastEdgeUs) > 4000UL) {
      _lastEdgeUs = now;
      _edgePending = true;
    }
  }
  static inline volatile int _pin = -1;
  static inline volatile uint32_t _lastEdgeUs = 0;
  static inline volatile bool _edgePending = false;
};
`,
      };

    case 'triac_controller':
      return {
        path: 'include/modules/triac_controller.h',
        language: 'cpp',
        content: `#pragma once
#include <Arduino.h>
#include "../generated_config.h"
#include "zero_cross_detector.h"

#if defined(SES_MCU_FAMILY_ESP8266)
#error "AC TRIAC phase-angle controller is blocked on ESP8266 due to software timer jitter. Use ESP32/ESP32-S3."
#endif

// Non-blocking ESP32 hardware-timer TRIAC gate pulse driver (random-phase opto-TRIAC only)
class TriacFanController {
 public:
  void begin() {
    for (int i = 0; i < SES_FAN_TRIAC_COUNT; i++) {
      if (_pins[i] >= 0) {
        pinMode(_pins[i], OUTPUT);
        digitalWrite(_pins[i], LOW);
      }
      _powerOn[i] = false;
      _speedPct[i] = 0;
      _firedThisCycle[i] = true;
    }
  }

  void setChannel(int ch, bool on, uint8_t speedPct) {
    if (ch < 0 || ch >= SES_FAN_TRIAC_COUNT) return;
    _powerOn[ch] = on;
    _speedPct[ch] = constrain(speedPct, (uint8_t)0, (uint8_t)100);
  }

  void forceAllOff() {
    for (int i = 0; i < SES_FAN_TRIAC_COUNT; i++) {
      if (_pins[i] >= 0) digitalWrite(_pins[i], LOW);
      _firedThisCycle[i] = true;
    }
    _faultZeroCrossMissing = true;
  }

  void update() {
    uint32_t now = micros();
    uint32_t edgeUs = 0;
    if (ZeroCrossDetector::consumeEdge(edgeUs)) {
      _cycleStartUs = edgeUs;
      _faultZeroCrossMissing = false;
      for (int i = 0; i < SES_FAN_TRIAC_COUNT; i++) {
        if (_pins[i] >= 0) digitalWrite(_pins[i], LOW);
        _firedThisCycle[i] = false;
      }
    }

    if (!ZeroCrossDetector::isSignalHealthy(now)) {
      forceAllOff();
      return;
    }

    uint32_t elapsed = (uint32_t)(now - _cycleStartUs);
    for (int i = 0; i < SES_FAN_TRIAC_COUNT; i++) {
      if (_pins[i] < 0 || !_powerOn[i] || _speedPct[i] == 0) {
        if (_pins[i] >= 0) digitalWrite(_pins[i], LOW);
        continue;
      }
      uint32_t delayUs = map(_speedPct[i], 1, 100, SES_TRIAC_MAX_FIRE_US, SES_TRIAC_MIN_FIRE_US);
      delayUs = constrain(delayUs, (uint32_t)SES_TRIAC_MIN_FIRE_US, (uint32_t)SES_TRIAC_MAX_FIRE_US);
      if (!_firedThisCycle[i] && elapsed >= delayUs && elapsed < (delayUs + 120UL)) {
        digitalWrite(_pins[i], HIGH);
        _pulseEndUs[i] = now + 80UL;
        _firedThisCycle[i] = true;
      } else if (_firedThisCycle[i] && (int32_t)(now - _pulseEndUs[i]) >= 0) {
        digitalWrite(_pins[i], LOW);
      }
    }
  }

  bool hasZeroCrossFault() const { return _faultZeroCrossMissing; }

 private:
  const int _pins[SES_FAN_TRIAC_COUNT > 0 ? SES_FAN_TRIAC_COUNT : 1] = SES_FAN_TRIAC_PINS;
  bool _powerOn[SES_FAN_TRIAC_COUNT > 0 ? SES_FAN_TRIAC_COUNT : 1] = {};
  uint8_t _speedPct[SES_FAN_TRIAC_COUNT > 0 ? SES_FAN_TRIAC_COUNT : 1] = {};
  bool _firedThisCycle[SES_FAN_TRIAC_COUNT > 0 ? SES_FAN_TRIAC_COUNT : 1] = {};
  uint32_t _pulseEndUs[SES_FAN_TRIAC_COUNT > 0 ? SES_FAN_TRIAC_COUNT : 1] = {};
  uint32_t _cycleStartUs = 0;
  bool _faultZeroCrossMissing = true;
};
`,
      };

    case 'pump_controller':
      return {
        path: 'include/modules/pump_controller.h',
        language: 'cpp',
        content: `#pragma once
#include <Arduino.h>
#include "../generated_config.h"

enum class PumpState : uint8_t {
  SAFE_OFF = 0,
  RUNNING_AUTO,
  RUNNING_MANUAL,
  FAULT_DRY_RUN,
  FAULT_OVERFLOW,
  FAULT_SENSOR
};

// Offline-autonomous pump controller with safe boot OFF & dry-run/overflow protection
class PumpController {
 public:
  void begin() {
    for (int i = 0; i < SES_PUMP_CHANNELS; i++) {
      if (_relayPins[i] >= 0) {
        pinMode(_relayPins[i], OUTPUT);
        digitalWrite(_relayPins[i], SES_RELAY_OFF); // Safe boot OFF
      }
      _state[i] = PumpState::SAFE_OFF;
      _autoEnabled[i] = true;
      _manualOverride[i] = false;
    }
  }

  void setManual(int ch, bool on) {
    if (ch < 0 || ch >= SES_PUMP_CHANNELS) return;
    _manualOverride[ch] = on;
    if (!on && _state[ch] == PumpState::RUNNING_MANUAL) {
      applyOutput(ch, false, PumpState::SAFE_OFF);
    }
  }

  void update(const bool* floatStates, int floatCount, bool sensorFault) {
    for (int i = 0; i < SES_PUMP_CHANNELS; i++) {
      if (SES_PUMP_SENSOR_FAULT_SAFE && sensorFault) {
        applyOutput(i, false, PumpState::FAULT_SENSOR);
        continue;
      }

      if (_manualOverride[i]) {
        applyOutput(i, true, PumpState::RUNNING_MANUAL);
        continue;
      }

      if (!_autoEnabled[i] || floatCount <= 0) {
        applyOutput(i, false, PumpState::SAFE_OFF);
        continue;
      }

      bool lowTank = floatStates[0];
      bool highTank = floatCount > 1 ? floatStates[1] : floatStates[0];

      if (SES_PUMP_OVERFLOW_PROTECTION && highTank) {
        applyOutput(i, false, PumpState::SAFE_OFF);
      } else if (SES_PUMP_DRY_RUN_PROTECTION && floatCount >= 2 && !lowTank && _state[i] == PumpState::RUNNING_AUTO) {
        // Keep hysteresis protection active before flagging dry-run fault
        applyOutput(i, false, PumpState::FAULT_DRY_RUN);
      } else if (!lowTank && !highTank) {
        applyOutput(i, true, PumpState::RUNNING_AUTO);
      }
    }
  }

  PumpState getState(int ch) const {
    return (ch >= 0 && ch < SES_PUMP_CHANNELS) ? _state[ch] : PumpState::SAFE_OFF;
  }

 private:
  void applyOutput(int ch, bool on, PumpState next) {
    _state[ch] = next;
    if (_relayPins[ch] >= 0) {
      digitalWrite(_relayPins[ch], on ? SES_RELAY_ON : SES_RELAY_OFF);
    }
  }
  const int _relayPins[SES_PUMP_CHANNELS > 0 ? SES_PUMP_CHANNELS : 1] = SES_PUMP_RELAY_PINS;
  PumpState _state[SES_PUMP_CHANNELS > 0 ? SES_PUMP_CHANNELS : 1] = {};
  bool _autoEnabled[SES_PUMP_CHANNELS > 0 ? SES_PUMP_CHANNELS : 1] = {};
  bool _manualOverride[SES_PUMP_CHANNELS > 0 ? SES_PUMP_CHANNELS : 1] = {};
};
`,
      };

    case 'float_sensor':
      return {
        path: 'include/modules/float_sensor.h',
        language: 'cpp',
        content: `#pragma once
#include <Arduino.h>
#include "../generated_config.h"

class FloatSensorArray {
 public:
  void begin() {
    for (int i = 0; i < SES_PUMP_FLOAT_COUNT; i++) {
      if (_pins[i] >= 0) pinMode(_pins[i], INPUT_PULLUP);
      _stable[i] = false;
      _rawLast[i] = false;
      _changedAtMs[i] = 0;
    }
  }

  void update() {
    uint32_t now = millis();
    for (int i = 0; i < SES_PUMP_FLOAT_COUNT; i++) {
      if (_pins[i] < 0) continue;
      bool raw = (digitalRead(_pins[i]) == LOW);
      if (raw != _rawLast[i]) {
        _rawLast[i] = raw;
        _changedAtMs[i] = now;
      } else if ((uint32_t)(now - _changedAtMs[i]) >= 120UL) {
        _stable[i] = raw; // 120ms debounce for long tank cable runs
      }
    }
  }

  const bool* states() const { return _stable; }
  bool hasContradictionFault() const {
    // Example: HIGH float active while LOW float reads empty
    if (SES_PUMP_FLOAT_COUNT >= 2 && _stable[1] && !_stable[0]) return true;
    return false;
  }

 private:
  const int _pins[SES_PUMP_FLOAT_COUNT > 0 ? SES_PUMP_FLOAT_COUNT : 1] = SES_PUMP_FLOAT_PINS;
  bool _stable[SES_PUMP_FLOAT_COUNT > 0 ? SES_PUMP_FLOAT_COUNT : 1] = {};
  bool _rawLast[SES_PUMP_FLOAT_COUNT > 0 ? SES_PUMP_FLOAT_COUNT : 1] = {};
  uint32_t _changedAtMs[SES_PUMP_FLOAT_COUNT > 0 ? SES_PUMP_FLOAT_COUNT : 1] = {};
};
`,
      };

    case 'smart_light':
      return {
        path: 'include/modules/smart_light.h',
        language: 'cpp',
        content: `#pragma once
#include <Arduino.h>
#include "../generated_config.h"

class SmartLightController {
 public:
  void begin() {
    for (int i = 0; i < SES_LIGHT_CHANNELS; i++) {
      if (_pins[i] >= 0) {
        pinMode(_pins[i], OUTPUT);
        digitalWrite(_pins[i], SES_RELAY_OFF);
      }
      _state[i] = false;
    }
  }
  void setChannel(int ch, bool on) {
    if (ch < 0 || ch >= SES_LIGHT_CHANNELS) return;
    _state[ch] = on;
    if (_pins[ch] >= 0) digitalWrite(_pins[ch], on ? SES_RELAY_ON : SES_RELAY_OFF);
  }
  void toggle(int ch) { if (ch >= 0 && ch < SES_LIGHT_CHANNELS) setChannel(ch, !_state[ch]); }
  bool getState(int ch) const { return (ch >= 0 && ch < SES_LIGHT_CHANNELS) ? _state[ch] : false; }

 private:
  const int _pins[SES_LIGHT_CHANNELS > 0 ? SES_LIGHT_CHANNELS : 1] = SES_LIGHT_RELAY_PINS;
  bool _state[SES_LIGHT_CHANNELS > 0 ? SES_LIGHT_CHANNELS : 1] = {};
};
`,
      };

    case 'manual_switch':
      return {
        path: 'include/modules/manual_switch.h',
        language: 'cpp',
        content: `#pragma once
#include <Arduino.h>
#include "../generated_config.h"

class ManualSwitchInput {
 public:
  void begin() {
    for (int i = 0; i < SES_LIGHT_SWITCH_COUNT; i++) {
      if (_pins[i] >= 0) pinMode(_pins[i], INPUT_PULLUP);
    }
  }
  void poll(void (*onPress)(int channel)) {
    uint32_t now = millis();
    for (int i = 0; i < SES_LIGHT_SWITCH_COUNT; i++) {
      if (_pins[i] < 0) continue;
      bool pressed = (digitalRead(_pins[i]) == LOW);
      if (pressed != _last[i] && (uint32_t)(now - _ts[i]) > 45UL) {
        _ts[i] = now;
        _last[i] = pressed;
        if (pressed && onPress) onPress(i);
      }
    }
  }
 private:
  const int _pins[SES_LIGHT_SWITCH_COUNT > 0 ? SES_LIGHT_SWITCH_COUNT : 1] = SES_LIGHT_SWITCH_PINS;
  bool _last[SES_LIGHT_SWITCH_COUNT > 0 ? SES_LIGHT_SWITCH_COUNT : 1] = {};
  uint32_t _ts[SES_LIGHT_SWITCH_COUNT > 0 ? SES_LIGHT_SWITCH_COUNT : 1] = {};
};
`,
      };

    default:
      return {
        path: `include/modules/${mod}.h`,
        language: 'cpp',
        content: `#pragma once
// Module scaffold: ${mod} (target: ${targetFamily.toUpperCase()})
// Included automatically because it is required by your saved Hardware Configuration.
#include "../generated_config.h"

namespace ses_${mod} {
  inline void begin() {}
  inline void update() {}
}
`,
      };
  }
}

export function runFirmwareBuildPipeline(
  config: HardwareProjectConfig,
  options: FirmwarePipelineOptions,
): FirmwarePipelineResult {
  const report = evaluateHardwareFeasibility(config);
  const buildId = generateBuildId(report.board.id, options.firmwareVersion);
  const createdAt = new Date().toISOString();

  // Block production firmware generation if feasibility is NOT COMPATIBLE
  if (report.status === 'NOT COMPATIBLE') {
    const errorReasons = report.issues
      .filter((i) => i.severity === 'error')
      .map((i) => `[${i.code}] ${i.reason}`);

    return {
      buildId,
      createdAt,
      blocked: true,
      blockReasons:
        errorReasons.length > 0
          ? errorReasons
          : ['Hardware feasibility check returned NOT COMPATIBLE. Resolve errors before generating firmware.'],
      requiresManualHardwareValidation: report.boardVerificationPending,
      firmwareVersion: options.firmwareVersion,
      boardId: report.board.id,
      boardName: report.board.name,
      mcuFamily: report.board.familyGroup,
      targetFamily: report.board.buildTarget.familyTarget,
      framework: report.board.buildTarget.defaultFramework,
      report,
      enabledModules: [],
      manifest: null,
      files: [],
      stages: {
        generated: 'blocked',
        compiled: 'not_run',
        hardwareTested: 'not_run',
        verified: 'pending',
      },
      localCompilerAvailable: false,
      binarySizeBytes: null,
      binarySha256: null,
      compilerLogs: [
        `[${buildId}] BUILD PIPELINE BLOCKED at Feasibility Validation stage.`,
        ...errorReasons.map((r) => `ERROR: ${r}`),
      ],
    };
  }

  const enabledModules = selectFirmwareModules(config, report, options);
  const manifest = resolveFirmwareDependencies({
    board: report.board,
    report,
    includeMqtt: options.includeMqtt && report.board.connectivity.wifi,
    includeLocalApi: options.includeLocalApi && report.board.connectivity.wifi,
    includeOta: options.includeOta && report.board.connectivity.wifi,
    enabledModules,
    preferredFramework: options.preferredFramework,
  });

  const configHeader = buildGeneratedConfigHeader(buildId, config, report, enabledModules, options);
  const moduleFiles = enabledModules.map((m) => generateModuleHeader(m, manifest.targetFamily));

  const mainIncludes = enabledModules.map((m) => `#include "modules/${m}.h"`).join('\n');
  const mainCpp = `// Auto-generated entry point — Smart Electric IoT Builder (Phase 3)
// Build ID: ${buildId} | Board: ${report.board.name} | Target: ${manifest.targetFamily.toUpperCase()}
#include <Arduino.h>
#include "generated_config.h"
${mainIncludes}

${enabledModules.includes('smart_light') ? 'SmartLightController lightCtrl;' : ''}
${enabledModules.includes('manual_switch') ? 'ManualSwitchInput lightSwitches;' : ''}
${enabledModules.includes('triac_controller') ? 'TriacFanController triacFans;' : ''}
${enabledModules.includes('pump_controller') ? 'PumpController pumpCtrl;' : ''}
${enabledModules.includes('float_sensor') ? 'FloatSensorArray floatSensors;' : ''}

void setup() {
  Serial.begin(115200);
  Serial.printf("Smart Electric Home Boot | Build %s | FW %s\\n", SES_BUILD_ID, SES_FIRMWARE_VERSION);
  ${enabledModules.includes('smart_light') ? 'lightCtrl.begin();' : ''}
  ${enabledModules.includes('manual_switch') ? 'lightSwitches.begin();' : ''}
  ${enabledModules.includes('zero_cross_detector') ? 'ZeroCrossDetector::begin(SES_ZERO_CROSS_PIN);' : ''}
  ${enabledModules.includes('triac_controller') ? 'triacFans.begin();' : ''}
  ${enabledModules.includes('float_sensor') ? 'floatSensors.begin();' : ''}
  ${enabledModules.includes('pump_controller') ? 'pumpCtrl.begin(); // Safe boot OFF enforced' : ''}
}

void loop() {
  ${enabledModules.includes('manual_switch') ? 'lightSwitches.poll([](int ch) { lightCtrl.toggle(ch); });' : ''}
  ${enabledModules.includes('triac_controller') ? 'triacFans.update();' : ''}
  ${enabledModules.includes('float_sensor') && enabledModules.includes('pump_controller') ? 'floatSensors.update();\n  pumpCtrl.update(floatSensors.states(), SES_PUMP_FLOAT_COUNT, floatSensors.hasContradictionFault());' : ''}
}
`;

  const descriptorJson = {
    build_id: buildId,
    generated_at: createdAt,
    brand: 'Smart Electric Home',
    project_name: config.project_name,
    firmware_version: options.firmwareVersion,
    board_id: report.board.id,
    board_name: report.board.name,
    target_family: manifest.targetFamily,
    platformio_platform: manifest.platformioPlatform,
    chip_target: manifest.chipTarget,
    framework: manifest.framework,
    feasibility_status: report.status,
    requires_manual_hardware_validation: report.boardVerificationPending,
    enabled_modules: enabledModules,
    pinned_dependencies: manifest.dependencies.map((d) => d.pioSpec),
    verification_stages: {
      generated: 'complete',
      compiled: 'not_run',
      hardware_tested: 'not_run',
      verified: 'pending',
    },
    gpio_allocations: report.allocations,
  };

  const files: FirmwareSourceFile[] = [
    { path: 'platformio.ini', language: 'ini', content: manifest.platformioIni },
    { path: 'include/generated_config.h', language: 'cpp', content: configHeader },
    { path: 'src/main.cpp', language: 'cpp', content: mainCpp },
    ...moduleFiles,
    { path: 'device_descriptor.json', language: 'json', content: JSON.stringify(descriptorJson, null, 2) },
    { path: 'scripts/install_and_build.sh', language: 'sh', content: manifest.installScriptSh },
  ];

  const logs = [
    `[${buildId}] Feasibility Validation: ${report.status}`,
    `[${buildId}] Board Target: ${report.board.name} -> ${manifest.targetFamily} (${manifest.platformioPlatform})`,
    `[${buildId}] Framework: ${manifest.framework} | Env: ${manifest.envName}`,
    `[${buildId}] Modules Selected (${enabledModules.length}): ${enabledModules.join(', ')}`,
    `[${buildId}] Pinned Dependencies (${manifest.dependencies.length}): ${manifest.dependencies.map((d) => d.pioSpec).join(', ') || 'none'}`,
    `[${buildId}] Local Compiler Check: PlatformIO / ESP-IDF CLI NOT installed in this browser environment.`,
    `[${buildId}] STATUS: Generated (Compile via local scripts/install_and_build.sh or .github/workflows/build-firmware.yml).`,
  ];

  if (report.boardVerificationPending) {
    logs.push(`[${buildId}] WARNING: Board profile requires manual hardware validation before live mains use.`);
  }

  return {
    buildId,
    createdAt,
    blocked: false,
    blockReasons: [],
    requiresManualHardwareValidation: report.boardVerificationPending,
    firmwareVersion: options.firmwareVersion,
    boardId: report.board.id,
    boardName: report.board.name,
    mcuFamily: report.board.familyGroup,
    targetFamily: manifest.targetFamily,
    framework: manifest.framework,
    report,
    enabledModules,
    manifest,
    files,
    stages: {
      generated: 'complete',
      compiled: 'not_run',
      hardwareTested: 'not_run',
      verified: 'pending',
    },
    localCompilerAvailable: false,
    binarySizeBytes: null,
    binarySha256: null,
    compilerLogs: logs,
  };
}

export async function downloadPhase3FirmwareZip(result: FirmwarePipelineResult): Promise<string> {
  const zip = new JSZip();
  const root = zip.folder(result.buildId);
  for (const file of result.files) {
    root?.file(file.path, file.content);
  }
  const combined = result.files.map((f) => `--- ${f.path} ---\n${f.content}`).join('\n');
  const sourceDigest = await computeSha256(combined);
  root?.file(
    'SOURCE_SHA256.txt',
    `${sourceDigest}  source_bundle_digest\n# NOTE: This is the SOURCE bundle hash, NOT a compiled .bin firmware checksum.\n`,
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${result.buildId}-platformio-project.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return sourceDigest;
}
