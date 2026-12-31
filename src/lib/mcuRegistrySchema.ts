import { z } from 'zod';

export const MCU_REGISTRY_SCHEMA_VERSION = '2.0.0';
export const MCU_REGISTRY_DATA_VERSION = '2026.12.1';
export const MCU_REGISTRY_UPDATED_AT = '2026-12-26';

export type McuLevel = 'silicon' | 'module' | 'dev_board';
export type McuFamilyGroup = 'ESP8266' | 'ESP32';
export type ValidationStatus = 'verified' | 'partially_verified' | 'untested' | 'unsupported';
export type PinRole =
  | 'general_io'
  | 'strapping'
  | 'flash_reserved'
  | 'psram_reserved'
  | 'usb_native'
  | 'uart0_boot'
  | 'input_only'
  | 'adc_only'
  | 'rtc_wake';
export type PinMapStatus =
  | 'verified_datasheet'
  | 'verify_clone_silkscreen'
  | 'silicon_reference_only'
  | 'pending_schematic';
export type UsbInterfaceType = 'none' | 'bridge_uart' | 'native_cdc_jtag' | 'native_otg_hs_fs';

export interface McuBuildTarget {
  familyTarget: 'esp8266' | 'esp32';
  platformioPlatform: 'espressif8266' | 'espressif32';
  chipTarget: string;
  defaultBoardId: string;
  defaultEnvName: string;
  defaultFramework: 'arduino' | 'espidf';
  availableFrameworks: string[];
  flashMode: string;
  psramBuildFlag?: string;
  uploadProtocol: string;
  buildTargetNote: string;
}

export interface GpioPinRecord {
  gpio: number;
  boardLabel?: string;
  role: PinRole;
  usable: boolean;
  digitalIn: boolean;
  digitalOut: boolean;
  pwm: boolean;
  interrupt: boolean;
  adc: boolean;
  adcNote?: string;
  i2cCapable: boolean;
  spiCapable: boolean;
  uartCapable: boolean;
  strapping: boolean;
  strappingNote?: string;
  note: string;
}

export interface McuFlashSpec {
  minMb?: number;
  maxMb?: number;
  typicalMb?: number;
  interface: string;
  label: string;
}

export interface McuPsramSpec {
  present: boolean;
  sizeMb: number;
  type: 'none' | 'quad' | 'octal' | 'stacked_hs' | 'optional';
  label: string;
}

export interface McuUsbSpec {
  type: UsbInterfaceType;
  bridgeChip?: string;
  dMinusGpio?: number;
  dPlusGpio?: number;
  label: string;
}

export interface McuBootSpec {
  strappingGpios: number[];
  flashVoltageNote?: string;
  downloadModeHint: string;
  summary: string;
}

export interface McuConnectivitySpec {
  wifi: boolean;
  wifiDetail: string;
  bluetooth: boolean;
  bluetoothDetail: string;
  ieee802154: boolean;
  ieee802154Detail: string;
}

export interface McuBoardRegistryEntry {
  id: string;
  name: string;
  level: McuLevel;
  familyGroup: McuFamilyGroup;
  mcuFamily: string;
  parentSiliconId?: string;
  parentModuleId?: string;
  cpuArch: string;
  clockMhz: string;
  operatingVoltage: string;
  // Structured specifications
  flash: McuFlashSpec;
  psram: McuPsramSpec;
  usb: McuUsbSpec;
  boot: McuBootSpec;
  connectivity: McuConnectivitySpec;
  buildTarget: McuBuildTarget;
  pinMapStatus: PinMapStatus;
  pinMap: GpioPinRecord[];
  // Human-readable summaries preserved for UI and Hardware Configurator compatibility
  flashCapacity: string;
  psramCapacity: string;
  availableGpio: string;
  reservedGpio: string;
  strappingPins: string;
  usbPins: string;
  uartPins: string;
  i2cSupport: string;
  spiSupport: string;
  pwmSupport: string;
  adcSupport: string;
  wifiSupport: boolean;
  wifiDetail: string;
  bluetoothSupport: boolean;
  bluetoothDetail: string;
  ieee802154Support: boolean;
  supportedFrameworks: string[];
  revision: string;
  datasheetRef: string;
  validationStatus: ValidationStatus;
  verificationNotes: string;
  limitations: string[];
  summaryEn: string;
  summaryBn: string;
}

export const VALIDATION_STATUS_LABELS: Record<ValidationStatus, { en: string; bn: string }> = {
  verified: { en: 'Verified', bn: 'Verified (যাচাইকৃত)' },
  partially_verified: { en: 'Partially Verified', bn: 'Partially Verified (আংশিক)' },
  untested: { en: 'Untested', bn: 'Untested (অপরীক্ষিত)' },
  unsupported: { en: 'Unsupported', bn: 'Unsupported (অসমর্থিত)' },
};

export const LEVEL_LABELS: Record<McuLevel, { en: string; bn: string }> = {
  silicon: { en: 'MCU Silicon', bn: 'MCU চিপ' },
  module: { en: 'Module', bn: 'মডিউল' },
  dev_board: { en: 'Dev Board', bn: 'ডেভ বোর্ড' },
};

export const PIN_MAP_STATUS_LABELS: Record<PinMapStatus, string> = {
  verified_datasheet: 'Verified against datasheet/schematic',
  verify_clone_silkscreen: 'Verify PCB silkscreen (clone variance)',
  silicon_reference_only: 'Silicon reference only (depends on module)',
  pending_schematic: 'Pending verified schematic — no pinout assumed',
};

export const gpioPinRecordSchema = z.object({
  gpio: z.number().int().min(0).max(56),
  boardLabel: z.string().min(1).optional(),
  role: z.enum([
    'general_io',
    'strapping',
    'flash_reserved',
    'psram_reserved',
    'usb_native',
    'uart0_boot',
    'input_only',
    'adc_only',
    'rtc_wake',
  ]),
  usable: z.boolean(),
  digitalIn: z.boolean(),
  digitalOut: z.boolean(),
  pwm: z.boolean(),
  interrupt: z.boolean(),
  adc: z.boolean(),
  adcNote: z.string().optional(),
  i2cCapable: z.boolean(),
  spiCapable: z.boolean(),
  uartCapable: z.boolean(),
  strapping: z.boolean(),
  strappingNote: z.string().optional(),
  note: z.string().min(1),
});

export const mcuBuildTargetSchema = z.object({
  familyTarget: z.enum(['esp8266', 'esp32']),
  platformioPlatform: z.enum(['espressif8266', 'espressif32']),
  chipTarget: z.string().min(1),
  defaultBoardId: z.string().min(1),
  defaultEnvName: z.string().min(1),
  defaultFramework: z.enum(['arduino', 'espidf']),
  availableFrameworks: z.array(z.string().min(1)).min(1),
  flashMode: z.string().min(1),
  psramBuildFlag: z.string().optional(),
  uploadProtocol: z.string().min(1),
  buildTargetNote: z.string().min(1),
});

export const mcuBoardRegistryEntrySchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(2),
  level: z.enum(['silicon', 'module', 'dev_board']),
  familyGroup: z.enum(['ESP8266', 'ESP32']),
  mcuFamily: z.string().min(2),
  parentSiliconId: z.string().optional(),
  parentModuleId: z.string().optional(),
  cpuArch: z.string().min(2),
  clockMhz: z.string().min(2),
  operatingVoltage: z.string().min(2),
  flash: z.object({
    minMb: z.number().nonnegative().optional(),
    maxMb: z.number().nonnegative().optional(),
    typicalMb: z.number().nonnegative().optional(),
    interface: z.string().min(1),
    label: z.string().min(1),
  }),
  psram: z.object({
    present: z.boolean(),
    sizeMb: z.number().nonnegative(),
    type: z.enum(['none', 'quad', 'octal', 'stacked_hs', 'optional']),
    label: z.string().min(1),
  }),
  usb: z.object({
    type: z.enum(['none', 'bridge_uart', 'native_cdc_jtag', 'native_otg_hs_fs']),
    bridgeChip: z.string().optional(),
    dMinusGpio: z.number().int().optional(),
    dPlusGpio: z.number().int().optional(),
    label: z.string().min(1),
  }),
  boot: z.object({
    strappingGpios: z.array(z.number().int()),
    flashVoltageNote: z.string().optional(),
    downloadModeHint: z.string().min(1),
    summary: z.string().min(1),
  }),
  connectivity: z.object({
    wifi: z.boolean(),
    wifiDetail: z.string().min(1),
    bluetooth: z.boolean(),
    bluetoothDetail: z.string().min(1),
    ieee802154: z.boolean(),
    ieee802154Detail: z.string().min(1),
  }),
  buildTarget: mcuBuildTargetSchema,
  pinMapStatus: z.enum([
    'verified_datasheet',
    'verify_clone_silkscreen',
    'silicon_reference_only',
    'pending_schematic',
  ]),
  pinMap: z.array(gpioPinRecordSchema),
  flashCapacity: z.string().min(1),
  psramCapacity: z.string().min(1),
  availableGpio: z.string().min(1),
  reservedGpio: z.string().min(1),
  strappingPins: z.string().min(1),
  usbPins: z.string().min(1),
  uartPins: z.string().min(1),
  i2cSupport: z.string().min(1),
  spiSupport: z.string().min(1),
  pwmSupport: z.string().min(1),
  adcSupport: z.string().min(1),
  wifiSupport: z.boolean(),
  wifiDetail: z.string().min(1),
  bluetoothSupport: z.boolean(),
  bluetoothDetail: z.string().min(1),
  ieee802154Support: z.boolean(),
  supportedFrameworks: z.array(z.string().min(1)).min(1),
  revision: z.string().min(1),
  datasheetRef: z.string().min(1),
  validationStatus: z.enum(['verified', 'partially_verified', 'untested', 'unsupported']),
  verificationNotes: z.string().min(1),
  limitations: z.array(z.string()),
  summaryEn: z.string().min(1),
  summaryBn: z.string().min(1),
});

export interface RegistryValidationIssue {
  entryId: string;
  severity: 'error' | 'warning';
  code: string;
  message: string;
}

export function validateRegistryEntry(entry: McuBoardRegistryEntry): RegistryValidationIssue[] {
  const issues: RegistryValidationIssue[] = [];

  const parsed = mcuBoardRegistryEntrySchema.safeParse(entry);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      issues.push({
        entryId: entry.id,
        severity: 'error',
        code: 'SCHEMA_INVALID',
        message: `${issue.path.join('.')}: ${issue.message}`,
      });
    }
  }

  // Separate build target enforcement between ESP8266 and ESP32
  if (entry.familyGroup === 'ESP8266') {
    if (entry.buildTarget.familyTarget !== 'esp8266' || entry.buildTarget.platformioPlatform !== 'espressif8266') {
      issues.push({
        entryId: entry.id,
        severity: 'error',
        code: 'BUILD_TARGET_MISMATCH',
        message: 'ESP8266 entry must use esp8266 / espressif8266 build target.',
      });
    }
    if (entry.connectivity.bluetooth) {
      issues.push({
        entryId: entry.id,
        severity: 'error',
        code: 'INVALID_CONNECTIVITY',
        message: 'ESP8266 family has no Bluetooth radio.',
      });
    }
  } else if (entry.familyGroup === 'ESP32') {
    if (entry.buildTarget.familyTarget !== 'esp32' || entry.buildTarget.platformioPlatform !== 'espressif32') {
      issues.push({
        entryId: entry.id,
        severity: 'error',
        code: 'BUILD_TARGET_MISMATCH',
        message: 'ESP32 entry must use esp32 / espressif32 build target.',
      });
    }
  }

  // Keep flat summary booleans strictly synced with structured connectivity
  if (
    entry.wifiSupport !== entry.connectivity.wifi ||
    entry.bluetoothSupport !== entry.connectivity.bluetooth ||
    entry.ieee802154Support !== entry.connectivity.ieee802154
  ) {
    issues.push({
      entryId: entry.id,
      severity: 'error',
      code: 'CONNECTIVITY_SYNC_MISMATCH',
      message: 'Flat wireless support flags do not match structured connectivity spec.',
    });
  }

  // Duplicate GPIO check & reserved pin safety enforcement
  const seenGpios = new Set<number>();
  for (const pin of entry.pinMap) {
    if (seenGpios.has(pin.gpio)) {
      issues.push({
        entryId: entry.id,
        severity: 'error',
        code: 'DUPLICATE_GPIO',
        message: `GPIO${pin.gpio} appears more than once in pinMap.`,
      });
    }
    seenGpios.add(pin.gpio);

    const isReservedRole =
      pin.role === 'flash_reserved' ||
      pin.role === 'psram_reserved' ||
      pin.role === 'usb_native' ||
      pin.role === 'uart0_boot';
    if (isReservedRole && pin.usable) {
      issues.push({
        entryId: entry.id,
        severity: 'error',
        code: 'RESERVED_PIN_USABLE',
        message: `GPIO${pin.gpio} has reserved role "${pin.role}" but is marked usable=true.`,
      });
    }
    if (pin.role === 'input_only' && pin.digitalOut) {
      issues.push({
        entryId: entry.id,
        severity: 'error',
        code: 'INPUT_ONLY_OUTPUT',
        message: `GPIO${pin.gpio} is input_only but marked digitalOut=true.`,
      });
    }
  }

  // Never allow pending schematic entries to claim verified status
  if (entry.pinMapStatus === 'pending_schematic' && entry.validationStatus === 'verified') {
    issues.push({
      entryId: entry.id,
      severity: 'error',
      code: 'UNVERIFIED_PINMAP_MARKED_VERIFIED',
      message: 'Entry with pending_schematic pinout cannot be marked verified.',
    });
  }
  if (entry.pinMapStatus === 'pending_schematic' && entry.pinMap.length > 0) {
    issues.push({
      entryId: entry.id,
      severity: 'error',
      code: 'FABRICATED_PENDING_PINMAP',
      message: 'Entry with pending_schematic must not contain assumed pinMap records.',
    });
  }

  return issues;
}

export function validateRegistryIntegrity(entries: McuBoardRegistryEntry[]): RegistryValidationIssue[] {
  const issues: RegistryValidationIssue[] = [];
  const byId = new Map<string, McuBoardRegistryEntry>();

  for (const entry of entries) {
    if (byId.has(entry.id)) {
      issues.push({
        entryId: entry.id,
        severity: 'error',
        code: 'DUPLICATE_ID',
        message: `Duplicate registry id "${entry.id}".`,
      });
    }
    byId.set(entry.id, entry);
    issues.push(...validateRegistryEntry(entry));
  }

  for (const entry of entries) {
    if (entry.parentSiliconId) {
      const parent = byId.get(entry.parentSiliconId);
      if (!parent) {
        issues.push({
          entryId: entry.id,
          severity: 'error',
          code: 'BROKEN_SILICON_REF',
          message: `parentSiliconId "${entry.parentSiliconId}" does not exist.`,
        });
      } else if (parent.level !== 'silicon') {
        issues.push({
          entryId: entry.id,
          severity: 'error',
          code: 'INVALID_SILICON_REF_LEVEL',
          message: `parentSiliconId "${entry.parentSiliconId}" must reference level="silicon".`,
        });
      }
    }
    if (entry.parentModuleId) {
      const parent = byId.get(entry.parentModuleId);
      if (!parent) {
        issues.push({
          entryId: entry.id,
          severity: 'error',
          code: 'BROKEN_MODULE_REF',
          message: `parentModuleId "${entry.parentModuleId}" does not exist.`,
        });
      } else if (parent.level !== 'module') {
        issues.push({
          entryId: entry.id,
          severity: 'error',
          code: 'INVALID_MODULE_REF_LEVEL',
          message: `parentModuleId "${entry.parentModuleId}" must reference level="module".`,
        });
      }
    }
  }

  return issues;
}

export interface McuRegistryFilterOptions {
  search?: string;
  familyGroup?: 'all' | McuFamilyGroup;
  level?: 'all' | McuLevel;
  validationStatus?: 'all' | ValidationStatus;
  wireless?: 'all' | 'wifi' | 'ble' | 'ieee802154' | 'no_wifi';
  usb?: 'all' | 'native' | 'bridge' | 'none';
}

export function filterMcuRegistry(
  entries: McuBoardRegistryEntry[],
  options: McuRegistryFilterOptions,
): McuBoardRegistryEntry[] {
  const q = (options.search || '').trim().toLowerCase();

  return entries.filter((item) => {
    if (options.familyGroup && options.familyGroup !== 'all' && item.familyGroup !== options.familyGroup) {
      return false;
    }
    if (options.level && options.level !== 'all' && item.level !== options.level) {
      return false;
    }
    if (
      options.validationStatus &&
      options.validationStatus !== 'all' &&
      item.validationStatus !== options.validationStatus
    ) {
      return false;
    }
    if (options.wireless === 'wifi' && !item.connectivity.wifi) return false;
    if (options.wireless === 'ble' && !item.connectivity.bluetooth) return false;
    if (options.wireless === 'ieee802154' && !item.connectivity.ieee802154) return false;
    if (options.wireless === 'no_wifi' && item.connectivity.wifi) return false;

    if (options.usb === 'native' && item.usb.type !== 'native_cdc_jtag' && item.usb.type !== 'native_otg_hs_fs') {
      return false;
    }
    if (options.usb === 'bridge' && item.usb.type !== 'bridge_uart') return false;
    if (options.usb === 'none' && item.usb.type !== 'none') return false;

    if (q) {
      const haystack = [
        item.id,
        item.name,
        item.mcuFamily,
        item.familyGroup,
        item.revision,
        item.cpuArch,
        item.datasheetRef,
        item.buildTarget.chipTarget,
        item.buildTarget.defaultBoardId,
        item.buildTarget.platformioPlatform,
        item.flashCapacity,
        item.psramCapacity,
        item.availableGpio,
        item.summaryEn,
        item.summaryBn,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

export function getUsableOutputPins(entry: McuBoardRegistryEntry): GpioPinRecord[] {
  return entry.pinMap.filter((p) => p.usable && p.digitalOut);
}

export function getRegistryCounts(entries: McuBoardRegistryEntry[]) {
  return {
    total: entries.length,
    esp8266: entries.filter((e) => e.familyGroup === 'ESP8266').length,
    esp32: entries.filter((e) => e.familyGroup === 'ESP32').length,
    silicon: entries.filter((e) => e.level === 'silicon').length,
    modules: entries.filter((e) => e.level === 'module').length,
    devBoards: entries.filter((e) => e.level === 'dev_board').length,
    verified: entries.filter((e) => e.validationStatus === 'verified').length,
    partiallyVerified: entries.filter((e) => e.validationStatus === 'partially_verified').length,
    untested: entries.filter((e) => e.validationStatus === 'untested').length,
    unsupported: entries.filter((e) => e.validationStatus === 'unsupported').length,
  };
}
