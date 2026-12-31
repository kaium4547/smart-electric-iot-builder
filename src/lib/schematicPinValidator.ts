import { MCU_COMPATIBILITY_REGISTRY } from '../data/mcuCompatibilityRegistry';
import { McuBoardRegistryEntry } from './mcuRegistrySchema';

export type PinFunctionKind =
  | 'relay_output'
  | 'button_input_pullup'
  | 'status_led'
  | 'power_rail'
  | 'ground'
  | 'sensor'
  | 'custom_io';

export type PinAuditSeverity = 'pass' | 'warning' | 'error';

export interface SchematicPinEntry {
  id: string;
  label: string;
  mcuPinLabel: string;
  gpio: number | null;
  componentName: string;
  kind: PinFunctionKind;
  electricalLogic: 'active_low' | 'active_high' | 'input_pullup' | 'power_5v' | 'power_3v3' | 'gnd' | 'na';
  resistorOhms?: number;
  voltageLevel: '3.3V' | '5V' | '0V' | 'verify';
  notes: string;
}

export interface SchematicPowerPlan {
  powerSource: string;
  inputVoltageNote: string;
  regulatedOutput: '5V' | '3.3V';
  commonGroundConnected: boolean;
  usbBackfeedProtection: boolean;
  relayDriverIsolation: boolean;
  mainsFuseAndEnclosureConfirmed: boolean;
}

export interface SchematicProjectProfile {
  id: string;
  name: string;
  boardProfileId: string;
  sourceReference: string;
  isProvisional: boolean;
  power: SchematicPowerPlan;
  pins: SchematicPinEntry[];
}

export interface PinAuditFinding {
  entryId: string;
  gpio: number | null;
  componentName: string;
  severity: PinAuditSeverity;
  code: string;
  message: string;
  recommendation: string;
}

export interface SchematicAuditReport {
  board: McuBoardRegistryEntry | null;
  overallStatus: 'provisional_pass' | 'warnings_present' | 'conflicts_found';
  errorCount: number;
  warningCount: number;
  passCount: number;
  findings: PinAuditFinding[];
  safetyChecklist: Array<{ id: string; severity: PinAuditSeverity; title: string; detail: string }>;
  safetyApprovalGranted: false;
  safetyDisclaimer: string;
}

export const ESP32S3_PROVISIONAL_PROJECT_ID = 'esp32s3-xl1509-4ch-provisional';

export function createProvisionalEsp32S3Profile(): SchematicProjectProfile {
  return {
    id: ESP32S3_PROVISIONAL_PROJECT_ID,
    name: 'ESP32-S3 N16R8 4-Relay XL1509 Prototype (Proposed)',
    boardProfileId: 'esp32-s3-n16r8-board',
    sourceReference: 'EasyEDA manual reference (NOT verified final pinout)',
    isProvisional: true,
    power: {
      powerSource: 'XL1509 regulated 5V output',
      inputVoltageNote: 'Confirm XL1509 Vin margin, inductor rating, output capacitor ripple, and thermal dissipation.',
      regulatedOutput: '5V',
      commonGroundConnected: true,
      usbBackfeedProtection: false,
      relayDriverIsolation: false,
      mainsFuseAndEnclosureConfirmed: false,
    },
    pins: [
      { id: 'pwr-5v', label: '5V Rail', mcuPinLabel: '5V', gpio: null, componentName: 'XL1509 5V output', kind: 'power_rail', electricalLogic: 'power_5v', voltageLevel: '5V', notes: 'Add Schottky diode or jumper to prevent USB 5V backfeeding.' },
      { id: 'pwr-gnd', label: 'Common GND', mcuPinLabel: 'GND', gpio: null, componentName: 'Common GND', kind: 'ground', electricalLogic: 'gnd', voltageLevel: '0V', notes: 'Star/common reference ground between XL1509, ESP32-S3, buttons, LED, and relay logic side.' },
      { id: 'p-r1', label: 'Relay IN1', mcuPinLabel: 'GPIO0', gpio: 0, componentName: 'Relay IN1', kind: 'relay_output', electricalLogic: 'active_low', voltageLevel: '3.3V', notes: 'Proposed connection — strapping pin audit required.' },
      { id: 'p-r2', label: 'Relay IN2', mcuPinLabel: 'GPIO1', gpio: 1, componentName: 'Relay IN2', kind: 'relay_output', electricalLogic: 'active_low', voltageLevel: '3.3V', notes: 'Active-LOW preferred if optically isolated & 3.3V compatible.' },
      { id: 'p-r3', label: 'Relay IN3', mcuPinLabel: 'GPIO2', gpio: 2, componentName: 'Relay IN3', kind: 'relay_output', electricalLogic: 'active_low', voltageLevel: '3.3V', notes: 'Active-LOW preferred if optically isolated & 3.3V compatible.' },
      { id: 'p-r4', label: 'Relay IN4', mcuPinLabel: 'GPIO3', gpio: 3, componentName: 'Relay IN4', kind: 'relay_output', electricalLogic: 'active_low', voltageLevel: '3.3V', notes: 'Proposed connection — JTAG strapping pin audit required.' },
      { id: 'p-b1', label: 'Button 1', mcuPinLabel: 'GPIO4', gpio: 4, componentName: 'Button 1 to GND', kind: 'button_input_pullup', electricalLogic: 'input_pullup', voltageLevel: '3.3V', notes: 'Internal INPUT_PULLUP; momentary switch pulls LOW to GND.' },
      { id: 'p-b2', label: 'Button 2', mcuPinLabel: 'GPIO5', gpio: 5, componentName: 'Button 2 to GND', kind: 'button_input_pullup', electricalLogic: 'input_pullup', voltageLevel: '3.3V', notes: 'Internal INPUT_PULLUP; momentary switch pulls LOW to GND.' },
      { id: 'p-b3', label: 'Button 3', mcuPinLabel: 'GPIO6', gpio: 6, componentName: 'Button 3 to GND', kind: 'button_input_pullup', electricalLogic: 'input_pullup', voltageLevel: '3.3V', notes: 'Internal INPUT_PULLUP; momentary switch pulls LOW to GND.' },
      { id: 'p-b4', label: 'Button 4', mcuPinLabel: 'GPIO7', gpio: 7, componentName: 'Button 4 to GND', kind: 'button_input_pullup', electricalLogic: 'input_pullup', voltageLevel: '3.3V', notes: 'Internal INPUT_PULLUP; momentary switch pulls LOW to GND.' },
      { id: 'p-led', label: 'Status LED', mcuPinLabel: 'GPIO8', gpio: 8, componentName: '220Ω resistor → LED → GND', kind: 'status_led', electricalLogic: 'active_high', resistorOhms: 220, voltageLevel: '3.3V', notes: 'External LED only. Do NOT assume GPIO8 is the onboard LED.' },
    ],
  };
}

export function createSaferEsp32S3Alternative(base: SchematicProjectProfile): SchematicProjectProfile {
  return {
    ...base,
    name: 'ESP32-S3 N16R8 4-Relay XL1509 Prototype (Safer Alternative)',
    isProvisional: true,
    sourceReference: 'Proposed safer alternative — confirm PCB silkscreen & bench test before final EasyEDA layout',
    pins: [
      { id: 'pwr-5v', label: '5V Rail', mcuPinLabel: '5V', gpio: null, componentName: 'XL1509 5V output (via Schottky diode)', kind: 'power_rail', electricalLogic: 'power_5v', voltageLevel: '5V', notes: 'Prevents USB backfeed into XL1509.' },
      { id: 'pwr-gnd', label: 'Common GND', mcuPinLabel: 'GND', gpio: null, componentName: 'Common GND', kind: 'ground', electricalLogic: 'gnd', voltageLevel: '0V', notes: 'Common logic ground reference.' },
      { id: 'p-r1', label: 'Relay IN1', mcuPinLabel: 'GPIO4', gpio: 4, componentName: 'Relay IN1', kind: 'relay_output', electricalLogic: 'active_low', voltageLevel: '3.3V', notes: 'Non-strapping general I/O; add 10kΩ pull-up for OFF-at-boot.' },
      { id: 'p-r2', label: 'Relay IN2', mcuPinLabel: 'GPIO5', gpio: 5, componentName: 'Relay IN2', kind: 'relay_output', electricalLogic: 'active_low', voltageLevel: '3.3V', notes: 'Non-strapping general I/O; add 10kΩ pull-up for OFF-at-boot.' },
      { id: 'p-r3', label: 'Relay IN3', mcuPinLabel: 'GPIO6', gpio: 6, componentName: 'Relay IN3', kind: 'relay_output', electricalLogic: 'active_low', voltageLevel: '3.3V', notes: 'Non-strapping general I/O; add 10kΩ pull-up for OFF-at-boot.' },
      { id: 'p-r4', label: 'Relay IN4', mcuPinLabel: 'GPIO7', gpio: 7, componentName: 'Relay IN4', kind: 'relay_output', electricalLogic: 'active_low', voltageLevel: '3.3V', notes: 'Non-strapping general I/O; add 10kΩ pull-up for OFF-at-boot.' },
      { id: 'p-b1', label: 'Button 1', mcuPinLabel: 'GPIO10', gpio: 10, componentName: 'Button 1 to GND', kind: 'button_input_pullup', electricalLogic: 'input_pullup', voltageLevel: '3.3V', notes: 'Non-strapping general I/O with internal INPUT_PULLUP.' },
      { id: 'p-b2', label: 'Button 2', mcuPinLabel: 'GPIO11', gpio: 11, componentName: 'Button 2 to GND', kind: 'button_input_pullup', electricalLogic: 'input_pullup', voltageLevel: '3.3V', notes: 'Non-strapping general I/O with internal INPUT_PULLUP.' },
      { id: 'p-b3', label: 'Button 3', mcuPinLabel: 'GPIO12', gpio: 12, componentName: 'Button 3 to GND', kind: 'button_input_pullup', electricalLogic: 'input_pullup', voltageLevel: '3.3V', notes: 'Non-strapping general I/O with internal INPUT_PULLUP.' },
      { id: 'p-b4', label: 'Button 4', mcuPinLabel: 'GPIO13', gpio: 13, componentName: 'Button 4 to GND', kind: 'button_input_pullup', electricalLogic: 'input_pullup', voltageLevel: '3.3V', notes: 'Non-strapping general I/O with internal INPUT_PULLUP.' },
      { id: 'p-led', label: 'Status LED', mcuPinLabel: 'GPIO21', gpio: 21, componentName: '220Ω resistor → external LED → GND', kind: 'status_led', electricalLogic: 'active_high', resistorOhms: 220, voltageLevel: '3.3V', notes: 'External LED on safe GPIO21; leaves GPIO8/GPIO9 free for I2C SDA/SCL.' },
    ],
  };
}

export function auditSchematicProfile(profile: SchematicProjectProfile): SchematicAuditReport {
  const board = MCU_COMPATIBILITY_REGISTRY.find((b) => b.id === profile.boardProfileId) ?? null;
  const findings: PinAuditFinding[] = [];
  const usedGpios = new Map<number, string>();

  const hasCommonGnd =
    profile.power.commonGroundConnected ||
    profile.pins.some((p) => p.kind === 'ground');

  if (!hasCommonGnd) {
    findings.push({
      entryId: 'power-gnd',
      gpio: null,
      componentName: 'Common GND',
      severity: 'error',
      code: 'MISSING_COMMON_GND',
      message: 'No Common GND connection confirmed between power supply, MCU, buttons, and relay logic input.',
      recommendation: 'Connect all low-voltage reference grounds together (keep mains high-voltage isolated).',
    });
  }

  for (const entry of profile.pins) {
    if (entry.kind === 'power_rail' || entry.kind === 'ground') {
      continue;
    }

    if (entry.gpio === null) {
      findings.push({
        entryId: entry.id,
        gpio: null,
        componentName: entry.componentName,
        severity: 'warning',
        code: 'UNASSIGNED_GPIO',
        message: `${entry.componentName} has no GPIO number assigned.`,
        recommendation: 'Assign a verified GPIO from the selected board pin map.',
      });
      continue;
    }

    // Duplicate GPIO check
    const prevOwner = usedGpios.get(entry.gpio);
    if (prevOwner) {
      findings.push({
        entryId: entry.id,
        gpio: entry.gpio,
        componentName: entry.componentName,
        severity: 'error',
        code: 'DUPLICATE_GPIO',
        message: `GPIO${entry.gpio} is assigned to both "${prevOwner}" and "${entry.componentName}".`,
        recommendation: 'Assign a unique GPIO to each peripheral signal.',
      });
    } else {
      usedGpios.set(entry.gpio, entry.componentName);
    }

    // Voltage level compatibility (ESP32/ESP8266 are 3.3V only)
    if (entry.voltageLevel === '5V') {
      findings.push({
        entryId: entry.id,
        gpio: entry.gpio,
        componentName: entry.componentName,
        severity: 'error',
        code: 'GPIO_NOT_5V_TOLERANT',
        message: `GPIO${entry.gpio} (${entry.componentName}) is marked 5V. ESP32/ESP8266 GPIOs are 3.3V logic only and NOT 5V tolerant.`,
        recommendation: 'Use a 3.3V-compatible opto-isolated relay input, transistor driver, or bidirectional level shifter.',
      });
    }

    const pinRecord = board?.pinMap.find((p) => p.gpio === entry.gpio);
    if (!board) {
      findings.push({
        entryId: entry.id,
        gpio: entry.gpio,
        componentName: entry.componentName,
        severity: 'warning',
        code: 'UNKNOWN_BOARD_PROFILE',
        message: `Board profile "${profile.boardProfileId}" not found in MCU Compatibility Registry.`,
        recommendation: 'Select a valid board profile from the registry.',
      });
      continue;
    }

    if (!pinRecord) {
      findings.push({
        entryId: entry.id,
        gpio: entry.gpio,
        componentName: entry.componentName,
        severity: 'error',
        code: 'GPIO_NOT_IN_BOARD_MAP',
        message: `GPIO${entry.gpio} does not exist or is unverified on ${board.name}.`,
        recommendation: 'Do not guess pinouts. Check the exact board schematic/silkscreen.',
      });
      continue;
    }

    if (pinRecord.role === 'usb_native' || pinRecord.role === 'uart0_boot') {
      findings.push({
        entryId: entry.id,
        gpio: entry.gpio,
        componentName: entry.componentName,
        severity: 'error',
        code: 'USB_OR_UART_CONFLICT',
        message: `GPIO${entry.gpio} conflicts with ${pinRecord.role}: ${pinRecord.note}`,
        recommendation: 'Leave native USB (D-/D+) and UART0 programming pins dedicated to flashing/debugging.',
      });
      continue;
    }

    if (!pinRecord.usable || pinRecord.role === 'flash_reserved' || pinRecord.role === 'psram_reserved') {
      findings.push({
        entryId: entry.id,
        gpio: entry.gpio,
        componentName: entry.componentName,
        severity: 'error',
        code: pinRecord.role === 'psram_reserved' ? 'PSRAM_RESERVED' : pinRecord.role === 'flash_reserved' ? 'FLASH_RESERVED' : 'PIN_UNUSABLE',
        message: `GPIO${entry.gpio} is reserved/unusable on ${board.name} (${pinRecord.role}): ${pinRecord.note}`,
        recommendation: 'Move this signal to a verified general I/O pin.',
      });
      continue;
    }

    // Output capability check for relays & LEDs
    if ((entry.kind === 'relay_output' || entry.kind === 'status_led') && !pinRecord.digitalOut) {
      findings.push({
        entryId: entry.id,
        gpio: entry.gpio,
        componentName: entry.componentName,
        severity: 'error',
        code: 'INPUT_ONLY_PIN_FOR_OUTPUT',
        message: `GPIO${entry.gpio} is input-only and cannot drive "${entry.componentName}".`,
        recommendation: 'Select a digital output-capable GPIO.',
      });
    }

    // Strapping / boot pin validation
    if (pinRecord.strapping) {
      findings.push({
        entryId: entry.id,
        gpio: entry.gpio,
        componentName: entry.componentName,
        severity: entry.kind === 'relay_output' ? 'error' : 'warning',
        code: 'BOOT_STRAPPING_CONFLICT',
        message: `GPIO${entry.gpio} (${entry.componentName}) is a strapping pin on ${board.name}: ${pinRecord.strappingNote || pinRecord.note}`,
        recommendation:
          entry.gpio === 0
            ? 'Move Relay IN1 off GPIO0 (BOOT). Driving a relay circuit on GPIO0 risks entering Download Mode on power-up or chattering relays.'
            : entry.gpio === 3
              ? 'Move Relay IN4 off GPIO3 (JTAG strapping). External loading on reset can affect boot/JTAG selection.'
              : 'Avoid driving relays from strapping pins; prefer GPIO4–GPIO7 or GPIO10–GPIO13.',
      });
    }

    // Relay boot-state & active-low warning
    if (entry.kind === 'relay_output' && !pinRecord.strapping) {
      findings.push({
        entryId: entry.id,
        gpio: entry.gpio,
        componentName: entry.componentName,
        severity: 'warning',
        code: 'RELAY_BOOT_STATE_CHECK',
        message: `Relay output on GPIO${entry.gpio} (${entry.electricalLogic === 'active_low' ? 'Active-LOW' : 'Active-HIGH'}): confirm relay stays OFF during MCU reset/floating boot.`,
        recommendation:
          entry.electricalLogic === 'active_low'
            ? 'Ensure module has a pull-up to 3.3V (never drive coil directly) and initialize digitalWrite(pin, HIGH) before pinMode(pin, OUTPUT).'
            : 'Add a 10kΩ pull-down resistor on the driver transistor/opto input so relay stays OFF on boot.',
      });
    }

    // ESP32-S3 GPIO8 onboard LED misconception check
    if (board.id === 'esp32-s3-n16r8-board' && entry.kind === 'status_led' && entry.gpio === 8) {
      findings.push({
        entryId: entry.id,
        gpio: entry.gpio,
        componentName: entry.componentName,
        severity: 'warning',
        code: 'DO_NOT_ASSUME_ONBOARD_LED_GPIO8',
        message: 'Do NOT assume GPIO8 is the onboard LED on ESP32-S3 N16R8. DevKitC-1 boards typically use GPIO48 (v1.0) or GPIO38 (v1.1) for WS2812 RGB; GPIO8 is also the Smart Electric default I2C SDA pin.',
        recommendation: 'Treat GPIO8 as an external LED only (or move external LED to GPIO21 to leave GPIO8/GPIO9 free for I2C).',
      });
    }

    // LED series resistor check
    if (entry.kind === 'status_led') {
      if (!entry.resistorOhms || entry.resistorOhms < 150) {
        findings.push({
          entryId: entry.id,
          gpio: entry.gpio,
          componentName: entry.componentName,
          severity: 'warning',
          code: 'LED_RESISTOR_CHECK',
          message: `Status LED on GPIO${entry.gpio} lacks a verified >=220Ω current-limiting resistor.`,
          recommendation: 'Add a 220Ω–470Ω series resistor to limit GPIO current (~4–6mA at 3.3V).',
        });
      }
    }

    if (!pinRecord.strapping && entry.kind === 'button_input_pullup') {
      findings.push({
        entryId: entry.id,
        gpio: entry.gpio,
        componentName: entry.componentName,
        severity: 'pass',
        code: 'BUTTON_PULLUP_OK',
        message: `GPIO${entry.gpio} is a safe general I/O pin for "${entry.componentName}" using internal INPUT_PULLUP.`,
        recommendation: 'Add software debounce (25–50ms) and optional 100nF hardware debounce capacitor for noisy mains environments.',
      });
    } else if (!pinRecord.strapping && entry.kind === 'status_led' && !(board.id === 'esp32-s3-n16r8-board' && entry.gpio === 8)) {
      findings.push({
        entryId: entry.id,
        gpio: entry.gpio,
        componentName: entry.componentName,
        severity: 'pass',
        code: 'LED_PIN_OK',
        message: `GPIO${entry.gpio} is safe for external Status LED with ${entry.resistorOhms ?? 220}Ω resistor.`,
        recommendation: 'Verify LED anode/cathode polarity on your EasyEDA footprint.',
      });
    }
  }

  const safetyChecklist: SchematicAuditReport['safetyChecklist'] = [
    {
      id: 'logic-3v3',
      severity: 'warning',
      title: '3.3V Logic Only (NOT 5V Tolerant)',
      detail: 'Verify relay module IN1–IN4 optocoupler/transistor inputs trigger cleanly at 3.3V and never feed 5V back into ESP32 GPIOs.',
    },
    {
      id: 'no-direct-coil',
      severity: 'warning',
      title: 'Never Drive Relay Coils Directly from GPIO',
      detail: 'Use NPN/MOSFET driver with flyback diode or a properly isolated relay driver module.',
    },
    {
      id: 'xl1509',
      severity: 'warning',
      title: 'XL1509 5V Regulator & Thermal Margin',
      detail: 'Confirm input voltage rating, inductor saturation current, output ripple capacitance, and PCB copper heatsink area under full 4-relay + Wi-Fi peak load.',
    },
    {
      id: 'usb-backfeed',
      severity: profile.power.usbBackfeedProtection ? 'pass' : 'warning',
      title: 'USB vs External 5V Backfeeding Protection',
      detail: 'Never connect external XL1509 5V directly in parallel with PC USB 5V without a Schottky diode / OR-ing protection or power jumper.',
    },
    {
      id: 'mains-isolation',
      severity: profile.power.mainsFuseAndEnclosureConfirmed ? 'pass' : 'error',
      title: 'Mains AC Safety & Isolation',
      detail: 'For 220–240V AC loads: include fuse, MOV surge protection, creepage/clearance slots, isolated enclosure, and licensed electrical inspection. Software validation is NOT electrical safety approval.',
    },
  ];

  const errorCount = findings.filter((f) => f.severity === 'error').length;
  const warningCount = findings.filter((f) => f.severity === 'warning').length;
  const passCount = findings.filter((f) => f.severity === 'pass').length;

  return {
    board,
    overallStatus: errorCount > 0 ? 'conflicts_found' : warningCount > 0 ? 'warnings_present' : 'provisional_pass',
    errorCount,
    warningCount,
    passCount,
    findings,
    safetyChecklist,
    safetyApprovalGranted: false,
    safetyDisclaimer:
      'Software validation assists schematic review only. It is NOT an electrical safety certification or final PCB approval.',
  };
}

/**
 * Parses a structured CSV pin-mapping table exported manually from EasyEDA or Excel.
 * Expected header columns: label,gpio,component,kind,logic,voltage,resistor_ohms,notes
 * Note: Does NOT claim to parse proprietary EasyEDA binary/zipped schematic files.
 */
export function parseEasyEdaPinCsv(csvText: string): { entries: SchematicPinEntry[]; error?: string } {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
  if (lines.length < 2) {
    return { entries: [], error: 'CSV must include a header row and at least one pin row.' };
  }
  const header = lines[0].toLowerCase().split(',').map((h) => h.trim());
  const idx = (name: string) => header.indexOf(name);
  const labelIdx = idx('label');
  const gpioIdx = idx('gpio');
  const compIdx = idx('component');
  if (labelIdx === -1 || compIdx === -1) {
    return {
      entries: [],
      error: 'CSV header must contain at least "label" and "component" columns (optional: gpio, kind, logic, voltage, resistor_ohms, notes).',
    };
  }

  const validKinds: PinFunctionKind[] = [
    'relay_output',
    'button_input_pullup',
    'status_led',
    'power_rail',
    'ground',
    'sensor',
    'custom_io',
  ];

  const entries: SchematicPinEntry[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split(',').map((c) => c.trim());
    const label = cols[labelIdx] || `Pin ${i}`;
    const rawGpio = gpioIdx >= 0 ? cols[gpioIdx] : '';
    const parsedGpio =
      rawGpio !== '' && /^-?\d+$/.test(rawGpio) ? Number.parseInt(rawGpio, 10) : null;
    const rawKind = (idx('kind') >= 0 ? cols[idx('kind')] : 'custom_io') as PinFunctionKind;
    const kind = validKinds.includes(rawKind) ? rawKind : 'custom_io';
    const rawRes = idx('resistor_ohms') >= 0 ? cols[idx('resistor_ohms')] : '';
    const resistorOhms = rawRes && /^\d+$/.test(rawRes) ? Number.parseInt(rawRes, 10) : undefined;
    const rawVoltage = idx('voltage') >= 0 ? cols[idx('voltage')] : '3.3V';
    const voltageLevel: SchematicPinEntry['voltageLevel'] =
      rawVoltage === '5V' || rawVoltage === '0V' || rawVoltage === '3.3V' ? rawVoltage : 'verify';
    const rawLogic = idx('logic') >= 0 ? cols[idx('logic')] : 'na';
    const electricalLogic: SchematicPinEntry['electricalLogic'] =
      rawLogic === 'active_low' ||
      rawLogic === 'active_high' ||
      rawLogic === 'input_pullup' ||
      rawLogic === 'power_5v' ||
      rawLogic === 'power_3v3' ||
      rawLogic === 'gnd'
        ? rawLogic
        : 'na';

    entries.push({
      id: `csv-${i}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '')}`,
      label,
      mcuPinLabel: parsedGpio !== null ? `GPIO${parsedGpio}` : label,
      gpio: parsedGpio,
      componentName: cols[compIdx] || label,
      kind,
      electricalLogic,
      resistorOhms,
      voltageLevel,
      notes: idx('notes') >= 0 ? cols[idx('notes')] || '' : 'Imported from structured CSV',
    });
  }

  return { entries };
}

export function generateSchematicBom(profile: SchematicProjectProfile): Array<{ part: string; qty: number; notes: string }> {
  const relays = profile.pins.filter((p) => p.kind === 'relay_output').length;
  const buttons = profile.pins.filter((p) => p.kind === 'button_input_pullup').length;
  const leds = profile.pins.filter((p) => p.kind === 'status_led').length;
  const bom: Array<{ part: string; qty: number; notes: string }> = [
    { part: profile.boardProfileId, qty: 1, notes: 'Verify exact PCB pinout & silkscreen before soldering.' },
    { part: profile.power.powerSource || 'Regulated 5V Buck Supply', qty: 1, notes: 'Check thermal & ripple margins.' },
  ];
  if (relays > 0) {
    bom.push({ part: `Isolated Relay Channel (3.3V-compatible input)`, qty: relays, notes: 'Never drive coils directly from GPIO.' });
  }
  if (buttons > 0) {
    bom.push({ part: 'Momentary Tactile Switch (to GND)', qty: buttons, notes: 'Configured as INPUT_PULLUP.' });
  }
  if (leds > 0) {
    bom.push({ part: 'Indicator LED + 220Ω Series Resistor', qty: leds, notes: 'External status LED (~5.9mA at 3.3V).' });
  }
  bom.push({ part: 'Schottky Diode (1N5819 / SS14)', qty: 1, notes: 'Recommended to prevent USB ↔ external 5V backfeeding.' });
  bom.push({ part: 'Fuse + MOV Surge Protection + Isolated Enclosure', qty: 1, notes: 'Required before connecting AC mains loads.' });
  return bom;
}

export const SAMPLE_EASYEDA_CSV = `label,gpio,component,kind,logic,voltage,resistor_ohms,notes
Relay IN1,0,Relay IN1,relay_output,active_low,3.3V,,Proposed pin (boot strapping conflict expected)
Relay IN2,1,Relay IN2,relay_output,active_low,3.3V,,General I/O
Relay IN3,2,Relay IN3,relay_output,active_low,3.3V,,General I/O
Relay IN4,3,Relay IN4,relay_output,active_low,3.3V,,Proposed pin (JTAG strapping conflict expected)
Button 1,4,Button 1 to GND,button_input_pullup,input_pullup,3.3V,,INPUT_PULLUP
Button 2,5,Button 2 to GND,button_input_pullup,input_pullup,3.3V,,INPUT_PULLUP
Button 3,6,Button 3 to GND,button_input_pullup,input_pullup,3.3V,,INPUT_PULLUP
Button 4,7,Button 4 to GND,button_input_pullup,input_pullup,3.3V,,INPUT_PULLUP
Status LED,8,220Ω resistor -> LED -> GND,status_led,active_high,3.3V,220,External LED (do not assume onboard)`;
