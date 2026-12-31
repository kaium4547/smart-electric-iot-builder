export type UserRole = 'user' | 'technician' | 'moderator' | 'admin';

export type BoardId = 'esp32-s3-n16r8' | 'esp32-c3-supermini';

export type ProductTypeId =
  | 'smart_light_switch'
  | 'smart_fan_switch'
  | 'smart_pump_controller'
  | 'fan_speed_controller'
  | 'light_dimmer'
  | 'smart_sensor'
  | 'energy_monitor'
  | 'ai_desk_robot'
  | 'universal_iot';

export type PinRestriction =
  | 'safe'
  | 'strapping'
  | 'flash_reserved'
  | 'psram_reserved'
  | 'usb_reserved'
  | 'uart_reserved'
  | 'adc_only';

export type PinDirection = 'OUTPUT' | 'INPUT' | 'INPUT_PULLUP' | 'BIDIRECTIONAL' | 'RESERVED';

export interface GpioPinSpec {
  gpio: number;
  label: string;
  restriction: PinRestriction;
  supportsOutput: boolean;
  supportsInput: boolean;
  supportsPwm: boolean;
  supportsAdc: boolean;
  supportsI2c: boolean;
  note: string;
}

export interface BoardProfile {
  id: BoardId;
  name: string;
  mcuFamily: string;
  platformioEnv: string;
  flashSizeMb: number;
  psramSizeMb: number;
  directSafeMaxChannels: number;
  supportedChannels: number[];
  defaultI2cSda: number;
  defaultI2cScl: number;
  imagePath: string;
  summary: string;
  pins: GpioPinSpec[];
}

export interface ProductTypeSpec {
  id: ProductTypeId;
  label: string;
  deviceType: string;
  defaultCapabilities: string[];
  defaultCommands: string[];
  supportedChannels: number[];
  description: string;
}

export interface DeviceModelSpec {
  modelCode: string;
  name: string;
  productType: ProductTypeId;
  recommendedBoard: BoardId;
  channelCount: number;
  hardwareRevision: string;
  useMcp23017Recommended: boolean;
}

export interface PinAssignment {
  id: string;
  function: 'RELAY' | 'BUTTON' | 'STATUS_LED' | 'I2C_SDA' | 'I2C_SCL' | 'SENSOR' | 'PWM_DIMMER' | 'FAN_SPEED' | 'ROBOT_OLED' | 'UNUSED';
  component: string;
  gpio: number | null; // null if mapped to MCP23017 expander
  expanderPin?: string; // e.g. 'GPA0' .. 'GPB7'
  direction: PinDirection;
  channelIndex?: number;
}

export interface PinValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  gpio?: number;
  assignmentId?: string;
}

export interface FirmwareConfigInput {
  projectName: string;
  boardId: BoardId;
  productType: ProductTypeId;
  model: string;
  channelCount: number;
  firmwareVersion: string;
  protocolVersion: string;
  hardwareVersion: string;
  relayType: 'mechanical' | 'solid_state';
  relayPolarity: 'active_low' | 'active_high';
  driverMode: 'direct_gpio' | 'mcp23017';
  includeButtons: boolean;
  includeStatusLed: boolean;
  includeI2cSensor: boolean;
  powerRestorePolicy: 'last_state' | 'always_off' | 'always_on';
  wifiMode: 'ap_sta_fallback' | 'ble_provisioning' | 'sta_only';
  i2cSda: number;
  i2cScl: number;
  mcpAddress: string;
  assignments: PinAssignment[];
}

export interface GeneratedFile {
  filename: string;
  language: 'cpp' | 'json' | 'ini';
  content: string;
}

export interface DeviceChannel {
  index: number;
  name: string;
  state: boolean;
  level?: number; // brightness 0-100 or fan speed 0-5
  controlType?: 'relay' | 'dimmer' | 'fan_speed';
  gpioOrExpander?: string;
}

export interface UniversalDevice {
  id: string;
  device_id: string;
  ownerId: string;
  homeId?: string;
  roomId?: string;
  name: string;
  brand: string;
  model: string;
  device_type: string;
  board_type: string;
  hardware_version: string;
  firmware_version: string;
  protocol_version: string;
  channel_count: number;
  connection_mode: 'local' | 'cloud' | 'hybrid' | 'offline';
  local_ip?: string;
  status: 'online' | 'offline' | 'provisioning' | 'revoked';
  rssi?: number;
  capabilities: string[];
  supported_commands: string[];
  channels: DeviceChannel[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  company?: string;
  phone?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HomeRecord {
  id: string;
  ownerId: string;
  name: string;
  location?: string;
  timezone?: string;
}

export interface RoomRecord {
  id: string;
  homeId: string;
  ownerId: string;
  name: string;
  floor?: string;
}

export interface FirmwareBuildRecord {
  id: string;
  ownerId: string;
  configId?: string;
  boardId: string;
  model: string;
  productType: string;
  channelCount: number;
  firmwareVersion: string;
  protocolVersion: string;
  status: 'queued_external_worker' | 'validating' | 'compiling' | 'succeeded' | 'failed' | 'cancelled';
  configSha256: string;
  artifactSha256?: string;
  artifactPath?: string;
  notes?: string;
  createdAt?: unknown;
}

export interface FirmwareLibraryRecord {
  id: string;
  boardFamily: string;
  deviceType: string;
  model: string;
  firmwareVersion: string;
  protocolVersion: string;
  supportedChannels: number[];
  buildId?: string;
  artifactProvider?: 'unassigned' | 'github_releases' | 'cloudflare_r2' | 's3_compatible' | 'external_https';
  artifactUrl?: string;
  storagePath?: string;
  sha256: string;
  signatureStatus: 'verified' | 'unsigned' | 'revoked' | 'pending_worker';
  releaseNotes?: string;
  publishedBy: string;
  createdAt?: unknown;
}

export interface DeviceCommandRecord {
  id: string;
  commandId: string;
  nonce: string;
  deviceId: string;
  ownerId: string;
  channelIndex?: number;
  action: string;
  value?: string;
  source: 'manual' | 'voice' | 'schedule' | 'scene' | 'api';
  status: 'pending_broker' | 'dispatched' | 'acknowledged' | 'failed' | 'expired';
  createdAt?: unknown;
}

export interface ScheduleRecord {
  id: string;
  ownerId: string;
  deviceId: string;
  name: string;
  channelIndex: number;
  action: string;
  time: string;
  days: string[];
  enabled: boolean;
}

export interface AutomationSceneRecord {
  id: string;
  ownerId: string;
  name: string;
  description?: string;
  actions: Array<{ deviceId: string; channelIndex: number; action: string; value?: string }>;
}

export interface DeviceModelRecord {
  id: string;
  modelCode: string;
  name: string;
  productType: string;
  boardFamily: string;
  channelCount: number;
  hardwareRevision: string;
  active: boolean;
}

export interface AdminLogRecord {
  id: string;
  actorUid: string;
  action: string;
  target: string;
  details: string;
  createdAt?: unknown;
}

export type AppRoute =
  | 'product-designer'
  | 'projects'
  | 'product-identity'
  | 'version-history'
  | 'testing-validation'
  | 'protocol-inspector'
  | 'code-editor'
  | 'dashboard'
  | 'hardware-configurator'
  | 'schematic-mapping'
  | 'mcu-registry'
  | 'usb-manager'
  | 'offline-devices'
  | 'firmware-builder'
  | 'hardware-config'
  | 'pin-manager'
  | 'firmware-library'
  | 'build-history'
  | 'device-manager'
  | 'device-pairing'
  | 'local-control'
  | 'cloud-control'
  | 'automation'
  | 'voice-assistant'
  | 'robot-manager'
  | 'security-center'
  | 'product-management'
  | 'admin-portal';
