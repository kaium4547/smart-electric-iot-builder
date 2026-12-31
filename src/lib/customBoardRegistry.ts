import {
  MCU_COMPATIBILITY_REGISTRY,
  McuBoardRegistryEntry,
} from '../data/mcuCompatibilityRegistry';
import {
  McuFamilyGroup,
  McuLevel,
  ValidationStatus,
  validateRegistryEntry,
} from './mcuRegistrySchema';

export const CUSTOM_BOARD_SCHEMA = 'smart-electric-studio/custom-board' as const;
export const CUSTOM_BOARD_SCHEMA_VERSION = '1.0.0' as const;
export const CUSTOM_BOARDS_STORAGE_KEY = 'studio_custom_boards_v1';

/**
 * Planned future MCU families kept strictly as honest roadmap metadata.
 * ZERO fabricated pinouts or board compatibility claims are invented here.
 */
export interface FutureMcuRoadmapItem {
  id: string;
  manufacturer: string;
  family: string;
  architecture: string;
  status: ValidationStatus;
  note: string;
}

export const FUTURE_MCU_ROADMAP: FutureMcuRoadmapItem[] = [
  {
    id: 'roadmap-esp32-c6',
    manufacturer: 'Espressif',
    family: 'ESP32-C6',
    architecture: 'RISC-V (Wi-Fi 6 / 802.15.4)',
    status: 'untested',
    note: 'Registry schema ready; add verified datasheet pinout before enabling firmware builds.',
  },
  {
    id: 'roadmap-esp32-h2',
    manufacturer: 'Espressif',
    family: 'ESP32-H2',
    architecture: 'RISC-V (BLE / 802.15.4, no Wi-Fi)',
    status: 'untested',
    note: 'Thread/Zigbee only target; requires separate non-Wi-Fi protocol transport.',
  },
  {
    id: 'roadmap-avr',
    manufacturer: 'Microchip',
    family: 'Arduino AVR',
    architecture: '8-bit AVR (ATmega328P / 2560)',
    status: 'untested',
    note: 'No native Wi-Fi/BLE; planned for local serial/external shield targets.',
  },
  {
    id: 'roadmap-stm32',
    manufacturer: 'STMicroelectronics',
    family: 'STM32',
    architecture: 'ARM Cortex-M0/M3/M4',
    status: 'untested',
    note: 'Planned for industrial DIN-rail controller boards after ESP32-S3 / ESP8266 validation.',
  },
  {
    id: 'roadmap-rp2040',
    manufacturer: 'Raspberry Pi',
    family: 'RP2040',
    architecture: 'Dual ARM Cortex-M0+',
    status: 'untested',
    note: 'Planned with PlatformIO earlephilhower / Pico SDK adapter.',
  },
];

export interface CustomBoardExportBundle {
  schema: typeof CUSTOM_BOARD_SCHEMA;
  schema_version: typeof CUSTOM_BOARD_SCHEMA_VERSION;
  exported_at: string;
  entries: McuBoardRegistryEntry[];
}

export function mergeRegistryEntries(customBoards: McuBoardRegistryEntry[]): McuBoardRegistryEntry[] {
  const customIds = new Set(customBoards.map((b) => b.id));
  const builtIn = MCU_COMPATIBILITY_REGISTRY.filter((b) => !customIds.has(b.id));
  return [...builtIn, ...customBoards];
}

export interface BoardCascadeSelection {
  familyGroup: McuFamilyGroup;
  mcuModel: string;
  moduleId: string;
  boardId: string;
  revision: string;
}

export function getCascadeOptions(
  entries: McuBoardRegistryEntry[],
  sel: Partial<BoardCascadeSelection>,
) {
  const baseMcuModel = (m: string) => m.split('(')[0].trim();

  const families = Array.from(new Set(entries.map((e) => e.familyGroup)));
  const familyGroup = sel.familyGroup && families.includes(sel.familyGroup) ? sel.familyGroup : families[0] || 'ESP32';
  const byFamily = entries.filter((e) => e.familyGroup === familyGroup);

  const mcuModels = Array.from(new Set(byFamily.map((e) => baseMcuModel(e.mcuFamily))));
  const mcuModel = sel.mcuModel && mcuModels.includes(sel.mcuModel) ? sel.mcuModel : mcuModels[0] || '';
  const byMcu = byFamily.filter((e) => baseMcuModel(e.mcuFamily) === mcuModel);

  const modules = byMcu.filter((e) => e.level === 'module');
  const moduleId = sel.moduleId && modules.some((m) => m.id === sel.moduleId) ? sel.moduleId : 'all';

  let boards = byMcu.filter((e) => e.level === 'dev_board');
  if (moduleId !== 'all') {
    const filteredBoards = boards.filter((b) => b.parentModuleId === moduleId);
    if (filteredBoards.length > 0) boards = filteredBoards;
  }
  if (boards.length === 0) boards = byMcu;

  const boardId = sel.boardId && boards.some((b) => b.id === sel.boardId) ? sel.boardId : boards[0]?.id || '';
  const selectedBoard = boards.find((b) => b.id === boardId) ?? boards[0] ?? null;

  const revisions = Array.from(
    new Set(
      byMcu
        .filter((e) => e.name === selectedBoard?.name || e.id === selectedBoard?.id)
        .map((e) => e.revision),
    ),
  );
  const revision = sel.revision && revisions.includes(sel.revision) ? sel.revision : selectedBoard?.revision || revisions[0] || 'Rev 1.0';

  return {
    families,
    familyGroup,
    mcuModels,
    mcuModel,
    modules,
    moduleId,
    boards,
    boardId,
    revisions,
    revision,
    selectedBoard,
  };
}

export function createCustomBoardTemplate(params: {
  id: string;
  name: string;
  familyGroup: McuFamilyGroup;
  mcuFamily: string;
  level?: McuLevel;
  revision?: string;
  clockMhz?: string;
  flashMb?: number;
  psramMb?: number;
  datasheetRef?: string;
  schematicRef?: string;
}): McuBoardRegistryEntry {
  const is8266 = params.familyGroup === 'ESP8266';
  const safeId = params.id.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'custom-board';
  const flashMb = params.flashMb ?? (is8266 ? 4 : 8);
  const psramMb = is8266 ? 0 : (params.psramMb ?? 0);

  return {
    id: safeId,
    name: params.name.trim() || 'Custom Board Profile',
    level: params.level ?? 'dev_board',
    familyGroup: params.familyGroup,
    mcuFamily: params.mcuFamily.trim() || (is8266 ? 'ESP8266EX' : 'ESP32-S3'),
    cpuArch: is8266 ? 'Tensilica Xtensa LX106' : 'Xtensa / RISC-V (verify datasheet)',
    clockMhz: params.clockMhz?.trim() || (is8266 ? '80/160 MHz' : '240 MHz'),
    operatingVoltage: '3.3V logic',
    flash: {
      typicalMb: flashMb,
      interface: 'SPI Flash',
      label: `${flashMb} MB`,
    },
    psram: {
      present: psramMb > 0,
      sizeMb: psramMb,
      type: psramMb > 0 ? 'quad' : 'none',
      label: psramMb > 0 ? `${psramMb} MB` : 'None',
    },
    usb: {
      type: 'bridge_uart',
      label: 'USB-UART Bridge (verify PCB silkscreen)',
    },
    boot: {
      strappingGpios: is8266 ? [0, 2, 15] : [0],
      downloadModeHint: 'Hold BOOT/IO0 LOW while resetting.',
      summary: 'Custom profile — confirm exact strapping pins from board schematic.',
    },
    connectivity: {
      wifi: true,
      wifiDetail: '2.4 GHz Wi-Fi (verify variant)',
      bluetooth: !is8266,
      bluetoothDetail: is8266 ? 'Not supported on ESP8266' : 'BLE (verify silicon variant)',
      ieee802154: false,
      ieee802154Detail: 'Not enabled in custom starter profile',
    },
    buildTarget: {
      familyTarget: is8266 ? 'esp8266' : 'esp32',
      platformioPlatform: is8266 ? 'espressif8266' : 'espressif32',
      chipTarget: is8266 ? 'esp8266' : 'esp32s3',
      defaultBoardId: is8266 ? 'nodemcuv2' : 'esp32-s3-devkitc-1',
      defaultEnvName: `${safeId.replace(/-/g, '_')}_env`,
      defaultFramework: 'arduino',
      availableFrameworks: ['arduino'],
      flashMode: 'dio',
      uploadProtocol: 'esptool',
      buildTargetNote: 'User-defined custom board profile. Verify PlatformIO board ID before compiling.',
    },
    pinMapStatus: 'pending_schematic',
    pinMap: [],
    flashCapacity: `${flashMb} MB`,
    psramCapacity: psramMb > 0 ? `${psramMb} MB` : 'None',
    availableGpio: 'Pending schematic verification',
    reservedGpio: 'Pending schematic verification',
    strappingPins: is8266 ? 'GPIO0, GPIO2, GPIO15' : 'GPIO0 (verify others)',
    usbPins: 'Verify PCB schematic',
    uartPins: 'UART0 (TX/RX)',
    i2cSupport: 'Verify board schematic',
    spiSupport: 'Verify board schematic',
    pwmSupport: 'Verify board schematic',
    adcSupport: 'Verify board schematic',
    wifiSupport: true,
    wifiDetail: '2.4 GHz Wi-Fi (verify variant)',
    bluetoothSupport: !is8266,
    bluetoothDetail: is8266 ? 'Not supported on ESP8266' : 'BLE (verify silicon variant)',
    ieee802154Support: false,
    supportedFrameworks: ['Arduino'],
    revision: params.revision?.trim() || 'Rev 1.0',
    datasheetRef: params.datasheetRef?.trim() || params.schematicRef?.trim() || 'Custom user reference (unverified)',
    validationStatus: 'untested',
    verificationNotes: 'Manually added custom board profile. Never treat as verified until bench-tested against real schematic.',
    limitations: [
      'Pin map is intentionally empty until schematic pins are verified and entered.',
      'Not bench-tested on physical hardware.',
    ],
    summaryEn: `User-defined ${params.familyGroup} profile (${params.revision?.trim() || 'Rev 1.0'}). Status: Untested.`,
    summaryBn: `ব্যবহারকারীর তৈরি ${params.familyGroup} প্রোফাইল। স্ট্যাটাস: Untested।`,
  };
}

export function validateCustomBoardEntry(entry: McuBoardRegistryEntry): {
  valid: boolean;
  errors: string[];
} {
  const issues = validateRegistryEntry(entry);
  const errors = issues.filter((i) => i.severity === 'error').map((i) => `[${i.code}] ${i.message}`);
  return { valid: errors.length === 0, errors };
}

export function exportCustomBoardsJson(entries: McuBoardRegistryEntry[]): string {
  const bundle: CustomBoardExportBundle = {
    schema: CUSTOM_BOARD_SCHEMA,
    schema_version: CUSTOM_BOARD_SCHEMA_VERSION,
    exported_at: new Date().toISOString(),
    entries,
  };
  return JSON.stringify(bundle, null, 2);
}

export function importCustomBoardsJson(rawJson: string): {
  valid: boolean;
  error?: string;
  entries?: McuBoardRegistryEntry[];
} {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawJson) as Record<string, unknown>;
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : 'Invalid JSON syntax.' };
  }
  if ('binary_base64' in parsed || 'firmware_blob' in parsed) {
    return { valid: false, error: 'Binary payloads are forbidden in custom board registry JSON.' };
  }

  const candidateList = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed.entries)
      ? parsed.entries
      : null;

  if (!candidateList) {
    return { valid: false, error: 'JSON must contain an "entries" array of board profiles.' };
  }

  const validEntries: McuBoardRegistryEntry[] = [];
  const allErrors: string[] = [];
  for (const item of candidateList) {
    const entry = item as McuBoardRegistryEntry;
    const check = validateCustomBoardEntry(entry);
    if (!check.valid) {
      allErrors.push(`${entry?.id || 'unknown'}: ${check.errors.join('; ')}`);
    } else {
      validEntries.push(entry);
    }
  }

  if (allErrors.length > 0) {
    return { valid: false, error: allErrors.join(' | ') };
  }

  return { valid: true, entries: validEntries };
}
