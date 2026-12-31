import { McuBoardRegistryEntry } from '../data/mcuCompatibilityRegistry';
import { GpioPinRecord } from './mcuRegistrySchema';

export const CUSTOM_GPIO_PROFILE_SCHEMA = 'smart-electric-studio/gpio-profile' as const;
export const CUSTOM_GPIO_PROFILE_VERSION = '1.0.0' as const;
export const CUSTOM_GPIO_PROFILES_KEY = 'studio_custom_gpio_profiles_v1';

export type GpioFunctionId =
  // Input
  | 'push_button'
  | 'touch_input'
  | 'switch'
  | 'motion_sensor'
  | 'temp_sensor'
  | 'humidity_sensor'
  | 'float_sensor'
  | 'other_digital_input'
  // Output
  | 'relay'
  | 'led'
  | 'status_led'
  | 'buzzer'
  | 'external_driver'
  | 'other_digital_output'
  // Advanced
  | 'pwm_output'
  | 'adc_input'
  | 'uart'
  | 'i2c'
  | 'spi'
  | 'interrupt_input'
  | 'custom_function'
  | 'unassigned';

export interface GpioFunctionMeta {
  id: GpioFunctionId;
  label: string;
  category: 'Input' | 'Output' | 'Advanced' | 'Unassigned';
  defaultDirection: 'input' | 'output' | 'bidirectional';
  requiresPwm?: boolean;
  requiresAdc?: boolean;
  requiresInterrupt?: boolean;
  requiresI2c?: boolean;
  requiresSpi?: boolean;
  requiresUart?: boolean;
  electricalNote: string;
}

export const GPIO_FUNCTIONS: GpioFunctionMeta[] = [
  { id: 'unassigned', label: 'Unassigned', category: 'Unassigned', defaultDirection: 'input', electricalNote: 'Pin left floating / unused.' },
  // Input
  { id: 'push_button', label: 'Push Button', category: 'Input', defaultDirection: 'input', electricalNote: 'Low-voltage dry contact to GND; use INPUT_PULLUP.' },
  { id: 'touch_input', label: 'Touch Input', category: 'Input', defaultDirection: 'input', electricalNote: 'Confirm capacitive module outputs 3.3V logic.' },
  { id: 'switch', label: 'Switch', category: 'Input', defaultDirection: 'input', electricalNote: 'Low-voltage dry contact only — never wire AC mains directly.' },
  { id: 'motion_sensor', label: 'Motion Sensor', category: 'Input', defaultDirection: 'input', requiresInterrupt: true, electricalNote: 'PIR/mmWave 3.3V output; level-shift if 5V.' },
  { id: 'temp_sensor', label: 'Temperature Sensor', category: 'Input', defaultDirection: 'bidirectional', electricalNote: 'OneWire needs 4.7kΩ pull-up; I2C sensors share SDA/SCL.' },
  { id: 'humidity_sensor', label: 'Humidity Sensor', category: 'Input', defaultDirection: 'bidirectional', electricalNote: 'Verify 3.3V supply compatibility.' },
  { id: 'float_sensor', label: 'Float Sensor', category: 'Input', defaultDirection: 'input', electricalNote: 'Low-voltage dry contact; debounce in firmware.' },
  { id: 'other_digital_input', label: 'Other Digital Input', category: 'Input', defaultDirection: 'input', electricalNote: '3.3V max logic input — never apply 5V directly.' },
  // Output
  { id: 'relay', label: 'Relay', category: 'Output', defaultDirection: 'output', electricalNote: 'Use opto-isolated relay module + flyback diode. Safe-boot OFF.' },
  { id: 'led', label: 'LED', category: 'Output', defaultDirection: 'output', electricalNote: 'Use 220Ω–330Ω series resistor to limit GPIO current.' },
  { id: 'status_led', label: 'Status LED', category: 'Output', defaultDirection: 'output', electricalNote: 'Use series resistor; check onboard RGB LED pins.' },
  { id: 'buzzer', label: 'Buzzer', category: 'Output', defaultDirection: 'output', electricalNote: 'Drive active/passive buzzer through NPN/MOSFET if >12mA.' },
  { id: 'external_driver', label: 'External Driver', category: 'Output', defaultDirection: 'output', electricalNote: 'Use logic-level MOSFET/transistor/opto-driver for inductive loads.' },
  { id: 'other_digital_output', label: 'Other Digital Output', category: 'Output', defaultDirection: 'output', electricalNote: '3.3V output; respect board max current per pin.' },
  // Advanced
  { id: 'pwm_output', label: 'PWM Output', category: 'Advanced', defaultDirection: 'output', requiresPwm: true, electricalNote: 'Hardware/software PWM capable pin required.' },
  { id: 'adc_input', label: 'ADC Input', category: 'Advanced', defaultDirection: 'input', requiresAdc: true, electricalNote: 'Analog input voltage must stay within MCU ADC range (max 3.3V / 1.0V on ESP8266).' },
  { id: 'uart', label: 'UART', category: 'Advanced', defaultDirection: 'bidirectional', requiresUart: true, electricalNote: 'Avoid UART0 boot pins for general peripherals.' },
  { id: 'i2c', label: 'I2C', category: 'Advanced', defaultDirection: 'bidirectional', requiresI2c: true, electricalNote: 'Requires 4.7kΩ pull-ups to 3.3V on SDA and SCL.' },
  { id: 'spi', label: 'SPI', category: 'Advanced', defaultDirection: 'bidirectional', requiresSpi: true, electricalNote: 'Never reuse internal Flash/PSRAM SPI bus pins.' },
  { id: 'interrupt_input', label: 'Interrupt Input', category: 'Advanced', defaultDirection: 'input', requiresInterrupt: true, electricalNote: 'Required for Zero-Cross Detection, encoders, or instant triggers.' },
  { id: 'custom_function', label: 'Custom Function', category: 'Advanced', defaultDirection: 'bidirectional', electricalNote: 'Document exact electrical interface and pull requirements.' },
];

export interface CustomGpioPinConfig {
  gpio: number;
  pinName: string;
  fn: GpioFunctionId;
  direction: 'input' | 'output' | 'bidirectional';
  ioMode: 'digital' | 'analog' | 'pwm' | 'bus' | 'interrupt';
  pullMode: 'none' | 'pullup' | 'pulldown';
  activeLevel: 'HIGH' | 'LOW';
  initialState: 'OFF' | 'ON' | 'FLOAT';
  safeBootState: 'OFF' | 'HOLD_SAFE' | 'INPUT';
  channelId: string;
  customLabel: string;
  logicVoltage: '3.3V' | '5V_shifted';
  externalDriverRequired: boolean;
  notes: string;
}

export interface CustomGpioProfile {
  schema: typeof CUSTOM_GPIO_PROFILE_SCHEMA;
  schema_version: typeof CUSTOM_GPIO_PROFILE_VERSION;
  id: string;
  name: string;
  boardId: string;
  boardRevision: string;
  pins: CustomGpioPinConfig[];
  updatedAt: string;
}

export interface GpioValidationMessage {
  gpio: number;
  severity: 'error' | 'warning';
  code: string;
  message: string;
}

export function createDefaultPinConfig(pin: GpioPinRecord): CustomGpioPinConfig {
  return {
    gpio: pin.gpio,
    pinName: pin.boardLabel ? `GPIO${pin.gpio} (${pin.boardLabel})` : `GPIO${pin.gpio}`,
    fn: 'unassigned',
    direction: pin.digitalOut ? 'output' : 'input',
    ioMode: 'digital',
    pullMode: 'none',
    activeLevel: 'HIGH',
    initialState: pin.digitalOut ? 'OFF' : 'FLOAT',
    safeBootState: pin.digitalOut ? 'OFF' : 'INPUT',
    channelId: '',
    customLabel: '',
    logicVoltage: '3.3V',
    externalDriverRequired: false,
    notes: '',
  };
}

export function createDefaultGpioProfile(board: McuBoardRegistryEntry, profileName?: string): CustomGpioProfile {
  return {
    schema: CUSTOM_GPIO_PROFILE_SCHEMA,
    schema_version: CUSTOM_GPIO_PROFILE_VERSION,
    id: `gprof-${board.id}-${Date.now().toString(36)}`,
    name: profileName || `${board.name} Default`,
    boardId: board.id,
    boardRevision: board.revision,
    pins: board.pinMap.map(createDefaultPinConfig),
    updatedAt: new Date().toISOString(),
  };
}

export function validateGpioProfile(
  board: McuBoardRegistryEntry,
  configs: CustomGpioPinConfig[],
): { valid: boolean; messages: GpioValidationMessage[] } {
  const messages: GpioValidationMessage[] = [];
  const pinLookup = new Map<number, GpioPinRecord>(board.pinMap.map((p) => [p.gpio, p]));
  const seenChannels = new Map<string, number>();

  for (const cfg of configs) {
    if (cfg.fn === 'unassigned') continue;

    const spec = pinLookup.get(cfg.gpio);
    if (!spec) {
      messages.push({
        gpio: cfg.gpio,
        severity: 'error',
        code: 'PIN_NOT_ON_BOARD',
        message: `GPIO${cfg.gpio} does not exist in ${board.name} verified pin map.`,
      });
      continue;
    }

    const fnMeta = GPIO_FUNCTIONS.find((f) => f.id === cfg.fn);

    // Reserved pins (Flash, PSRAM, native USB, UART0 boot)
    if (!spec.usable) {
      messages.push({
        gpio: cfg.gpio,
        severity: 'error',
        code: 'RESERVED_PIN',
        message: `GPIO${cfg.gpio} is reserved (${spec.role.replace('_', ' ')}): ${spec.note}`,
      });
    }

    // Boot strapping warning
    if (spec.strapping) {
      messages.push({
        gpio: cfg.gpio,
        severity: 'warning',
        code: 'STRAPPING_PIN',
        message: `GPIO${cfg.gpio} is a boot strapping pin. ${spec.strappingNote || 'External pulls may block flashing or boot.'}`,
      });
    }

    // Direction checks
    if ((cfg.direction === 'output' || cfg.direction === 'bidirectional') && !spec.digitalOut) {
      messages.push({
        gpio: cfg.gpio,
        severity: 'error',
        code: 'INPUT_ONLY_VIOLATION',
        message: `GPIO${cfg.gpio} is input-only on ${board.name} and cannot drive "${fnMeta?.label || cfg.fn}".`,
      });
    }
    if ((cfg.direction === 'input' || cfg.direction === 'bidirectional') && !spec.digitalIn) {
      messages.push({
        gpio: cfg.gpio,
        severity: 'error',
        code: 'OUTPUT_ONLY_VIOLATION',
        message: `GPIO${cfg.gpio} does not support digital input on ${board.name}.`,
      });
    }

    // Capability checks
    if ((fnMeta?.requiresPwm || cfg.ioMode === 'pwm') && !spec.pwm) {
      messages.push({
        gpio: cfg.gpio,
        severity: 'error',
        code: 'NO_PWM_SUPPORT',
        message: `GPIO${cfg.gpio} does not support PWM output on ${board.name}.`,
      });
    }
    if ((fnMeta?.requiresAdc || cfg.ioMode === 'analog') && !spec.adc) {
      messages.push({
        gpio: cfg.gpio,
        severity: 'error',
        code: 'NO_ADC_SUPPORT',
        message: `GPIO${cfg.gpio} does not support ADC input on ${board.name}.`,
      });
    }
    if (fnMeta?.requiresInterrupt && !spec.interrupt) {
      messages.push({
        gpio: cfg.gpio,
        severity: 'error',
        code: 'NO_INTERRUPT_SUPPORT',
        message: `GPIO${cfg.gpio} does not support interrupts on ${board.name}.`,
      });
    }
    if (fnMeta?.requiresI2c && !spec.i2cCapable) {
      messages.push({
        gpio: cfg.gpio,
        severity: 'warning',
        code: 'I2C_CHECK',
        message: `GPIO${cfg.gpio} is not flagged as standard I2C on ${board.name}.`,
      });
    }
    if (fnMeta?.requiresSpi && !spec.spiCapable) {
      messages.push({
        gpio: cfg.gpio,
        severity: 'warning',
        code: 'SPI_CHECK',
        message: `GPIO${cfg.gpio} is not flagged as standard SPI on ${board.name}.`,
      });
    }
    if (fnMeta?.requiresUart && !spec.uartCapable) {
      messages.push({
        gpio: cfg.gpio,
        severity: 'warning',
        code: 'UART_CHECK',
        message: `GPIO${cfg.gpio} is not flagged as standard UART on ${board.name}.`,
      });
    }

    // Electrical & safety validations
    if (cfg.logicVoltage === '5V_shifted') {
      messages.push({
        gpio: cfg.gpio,
        severity: 'warning',
        code: 'LEVEL_SHIFTER_REQUIRED',
        message: `GPIO${cfg.gpio} marked 5V interface — bidirectional level shifter or divider required for 3.3V MCU.`,
      });
    }
    if ((cfg.fn === 'relay' || cfg.fn === 'external_driver' || cfg.fn === 'buzzer') && cfg.initialState === 'ON') {
      messages.push({
        gpio: cfg.gpio,
        severity: 'warning',
        code: 'UNSAFE_INITIAL_ON',
        message: `GPIO${cfg.gpio} (${fnMeta?.label}) starts ON at boot. Recommended safe-boot state is OFF.`,
      });
    }
    if (board.familyGroup === 'ESP8266' && cfg.fn === 'adc_input' && spec.adcNote) {
      messages.push({
        gpio: cfg.gpio,
        severity: 'warning',
        code: 'ADC_VOLTAGE_LIMIT',
        message: `GPIO${cfg.gpio} (${spec.adcNote}). Do not exceed board voltage divider rating.`,
      });
    }

    // Duplicate channel assignment conflict detection
    const ch = cfg.channelId.trim().toLowerCase();
    if (ch) {
      if (seenChannels.has(ch)) {
        messages.push({
          gpio: cfg.gpio,
          severity: 'error',
          code: 'DUPLICATE_CHANNEL_ID',
          message: `Channel ID "${cfg.channelId}" is assigned to both GPIO${seenChannels.get(ch)} and GPIO${cfg.gpio}.`,
        });
      } else {
        seenChannels.set(ch, cfg.gpio);
      }
    }
  }

  return {
    valid: !messages.some((m) => m.severity === 'error'),
    messages,
  };
}

/**
 * Safely auto-assigns a requested list of functions to clean non-strapping pins first,
 * falling back to usable strapping pins only if necessary.
 */
export function autoAllocateGpioPins(
  board: McuBoardRegistryEntry,
  requests: Array<{ fn: GpioFunctionId; channelId: string; customLabel?: string }>,
): { pins: CustomGpioPinConfig[]; unassigned: string[] } {
  const configs = board.pinMap.map(createDefaultPinConfig);
  const usedGpios = new Set<number>();
  const unassigned: string[] = [];

  const sortedSpecs = [...board.pinMap].sort((a, b) => {
    const aScore = (a.usable ? 0 : 100) + (a.strapping ? 10 : 0);
    const bScore = (b.usable ? 0 : 100) + (b.strapping ? 10 : 0);
    return aScore - bScore || a.gpio - b.gpio;
  });

  for (const req of requests) {
    const meta = GPIO_FUNCTIONS.find((f) => f.id === req.fn);
    if (!meta || meta.id === 'unassigned') continue;

    const match = sortedSpecs.find((spec) => {
      if (!spec.usable || usedGpios.has(spec.gpio)) return false;
      if ((meta.defaultDirection === 'output' || meta.defaultDirection === 'bidirectional') && !spec.digitalOut) return false;
      if ((meta.defaultDirection === 'input' || meta.defaultDirection === 'bidirectional') && !spec.digitalIn) return false;
      if (meta.requiresPwm && !spec.pwm) return false;
      if (meta.requiresAdc && !spec.adc) return false;
      if (meta.requiresInterrupt && !spec.interrupt) return false;
      return true;
    });

    if (!match) {
      unassigned.push(`${req.channelId || req.fn}`);
      continue;
    }

    usedGpios.add(match.gpio);
    const idx = configs.findIndex((c) => c.gpio === match.gpio);
    if (idx >= 0) {
      configs[idx] = {
        ...configs[idx],
        fn: req.fn,
        direction: meta.defaultDirection,
        ioMode: meta.requiresPwm ? 'pwm' : meta.requiresAdc ? 'analog' : meta.requiresInterrupt ? 'interrupt' : 'digital',
        pullMode: req.fn === 'push_button' || req.fn === 'switch' || req.fn === 'float_sensor' ? 'pullup' : 'none',
        activeLevel: req.fn === 'relay' || req.fn === 'push_button' ? 'LOW' : 'HIGH',
        initialState: meta.defaultDirection === 'output' ? 'OFF' : 'FLOAT',
        safeBootState: meta.defaultDirection === 'output' ? 'OFF' : 'INPUT',
        channelId: req.channelId,
        customLabel: req.customLabel || meta.label,
        externalDriverRequired: req.fn === 'relay' || req.fn === 'external_driver' || req.fn === 'buzzer',
      };
    }
  }

  return { pins: configs, unassigned };
}

export function exportGpioProfileJson(profile: CustomGpioProfile): string {
  return JSON.stringify(profile, null, 2);
}

export function importGpioProfileJson(rawJson: string): {
  valid: boolean;
  error?: string;
  profile?: CustomGpioProfile;
} {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawJson) as Record<string, unknown>;
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : 'Invalid JSON.' };
  }
  if ('binary_base64' in parsed || 'firmware_blob' in parsed) {
    return { valid: false, error: 'Binary payloads are not permitted in GPIO profile JSON.' };
  }
  if (typeof parsed.boardId !== 'string' || !Array.isArray(parsed.pins)) {
    return { valid: false, error: 'Invalid GPIO profile: missing boardId or pins array.' };
  }
  return {
    valid: true,
    profile: {
      schema: CUSTOM_GPIO_PROFILE_SCHEMA,
      schema_version: CUSTOM_GPIO_PROFILE_VERSION,
      id: typeof parsed.id === 'string' && parsed.id ? parsed.id : `gprof-imp-${Date.now().toString(36)}`,
      name: typeof parsed.name === 'string' && parsed.name ? parsed.name : 'Imported GPIO Profile',
      boardId: parsed.boardId,
      boardRevision: typeof parsed.boardRevision === 'string' ? parsed.boardRevision : 'Rev 1.0',
      pins: parsed.pins as CustomGpioPinConfig[],
      updatedAt: new Date().toISOString(),
    },
  };
}
