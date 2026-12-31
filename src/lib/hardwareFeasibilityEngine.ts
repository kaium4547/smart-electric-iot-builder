import {
  getComponentById,
  HARDWARE_COMPONENTS_CATALOG,
} from '../data/hardwareComponentsCatalog';
import {
  GpioPinRecord,
  MCU_COMPATIBILITY_REGISTRY,
  McuBoardRegistryEntry,
} from '../data/mcuCompatibilityRegistry';
import { HardwareProjectConfig } from './hardwareConfigModel';

export type FeasibilityStatus =
  | 'COMPATIBLE'
  | 'COMPATIBLE WITH ADDITIONAL HARDWARE'
  | 'NOT COMPATIBLE';

export type SignalProduct = 'light' | 'fan' | 'pump' | 'dimmer' | 'sensor' | 'custom' | 'system';
export type SignalDirection = 'input' | 'output' | 'bidirectional';
export type SignalPeripheral = 'gpio' | 'pwm' | 'adc' | 'interrupt' | 'timer_out' | 'i2c' | 'spi' | 'uart' | 'onewire';
export type AllocationValidationStatus = 'valid' | 'warning' | 'conflict' | 'unassigned' | 'pending_verification';

export interface SignalRequirement {
  signalId: string;
  function: string;
  product: SignalProduct;
  channel: number;
  direction: SignalDirection;
  peripheral: SignalPeripheral;
  expanderEligible: boolean;
  criticalTiming: boolean;
  preferredBusRole?: 'i2c_sda' | 'i2c_scl';
  isolationDomain: 'low_voltage_control' | 'isolated_ac_driver';
  note: string;
}

export interface GpioAllocationEntry {
  signalId: string;
  gpio: number | null;
  boardLabel?: string;
  expanderPin?: string;
  direction: SignalDirection;
  function: string;
  product: SignalProduct;
  channel: number;
  peripheral: SignalPeripheral;
  isolationDomain: 'low_voltage_control' | 'isolated_ac_driver';
  validationStatus: AllocationValidationStatus;
  manualOverride: boolean;
  note: string;
}

export interface FeasibilityIssue {
  id: string;
  severity: 'error' | 'warning' | 'hardware_required';
  code: string;
  reason: string;
  solution: string;
  signalId?: string;
  gpio?: number;
}

export interface ResourceUsageSummary {
  gpioInputRequired: number;
  gpioOutputRequired: number;
  gpioBidirectionalRequired: number;
  pwmRequired: number;
  adcRequired: number;
  interruptRequired: number;
  timerRequired: number;
  i2cBusRequired: boolean;
  i2cDeviceCount: number;
  spiRequired: boolean;
  uartRequired: boolean;
  directUsableOutputPins: number;
  directUsableInputPins: number;
  directPwmPins: number;
  directAdc1Pins: number;
  directInterruptPins: number;
  hardwareTimersAvailable: number;
  mcp23017ChipsNeeded: number;
  memoryFlashEstimate: string;
  memoryRamEstimate: string;
  wifiAvailable: boolean;
  bleAvailable: boolean;
}

export interface VerificationStages {
  simulated: 'passed' | 'warning' | 'failed';
  compiled: 'not_run';
  hardwareTested: 'not_run';
  verified: 'pending';
}

export interface PinConnectionRow {
  signalId: string;
  mcuPin: string;
  direction: SignalDirection;
  function: string;
  product: SignalProduct;
  domain: 'Low-Voltage (3.3V/5V)' | 'Isolated AC Driver Interface';
  protectionNote: string;
}

export interface BomLineItem {
  componentId: string;
  model: string;
  category: string;
  quantity: number;
  voltageReq: string;
  interfaceType: string;
  compatibilityStatus: string;
  source: 'selected' | 'auto_required';
}

export interface WiringPrepBundle {
  pinConnectionTable: PinConnectionRow[];
  bomItems: BomLineItem[];
  powerBudget: {
    mcuLogicRail: string;
    estimatedLowVoltageCurrentMa: number;
    recommended5vRailMa: number;
    mainsDomainNote: string;
  };
  safetyWarnings: string[];
}

export interface FeasibilityReport {
  status: FeasibilityStatus;
  board: McuBoardRegistryEntry;
  boardVerificationPending: boolean;
  resources: ResourceUsageSummary;
  signals: SignalRequirement[];
  allocations: GpioAllocationEntry[];
  issues: FeasibilityIssue[];
  verificationStages: VerificationStages;
  wiringPrep: WiringPrepBundle;
}

function getDefaultI2cPins(board: McuBoardRegistryEntry): { sda?: number; scl?: number } {
  if (board.id.includes('esp32-s3')) return { sda: 8, scl: 9 };
  if (board.id.includes('esp32-c3')) return { sda: 6, scl: 7 };
  if (board.id.includes('wroom-32') || board.id.includes('devkitc-v4')) return { sda: 21, scl: 22 };
  if (board.familyGroup === 'ESP8266') return { sda: 4, scl: 5 };
  const i2cPins = board.pinMap.filter((p) => p.usable && p.i2cCapable && !p.strapping);
  return { sda: i2cPins[0]?.gpio, scl: i2cPins[1]?.gpio };
}

function getHardwareTimerCount(board: McuBoardRegistryEntry): number {
  if (board.familyGroup === 'ESP8266') return 0; // software PWM / single NMI timer risky for multi-channel TRIAC
  if (board.mcuFamily.includes('ESP32-S3')) return 8;
  if (board.mcuFamily.includes('ESP32-C3')) return 6;
  if (board.mcuFamily.includes('ESP32-S2')) return 8;
  if (board.mcuFamily.includes('ESP32')) return 12;
  return 0;
}

function isAdc1WifiSafe(pin: GpioPinRecord): boolean {
  if (!pin.adc) return false;
  if (pin.adcNote && /ADC2/i.test(pin.adcNote)) return false;
  return true;
}

function hasComponent(config: HardwareProjectConfig, componentId: string): boolean {
  return config.selected_components.some((c) => c.componentId === componentId && c.quantity > 0);
}

export function buildSignalRequirements(config: HardwareProjectConfig): {
  signals: SignalRequirement[];
  i2cDeviceCount: number;
  timerRequired: number;
  uartRequired: boolean;
  spiRequired: boolean;
} {
  const signals: SignalRequirement[] = [];
  let i2cDeviceCount = 0;
  let timerRequired = 0;
  let uartRequired = false;
  let spiRequired = false;

  const { light, fan, pump, dimmer, sensors, custom_gpio } = config.products;

  // A. Light Controller
  if (light.enabled && light.channels > 0) {
    for (let ch = 1; ch <= light.channels; ch++) {
      signals.push({
        signalId: `LIGHT_RELAY_${ch}`,
        function: `Light Relay CH${ch}`,
        product: 'light',
        channel: ch,
        direction: 'output',
        peripheral: 'gpio',
        expanderEligible: true,
        criticalTiming: false,
        isolationDomain: 'isolated_ac_driver',
        note: `${light.relayType === 'solid_state' ? 'SSR' : 'Opto-isolated relay'} control output (low-voltage side only).`,
      });
    }

    const switchCount = light.manualSwitchSynced ? light.channels : light.manualSwitchCount;
    for (let sw = 1; sw <= switchCount; sw++) {
      signals.push({
        signalId: `LIGHT_SW_${sw}`,
        function: `Light Manual Switch CH${sw}`,
        product: 'light',
        channel: sw,
        direction: 'input',
        peripheral: 'gpio',
        expanderEligible: true,
        criticalTiming: false,
        isolationDomain: 'low_voltage_control',
        note: `Low-voltage ${light.manualSwitchType.replace('_', ' ')} input (3.3V pull-up).`,
      });
    }

    if (light.touchInput) {
      for (let t = 1; t <= light.channels; t++) {
        signals.push({
          signalId: `LIGHT_TOUCH_${t}`,
          function: `Light Touch Input CH${t}`,
          product: 'light',
          channel: t,
          direction: 'input',
          peripheral: 'gpio',
          expanderEligible: true,
          criticalTiming: false,
          isolationDomain: 'low_voltage_control',
          note: '3.3V capacitive touch input (e.g., TTP223).',
        });
      }
    }

    if (light.statusLed) {
      signals.push({
        signalId: 'SYSTEM_STATUS_LED',
        function: 'Status Indicator LED',
        product: 'system',
        channel: 1,
        direction: 'output',
        peripheral: 'gpio',
        expanderEligible: true,
        criticalTiming: false,
        isolationDomain: 'low_voltage_control',
        note: 'Wi-Fi / system health LED output.',
      });
    }
  }

  // B. Fan Controller
  if (fan.enabled && fan.channels > 0) {
    if (fan.controlType === 'triac_phase_angle' && fan.zeroCrossRequired) {
      signals.push({
        signalId: 'FAN_ZERO_CROSS',
        function: 'AC Zero-Cross Detector Input',
        product: 'fan',
        channel: 0,
        direction: 'input',
        peripheral: 'interrupt',
        expanderEligible: false,
        criticalTiming: true,
        isolationDomain: 'isolated_ac_driver',
        note: 'Isolated H11AA1 zero-cross pulse input (100Hz/120Hz). Failsafe shuts TRIAC outputs OFF if pulses disappear.',
      });
    }

    for (let ch = 1; ch <= fan.channels; ch++) {
      if (fan.controlType === 'triac_phase_angle') {
        timerRequired += 1;
        signals.push({
          signalId: `FAN_TRIAC_${ch}`,
          function: `Fan TRIAC Gate CH${ch}`,
          product: 'fan',
          channel: ch,
          direction: 'output',
          peripheral: 'timer_out',
          expanderEligible: false,
          criticalTiming: true,
          isolationDomain: 'isolated_ac_driver',
          note: 'Hardware-timer gate pulse to random-phase opto-TRIAC (e.g., MOC3021). Never route via MCP23017.',
        });
      } else if (fan.controlType === 'dc_pwm') {
        timerRequired += 1;
        signals.push({
          signalId: `FAN_PWM_${ch}`,
          function: `Fan DC PWM CH${ch}`,
          product: 'fan',
          channel: ch,
          direction: 'output',
          peripheral: 'pwm',
          expanderEligible: false,
          criticalTiming: false,
          isolationDomain: 'low_voltage_control',
          note: 'PWM speed control output for DC fan MOSFET/driver stage.',
        });
      } else {
        // AC capacitor-step: 1 ON/OFF + 2 speed relays per fan (standard 4-step capacitor ladder)
        signals.push({
          signalId: `FAN_PWR_${ch}`,
          function: `Fan Relay ON/OFF CH${ch}`,
          product: 'fan',
          channel: ch,
          direction: 'output',
          peripheral: 'gpio',
          expanderEligible: true,
          criticalTiming: false,
          isolationDomain: 'isolated_ac_driver',
          note: 'Main power relay for capacitor-step fan.',
        });
        signals.push({
          signalId: `FAN_CAP_A_${ch}`,
          function: `Fan Cap Step A CH${ch}`,
          product: 'fan',
          channel: ch,
          direction: 'output',
          peripheral: 'gpio',
          expanderEligible: true,
          criticalTiming: false,
          isolationDomain: 'isolated_ac_driver',
          note: 'Capacitor step relay A (low/medium speed).',
        });
        signals.push({
          signalId: `FAN_CAP_B_${ch}`,
          function: `Fan Cap Step B CH${ch}`,
          product: 'fan',
          channel: ch,
          direction: 'output',
          peripheral: 'gpio',
          expanderEligible: true,
          criticalTiming: false,
          isolationDomain: 'isolated_ac_driver',
          note: 'Capacitor step relay B (medium/high speed).',
        });
      }

      // Independent fan manual control inputs
      if (fan.manualControl === 'touch') {
        signals.push({
          signalId: `FAN_TOUCH_${ch}`,
          function: `Fan Touch Control CH${ch}`,
          product: 'fan',
          channel: ch,
          direction: 'input',
          peripheral: 'gpio',
          expanderEligible: true,
          criticalTiming: false,
          isolationDomain: 'low_voltage_control',
          note: 'Capacitive touch input for independent fan toggle/speed.',
        });
      } else if (fan.manualControl === 'touch_slider') {
        i2cDeviceCount += 1;
      } else if (fan.manualControl === 'rotary_encoder') {
        signals.push({
          signalId: `FAN_ENC_CLK_${ch}`,
          function: `Fan Encoder CLK CH${ch}`,
          product: 'fan',
          channel: ch,
          direction: 'input',
          peripheral: 'interrupt',
          expanderEligible: false,
          criticalTiming: false,
          isolationDomain: 'low_voltage_control',
          note: 'Rotary encoder channel A (CLK).',
        });
        signals.push({
          signalId: `FAN_ENC_DT_${ch}`,
          function: `Fan Encoder DT CH${ch}`,
          product: 'fan',
          channel: ch,
          direction: 'input',
          peripheral: 'interrupt',
          expanderEligible: false,
          criticalTiming: false,
          isolationDomain: 'low_voltage_control',
          note: 'Rotary encoder channel B (DT).',
        });
        signals.push({
          signalId: `FAN_ENC_SW_${ch}`,
          function: `Fan Encoder BTN CH${ch}`,
          product: 'fan',
          channel: ch,
          direction: 'input',
          peripheral: 'gpio',
          expanderEligible: true,
          criticalTiming: false,
          isolationDomain: 'low_voltage_control',
          note: 'Rotary encoder push button (ON/OFF).',
        });
      } else if (fan.manualControl === 'potentiometer') {
        signals.push({
          signalId: `FAN_POT_${ch}`,
          function: `Fan Potentiometer ADC CH${ch}`,
          product: 'fan',
          channel: ch,
          direction: 'input',
          peripheral: 'adc',
          expanderEligible: false,
          criticalTiming: false,
          isolationDomain: 'low_voltage_control',
          note: 'Wi-Fi-safe ADC1 input (0–3.3V divider).',
        });
      } else {
        signals.push({
          signalId: `FAN_BTN_UP_${ch}`,
          function: `Fan Button UP CH${ch}`,
          product: 'fan',
          channel: ch,
          direction: 'input',
          peripheral: 'gpio',
          expanderEligible: true,
          criticalTiming: false,
          isolationDomain: 'low_voltage_control',
          note: 'Physical push button (speed up / ON).',
        });
        signals.push({
          signalId: `FAN_BTN_DN_${ch}`,
          function: `Fan Button DN CH${ch}`,
          product: 'fan',
          channel: ch,
          direction: 'input',
          peripheral: 'gpio',
          expanderEligible: true,
          criticalTiming: false,
          isolationDomain: 'low_voltage_control',
          note: 'Physical push button (speed down / OFF).',
        });
      }
    }
  }

  // C. Pump Controller
  if (pump.enabled && pump.channels > 0) {
    const outputs = Math.max(pump.channels, pump.relayOutputCount);
    for (let ch = 1; ch <= outputs; ch++) {
      signals.push({
        signalId: `PUMP_RELAY_${ch}`,
        function: pump.contactorInterface || pump.controlType === 'contactor'
          ? `Pump Contactor Pilot Relay CH${ch}`
          : `Pump Relay Output CH${ch}`,
        product: 'pump',
        channel: ch,
        direction: 'output',
        peripheral: 'gpio',
        expanderEligible: true,
        criticalTiming: false,
        isolationDomain: 'isolated_ac_driver',
        note: 'Drives pilot relay / contactor coil only. Startup state defaults OFF for safety.',
      });
    }

    if (pump.floatSensorEnabled && pump.floatSensorCount > 0) {
      for (let f = 1; f <= pump.floatSensorCount; f++) {
        signals.push({
          signalId: `PUMP_FLOAT_${f}`,
          function: `Pump Float Sensor #${f}`,
          product: 'pump',
          channel: f,
          direction: 'input',
          peripheral: 'gpio',
          expanderEligible: true,
          criticalTiming: false,
          isolationDomain: 'low_voltage_control',
          note: `Dry-contact tank level sensor (${pump.floatSensorMode}). 3.3V pull-up with debounce.`,
        });
      }
    }

    if (pump.manualControl) {
      for (let m = 1; m <= pump.channels; m++) {
        signals.push({
          signalId: `PUMP_MANUAL_${m}`,
          function: `Pump Manual Override CH${m}`,
          product: 'pump',
          channel: m,
          direction: 'input',
          peripheral: 'gpio',
          expanderEligible: true,
          criticalTiming: false,
          isolationDomain: 'low_voltage_control',
          note: 'Manual override push button (3.3V control side).',
        });
      }
    }
  }

  // D. Dimmer Controller (strictly separate from fan)
  if (dimmer.enabled && dimmer.channels > 0) {
    const needsZcd = dimmer.dimmerType !== 'dc_pwm';
    if (needsZcd && !signals.some((s) => s.signalId === 'FAN_ZERO_CROSS')) {
      signals.push({
        signalId: 'DIMMER_ZERO_CROSS',
        function: 'Dimmer AC Zero-Cross Input',
        product: 'dimmer',
        channel: 0,
        direction: 'input',
        peripheral: 'interrupt',
        expanderEligible: false,
        criticalTiming: true,
        isolationDomain: 'isolated_ac_driver',
        note: 'Isolated zero-cross interrupt for AC light dimmer phase control.',
      });
    }

    for (let ch = 1; ch <= dimmer.channels; ch++) {
      timerRequired += 1;
      signals.push({
        signalId: `DIMMER_OUT_${ch}`,
        function: `Dimmer CH${ch} (${dimmer.dimmerType.replace(/_/g, ' ')})`,
        product: 'dimmer',
        channel: ch,
        direction: 'output',
        peripheral: dimmer.dimmerType === 'dc_pwm' ? 'pwm' : 'timer_out',
        expanderEligible: false,
        criticalTiming: dimmer.dimmerType !== 'dc_pwm',
        isolationDomain: dimmer.dimmerType === 'dc_pwm' ? 'low_voltage_control' : 'isolated_ac_driver',
        note: 'Dedicated dimmer channel kept separate from fan control.',
      });
    }
  }

  // E. Sensor Modules
  if (sensors.enabled) {
    for (const mod of sensors.modules) {
      if (mod.interfaceType === 'i2c') {
        i2cDeviceCount += mod.quantity;
      } else if (mod.interfaceType === 'uart') {
        uartRequired = true;
        signals.push({
          signalId: `SENSOR_${mod.id.toUpperCase()}_TX`,
          function: `${mod.kind} UART TX`,
          product: 'sensor',
          channel: 1,
          direction: 'output',
          peripheral: 'uart',
          expanderEligible: false,
          criticalTiming: false,
          isolationDomain: 'low_voltage_control',
          note: mod.operatingVoltage === '5V' ? 'Use 3.3V level shifting for 5V UART sensor.' : '3.3V UART TX.',
        });
        signals.push({
          signalId: `SENSOR_${mod.id.toUpperCase()}_RX`,
          function: `${mod.kind} UART RX`,
          product: 'sensor',
          channel: 1,
          direction: 'input',
          peripheral: 'uart',
          expanderEligible: false,
          criticalTiming: false,
          isolationDomain: 'low_voltage_control',
          note: mod.operatingVoltage === '5V' ? 'Use voltage divider / level shifter on 5V sensor TX→MCU RX.' : '3.3V UART RX.',
        });
      } else {
        for (let q = 1; q <= mod.quantity; q++) {
          const periph: SignalPeripheral =
            mod.interfaceType === 'adc' ? 'adc' : mod.interfaceType === 'onewire' ? 'onewire' : 'gpio';
          signals.push({
            signalId: `SENSOR_${mod.id.toUpperCase()}_${q}`,
            function: `${mod.kind} Sensor #${q}`,
            product: 'sensor',
            channel: q,
            direction: mod.interfaceType === 'onewire' ? 'bidirectional' : 'input',
            peripheral: periph,
            expanderEligible: mod.interfaceType === 'digital_in',
            criticalTiming: mod.interfaceType === 'onewire',
            isolationDomain: 'low_voltage_control',
            note: mod.operatingVoltage === '5V' ? '5V sensor: verify 3.3V logic safety / resistor divider.' : '3.3V sensor input.',
          });
        }
      }
    }
  }

  // F. Custom GPIO Modules
  if (custom_gpio.enabled) {
    for (const mod of custom_gpio.modules) {
      if (mod.peripheral === 'i2c') {
        i2cDeviceCount += mod.count;
        continue;
      }
      if (mod.peripheral === 'spi') spiRequired = true;
      if (mod.peripheral === 'uart') uartRequired = true;
      for (let i = 1; i <= mod.count; i++) {
        signals.push({
          signalId: `CUSTOM_${mod.id.toUpperCase()}_${i}`,
          function: `${mod.label} #${i}`,
          product: 'custom',
          channel: i,
          direction: mod.direction,
          peripheral: mod.peripheral,
          expanderEligible: mod.peripheral === 'gpio',
          criticalTiming: mod.peripheral === 'interrupt',
          isolationDomain: 'low_voltage_control',
          note: mod.note || 'User-defined custom GPIO signal.',
        });
      }
    }
  }

  return { signals, i2cDeviceCount, timerRequired, uartRequired, spiRequired };
}

function pinFitsSignal(pin: GpioPinRecord, sig: SignalRequirement): { ok: boolean; warning?: string; reason?: string } {
  if (!pin.usable) {
    return { ok: false, reason: `GPIO${pin.gpio} is reserved (${pin.role.replace('_', ' ')}).` };
  }
  if (sig.direction === 'output' && !pin.digitalOut) {
    return { ok: false, reason: `GPIO${pin.gpio} is input-only and cannot drive an output.` };
  }
  if (sig.direction === 'input' && !pin.digitalIn) {
    return { ok: false, reason: `GPIO${pin.gpio} does not support digital input.` };
  }
  if (sig.direction === 'bidirectional' && (!pin.digitalIn || !pin.digitalOut)) {
    return { ok: false, reason: `GPIO${pin.gpio} does not support bidirectional I/O.` };
  }
  if ((sig.peripheral === 'pwm' || sig.peripheral === 'timer_out') && !pin.pwm) {
    return { ok: false, reason: `GPIO${pin.gpio} does not support PWM / timer output.` };
  }
  if (sig.peripheral === 'interrupt' && !pin.interrupt) {
    return { ok: false, reason: `GPIO${pin.gpio} does not support hardware interrupts.` };
  }
  if (sig.peripheral === 'adc' && !pin.adc) {
    return { ok: false, reason: `GPIO${pin.gpio} is not an ADC pin.` };
  }
  if (sig.peripheral === 'i2c' && !pin.i2cCapable) {
    return { ok: false, reason: `GPIO${pin.gpio} does not support I2C.` };
  }
  if (sig.peripheral === 'spi' && !pin.spiCapable) {
    return { ok: false, reason: `GPIO${pin.gpio} does not support SPI.` };
  }
  if (sig.peripheral === 'uart' && !pin.uartCapable) {
    return { ok: false, reason: `GPIO${pin.gpio} does not support UART.` };
  }
  if (sig.peripheral === 'adc' && !isAdc1WifiSafe(pin)) {
    return { ok: true, warning: `GPIO${pin.gpio} is on ADC2 (conflicts with Wi-Fi). Prefer Wi-Fi-safe ADC1.` };
  }
  if (pin.strapping) {
    return {
      ok: true,
      warning: `GPIO${pin.gpio} is a boot/strapping pin (${pin.strappingNote || 'check boot level'}). Avoid for critical outputs.`,
    };
  }
  return { ok: true };
}

export function evaluateHardwareFeasibility(config: HardwareProjectConfig): FeasibilityReport {
  const board =
    MCU_COMPATIBILITY_REGISTRY.find((m) => m.id === config.mcu_id) ||
    MCU_COMPATIBILITY_REGISTRY.find((m) => m.id === 'esp32-s3-n16r8-board') ||
    MCU_COMPATIBILITY_REGISTRY[0];

  const issues: FeasibilityIssue[] = [];
  const boardVerificationPending =
    board.pinMap.length === 0 ||
    board.validationStatus === 'untested' ||
    board.validationStatus === 'partially_verified';

  const { signals, i2cDeviceCount, timerRequired, uartRequired, spiRequired } = buildSignalRequirements(config);

  const usablePins = board.pinMap.filter((p) => p.usable);
  const directUsableOutputPins = usablePins.filter((p) => p.digitalOut).length;
  const directUsableInputPins = usablePins.filter((p) => p.digitalIn).length;
  const directPwmPins = usablePins.filter((p) => p.pwm).length;
  const directAdc1Pins = usablePins.filter((p) => isAdc1WifiSafe(p)).length;
  const directInterruptPins = usablePins.filter((p) => p.interrupt).length;
  const hardwareTimersAvailable = getHardwareTimerCount(board);

  // Domain & safety checks
  if (!board.connectivity.wifi) {
    issues.push({
      id: 'no-wifi',
      severity: 'warning',
      code: 'NO_WIFI_RADIO',
      reason: `${board.name} has NO integrated Wi-Fi radio.`,
      solution: 'Select ESP32, ESP32-S3, ESP32-C3, or ESP8266 if direct Wi-Fi / MQTT control is needed.',
    });
  }

  if (board.validationStatus === 'unsupported') {
    issues.push({
      id: 'unsupported-board',
      severity: 'error',
      code: 'UNSUPPORTED_BOARD',
      reason: `${board.name} is marked Unsupported in the compatibility registry.`,
      solution: 'Choose a Verified or Partially Verified module/dev board (e.g., ESP32-S3 N16R8 or ESP32-DevKitC V4).',
    });
  }

  if (board.pinMap.length === 0) {
    issues.push({
      id: 'pending-pinmap',
      severity: 'warning',
      code: 'PENDING_BOARD_PINMAP',
      reason: `${board.name} does not have a verified board-specific pin map yet (${board.pinMapStatus.replace(/_/g, ' ')}).`,
      solution: 'Select a module or dev board with a datasheet-verified pinout (e.g., ESP32-S3-WROOM-1 N16R8, ESP32-WROOM-32E, NodeMCU, ESP32-C3-MINI-1). Final hardware validation is pending.',
    });
  } else if (board.validationStatus === 'partially_verified') {
    issues.push({
      id: 'partial-board-verification',
      severity: 'warning',
      code: 'PARTIALLY_VERIFIED_BOARD',
      reason: `${board.name} is Partially Verified — clone PCBs may differ in silkscreen, onboard LED pin, or RF antenna tuning.`,
      solution: 'Confirm your exact physical PCB silkscreen before soldering mains driver headers.',
    });
  }

  // Fan TRIAC rules
  const { fan, pump, light, dimmer, sensors } = config.products;
  if (fan.enabled && fan.channels > 0 && fan.controlType === 'triac_phase_angle') {
    if (board.familyGroup === 'ESP8266') {
      issues.push({
        id: 'esp8266-triac-timing',
        severity: 'error',
        code: 'ESP8266_TRIAC_UNSUITABLE',
        reason: 'ESP8266 lacks reliable hardware timer channels for multi-channel AC TRIAC phase-angle dimming alongside Wi-Fi interrupts.',
        solution: 'Switch MCU target to ESP32-WROOM-32E / ESP32-S3 N16R8 for hardware timer / MCPWM stability.',
      });
    }
    if (!fan.zeroCrossRequired) {
      issues.push({
        id: 'missing-zcd',
        severity: 'error',
        code: 'ZERO_CROSS_REQUIRED',
        reason: 'AC TRIAC phase-angle fan control requires an isolated zero-cross detection input.',
        solution: 'Enable Zero-Cross Required and include an isolated H11AA1 detector module.',
      });
    } else if (!hasComponent(config, 'zcd-h11aa1')) {
      issues.push({
        id: 'missing-zcd-hw',
        severity: 'hardware_required',
        code: 'MISSING_ZCD_MODULE',
        reason: 'Zero-cross input is enabled, but no isolated zero-cross detector module is in the selected hardware list.',
        solution: 'Add "H11AA1 Isolated AC Zero-Cross Detector Module" in Hardware & BOM.',
      });
    }
    if (!hasComponent(config, 'triac-moc3021-bta16') && !hasComponent(config, 'triac-moc3052-bt136')) {
      issues.push({
        id: 'missing-triac-driver',
        severity: 'hardware_required',
        code: 'MISSING_TRIAC_DRIVER',
        reason: 'No isolated random-phase opto-TRIAC driver module is selected for AC TRIAC fan control.',
        solution: 'Add MOC3021 + BTA16 or MOC3052 + BT136 with RC snubber in Hardware & BOM.',
      });
    }
    if (!fan.motorCompatibilityConfirmed) {
      issues.push({
        id: 'fan-motor-unconfirmed',
        severity: 'warning',
        code: 'MOTOR_COMPATIBILITY_UNCONFIRMED',
        reason: 'Not every AC fan motor supports TRIAC phase-angle speed control (BLDC, inverter, or some induction fans can overheat or hum).',
        solution: 'Confirm your exact fan motor supports phase-angle control, or switch to AC capacitor-step or DC PWM.',
      });
    }
    if (fan.minFireUs >= fan.maxFireUs || fan.minFireUs < 200 || fan.maxFireUs > 9800) {
      issues.push({
        id: 'triac-fire-window',
        severity: 'warning',
        code: 'INVALID_FIRE_WINDOW',
        reason: `TRIAC firing window (${fan.minFireUs}–${fan.maxFireUs} µs) is outside typical 50Hz half-cycle bounds (200–9800 µs).`,
        solution: 'Use a safe firing window such as 1200–8500 µs for 50Hz mains (calibrate for 60Hz if applicable).',
      });
    }
  }

  // AC Dimmer audit rules (when dimmer uses AC phase control independently of fan)
  if (dimmer.enabled && dimmer.channels > 0 && dimmer.dimmerType !== 'dc_pwm') {
    if (board.familyGroup === 'ESP8266') {
      issues.push({
        id: 'esp8266-ac-dimmer-timing',
        severity: 'error',
        code: 'ESP8266_AC_DIMMER_UNSUITABLE',
        reason: 'ESP8266 software timing is unsuitable for deterministic AC phase-cut dimming alongside Wi-Fi interrupts.',
        solution: 'Use ESP32 Classic, ESP32-C3, or ESP32-S3 hardware timers, or switch dimmer to DC PWM.',
      });
    }
    if (!hasComponent(config, 'zcd-h11aa1')) {
      issues.push({
        id: 'dimmer-missing-zcd-hw',
        severity: 'hardware_required',
        code: 'MISSING_ZCD_MODULE',
        reason: 'AC light dimmer requires an isolated zero-cross detector module.',
        solution: 'Add "H11AA1 Isolated AC Zero-Cross Detector Module" in Hardware & BOM.',
      });
    }
  }

  // Pump rules
  if (pump.enabled && pump.channels > 0) {
    if (pump.autoControl && !pump.floatSensorEnabled) {
      issues.push({
        id: 'pump-no-float',
        severity: 'error',
        code: 'PUMP_MISSING_SENSOR',
        reason: 'Automatic pump control is enabled without any float/level sensor.',
        solution: 'Enable float sensing (dual or multi-level recommended) or disable automatic mode.',
      });
    }
    if (pump.floatSensorEnabled && pump.floatSensorMode === 'single' && pump.dryRunProtection && pump.overflowProtection) {
      issues.push({
        id: 'pump-single-float-limit',
        severity: 'warning',
        code: 'PUMP_SINGLE_FLOAT_LIMIT',
        reason: 'A single float sensor cannot reliably provide both dry-run and overflow protection.',
        solution: 'Select Dual or Multi-Level float sensors (minimum 2 float inputs).',
      });
    }
    if (pump.startThresholdPct >= pump.stopThresholdPct) {
      issues.push({
        id: 'pump-thresholds',
        severity: 'error',
        code: 'INVALID_PUMP_THRESHOLDS',
        reason: `Pump start threshold (${pump.startThresholdPct}%) must be lower than stop threshold (${pump.stopThresholdPct}%).`,
        solution: 'Set start threshold below stop threshold (e.g., start 25%, stop 90%, hysteresis 10%).',
      });
    }
    if (!pump.contactorInterface && pump.controlType === 'relay') {
      issues.push({
        id: 'pump-contactor-tip',
        severity: 'warning',
        code: 'PUMP_INDUCTIVE_LOAD',
        reason: 'Water pump motors draw high inductive inrush current that can weld small PCB relays.',
        solution: 'Prefer driving an AC Contactor via a pilot relay for pumps above ~0.25 HP.',
      });
    }
  }

  // 5V sensor voltage check
  if (sensors.enabled) {
    for (const mod of sensors.modules) {
      if (mod.operatingVoltage === '5V') {
        issues.push({
          id: `voltage-5v-${mod.id}`,
          severity: 'warning',
          code: 'VOLTAGE_LEVEL_SHIFT_REQUIRED',
          reason: `${mod.kind} sensor is marked 5V, while ${board.name} GPIO logic is 3.3V (not 5V tolerant).`,
          solution: 'Use a voltage divider or bidirectional logic level shifter on sensor signal lines before connecting to MCU GPIO.',
        });
      }
    }
  }

  // Check if I2C bus needed (sensors, touch slider, or forced/needed MCP23017)
  const expanderForced = light.enabled && light.expansionMode === 'mcp23017';
  const expanderDisallowed = light.enabled && light.expansionMode === 'direct_gpio';
  const expanderEligibleCount = signals.filter((s) => s.expanderEligible).length;
  const nonExpanderDirectSignals = signals.filter((s) => !s.expanderEligible);
  const directReserveForI2c = i2cDeviceCount > 0 || expanderForced ? 2 : 0;

  let mcp23017ChipsNeeded = expanderForced ? Math.max(1, Math.ceil(expanderEligibleCount / 16)) : 0;
  if (
    !expanderForced &&
    !expanderDisallowed &&
    board.pinMap.length > 0 &&
    nonExpanderDirectSignals.length + expanderEligibleCount + directReserveForI2c > usablePins.length
  ) {
    const overflow = nonExpanderDirectSignals.length + expanderEligibleCount + 2 - usablePins.length;
    mcp23017ChipsNeeded = Math.max(1, Math.ceil(Math.min(overflow, expanderEligibleCount) / 16));
    // Re-check if even moving all eligible leaves enough direct pins
    if (nonExpanderDirectSignals.length + 2 > usablePins.length) {
      mcp23017ChipsNeeded = Math.ceil(expanderEligibleCount / 16);
    }
  }

  const i2cBusRequired = i2cDeviceCount > 0 || mcp23017ChipsNeeded > 0;
  const activeSignals: SignalRequirement[] = [...signals];
  if (i2cBusRequired) {
    const i2cDefaults = getDefaultI2cPins(board);
    activeSignals.unshift(
      {
        signalId: 'BUS_I2C_SDA',
        function: 'I2C Bus SDA',
        product: 'system',
        channel: 0,
        direction: 'bidirectional',
        peripheral: 'i2c',
        expanderEligible: false,
        criticalTiming: false,
        preferredBusRole: 'i2c_sda',
        isolationDomain: 'low_voltage_control',
        note: `Shared I2C data line${i2cDefaults.sda !== undefined ? ` (default GPIO${i2cDefaults.sda})` : ''}.`,
      },
      {
        signalId: 'BUS_I2C_SCL',
        function: 'I2C Bus SCL',
        product: 'system',
        channel: 0,
        direction: 'output',
        peripheral: 'i2c',
        expanderEligible: false,
        criticalTiming: false,
        preferredBusRole: 'i2c_scl',
        isolationDomain: 'low_voltage_control',
        note: `Shared I2C clock line${i2cDefaults.scl !== undefined ? ` (default GPIO${i2cDefaults.scl})` : ''}.`,
      },
    );
  }

  if (mcp23017ChipsNeeded > 0 && !hasComponent(config, 'expander-mcp23017')) {
    issues.push({
      id: 'mcp23017-needed',
      severity: 'hardware_required',
      code: 'EXPANDER_REQUIRED',
      reason: `Selected configuration needs ${mcp23017ChipsNeeded}x MCP23017 I2C expander(s) to fit all low-speed digital channels safely.`,
      solution: `Add ${mcp23017ChipsNeeded}x "MCP23017 16-Bit I2C GPIO Expander" in Hardware & BOM (uses 2 shared I2C pins).`,
    });
  }

  // Allocate GPIOs using ONLY verified board.pinMap records
  const allocations: GpioAllocationEntry[] = [];
  const pinByGpio = new Map(board.pinMap.map((p) => [p.gpio, p]));
  const usedGpios = new Set<number>();

  // Reserve manual overrides first so auto-allocator avoids colliding when possible
  for (const sig of activeSignals) {
    const manual = config.manual_pin_overrides[sig.signalId];
    if (typeof manual === 'number') {
      usedGpios.add(manual);
    }
  }

  // Priority ordering: I2C bus -> critical timing/interrupt/timer -> ADC -> PWM/UART/SPI -> direct GPIO -> expander-eligible
  const priorityScore = (s: SignalRequirement) => {
    if (s.preferredBusRole) return 0;
    if (s.peripheral === 'interrupt' && s.criticalTiming) return 1;
    if (s.peripheral === 'timer_out') return 2;
    if (s.peripheral === 'adc') return 3;
    if (s.peripheral === 'pwm' || s.peripheral === 'uart' || s.peripheral === 'spi') return 4;
    if (!s.expanderEligible) return 5;
    return 6;
  };

  const orderedSignals = [...activeSignals].sort((a, b) => priorityScore(a) - priorityScore(b));
  const i2cDefaults = getDefaultI2cPins(board);
  let expanderCursor = 0;

  const pickBestPin = (sig: SignalRequirement): GpioPinRecord | null => {
    if (board.pinMap.length === 0) return null;

    if (sig.preferredBusRole === 'i2c_sda' && i2cDefaults.sda !== undefined) {
      const def = pinByGpio.get(i2cDefaults.sda);
      if (def && !usedGpios.has(def.gpio) && pinFitsSignal(def, sig).ok) return def;
    }
    if (sig.preferredBusRole === 'i2c_scl' && i2cDefaults.scl !== undefined) {
      const def = pinByGpio.get(i2cDefaults.scl);
      if (def && !usedGpios.has(def.gpio) && pinFitsSignal(def, sig).ok) return def;
    }

    const candidates = board.pinMap.filter((p) => !usedGpios.has(p.gpio) && pinFitsSignal(p, sig).ok);
    if (candidates.length === 0) return null;

    // Prefer non-strapping, Wi-Fi-safe ADC1, general_io first
    candidates.sort((a, b) => {
      const score = (p: GpioPinRecord) => {
        let s = 0;
        if (sig.peripheral === 'adc' && !isAdc1WifiSafe(p)) s += 50;
        if (p.strapping) s += 30;
        if (p.role === 'rtc_wake') s += 15;
        if (p.role === 'input_only' && sig.direction === 'input') s -= 5; // save bidirectional pins!
        return s;
      };
      return score(a) - score(b) || a.gpio - b.gpio;
    });
    return candidates[0];
  };

  for (const sig of orderedSignals) {
    const hasManual = Object.prototype.hasOwnProperty.call(config.manual_pin_overrides, sig.signalId);
    const manualValue = hasManual ? config.manual_pin_overrides[sig.signalId] : undefined;

    if (typeof manualValue === 'number') {
      const pin = pinByGpio.get(manualValue);
      if (!pin) {
        allocations.push({
          signalId: sig.signalId,
          gpio: manualValue,
          direction: sig.direction,
          function: sig.function,
          product: sig.product,
          channel: sig.channel,
          peripheral: sig.peripheral,
          isolationDomain: sig.isolationDomain,
          validationStatus: 'conflict',
          manualOverride: true,
          note: `GPIO${manualValue} does not exist in ${board.name} pin map.`,
        });
        issues.push({
          id: `missing-gpio-${sig.signalId}`,
          severity: 'error',
          code: 'INVALID_MANUAL_GPIO',
          signalId: sig.signalId,
          gpio: manualValue,
          reason: `${sig.function} is manually mapped to GPIO${manualValue}, which is absent on ${board.name}.`,
          solution: 'Reassign to a valid usable GPIO from the dropdown.',
        });
      } else {
        const fit = pinFitsSignal(pin, sig);
        allocations.push({
          signalId: sig.signalId,
          gpio: pin.gpio,
          boardLabel: pin.boardLabel,
          direction: sig.direction,
          function: sig.function,
          product: sig.product,
          channel: sig.channel,
          peripheral: sig.peripheral,
          isolationDomain: sig.isolationDomain,
          validationStatus: !fit.ok ? 'conflict' : fit.warning ? 'warning' : 'valid',
          manualOverride: true,
          note: !fit.ok ? fit.reason || sig.note : fit.warning || sig.note,
        });
        if (!fit.ok) {
          issues.push({
            id: `manual-conflict-${sig.signalId}`,
            severity: 'error',
            code: 'MANUAL_PIN_CONFLICT',
            signalId: sig.signalId,
            gpio: pin.gpio,
            reason: `${sig.function}: ${fit.reason}`,
            solution: 'Reassign to a safe usable pin matching the required direction and peripheral.',
          });
        } else if (fit.warning) {
          issues.push({
            id: `manual-warn-${sig.signalId}`,
            severity: 'warning',
            code: 'PIN_CAUTION',
            signalId: sig.signalId,
            gpio: pin.gpio,
            reason: `${sig.function}: ${fit.warning}`,
            solution: 'Move to a non-strapping / ADC1 pin if available.',
          });
        }
      }
      continue;
    }

    if (board.pinMap.length === 0) {
      allocations.push({
        signalId: sig.signalId,
        gpio: null,
        direction: sig.direction,
        function: sig.function,
        product: sig.product,
        channel: sig.channel,
        peripheral: sig.peripheral,
        isolationDomain: sig.isolationDomain,
        validationStatus: 'pending_verification',
        manualOverride: false,
        note: 'Pending verified board pinout — no GPIO invented.',
      });
      continue;
    }

    // Route low-speed eligible signals to MCP23017 when expander is forced or needed
    if (sig.expanderEligible && expanderForced && expanderCursor < mcp23017ChipsNeeded * 16) {
      const chip = Math.floor(expanderCursor / 16);
      const local = expanderCursor % 16;
      const bank = local < 8 ? 'GPA' : 'GPB';
      const bit = local < 8 ? local : local - 8;
      expanderCursor += 1;
      allocations.push({
        signalId: sig.signalId,
        gpio: null,
        expanderPin: `MCP${chip}:${bank}${bit}`,
        direction: sig.direction,
        function: sig.function,
        product: sig.product,
        channel: sig.channel,
        peripheral: 'gpio',
        isolationDomain: sig.isolationDomain,
        validationStatus: 'valid',
        manualOverride: false,
        note: `Assigned to MCP23017 expander ${chip} (${bank}${bit}) over shared I2C bus.`,
      });
      continue;
    }

    const picked = pickBestPin(sig);
    if (picked) {
      usedGpios.add(picked.gpio);
      const fit = pinFitsSignal(picked, sig);
      allocations.push({
        signalId: sig.signalId,
        gpio: picked.gpio,
        boardLabel: picked.boardLabel,
        direction: sig.direction,
        function: sig.function,
        product: sig.product,
        channel: sig.channel,
        peripheral: sig.peripheral,
        isolationDomain: sig.isolationDomain,
        validationStatus: fit.warning ? 'warning' : 'valid',
        manualOverride: false,
        note: fit.warning || sig.note,
      });
      if (fit.warning) {
        issues.push({
          id: `auto-warn-${sig.signalId}`,
          severity: 'warning',
          code: 'STRAPPING_OR_ADC2_USED',
          signalId: sig.signalId,
          gpio: picked.gpio,
          reason: `${sig.function}: ${fit.warning}`,
          solution: 'Add an MCP23017 expander for low-speed channels or pick a higher-pinout MCU (e.g., ESP32-S3).',
        });
      }
    } else if (sig.expanderEligible && !expanderDisallowed) {
      // Spill to MCP23017 automatically
      const chip = Math.floor(expanderCursor / 16);
      const local = expanderCursor % 16;
      const bank = local < 8 ? 'GPA' : 'GPB';
      const bit = local < 8 ? local : local - 8;
      expanderCursor += 1;
      if (chip + 1 > mcp23017ChipsNeeded) mcp23017ChipsNeeded = chip + 1;
      allocations.push({
        signalId: sig.signalId,
        gpio: null,
        expanderPin: `MCP${chip}:${bank}${bit}`,
        direction: sig.direction,
        function: sig.function,
        product: sig.product,
        channel: sig.channel,
        peripheral: 'gpio',
        isolationDomain: sig.isolationDomain,
        validationStatus: 'valid',
        manualOverride: false,
        note: `Direct GPIOs full — routed to MCP23017 expander ${chip} (${bank}${bit}).`,
      });
    } else {
      allocations.push({
        signalId: sig.signalId,
        gpio: null,
        direction: sig.direction,
        function: sig.function,
        product: sig.product,
        channel: sig.channel,
        peripheral: sig.peripheral,
        isolationDomain: sig.isolationDomain,
        validationStatus: 'conflict',
        manualOverride: false,
        note: `No compatible GPIO left on ${board.name} for ${sig.peripheral}.`,
      });
      issues.push({
        id: `insufficient-gpio-${sig.signalId}`,
        severity: 'error',
        code: 'INSUFFICIENT_GPIO',
        signalId: sig.signalId,
        reason: `No available GPIO satisfies ${sig.function} (${sig.direction}, ${sig.peripheral}) on ${board.name}.`,
        solution: sig.expanderEligible
          ? 'Enable Auto / MCP23017 expansion or select a higher-GPIO board (ESP32-S3 N16R8).'
          : 'Reduce timing/ADC/interrupt channels or upgrade to ESP32-WROOM-32E / ESP32-S3.',
      });
    }
  }

  // Detect duplicate manual GPIO assignments across ALL signals
  const gpioUsers = new Map<number, GpioAllocationEntry[]>();
  for (const alloc of allocations) {
    if (alloc.gpio !== null) {
      const list = gpioUsers.get(alloc.gpio) || [];
      list.push(alloc);
      gpioUsers.set(alloc.gpio, list);
    }
  }
  for (const [gpio, users] of gpioUsers.entries()) {
    if (users.length > 1) {
      for (const u of users) {
        u.validationStatus = 'conflict';
        u.note = `Duplicate GPIO${gpio} conflict with ${users.filter((x) => x.signalId !== u.signalId).map((x) => x.signalId).join(', ')}.`;
      }
      issues.push({
        id: `dup-gpio-${gpio}`,
        severity: 'error',
        code: 'DUPLICATE_GPIO_CONFLICT',
        gpio,
        reason: `GPIO${gpio} is assigned to multiple signals: ${users.map((u) => u.signalId).join(', ')}.`,
        solution: 'Reassign conflicting signals to separate GPIOs so no two incompatible signals share one pin.',
      });
    }
  }

  if (timerRequired > hardwareTimersAvailable && board.familyGroup === 'ESP32') {
    issues.push({
      id: 'insufficient-timers',
      severity: 'error',
      code: 'INSUFFICIENT_HARDWARE_TIMERS',
      reason: `Configuration requires ${timerRequired} PWM/timer channels, exceeding ${hardwareTimersAvailable} available on ${board.name}.`,
      solution: 'Reduce fan/dimmer channels or choose ESP32-S3 / ESP32 Classic.',
    });
  }

  if (mcp23017ChipsNeeded > 0 && !issues.some((i) => i.code === 'EXPANDER_REQUIRED') && !hasComponent(config, 'expander-mcp23017')) {
    issues.push({
      id: 'mcp23017-needed-post',
      severity: 'hardware_required',
      code: 'EXPANDER_REQUIRED',
      reason: `Automatic spillover routed low-speed signals to ${mcp23017ChipsNeeded}x MCP23017 I2C expander(s).`,
      solution: `Add ${mcp23017ChipsNeeded}x "MCP23017 16-Bit I2C GPIO Expander" in Hardware & BOM.`,
    });
  }

  // Ensure I2C expander count notice if added but not enough qty
  const selectedExpanders = config.selected_components
    .filter((c) => c.componentId === 'expander-mcp23017')
    .reduce((acc, c) => acc + c.quantity, 0);
  if (mcp23017ChipsNeeded > 0 && selectedExpanders > 0 && selectedExpanders < mcp23017ChipsNeeded) {
    issues.push({
      id: 'mcp23017-qty-short',
      severity: 'hardware_required',
      code: 'EXPANDER_QTY_SHORT',
      reason: `Need ${mcp23017ChipsNeeded}x MCP23017 expander(s), only ${selectedExpanders} selected.`,
      solution: `Increase MCP23017 quantity to ${mcp23017ChipsNeeded} in Hardware & BOM.`,
    });
  }

  // Sort allocations back to natural signal order
  const orderIndex = new Map(activeSignals.map((s, idx) => [s.signalId, idx]));
  allocations.sort((a, b) => (orderIndex.get(a.signalId) ?? 999) - (orderIndex.get(b.signalId) ?? 999));

  const resources: ResourceUsageSummary = {
    gpioInputRequired: activeSignals.filter((s) => s.direction === 'input').length,
    gpioOutputRequired: activeSignals.filter((s) => s.direction === 'output').length,
    gpioBidirectionalRequired: activeSignals.filter((s) => s.direction === 'bidirectional').length,
    pwmRequired: activeSignals.filter((s) => s.peripheral === 'pwm' || s.peripheral === 'timer_out').length,
    adcRequired: activeSignals.filter((s) => s.peripheral === 'adc').length,
    interruptRequired: activeSignals.filter((s) => s.peripheral === 'interrupt').length,
    timerRequired,
    i2cBusRequired,
    i2cDeviceCount: i2cDeviceCount + mcp23017ChipsNeeded,
    spiRequired,
    uartRequired,
    directUsableOutputPins,
    directUsableInputPins,
    directPwmPins,
    directAdc1Pins,
    directInterruptPins,
    hardwareTimersAvailable,
    mcp23017ChipsNeeded,
    memoryFlashEstimate: `${board.flash.label} (${activeSignals.length > 20 ? '≥4MB recommended for OTA' : '≥2–4MB typical'})`,
    memoryRamEstimate: board.psram.present ? `${board.psram.label} available` : 'Internal SRAM only (no PSRAM)',
    wifiAvailable: board.connectivity.wifi,
    bleAvailable: board.connectivity.bluetooth,
  };

  const hasError = issues.some((i) => i.severity === 'error');
  const needsExtraHardware = issues.some((i) => i.severity === 'hardware_required') || mcp23017ChipsNeeded > 0;
  const hasWarning = issues.some((i) => i.severity === 'warning');

  const status: FeasibilityStatus = hasError
    ? 'NOT COMPATIBLE'
    : needsExtraHardware
      ? 'COMPATIBLE WITH ADDITIONAL HARDWARE'
      : 'COMPATIBLE';

  const verificationStages: VerificationStages = {
    simulated: hasError ? 'failed' : hasWarning || boardVerificationPending ? 'warning' : 'passed',
    compiled: 'not_run',
    hardwareTested: 'not_run',
    verified: 'pending',
  };

  // Build Wiring & BOM Preparation Bundle
  const pinConnectionTable: PinConnectionRow[] = allocations.map((a) => ({
    signalId: a.signalId,
    mcuPin: a.expanderPin
      ? a.expanderPin
      : a.gpio !== null
        ? `GPIO${a.gpio}${a.boardLabel ? ` (${a.boardLabel})` : ''}`
        : 'UNASSIGNED',
    direction: a.direction,
    function: a.function,
    product: a.product,
    domain: a.isolationDomain === 'isolated_ac_driver' ? 'Isolated AC Driver Interface' : 'Low-Voltage (3.3V/5V)',
    protectionNote:
      a.isolationDomain === 'isolated_ac_driver'
        ? 'Connect ONLY to optocoupler / isolated driver low-voltage input. NEVER connect mains voltage directly to MCU GPIO.'
        : 'Keep within 3.3V logic limits. Use RC debounce or level shifting on long/5V runs.',
  }));

  const bomItems: BomLineItem[] = [];
  for (const sel of config.selected_components) {
    const spec = getComponentById(sel.componentId);
    if (!spec || sel.quantity <= 0) continue;
    bomItems.push({
      componentId: spec.id,
      model: spec.model,
      category: spec.category,
      quantity: sel.quantity,
      voltageReq: spec.voltageReq,
      interfaceType: spec.interfaceType,
      compatibilityStatus: spec.compatibilityStatus,
      source: 'selected',
    });
  }

  if (mcp23017ChipsNeeded > selectedExpanders) {
    const expSpec = HARDWARE_COMPONENTS_CATALOG.find((c) => c.id === 'expander-mcp23017')!;
    bomItems.push({
      componentId: expSpec.id,
      model: expSpec.model,
      category: expSpec.category,
      quantity: mcp23017ChipsNeeded - selectedExpanders,
      voltageReq: expSpec.voltageReq,
      interfaceType: expSpec.interfaceType,
      compatibilityStatus: expSpec.compatibilityStatus,
      source: 'auto_required',
    });
  }

  const estimatedLowVoltageCurrentMa =
    240 + // Wi-Fi MCU peak allowance
    bomItems.reduce((sum, item) => {
      const spec = getComponentById(item.componentId);
      return sum + (spec?.typicalCurrentMa || 0) * item.quantity;
    }, 0);

  const safetyWarnings = [
    'NEVER connect 230V/120V AC mains directly to any ESP32/ESP8266 GPIO pin.',
    'Physically separate AC mains terminal blocks and PCB tracks from 3.3V/5V low-voltage control areas (proper creepage & clearance).',
    'AC TRIAC phase-angle fan control MUST use a random-phase opto-TRIAC (e.g., MOC3021), RC snubber, and isolated H11AA1 zero-cross detector.',
    'Water pump motors should use a pilot relay driving a properly rated AC contactor and dry-run/overflow safeguards.',
    'Verify all prototype designs on a bench supply / isolated test jig before connecting live mains loads.',
  ];

  return {
    status,
    board,
    boardVerificationPending,
    resources,
    signals: activeSignals,
    allocations,
    issues,
    verificationStages,
    wiringPrep: {
      pinConnectionTable,
      bomItems,
      powerBudget: {
        mcuLogicRail: '3.3V DC regulated (recommended ≥500mA peak allowance for Wi-Fi TX bursts)',
        estimatedLowVoltageCurrentMa,
        recommended5vRailMa: Math.ceil((estimatedLowVoltageCurrentMa * 1.4) / 100) * 100,
        mainsDomainNote: 'Mains AC loads (lights, fans, pumps) stay strictly on the isolated secondary side of relays, contactors, or opto-TRIACs.',
      },
      safetyWarnings,
    },
  };
}
