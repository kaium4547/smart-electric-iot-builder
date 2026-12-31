import { z } from 'zod';
import {
  CURRENT_PROTOCOL_VERSION,
  ProductFamilyCode,
  ProductIdentityRecord,
  SerialSequenceState,
  generateUniqueProductIdentity,
  sanitizePublicQrPayload,
} from './productIdentity';
import { DeviceDescriptor } from './deviceProtocol';

export const PROJECT_BUNDLE_SCHEMA = 'smart-electric-studio/project-bundle' as const;
export const PROJECT_BUNDLE_VERSION = '1.0.0' as const;

export interface ProductTemplateSpec {
  id: string;
  name: string;
  family_code: ProductFamilyCode;
  model_number: string;
  mcu_board_id: string;
  mcu_family: DeviceDescriptor['mcu_family'];
  channel_count: number;
  input_voltage: string;
  output_spec: string;
  capabilities: string[];
  default_channels: Array<{
    index: number;
    name: string;
    kind: 'relay' | 'dimmer' | 'fan_speed' | 'pump' | 'sensor' | 'custom_gpio';
    gpio: number | null;
    safe_boot_state: 'off' | 'last_state';
  }>;
  safe_boot_policy: 'always_off' | 'last_state';
  description: string;
  recommended_route: 'schematic-mapping' | 'hardware-configurator' | 'firmware-builder';
}

export const PRODUCT_TEMPLATES: ProductTemplateSpec[] = [
  {
    id: 'tpl-smart-4ch-switch',
    name: 'Smart 4 Channel Switch',
    family_code: 'SW',
    model_number: 'SES-SW4',
    mcu_board_id: 'esp32-s3-n16r8-board',
    mcu_family: 'esp32s3',
    channel_count: 4,
    input_voltage: '100-240V AC 50/60Hz',
    output_spec: '4× Relay · 10A/ch resistive',
    capabilities: ['relay_control', 'physical_buttons', 'status_led', 'local_http', 'usb_serial'],
    default_channels: [
      { index: 1, name: 'Light 1', kind: 'relay', gpio: 4, safe_boot_state: 'off' },
      { index: 2, name: 'Light 2', kind: 'relay', gpio: 5, safe_boot_state: 'off' },
      { index: 3, name: 'Light 3', kind: 'relay', gpio: 6, safe_boot_state: 'off' },
      { index: 4, name: 'Light 4', kind: 'relay', gpio: 7, safe_boot_state: 'off' },
    ],
    safe_boot_policy: 'always_off',
    description: '4-gang mains relay switch using safer non-strapping ESP32-S3 GPIOs (GPIO4–7) with pull-up boot safety.',
    recommended_route: 'schematic-mapping',
  },
  {
    id: 'tpl-smart-6ch-switch',
    name: 'Smart 6 Channel Switch',
    family_code: 'SW',
    model_number: 'SES-SW6',
    mcu_board_id: 'esp32-s3-n16r8-board',
    mcu_family: 'esp32s3',
    channel_count: 6,
    input_voltage: '100-240V AC 50/60Hz',
    output_spec: '6× Relay · 10A/ch resistive',
    capabilities: ['relay_control', 'physical_buttons', 'status_led', 'i2c_expansion', 'local_http'],
    default_channels: [
      { index: 1, name: 'Load 1', kind: 'relay', gpio: 4, safe_boot_state: 'off' },
      { index: 2, name: 'Load 2', kind: 'relay', gpio: 5, safe_boot_state: 'off' },
      { index: 3, name: 'Load 3', kind: 'relay', gpio: 6, safe_boot_state: 'off' },
      { index: 4, name: 'Load 4', kind: 'relay', gpio: 7, safe_boot_state: 'off' },
      { index: 5, name: 'Load 5', kind: 'relay', gpio: 15, safe_boot_state: 'off' },
      { index: 6, name: 'Load 6', kind: 'relay', gpio: 16, safe_boot_state: 'off' },
    ],
    safe_boot_policy: 'always_off',
    description: '6-channel lighting/appliance board with independent relay outputs and optional MCP23017 expansion.',
    recommended_route: 'hardware-configurator',
  },
  {
    id: 'tpl-fan-controller',
    name: 'Fan Controller',
    family_code: 'FN',
    model_number: 'SES-FN2',
    mcu_board_id: 'esp32-s3-n16r8-board',
    mcu_family: 'esp32s3',
    channel_count: 2,
    input_voltage: '100-240V AC 50/60Hz',
    output_spec: '2× Fan Speed · Stepped/TRIAC',
    capabilities: ['fan_speed', 'mode_control', 'physical_buttons', 'zero_cross_check', 'local_http'],
    default_channels: [
      { index: 1, name: 'Ceiling Fan 1', kind: 'fan_speed', gpio: 4, safe_boot_state: 'off' },
      { index: 2, name: 'Ceiling Fan 2', kind: 'fan_speed', gpio: 5, safe_boot_state: 'off' },
    ],
    safe_boot_policy: 'always_off',
    description: 'Dual ceiling fan controller supporting stepped capacitor relay banks or isolated TRIAC + zero-cross validation.',
    recommended_route: 'hardware-configurator',
  },
  {
    id: 'tpl-pump-controller',
    name: 'Pump Controller',
    family_code: 'PM',
    model_number: 'SES-PM1',
    mcu_board_id: 'esp32-s3-n16r8-board',
    mcu_family: 'esp32s3',
    channel_count: 1,
    input_voltage: '220-240V AC 50Hz',
    output_spec: '1× Contactor Relay · Dry-run guard',
    capabilities: ['pump_control', 'float_sensor', 'dry_run_protection', 'max_runtime_guard', 'local_http'],
    default_channels: [
      { index: 1, name: 'Water Pump', kind: 'pump', gpio: 4, safe_boot_state: 'off' },
    ],
    safe_boot_policy: 'always_off',
    description: 'Heavy-duty water pump controller with mandatory always-OFF boot policy, float switch inputs, and max-runtime cutoff.',
    recommended_route: 'hardware-configurator',
  },
  {
    id: 'tpl-smart-dimmer',
    name: 'Smart Dimmer',
    family_code: 'DM',
    model_number: 'SES-DM2',
    mcu_board_id: 'esp32-s3-n16r8-board',
    mcu_family: 'esp32s3',
    channel_count: 2,
    input_voltage: '100-240V AC 50/60Hz',
    output_spec: '2× Dimmer Channel · 0–100%',
    capabilities: ['brightness_dimming', 'pwm_output', 'zero_cross_check', 'status_led', 'local_http'],
    default_channels: [
      { index: 1, name: 'Dimmer 1', kind: 'dimmer', gpio: 4, safe_boot_state: 'off' },
      { index: 2, name: 'Dimmer 2', kind: 'dimmer', gpio: 5, safe_boot_state: 'off' },
    ],
    safe_boot_policy: 'always_off',
    description: 'Dual lighting dimmer template for PWM DC LED strips or isolated AC phase-cut dimming (bench verification required).',
    recommended_route: 'hardware-configurator',
  },
  {
    id: 'tpl-sensor-module',
    name: 'Sensor Module',
    family_code: 'SN',
    model_number: 'SES-SN1',
    mcu_board_id: 'esp32-c3-devkitm-1',
    mcu_family: 'esp32c3',
    channel_count: 3,
    input_voltage: '5V DC USB-C / 3.3V Regulated',
    output_spec: 'I2C / ADC Telemetry Inputs',
    capabilities: ['sensor_telemetry', 'i2c_bus', 'low_power', 'usb_serial', 'local_http'],
    default_channels: [
      { index: 1, name: 'Temperature', kind: 'sensor', gpio: 4, safe_boot_state: 'off' },
      { index: 2, name: 'Humidity', kind: 'sensor', gpio: 5, safe_boot_state: 'off' },
      { index: 3, name: 'Ambient Light', kind: 'sensor', gpio: 1, safe_boot_state: 'off' },
    ],
    safe_boot_policy: 'always_off',
    description: 'Compact ESP32-C3 environmental sensor node with I2C bus and ADC input channels.',
    recommended_route: 'hardware-configurator',
  },
  {
    id: 'tpl-custom-esp32',
    name: 'Custom ESP32 Device',
    family_code: 'CU',
    model_number: 'SES-CU1',
    mcu_board_id: 'esp32-s3-n16r8-board',
    mcu_family: 'esp32s3',
    channel_count: 2,
    input_voltage: '5V DC USB-C / External Buck',
    output_spec: 'Configurable Custom GPIO',
    capabilities: ['custom_gpio', 'usb_serial', 'local_http'],
    default_channels: [
      { index: 1, name: 'Custom IO 1', kind: 'custom_gpio', gpio: 4, safe_boot_state: 'off' },
      { index: 2, name: 'Custom IO 2', kind: 'custom_gpio', gpio: 5, safe_boot_state: 'off' },
    ],
    safe_boot_policy: 'always_off',
    description: 'Blank engineering template for custom SMART ELECTRIC R&D prototypes with safe GPIO defaults.',
    recommended_route: 'firmware-builder',
  },
];

export interface StudioProject {
  id: string;
  name: string;
  template_id: string;
  description: string;
  identity: ProductIdentityRecord;
  descriptor: DeviceDescriptor;
  safe_boot_policy: 'always_off' | 'last_state';
  notes: string;
  recommended_route: ProductTemplateSpec['recommended_route'];
  created_at: string;
  updated_at: string;
}

export function createProjectFromTemplate(
  template: ProductTemplateSpec,
  sequenceState: SerialSequenceState,
  customName?: string,
): {
  project: StudioProject;
  pairingToken: string;
  nextSequenceState: SerialSequenceState;
} {
  const { identity, pairingSecret, nextState } = generateUniqueProductIdentity(sequenceState, {
    familyCode: template.family_code,
    modelNumber: template.model_number,
    channelCount: template.channel_count,
    mcuBoardId: template.mcu_board_id,
    inputVoltage: template.input_voltage,
    outputSpec: template.output_spec,
    includePairingTokenInQr: false,
  });

  const descriptor: DeviceDescriptor = {
    device_id: identity.device_uuid,
    product_id: identity.product_id,
    serial_number: identity.serial_number,
    model: identity.model_number,
    hardware_revision: identity.hardware_revision,
    firmware_version: identity.firmware_version,
    protocol_version: CURRENT_PROTOCOL_VERSION,
    mcu_family: template.mcu_family,
    capabilities: [...template.capabilities],
    channels: template.default_channels.map((ch) => ({ ...ch })),
    connectivity: ['usb_serial', 'wifi_lan', 'softap', 'mqtt_optional'],
  };

  const nowIso = new Date().toISOString();
  const project: StudioProject = {
    id: `proj-${identity.product_id.toLowerCase()}`,
    name: customName?.trim() || `${template.name} (${identity.product_id})`,
    template_id: template.id,
    description: template.description,
    identity,
    descriptor,
    safe_boot_policy: template.safe_boot_policy,
    notes: 'Provisional offline project. Software validation does not replace physical bench testing.',
    recommended_route: template.recommended_route,
    created_at: nowIso,
    updated_at: nowIso,
  };

  return {
    project,
    pairingToken: pairingSecret.token,
    nextSequenceState: nextState,
  };
}

/**
 * Portable Ecosystem JSON format prepared for future Android APK, Website,
 * Admin Dashboard, Warranty, Service History, and OTA integrations.
 */
export const PortableProjectBundleSchema = z.object({
  schema: z.literal(PROJECT_BUNDLE_SCHEMA),
  schema_version: z.literal(PROJECT_BUNDLE_VERSION),
  exported_at: z.string(),
  compatibility_targets: z.array(z.enum(['desktop_tauri', 'android_apk', 'company_website', 'admin_dashboard'])),
  projects: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      template_id: z.string().min(1),
      description: z.string(),
      safe_boot_policy: z.enum(['always_off', 'last_state']),
      notes: z.string(),
      recommended_route: z.enum(['schematic-mapping', 'hardware-configurator', 'firmware-builder']),
      identity: z.record(z.string(), z.unknown()),
      descriptor: z.record(z.string(), z.unknown()),
      created_at: z.string(),
      updated_at: z.string(),
    }),
  ),
  sequence_counters: z.record(z.string(), z.number().int().min(0)).optional(),
  metadata: z.object({
    contains_private_secrets: z.boolean(),
    public_warranty_ready: z.boolean(),
  }),
});

export type PortableProjectBundle = z.infer<typeof PortableProjectBundleSchema>;

export function exportPortableProjectBundle(
  projects: StudioProject[],
  sequenceState?: SerialSequenceState,
): PortableProjectBundle {
  // Always strip one-time pairing tokens from portable project exports so they are safe for warranty/website/Android handoff.
  const sanitizedProjects = projects.map((p) => ({
    ...p,
    identity: {
      ...p.identity,
      qr_pairing_code: sanitizePublicQrPayload(p.identity.qr_pairing_code),
    } as unknown as Record<string, unknown>,
    descriptor: p.descriptor as unknown as Record<string, unknown>,
  }));

  return {
    schema: PROJECT_BUNDLE_SCHEMA,
    schema_version: PROJECT_BUNDLE_VERSION,
    exported_at: new Date().toISOString(),
    compatibility_targets: ['desktop_tauri', 'android_apk', 'company_website', 'admin_dashboard'],
    projects: sanitizedProjects,
    sequence_counters: sequenceState ? { ...sequenceState.counters } : undefined,
    metadata: {
      contains_private_secrets: false,
      public_warranty_ready: true,
    },
  };
}

export function importPortableProjectBundle(rawJson: string): {
  valid: boolean;
  errors: string[];
  projects?: StudioProject[];
  bundle?: PortableProjectBundle;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    return {
      valid: false,
      errors: [err instanceof Error ? `Invalid JSON: ${err.message}` : 'Invalid JSON payload.'],
    };
  }

  const checked = PortableProjectBundleSchema.safeParse(parsed);
  if (!checked.success) {
    return {
      valid: false,
      errors: checked.error.issues.map((i) => `${i.path.join('.') || 'bundle'}: ${i.message}`),
    };
  }

  const projects = checked.data.projects as unknown as StudioProject[];
  return {
    valid: true,
    errors: [],
    projects,
    bundle: checked.data,
  };
}
