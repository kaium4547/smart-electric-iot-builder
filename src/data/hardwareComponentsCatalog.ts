export type HardwareComponentCategory =
  | 'relay_module'
  | 'triac_driver'
  | 'zero_cross_detector'
  | 'gpio_expander'
  | 'touch_controller'
  | 'sensor'
  | 'manual_switch'
  | 'power_supply'
  | 'voltage_regulator'
  | 'protection_module'
  | 'connector';

export type ComponentCompatibility = 'verified' | 'partially_verified' | 'untested' | 'unsupported';
export type IsolationType = 'none' | 'optocoupler' | 'galvanic_coil' | 'relay_contact' | 'transformer';

export interface HardwareComponentSpec {
  id: string;
  model: string;
  category: HardwareComponentCategory;
  voltageReq: string;
  interfaceType: string;
  inputReq: string;
  outputReq: string;
  isolationType: IsolationType;
  typicalCurrentMa?: number;
  maxChannels?: number;
  compatibilityStatus: ComponentCompatibility;
  note: string;
}

export const COMPONENT_CATEGORY_LABELS: Record<HardwareComponentCategory, string> = {
  relay_module: 'Relay Module',
  triac_driver: 'TRIAC Driver',
  zero_cross_detector: 'Zero-Cross Detector',
  gpio_expander: 'GPIO Expander',
  touch_controller: 'Touch Controller',
  sensor: 'Sensor Module',
  manual_switch: 'Manual Switch',
  power_supply: 'Power Supply',
  voltage_regulator: 'Voltage Regulator',
  protection_module: 'Protection Module',
  connector: 'Connector / Terminal',
};

export const HARDWARE_COMPONENTS_CATALOG: HardwareComponentSpec[] = [
  // Relay Modules
  {
    id: 'relay-opto-5v-4ch',
    model: 'Opto-Isolated 5V Relay Module (SRD-05VDC-SL-C, 3.3V Trigger)',
    category: 'relay_module',
    voltageReq: '5V DC coil / 3.3V logic trigger',
    interfaceType: 'Digital GPIO (active-low or active-high)',
    inputReq: '1 digital output per channel (~5–15 mA opto input)',
    outputReq: 'Dry contact SPDT (check derated inductive load rating)',
    isolationType: 'optocoupler',
    typicalCurrentMa: 75,
    maxChannels: 4,
    compatibilityStatus: 'verified',
    note: 'Verify trigger jumper supports 3.3V MCU logic cleanly before driving AC loads.',
  },
  {
    id: 'ssr-g3mb-202p',
    model: 'OMRON G3MB-202P AC Solid-State Relay (Zero-Cross)',
    category: 'relay_module',
    voltageReq: '5V DC input / 100–240V AC output (resistive)',
    interfaceType: 'Digital GPIO via transistor/opto driver',
    inputReq: '1 digital output per channel',
    outputReq: 'Zero-cross SSR (not suited for inductive phase-angle fan dimming)',
    isolationType: 'optocoupler',
    typicalCurrentMa: 15,
    compatibilityStatus: 'partially_verified',
    note: 'Confirm snubber and heat dissipation for inductive loads; do not use for phase-angle dimming.',
  },
  {
    id: 'contactor-din-ac230',
    model: 'AC Contactor (230V Coil, driven via Relay Interface)',
    category: 'relay_module',
    voltageReq: 'Coil switched via isolated pilot relay',
    interfaceType: 'Pilot relay contact (never direct GPIO)',
    inputReq: '1 isolated relay channel',
    outputReq: 'Heavy-duty motor / pump switching contacts',
    isolationType: 'galvanic_coil',
    typicalCurrentMa: 0,
    compatibilityStatus: 'verified',
    note: 'Recommended for water pumps and high-inrush inductive motor loads.',
  },

  // TRIAC Drivers
  {
    id: 'triac-moc3021-bta16',
    model: 'MOC3021 Random-Phase Opto-TRIAC + BTA16-600B + RC Snubber',
    category: 'triac_driver',
    voltageReq: '3.3V logic via current-limiting resistor (isolated AC side)',
    interfaceType: 'Digital GPIO / Hardware Timer Pulse',
    inputReq: '1 timer-driven output per fan/dimmer channel',
    outputReq: 'Isolated AC phase-angle gate drive',
    isolationType: 'optocoupler',
    typicalCurrentMa: 15,
    compatibilityStatus: 'partially_verified',
    note: 'Requires random-phase optocoupler (MOC3021/3023/3052), NEVER zero-cross MOC3041/3063 for phase-angle control. Bench-test motor compatibility.',
  },
  {
    id: 'triac-moc3052-bt136',
    model: 'MOC3052 Random-Phase Opto-TRIAC + BT136 + Snubber',
    category: 'triac_driver',
    voltageReq: '3.3V logic via series resistor (isolated AC side)',
    interfaceType: 'Digital GPIO / Hardware Timer Pulse',
    inputReq: '1 timer-driven output per channel',
    outputReq: 'Isolated AC phase-angle gate drive (lower power rating than BTA16)',
    isolationType: 'optocoupler',
    typicalCurrentMa: 10,
    compatibilityStatus: 'partially_verified',
    note: 'Confirm snubber network and heatsink for ceiling fan inductive loads.',
  },

  // Zero-Cross Detector
  {
    id: 'zcd-h11aa1',
    model: 'H11AA1 Isolated AC Zero-Cross Detector Module',
    category: 'zero_cross_detector',
    voltageReq: '3.3V pull-up on MCU side / properly rated mains dropper resistors',
    interfaceType: 'Digital Interrupt GPIO',
    inputReq: 'AC mains via dual series safety resistors (isolated side only)',
    outputReq: '1x isolated pulse output to MCU interrupt GPIO (100Hz/120Hz)',
    isolationType: 'optocoupler',
    typicalCurrentMa: 5,
    compatibilityStatus: 'verified',
    note: 'Essential for AC TRIAC phase-angle dimming. Firmware must shut outputs safe if pulses stop.',
  },

  // GPIO Expanders
  {
    id: 'expander-mcp23017',
    model: 'MCP23017 16-Bit I2C GPIO Expander',
    category: 'gpio_expander',
    voltageReq: '3.3V (matches ESP32/ESP8266 logic directly)',
    interfaceType: 'I2C (up to 8 chips via A0–A2, 0x20–0x27)',
    inputReq: '2 shared I2C pins (SDA, SCL)',
    outputReq: '16 low-speed digital I/O pins (GPA0–GPA7, GPB0–GPB7)',
    isolationType: 'none',
    typicalCurrentMa: 2,
    maxChannels: 16,
    compatibilityStatus: 'verified',
    note: 'Ideal for light relays, manual switches, and float sensors. Do NOT route TRIAC gate pulses or Zero-Cross through I2C.',
  },

  // Touch Controllers
  {
    id: 'touch-ttp223',
    model: 'TTP223 Single-Channel Capacitive Touch Sensor',
    category: 'touch_controller',
    voltageReq: '2.0–5.5V DC (use 3.3V for direct ESP input)',
    interfaceType: 'Digital GPIO Input',
    inputReq: 'Capacitive pad',
    outputReq: '1 digital signal per touch button',
    isolationType: 'none',
    typicalCurrentMa: 1,
    maxChannels: 1,
    compatibilityStatus: 'verified',
    note: 'Power from 3.3V rail so output never exceeds ESP 3.3V GPIO limit.',
  },
  {
    id: 'touch-mpr121',
    model: 'MPR121 12-Channel Capacitive Touch Controller',
    category: 'touch_controller',
    voltageReq: '3.3V DC',
    interfaceType: 'I2C (shared bus)',
    inputReq: 'Up to 12 touch electrodes / slider',
    outputReq: 'I2C data + optional INT pin',
    isolationType: 'none',
    typicalCurrentMa: 1,
    maxChannels: 12,
    compatibilityStatus: 'partially_verified',
    note: 'Supports touch sliders/buttons with fewer GPIOs than discrete TTP223 modules.',
  },

  // Sensors
  {
    id: 'sensor-bme280',
    model: 'BME280 Temperature / Humidity / Pressure Sensor',
    category: 'sensor',
    voltageReq: '3.3V DC',
    interfaceType: 'I2C (shared bus, 0x76/0x77)',
    inputReq: 'Ambient environment',
    outputReq: 'Digital I2C reading',
    isolationType: 'none',
    typicalCurrentMa: 1,
    compatibilityStatus: 'verified',
    note: 'Verify breakout board is 3.3V compatible.',
  },
  {
    id: 'sensor-ds18b20',
    model: 'DS18B20 1-Wire Temperature Sensor',
    category: 'sensor',
    voltageReq: '3.3V DC (4.7k pull-up resistor required)',
    interfaceType: '1-Wire Digital GPIO',
    inputReq: 'Thermal probe',
    outputReq: '1 digital pin (supports multiple sensors on bus)',
    isolationType: 'none',
    typicalCurrentMa: 2,
    compatibilityStatus: 'verified',
    note: 'Keep pull-up tied to 3.3V rail.',
  },
  {
    id: 'sensor-pzem004t',
    model: 'PZEM-004T v3.0 AC Energy Meter (V/A/W/kWh)',
    category: 'sensor',
    voltageReq: '5V supply (use 3.3V level shifting on RX/TX for ESP!)',
    interfaceType: 'UART (TX/RX)',
    inputReq: 'Isolated CT coil + AC voltage sense',
    outputReq: '2 UART pins (TX/RX)',
    isolationType: 'optocoupler',
    typicalCurrentMa: 15,
    compatibilityStatus: 'partially_verified',
    note: 'Verify 3.3V logic compatibility on optocoupler RX/TX or use resistor divider on TX.',
  },
  {
    id: 'sensor-acs712',
    model: 'ACS712 Hall-Effect Current Sensor (5A/20A/30A)',
    category: 'sensor',
    voltageReq: '5V DC (requires voltage divider before 3.3V ADC!)',
    interfaceType: 'Analog ADC',
    inputReq: 'Inline load current',
    outputReq: '1 Wi-Fi-safe ADC1 channel (scaled to ≤3.3V)',
    isolationType: 'galvanic_coil',
    typicalCurrentMa: 13,
    compatibilityStatus: 'partially_verified',
    note: '5V analog output exceeds ESP 3.3V ADC limit — voltage divider required.',
  },
  {
    id: 'sensor-float-switch',
    model: 'Tank Water Float Level Switch (Dry Contact)',
    category: 'sensor',
    voltageReq: 'Passive dry contact (3.3V MCU pull-up)',
    interfaceType: 'Digital GPIO Input',
    inputReq: 'Mechanical water level',
    outputReq: '1 digital input per float sensor',
    isolationType: 'relay_contact',
    typicalCurrentMa: 0,
    compatibilityStatus: 'verified',
    note: 'Use RC debounce/filtering and twisted pair on long tank cable runs.',
  },
  {
    id: 'sensor-pir-hcsr501',
    model: 'HC-SR501 / AM312 PIR Motion Sensor',
    category: 'sensor',
    voltageReq: '5V (HC-SR501, 3.3V logic out) / 3.3V (AM312)',
    interfaceType: 'Digital GPIO Input',
    inputReq: 'IR motion',
    outputReq: '1 digital input',
    isolationType: 'none',
    typicalCurrentMa: 2,
    compatibilityStatus: 'verified',
    note: 'AM312 runs directly from 3.3V and reduces false Wi-Fi RF triggers.',
  },

  // Manual Switches
  {
    id: 'switch-wall-momentary',
    model: 'Wall Tactile / Momentary Push Switch (Low-Voltage Side)',
    category: 'manual_switch',
    voltageReq: '3.3V pull-up (low-voltage control side only)',
    interfaceType: 'Digital GPIO Input / MCP23017 Input',
    inputReq: 'User press',
    outputReq: '1 digital input per switch',
    isolationType: 'none',
    typicalCurrentMa: 0,
    compatibilityStatus: 'verified',
    note: 'Never connect 230V AC switched live wires to MCU GPIO inputs.',
  },
  {
    id: 'switch-rotary-ec11',
    model: 'EC11 Rotary Encoder with Push Button',
    category: 'manual_switch',
    voltageReq: '3.3V pull-up',
    interfaceType: '2x Interrupt/Digital Inputs + 1x Button Input',
    inputReq: 'Quadrature rotation + press',
    outputReq: '3 digital inputs (CLK, DT, SW)',
    isolationType: 'none',
    typicalCurrentMa: 0,
    compatibilityStatus: 'verified',
    note: 'CLK/DT work best on interrupt-capable pins.',
  },

  // Power Supply & Regulators
  {
    id: 'psu-hlk-5m05',
    model: 'Isolated AC-DC 5V 1A SMPS Module (e.g., HLK-5M05 / Mean Well IRM)',
    category: 'power_supply',
    voltageReq: '100–240V AC input / 5V DC 1A output',
    interfaceType: 'Power rail (5V DC)',
    inputReq: 'Fused + MOV-protected AC mains',
    outputReq: 'Isolated 5V DC rail for relays & regulator',
    isolationType: 'transformer',
    typicalCurrentMa: 0,
    compatibilityStatus: 'verified',
    note: 'Use certified isolated PSU with fuse & MOV protection on mains side.',
  },
  {
    id: 'reg-ams1117-33',
    model: 'AMS1117-3.3 Linear Voltage Regulator (with 10µF+100µF caps)',
    category: 'voltage_regulator',
    voltageReq: '5V DC input / 3.3V DC output',
    interfaceType: 'Power rail (3.3V DC)',
    inputReq: '5V DC rail',
    outputReq: '3.3V DC (up to ~500mA practical thermal limit)',
    isolationType: 'none',
    typicalCurrentMa: 5,
    compatibilityStatus: 'verified',
    note: 'For high Wi-Fi peak currents or many 3.3V peripherals, prefer a buck regulator (e.g., MP1584 / AP63203).',
  },

  // Protection & Connectors
  {
    id: 'prot-mov-fuse-rc',
    model: 'Mains Input Protection Kit (Slow-Blow Fuse + MOV 14D431K + RC Snubber)',
    category: 'protection_module',
    voltageReq: 'AC mains side protection',
    interfaceType: 'Series fuse / parallel MOV',
    inputReq: 'AC mains line/neutral',
    outputReq: 'Surge & inductive arc protection',
    isolationType: 'none',
    typicalCurrentMa: 0,
    compatibilityStatus: 'verified',
    note: 'Essential for inductive ceiling fan/pump boards and AC-DC PSU inputs.',
  },
  {
    id: 'conn-terminal-508',
    model: '5.08mm Pitch Screw Terminal Blocks (Mains/Load) + JST-XH (Low-Voltage)',
    category: 'connector',
    voltageReq: 'Segregated high-voltage & low-voltage connectors',
    interfaceType: 'Physical wiring',
    inputReq: 'Field harness',
    outputReq: 'Clear physical creepage separation',
    isolationType: 'none',
    typicalCurrentMa: 0,
    compatibilityStatus: 'verified',
    note: 'Keep mains terminal blocks physically separated from low-voltage 3.3V sensor headers.',
  },
];

export function getComponentById(id: string): HardwareComponentSpec | undefined {
  return HARDWARE_COMPONENTS_CATALOG.find((c) => c.id === id);
}
