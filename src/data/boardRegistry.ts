import {
  BoardId,
  BoardProfile,
  DeviceModelSpec,
  FirmwareConfigInput,
  GpioPinSpec,
  PinAssignment,
  PinValidationIssue,
  ProductTypeId,
  ProductTypeSpec,
} from '../types/iot';

const s3Pins: GpioPinSpec[] = [
  { gpio: 0, label: 'GPIO0', restriction: 'strapping', supportsOutput: true, supportsInput: true, supportsPwm: false, supportsAdc: false, supportsI2c: false, note: 'Boot strapping pin (held LOW during flash download).' },
  { gpio: 1, label: 'GPIO1', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: true, supportsI2c: true, note: 'General purpose ADC1_CH0 / PWM.' },
  { gpio: 2, label: 'GPIO2', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: true, supportsI2c: true, note: 'General purpose ADC1_CH1 / PWM.' },
  { gpio: 3, label: 'GPIO3', restriction: 'strapping', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: true, supportsI2c: false, note: 'JTAG strapping pin; avoid for critical relay outputs.' },
  { gpio: 4, label: 'GPIO4', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: true, supportsI2c: true, note: 'Safe relay / button / sensor pin.' },
  { gpio: 5, label: 'GPIO5', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: true, supportsI2c: true, note: 'Safe relay / button / sensor pin.' },
  { gpio: 6, label: 'GPIO6', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: true, supportsI2c: true, note: 'Safe relay / button / sensor pin.' },
  { gpio: 7, label: 'GPIO7', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: true, supportsI2c: true, note: 'Safe relay / button / sensor pin.' },
  { gpio: 8, label: 'GPIO8', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: true, supportsI2c: true, note: 'Default I2C SDA on Smart Electric S3 boards.' },
  { gpio: 9, label: 'GPIO9', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: true, supportsI2c: true, note: 'Default I2C SCL on Smart Electric S3 boards.' },
  { gpio: 10, label: 'GPIO10', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: true, supportsI2c: true, note: 'Safe relay / SPI CS.' },
  { gpio: 11, label: 'GPIO11', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: false, supportsI2c: true, note: 'Safe relay / SPI MOSI.' },
  { gpio: 12, label: 'GPIO12', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: false, supportsI2c: true, note: 'Safe relay / SPI CLK.' },
  { gpio: 13, label: 'GPIO13', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: false, supportsI2c: true, note: 'Safe relay / SPI MISO.' },
  { gpio: 14, label: 'GPIO14', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: false, supportsI2c: true, note: 'Safe relay / input button.' },
  { gpio: 15, label: 'GPIO15', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: false, supportsI2c: true, note: 'Safe relay / input button.' },
  { gpio: 16, label: 'GPIO16', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: false, supportsI2c: true, note: 'Safe relay / input button.' },
  { gpio: 17, label: 'GPIO17', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: false, supportsI2c: true, note: 'Safe relay / UART1 TX.' },
  { gpio: 18, label: 'GPIO18', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: false, supportsI2c: true, note: 'Safe relay / UART1 RX.' },
  { gpio: 19, label: 'GPIO19', restriction: 'usb_reserved', supportsOutput: false, supportsInput: false, supportsPwm: false, supportsAdc: false, supportsI2c: false, note: 'Reserved for native USB D-. Do not assign.' },
  { gpio: 20, label: 'GPIO20', restriction: 'usb_reserved', supportsOutput: false, supportsInput: false, supportsPwm: false, supportsAdc: false, supportsI2c: false, note: 'Reserved for native USB D+. Do not assign.' },
  { gpio: 21, label: 'GPIO21', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: false, supportsI2c: true, note: 'Safe status LED / relay / buzzer.' },
  { gpio: 35, label: 'GPIO35', restriction: 'psram_reserved', supportsOutput: false, supportsInput: false, supportsPwm: false, supportsAdc: false, supportsI2c: false, note: 'Reserved for Octal PSRAM (N16R8). Never assign.' },
  { gpio: 36, label: 'GPIO36', restriction: 'psram_reserved', supportsOutput: false, supportsInput: false, supportsPwm: false, supportsAdc: false, supportsI2c: false, note: 'Reserved for Octal PSRAM (N16R8). Never assign.' },
  { gpio: 37, label: 'GPIO37', restriction: 'psram_reserved', supportsOutput: false, supportsInput: false, supportsPwm: false, supportsAdc: false, supportsI2c: false, note: 'Reserved for Octal PSRAM (N16R8). Never assign.' },
  { gpio: 38, label: 'GPIO38', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: false, supportsI2c: true, note: 'Safe relay / button.' },
  { gpio: 39, label: 'GPIO39', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: false, supportsI2c: true, note: 'Safe relay / button (MTCK free when JTAG off).' },
  { gpio: 40, label: 'GPIO40', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: false, supportsI2c: true, note: 'Safe relay / button.' },
  { gpio: 41, label: 'GPIO41', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: false, supportsI2c: true, note: 'Safe relay / button.' },
  { gpio: 42, label: 'GPIO42', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: false, supportsI2c: true, note: 'Safe relay / button.' },
  { gpio: 43, label: 'GPIO43', restriction: 'uart_reserved', supportsOutput: false, supportsInput: false, supportsPwm: false, supportsAdc: false, supportsI2c: false, note: 'Reserved for UART0 TX serial monitor.' },
  { gpio: 44, label: 'GPIO44', restriction: 'uart_reserved', supportsOutput: false, supportsInput: false, supportsPwm: false, supportsAdc: false, supportsI2c: false, note: 'Reserved for UART0 RX serial monitor.' },
  { gpio: 45, label: 'GPIO45', restriction: 'strapping', supportsOutput: true, supportsInput: true, supportsPwm: false, supportsAdc: false, supportsI2c: false, note: 'VDD_SPI strapping pin; keep unpulled during boot.' },
  { gpio: 46, label: 'GPIO46', restriction: 'strapping', supportsOutput: false, supportsInput: true, supportsPwm: false, supportsAdc: false, supportsI2c: false, note: 'Strapping / ROM log control pin.' },
  { gpio: 47, label: 'GPIO47', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: false, supportsI2c: true, note: 'Safe status LED / relay output.' },
  { gpio: 48, label: 'GPIO48', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: false, supportsI2c: true, note: 'Onboard RGB LED on DevKitC; safe indicator output.' },
];

const c3Pins: GpioPinSpec[] = [
  { gpio: 0, label: 'GPIO0', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: true, supportsI2c: true, note: 'Safe ADC1_CH0 / relay / button.' },
  { gpio: 1, label: 'GPIO1', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: true, supportsI2c: true, note: 'Safe ADC1_CH1 / relay / button.' },
  { gpio: 2, label: 'GPIO2', restriction: 'strapping', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: true, supportsI2c: false, note: 'Strapping pin; must remain HIGH on boot if pulled.' },
  { gpio: 3, label: 'GPIO3', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: true, supportsI2c: true, note: 'Safe relay / button / sensor.' },
  { gpio: 4, label: 'GPIO4', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: true, supportsI2c: true, note: 'Safe relay / button / PWM.' },
  { gpio: 5, label: 'GPIO5', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: false, supportsI2c: true, note: 'Safe relay / button / PWM.' },
  { gpio: 6, label: 'GPIO6', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: false, supportsI2c: true, note: 'Default I2C SDA on Smart Electric C3 Super Mini.' },
  { gpio: 7, label: 'GPIO7', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: false, supportsI2c: true, note: 'Default I2C SCL on Smart Electric C3 Super Mini.' },
  { gpio: 8, label: 'GPIO8', restriction: 'strapping', supportsOutput: true, supportsInput: true, supportsPwm: false, supportsAdc: false, supportsI2c: false, note: 'Onboard blue LED (active-low) & boot strapping.' },
  { gpio: 9, label: 'GPIO9', restriction: 'strapping', supportsOutput: false, supportsInput: true, supportsPwm: false, supportsAdc: false, supportsI2c: false, note: 'BOOT button strapping pin (input only recommended).' },
  { gpio: 10, label: 'GPIO10', restriction: 'safe', supportsOutput: true, supportsInput: true, supportsPwm: true, supportsAdc: false, supportsI2c: true, note: 'Safe relay / status LED output.' },
  { gpio: 18, label: 'GPIO18', restriction: 'usb_reserved', supportsOutput: false, supportsInput: false, supportsPwm: false, supportsAdc: false, supportsI2c: false, note: 'Reserved for native USB D-. Do not assign.' },
  { gpio: 19, label: 'GPIO19', restriction: 'usb_reserved', supportsOutput: false, supportsInput: false, supportsPwm: false, supportsAdc: false, supportsI2c: false, note: 'Reserved for native USB D+. Do not assign.' },
  { gpio: 20, label: 'GPIO20', restriction: 'uart_reserved', supportsOutput: false, supportsInput: false, supportsPwm: false, supportsAdc: false, supportsI2c: false, note: 'Reserved for UART0 RX.' },
  { gpio: 21, label: 'GPIO21', restriction: 'uart_reserved', supportsOutput: false, supportsInput: false, supportsPwm: false, supportsAdc: false, supportsI2c: false, note: 'Reserved for UART0 TX.' },
];

export const BOARD_PROFILES: Record<BoardId, BoardProfile> = {
  'esp32-s3-n16r8': {
    id: 'esp32-s3-n16r8',
    name: 'ESP32-S3 N16R8',
    mcuFamily: 'ESP32-S3 (Xtensa LX7 Dual-Core)',
    platformioEnv: 'esp32-s3-n16r8',
    flashSizeMb: 16,
    psramSizeMb: 8,
    directSafeMaxChannels: 8,
    supportedChannels: [1, 2, 3, 4, 6, 8, 16],
    defaultI2cSda: 8,
    defaultI2cScl: 9,
    imagePath: '/src/assets/images/esp32_s3_board_1798253443486.jpg',
    summary: 'Flagship board for 4–16 channel smart switches, energy meters, and Ex Dimooo AI Desk Robot. Octal PSRAM reserves GPIO35–37.',
    pins: s3Pins,
  },
  'esp32-c3-supermini': {
    id: 'esp32-c3-supermini',
    name: 'ESP32-C3 Super Mini',
    mcuFamily: 'ESP32-C3 (RISC-V Single-Core)',
    platformioEnv: 'esp32-c3-supermini',
    flashSizeMb: 4,
    psramSizeMb: 0,
    directSafeMaxChannels: 4,
    supportedChannels: [1, 2, 3, 4, 6, 8, 16],
    defaultI2cSda: 6,
    defaultI2cScl: 7,
    imagePath: '/src/assets/images/esp32_c3_supermini_1798253444671.jpg',
    summary: 'Compact module ideal for 1–4 channel direct relays, dimmers, and sensors. 6–16 channel builds require MCP23017 I2C expander.',
    pins: c3Pins,
  },
};

export const PRODUCT_TYPES: ProductTypeSpec[] = [
  {
    id: 'smart_light_switch',
    label: 'Smart Light Switch',
    deviceType: 'smart_switch',
    defaultCapabilities: ['relay', 'manual_control', 'timer', 'schedule', 'offline_control', 'ota'],
    defaultCommands: ['set_power', 'toggle', 'set_timer', 'get_state'],
    supportedChannels: [1, 2, 3, 4, 6, 8, 16],
    description: 'Multi-gang lighting relay board with physical push-button override and offline schedules.',
  },
  {
    id: 'smart_fan_switch',
    label: 'Smart Fan Switch',
    deviceType: 'fan_switch',
    defaultCapabilities: ['relay', 'manual_control', 'timer', 'schedule', 'offline_control', 'ota'],
    defaultCommands: ['set_power', 'toggle', 'set_timer'],
    supportedChannels: [1, 2, 3, 4],
    description: 'Heavy-duty inductive load switching for ceiling and exhaust fans.',
  },
  {
    id: 'fan_speed_controller',
    label: 'Fan Speed Controller',
    deviceType: 'fan_controller',
    defaultCapabilities: ['relay', 'fan_speed', 'manual_control', 'schedule', 'offline_control', 'ota'],
    defaultCommands: ['set_power', 'set_speed', 'get_state'],
    supportedChannels: [1, 2],
    description: 'Stepped capacitor or triac ceiling fan regulator with 0–5 speed levels.',
  },
  {
    id: 'light_dimmer',
    label: 'Light Dimmer',
    deviceType: 'light_dimmer',
    defaultCapabilities: ['dimmer', 'brightness', 'schedule', 'offline_control', 'ota'],
    defaultCommands: ['set_power', 'set_brightness', 'get_state'],
    supportedChannels: [1, 2, 4],
    description: 'PWM or trailing-edge brightness dimmer with smooth ramp transitions.',
  },
  {
    id: 'smart_pump_controller',
    label: 'Smart Pump Controller',
    deviceType: 'pump_controller',
    defaultCapabilities: ['relay', 'water_sensor', 'dry_run_protection', 'timer', 'schedule', 'offline_control', 'ota'],
    defaultCommands: ['set_power', 'set_auto_mode', 'get_state'],
    supportedChannels: [1, 2],
    description: 'Automated water tank motor controller with float/ultrasonic sensor lockout.',
  },
  {
    id: 'energy_monitor',
    label: 'Energy Monitor',
    deviceType: 'energy_meter',
    defaultCapabilities: ['voltage', 'current', 'power', 'energy', 'ota'],
    defaultCommands: ['get_telemetry', 'reset_energy'],
    supportedChannels: [1, 2, 3],
    description: 'PZEM-004T / HLW8032 metering node reporting real-time V, A, W, and kWh.',
  },
  {
    id: 'smart_sensor',
    label: 'Smart Sensor',
    deviceType: 'smart_sensor',
    defaultCapabilities: ['temperature', 'humidity', 'motion', 'i2c_bus', 'ota'],
    defaultCommands: ['get_telemetry', 'set_interval'],
    supportedChannels: [1, 2],
    description: 'Environmental and presence sensor module using validated I2C pins.',
  },
  {
    id: 'ai_desk_robot',
    label: 'AI Desk Robot',
    deviceType: 'ai_desk_robot',
    defaultCapabilities: ['oled_display', 'expressions', 'touch_interaction', 'voice_interaction', 'robot_status', 'ota'],
    defaultCommands: ['set_expression', 'display_text', 'speak', 'get_status'],
    supportedChannels: [1],
    description: 'Ex Dimooo companion desk robot with OLED face, rotary/touch input, and voice hooks.',
  },
  {
    id: 'universal_iot',
    label: 'Universal IoT Device',
    deviceType: 'universal_iot',
    defaultCapabilities: ['relay', 'manual_control', 'i2c_bus', 'timer', 'schedule', 'offline_control', 'ota'],
    defaultCommands: ['set_power', 'toggle', 'get_state', 'get_capabilities'],
    supportedChannels: [1, 2, 3, 4, 6, 8, 16],
    description: 'Descriptor-driven universal template for custom Smart Electric Home boards.',
  },
];

export const DEFAULT_DEVICE_MODELS: DeviceModelSpec[] = [
  { modelCode: 'SES-SW01', name: '1-Gang Smart Switch', productType: 'smart_light_switch', recommendedBoard: 'esp32-c3-supermini', channelCount: 1, hardwareRevision: 'rev1.2', useMcp23017Recommended: false },
  { modelCode: 'SES-SW02', name: '2-Gang Smart Switch', productType: 'smart_light_switch', recommendedBoard: 'esp32-c3-supermini', channelCount: 2, hardwareRevision: 'rev1.2', useMcp23017Recommended: false },
  { modelCode: 'SES-SW03', name: '3-Gang Smart Switch', productType: 'smart_light_switch', recommendedBoard: 'esp32-c3-supermini', channelCount: 3, hardwareRevision: 'rev1.2', useMcp23017Recommended: false },
  { modelCode: 'SES-SW04', name: '4-Gang Smart Switch', productType: 'smart_light_switch', recommendedBoard: 'esp32-s3-n16r8', channelCount: 4, hardwareRevision: 'rev2.0', useMcp23017Recommended: false },
  { modelCode: 'SES-SW06', name: '6-Gang Smart Switch', productType: 'smart_light_switch', recommendedBoard: 'esp32-s3-n16r8', channelCount: 6, hardwareRevision: 'rev2.0', useMcp23017Recommended: false },
  { modelCode: 'SES-SW08', name: '8-Gang Distribution Switch', productType: 'smart_light_switch', recommendedBoard: 'esp32-s3-n16r8', channelCount: 8, hardwareRevision: 'rev2.1', useMcp23017Recommended: false },
  { modelCode: 'SES-SW16', name: '16-Channel Panel (MCP23017)', productType: 'smart_light_switch', recommendedBoard: 'esp32-s3-n16r8', channelCount: 16, hardwareRevision: 'rev2.1', useMcp23017Recommended: true },
  { modelCode: 'SES-FN01', name: 'Smart Fan Speed Regulator', productType: 'fan_speed_controller', recommendedBoard: 'esp32-s3-n16r8', channelCount: 1, hardwareRevision: 'rev1.0', useMcp23017Recommended: false },
  { modelCode: 'SES-DM02', name: 'Dual Channel Dimmer', productType: 'light_dimmer', recommendedBoard: 'esp32-s3-n16r8', channelCount: 2, hardwareRevision: 'rev1.0', useMcp23017Recommended: false },
  { modelCode: 'SES-PM01', name: 'Smart Water Pump Controller', productType: 'smart_pump_controller', recommendedBoard: 'esp32-s3-n16r8', channelCount: 1, hardwareRevision: 'rev1.1', useMcp23017Recommended: false },
  { modelCode: 'SES-EM01', name: 'Single-Phase Energy Meter', productType: 'energy_monitor', recommendedBoard: 'esp32-s3-n16r8', channelCount: 1, hardwareRevision: 'rev1.0', useMcp23017Recommended: false },
  { modelCode: 'SES-RB01', name: 'Ex Dimooo AI Desk Robot', productType: 'ai_desk_robot', recommendedBoard: 'esp32-s3-n16r8', channelCount: 1, hardwareRevision: 'rev1.0', useMcp23017Recommended: false },
];

export function generateSafePinMap(
  boardId: BoardId,
  channelCount: number,
  options: {
    driverMode: 'direct_gpio' | 'mcp23017';
    includeButtons: boolean;
    includeStatusLed: boolean;
    includeI2cSensor: boolean;
    productType: ProductTypeId;
  },
): { assignments: PinAssignment[]; i2cSda: number; i2cScl: number; effectiveDriverMode: 'direct_gpio' | 'mcp23017' } {
  const board = BOARD_PROFILES[boardId];
  const requiresExpander = channelCount > board.directSafeMaxChannels || channelCount >= 16;
  const effectiveDriverMode = requiresExpander ? 'mcp23017' : options.driverMode;
  const i2cSda = board.defaultI2cSda;
  const i2cScl = board.defaultI2cScl;

  const reservedForBus = new Set<number>();
  const assignments: PinAssignment[] = [];

  if (effectiveDriverMode === 'mcp23017' || options.includeI2cSensor || options.productType === 'ai_desk_robot') {
    reservedForBus.add(i2cSda);
    reservedForBus.add(i2cScl);
    assignments.push({
      id: 'i2c_sda',
      function: 'I2C_SDA',
      component: options.productType === 'ai_desk_robot' ? 'OLED / Sensor I2C SDA' : 'MCP23017 / Sensor I2C SDA',
      gpio: i2cSda,
      direction: 'BIDIRECTIONAL',
    });
    assignments.push({
      id: 'i2c_scl',
      function: 'I2C_SCL',
      component: options.productType === 'ai_desk_robot' ? 'OLED / Sensor I2C SCL' : 'MCP23017 / Sensor I2C SCL',
      gpio: i2cScl,
      direction: 'OUTPUT',
    });
  }

  const safeCandidates = board.pins.filter(
    (p) => p.restriction === 'safe' && p.supportsOutput && !reservedForBus.has(p.gpio),
  );
  let cursor = 0;

  if (effectiveDriverMode === 'mcp23017') {
    for (let i = 0; i < channelCount; i++) {
      const bank = i < 8 ? 'GPA' : 'GPB';
      const bit = i < 8 ? i : i - 8;
      assignments.push({
        id: `ch_${i}`,
        function: 'RELAY',
        component: `Relay Channel ${i + 1} (MCP23017)`,
        gpio: null,
        expanderPin: `${bank}${bit}`,
        direction: 'OUTPUT',
        channelIndex: i,
      });
    }
  } else {
    for (let i = 0; i < channelCount; i++) {
      const pin = safeCandidates[cursor++];
      assignments.push({
        id: `ch_${i}`,
        function:
          options.productType === 'light_dimmer'
            ? 'PWM_DIMMER'
            : options.productType === 'fan_speed_controller'
              ? 'FAN_SPEED'
              : 'RELAY',
        component: `Channel ${i + 1} Output`,
        gpio: pin ? pin.gpio : null,
        direction: 'OUTPUT',
        channelIndex: i,
      });
    }
  }

  if (options.includeStatusLed) {
    const ledPin = safeCandidates[cursor++];
    assignments.push({
      id: 'status_led',
      function: 'STATUS_LED',
      component: 'Wi-Fi / System Status LED',
      gpio: ledPin ? ledPin.gpio : null,
      direction: 'OUTPUT',
    });
  }

  if (options.includeButtons) {
    const maxButtons = effectiveDriverMode === 'mcp23017' ? Math.min(channelCount, 4) : Math.min(channelCount, Math.max(0, safeCandidates.length - cursor));
    for (let i = 0; i < maxButtons; i++) {
      const btnPin = safeCandidates[cursor++];
      if (!btnPin) break;
      assignments.push({
        id: `btn_${i}`,
        function: 'BUTTON',
        component: `Physical Button ${i + 1}`,
        gpio: btnPin.gpio,
        direction: 'INPUT_PULLUP',
        channelIndex: i,
      });
    }
  }

  return { assignments, i2cSda, i2cScl, effectiveDriverMode };
}

export function validatePinConfiguration(config: FirmwareConfigInput): PinValidationIssue[] {
  const issues: PinValidationIssue[] = [];
  const board = BOARD_PROFILES[config.boardId];
  const pinLookup = new Map<number, GpioPinSpec>(board.pins.map((p) => [p.gpio, p]));

  if (!board.supportedChannels.includes(config.channelCount)) {
    issues.push({
      severity: 'error',
      code: 'UNSUPPORTED_CHANNEL_COUNT',
      message: `${board.name} does not support ${config.channelCount} channels in its validated profile.`,
    });
  }

  if (config.channelCount > board.directSafeMaxChannels && config.driverMode !== 'mcp23017') {
    issues.push({
      severity: 'error',
      code: 'MCP23017_REQUIRED',
      message: `${config.channelCount} channels exceed ${board.name}'s safe direct GPIO limit (${board.directSafeMaxChannels}). Enable MCP23017 I2C expander.`,
    });
  }

  const usedGpios = new Map<number, string>();
  const usedExpanderPins = new Map<string, string>();

  for (const item of config.assignments) {
    if (item.expanderPin) {
      if (usedExpanderPins.has(item.expanderPin)) {
        issues.push({
          severity: 'error',
          code: 'DUPLICATE_EXPANDER_PIN',
          message: `Duplicate MCP23017 pin ${item.expanderPin} assigned to "${item.component}" and "${usedExpanderPins.get(item.expanderPin)}".`,
          assignmentId: item.id,
        });
      }
      usedExpanderPins.set(item.expanderPin, item.component);
      continue;
    }

    if (item.gpio === null || item.function === 'UNUSED') continue;

    const spec = pinLookup.get(item.gpio);
    if (!spec) {
      issues.push({
        severity: 'error',
        code: 'UNKNOWN_GPIO',
        message: `GPIO${item.gpio} is not present in the validated ${board.name} safe-pin registry.`,
        gpio: item.gpio,
        assignmentId: item.id,
      });
      continue;
    }

    if (spec.restriction === 'flash_reserved' || spec.restriction === 'psram_reserved') {
      issues.push({
        severity: 'error',
        code: 'MEMORY_RESERVED_PIN',
        message: `GPIO${item.gpio} is reserved for Flash/PSRAM (${spec.note}) and cannot be assigned.`,
        gpio: item.gpio,
        assignmentId: item.id,
      });
    } else if (spec.restriction === 'usb_reserved') {
      issues.push({
        severity: 'error',
        code: 'USB_RESERVED_PIN',
        message: `GPIO${item.gpio} is reserved for native USB communication.`,
        gpio: item.gpio,
        assignmentId: item.id,
      });
    } else if (spec.restriction === 'uart_reserved') {
      issues.push({
        severity: 'error',
        code: 'UART_RESERVED_PIN',
        message: `GPIO${item.gpio} is reserved for UART0 serial flashing/monitoring.`,
        gpio: item.gpio,
        assignmentId: item.id,
      });
    } else if (spec.restriction === 'strapping') {
      issues.push({
        severity: 'warning',
        code: 'STRAPPING_PIN',
        message: `GPIO${item.gpio} is a boot strapping pin (${spec.note}). Confirm pull-up/down safety on PCB.`,
        gpio: item.gpio,
        assignmentId: item.id,
      });
    }

    if (item.direction === 'OUTPUT' && !spec.supportsOutput) {
      issues.push({
        severity: 'error',
        code: 'OUTPUT_UNSUPPORTED',
        message: `GPIO${item.gpio} cannot safely act as an output on ${board.name}.`,
        gpio: item.gpio,
        assignmentId: item.id,
      });
    }

    if (usedGpios.has(item.gpio)) {
      issues.push({
        severity: 'error',
        code: 'DUPLICATE_GPIO',
        message: `Conflict: GPIO${item.gpio} is assigned to both "${usedGpios.get(item.gpio)}" and "${item.component}".`,
        gpio: item.gpio,
        assignmentId: item.id,
      });
    } else {
      usedGpios.set(item.gpio, item.component);
    }
  }

  return issues;
}
