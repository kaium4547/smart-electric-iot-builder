import { z } from 'zod';
import { CURRENT_PROTOCOL_VERSION } from './productIdentity';

export const PROTOCOL_MAJOR_VERSION = 1;

export const PROTOCOL_COMMANDS = [
  'GET_DEVICE_INFO',
  'GET_STATUS',
  'GET_CAPABILITIES',
  'SET_STATE',
  'SET_SPEED',
  'SET_MODE',
  'GET_SENSOR_DATA',
  'UPDATE_CONFIG',
  'OTA_UPDATE',
] as const;

export type ProtocolCommand = (typeof PROTOCOL_COMMANDS)[number];

export const PROTOCOL_ERROR_CODES = [
  'NONE',
  'INVALID_JSON',
  'INVALID_ENVELOPE',
  'UNSUPPORTED_PROTOCOL_VERSION',
  'UNKNOWN_COMMAND',
  'INVALID_PAYLOAD',
  'CHANNEL_OUT_OF_RANGE',
  'UNAUTHORIZED_TOKEN',
  'INSECURE_SERIAL_AS_TOKEN',
  'UNSAFE_BOOT_DEFAULT',
  'TARGET_MISMATCH',
  'DEVICE_BUSY',
  'OTA_REJECTED',
  'INTERNAL_ERROR',
] as const;

export type ProtocolErrorCode = (typeof PROTOCOL_ERROR_CODES)[number];

export const DeviceChannelDescriptorSchema = z.object({
  index: z.number().int().min(1).max(32),
  name: z.string().min(1).max(40),
  kind: z.enum(['relay', 'dimmer', 'fan_speed', 'pump', 'sensor', 'custom_gpio']),
  gpio: z.number().int().min(0).max(48).nullable(),
  expander_pin: z.string().max(12).optional(),
  safe_boot_state: z.enum(['off', 'last_state']).default('off'),
});

export const DeviceDescriptorSchema = z.object({
  device_id: z.string().min(4).max(64),
  product_id: z.string().min(4).max(48),
  serial_number: z.string().min(6).max(48),
  model: z.string().min(2).max(32),
  hardware_revision: z.string().min(1).max(24),
  firmware_version: z.string().min(1).max(24),
  protocol_version: z.string().regex(/^\d+\.\d+\.\d+$/),
  mcu_family: z.enum(['esp8266', 'esp32', 'esp32s2', 'esp32s3', 'esp32c2', 'esp32c3', 'esp32c6', 'esp32h2']),
  capabilities: z.array(z.string().min(1).max(40)).min(1),
  channels: z.array(DeviceChannelDescriptorSchema),
  connectivity: z.array(z.enum(['usb_serial', 'wifi_lan', 'softap', 'ble', 'mqtt_optional', 'remote_optional'])),
});

export type DeviceDescriptor = z.infer<typeof DeviceDescriptorSchema>;

export const CommandEnvelopeSchema = z.object({
  message_id: z.string().min(4).max(64),
  device_id: z.string().min(4).max(64),
  command: z.enum(PROTOCOL_COMMANDS),
  payload: z.record(z.string(), z.unknown()).default({}),
  protocol_version: z.string().regex(/^\d+\.\d+\.\d+$/),
  timestamp: z.string().min(10).max(40).optional(),
  pairing_token: z.string().max(128).optional(),
  ack: z.boolean().default(false),
  error_code: z.enum(PROTOCOL_ERROR_CODES).default('NONE'),
  error_message: z.string().max(240).optional(),
});

export type ProtocolEnvelope = z.infer<typeof CommandEnvelopeSchema>;

export const SetStatePayloadSchema = z.object({
  channel_index: z.number().int().min(1).max(32),
  state: z.boolean(),
});

export const SetSpeedPayloadSchema = z.object({
  channel_index: z.number().int().min(1).max(32),
  level: z.number().int().min(0).max(100),
});

export const SetModePayloadSchema = z.object({
  mode: z.enum(['manual', 'auto', 'eco', 'boost', 'maintenance', 'safe_off']),
  channel_index: z.number().int().min(1).max(32).optional(),
});

export const UpdateConfigPayloadSchema = z.object({
  power_restore_policy: z.enum(['always_off', 'last_state']).optional(),
  button_debounce_ms: z.number().int().min(10).max(500).optional(),
  pump_max_runtime_sec: z.number().int().min(10).max(7200).optional(),
  status_led_enabled: z.boolean().optional(),
  friendly_name: z.string().min(1).max(48).optional(),
});

export const OtaUpdatePayloadSchema = z.object({
  firmware_version: z.string().regex(/^\d+\.\d+\.\d+$/),
  target_mcu_family: z.enum(['esp8266', 'esp32', 'esp32s2', 'esp32s3', 'esp32c2', 'esp32c3', 'esp32c6', 'esp32h2']),
  sha256: z.string().regex(/^[0-9a-fA-F]{64}$/),
  size_bytes: z.number().int().min(1024).max(16 * 1024 * 1024),
  source: z.enum(['local_usb', 'local_lan_http', 'verified_https_optional']),
  artifact_ref: z.string().min(1).max(256),
  user_confirmed: z.boolean(),
});

const SENSITIVE_COMMANDS: ReadonlySet<ProtocolCommand> = new Set([
  'UPDATE_CONFIG',
  'OTA_UPDATE',
]);

export interface ProtocolValidationResult {
  valid: boolean;
  error_code: ProtocolErrorCode;
  errors: string[];
  envelope?: ProtocolEnvelope;
}

export function createMessageId(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return `msg-${globalThis.crypto.randomUUID().slice(0, 12)}`;
  }
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  return `msg-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export function buildCommandEnvelope(params: {
  deviceId: string;
  command: ProtocolCommand;
  payload?: Record<string, unknown>;
  pairingToken?: string;
  protocolVersion?: string;
}): ProtocolEnvelope {
  return {
    message_id: createMessageId(),
    device_id: params.deviceId,
    command: params.command,
    payload: params.payload ?? {},
    protocol_version: params.protocolVersion || CURRENT_PROTOCOL_VERSION,
    timestamp: new Date().toISOString(),
    ...(params.pairingToken ? { pairing_token: params.pairingToken } : {}),
    ack: false,
    error_code: 'NONE',
  };
}

export function buildAckEnvelope(
  request: ProtocolEnvelope,
  params: { ok: boolean; error_code?: ProtocolErrorCode; error_message?: string; payload?: Record<string, unknown> },
): ProtocolEnvelope {
  return {
    message_id: request.message_id,
    device_id: request.device_id,
    command: request.command,
    payload: params.payload ?? {},
    protocol_version: CURRENT_PROTOCOL_VERSION,
    timestamp: new Date().toISOString(),
    ack: params.ok,
    error_code: params.ok ? 'NONE' : params.error_code ?? 'INVALID_PAYLOAD',
    ...(params.error_message ? { error_message: params.error_message } : {}),
  };
}

export function validateDeviceDescriptor(input: unknown): {
  valid: boolean;
  errors: string[];
  descriptor?: DeviceDescriptor;
} {
  const parsed = DeviceDescriptorSchema.safeParse(input);
  if (!parsed.success) {
    return {
      valid: false,
      errors: parsed.error.issues.map((i) => `${i.path.join('.') || 'descriptor'}: ${i.message}`),
    };
  }
  const major = Number(parsed.data.protocol_version.split('.')[0]);
  if (major !== PROTOCOL_MAJOR_VERSION) {
    return {
      valid: false,
      errors: [`Unsupported protocol major version ${parsed.data.protocol_version}; expected ${PROTOCOL_MAJOR_VERSION}.x.x.`],
    };
  }
  return { valid: true, errors: [], descriptor: parsed.data };
}

export function validateCommandEnvelope(
  rawInput: unknown,
  descriptor?: DeviceDescriptor,
): ProtocolValidationResult {
  const envelopeParsed = CommandEnvelopeSchema.safeParse(rawInput);
  if (!envelopeParsed.success) {
    const first = envelopeParsed.error.issues[0];
    const isUnknownCmd = first?.path?.[0] === 'command';
    return {
      valid: false,
      error_code: isUnknownCmd ? 'UNKNOWN_COMMAND' : 'INVALID_ENVELOPE',
      errors: envelopeParsed.error.issues.map((i) => `${i.path.join('.') || 'envelope'}: ${i.message}`),
    };
  }

  const env = envelopeParsed.data;
  const major = Number(env.protocol_version.split('.')[0]);
  if (major !== PROTOCOL_MAJOR_VERSION) {
    return {
      valid: false,
      error_code: 'UNSUPPORTED_PROTOCOL_VERSION',
      errors: [`Protocol mismatch: received ${env.protocol_version}, expected major v${PROTOCOL_MAJOR_VERSION}.`],
    };
  }

  if (descriptor && env.device_id !== descriptor.device_id) {
    return {
      valid: false,
      error_code: 'TARGET_MISMATCH',
      errors: [`Target device_id "${env.device_id}" does not match descriptor "${descriptor.device_id}".`],
    };
  }

  // Never allow serial numbers as authentication tokens.
  if (env.pairing_token && descriptor) {
    if (env.pairing_token.trim().toUpperCase() === descriptor.serial_number.toUpperCase()) {
      return {
        valid: false,
        error_code: 'INSECURE_SERIAL_AS_TOKEN',
        errors: ['Serial number is a public identifier and cannot be accepted as a pairing token.'],
      };
    }
  }

  if (SENSITIVE_COMMANDS.has(env.command) && (!env.pairing_token || env.pairing_token.trim().length < 24)) {
    return {
      valid: false,
      error_code: 'UNAUTHORIZED_TOKEN',
      errors: [`Command ${env.command} requires a valid one-time cryptographic pairing token (min 24 chars).`],
    };
  }

  const maxChannel = descriptor ? Math.max(1, descriptor.channels.length) : 32;

  switch (env.command) {
    case 'GET_DEVICE_INFO':
    case 'GET_STATUS':
    case 'GET_CAPABILITIES':
    case 'GET_SENSOR_DATA':
      return { valid: true, error_code: 'NONE', errors: [], envelope: env };

    case 'SET_STATE': {
      const rawCh = (env.payload as Record<string, unknown>).channel_index;
      if (descriptor && typeof rawCh === 'number' && Number.isInteger(rawCh) && rawCh > maxChannel) {
        return {
          valid: false,
          error_code: 'CHANNEL_OUT_OF_RANGE',
          errors: [`Channel ${rawCh} exceeds descriptor channel count (${maxChannel}).`],
        };
      }
      const p = SetStatePayloadSchema.safeParse(env.payload);
      if (!p.success) {
        return {
          valid: false,
          error_code: 'INVALID_PAYLOAD',
          errors: p.error.issues.map((i) => `SET_STATE.${i.path.join('.')}: ${i.message}`),
        };
      }
      return { valid: true, error_code: 'NONE', errors: [], envelope: env };
    }

    case 'SET_SPEED': {
      const rawCh = (env.payload as Record<string, unknown>).channel_index;
      if (descriptor && typeof rawCh === 'number' && Number.isInteger(rawCh) && rawCh > maxChannel) {
        return {
          valid: false,
          error_code: 'CHANNEL_OUT_OF_RANGE',
          errors: [`Channel ${rawCh} exceeds descriptor channel count (${maxChannel}).`],
        };
      }
      const p = SetSpeedPayloadSchema.safeParse(env.payload);
      if (!p.success) {
        return {
          valid: false,
          error_code: 'INVALID_PAYLOAD',
          errors: p.error.issues.map((i) => `SET_SPEED.${i.path.join('.')}: ${i.message}`),
        };
      }
      return { valid: true, error_code: 'NONE', errors: [], envelope: env };
    }

    case 'SET_MODE': {
      const p = SetModePayloadSchema.safeParse(env.payload);
      if (!p.success) {
        return {
          valid: false,
          error_code: 'INVALID_PAYLOAD',
          errors: p.error.issues.map((i) => `SET_MODE.${i.path.join('.')}: ${i.message}`),
        };
      }
      return { valid: true, error_code: 'NONE', errors: [], envelope: env };
    }

    case 'UPDATE_CONFIG': {
      if ((env.payload as Record<string, unknown>).power_restore_policy === 'always_on') {
        return {
          valid: false,
          error_code: 'UNSAFE_BOOT_DEFAULT',
          errors: ['Unsafe boot default "always_on" rejected. Use "always_off" or "last_state".'],
        };
      }
      const p = UpdateConfigPayloadSchema.safeParse(env.payload);
      if (!p.success) {
        return {
          valid: false,
          error_code: 'INVALID_PAYLOAD',
          errors: p.error.issues.map((i) => `UPDATE_CONFIG.${i.path.join('.')}: ${i.message}`),
        };
      }
      return { valid: true, error_code: 'NONE', errors: [], envelope: env };
    }

    case 'OTA_UPDATE': {
      const p = OtaUpdatePayloadSchema.safeParse(env.payload);
      if (!p.success) {
        return {
          valid: false,
          error_code: 'OTA_REJECTED',
          errors: p.error.issues.map((i) => `OTA_UPDATE.${i.path.join('.')}: ${i.message}`),
        };
      }
      if (!p.data.user_confirmed) {
        return {
          valid: false,
          error_code: 'OTA_REJECTED',
          errors: ['OTA_UPDATE requires explicit user confirmation.'],
        };
      }
      if (p.data.artifact_ref.toLowerCase().endsWith('.zip')) {
        return {
          valid: false,
          error_code: 'OTA_REJECTED',
          errors: ['Source .zip bundles cannot be sent as OTA firmware images.'],
        };
      }
      if (descriptor && p.data.target_mcu_family !== descriptor.mcu_family) {
        return {
          valid: false,
          error_code: 'TARGET_MISMATCH',
          errors: [`OTA target "${p.data.target_mcu_family}" does not match device MCU "${descriptor.mcu_family}".`],
        };
      }
      if (p.data.source === 'verified_https_optional' && !p.data.artifact_ref.startsWith('https://')) {
        return {
          valid: false,
          error_code: 'OTA_REJECTED',
          errors: ['External OTA source must strictly use https://.'],
        };
      }
      return { valid: true, error_code: 'NONE', errors: [], envelope: env };
    }
  }
}

/**
 * Modular transport adapter contract. Local serial / LAN are implemented first;
 * Wi-Fi / MQTT / remote providers remain optional pluggable modules.
 */
export type TransportKind = 'local_serial' | 'local_lan_http' | 'mqtt_optional' | 'remote_optional';

export interface DeviceTransportAdapter {
  kind: TransportKind;
  name: string;
  available: boolean;
  requiresInternet: boolean;
  configured: boolean;
  sendCommand: (envelope: ProtocolEnvelope) => Promise<ProtocolEnvelope>;
}

export function getModularTransportsOverview(): Array<{
  kind: TransportKind;
  name: string;
  configured: boolean;
  requiresInternet: boolean;
  statusNote: string;
}> {
  return [
    {
      kind: 'local_serial',
      name: 'USB Serial (Primary Local)',
      configured: true,
      requiresInternet: false,
      statusNote: 'Available via Tauri native serial command, Local Agent, or browser Web Serial fallback.',
    },
    {
      kind: 'local_lan_http',
      name: 'Local LAN HTTP (Offline Wi-Fi)',
      configured: true,
      requiresInternet: false,
      statusNote: 'Direct communication over local router or device SoftAP — no internet required.',
    },
    {
      kind: 'mqtt_optional',
      name: 'MQTT Broker (Optional Module)',
      configured: false,
      requiresInternet: false,
      statusNote: 'Not configured. Plug in a local Mosquitto broker later without changing firmware commands.',
    },
    {
      kind: 'remote_optional',
      name: 'Remote Relay / Mobile API (Optional)',
      configured: false,
      requiresInternet: true,
      statusNote: 'Inactive by design. Reserved for future Android APK, website warranty, and admin dashboard.',
    },
  ];
}
