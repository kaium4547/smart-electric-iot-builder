export type UsbConnectionState =
  | 'not_connected'
  | 'connected'
  | 'chip_identified'
  | 'ready_to_flash'
  | 'flashing'
  | 'flash_successful'
  | 'verification_successful'
  | 'failed';

export const USB_STATE_LABELS: Record<UsbConnectionState, { en: string; bn: string }> = {
  not_connected: { en: 'Not Connected', bn: 'সংযুক্ত নয়' },
  connected: { en: 'Connected', bn: 'সংযুক্ত' },
  chip_identified: { en: 'Chip Identified', bn: 'চিপ শনাক্ত হয়েছে' },
  ready_to_flash: { en: 'Ready to Flash', bn: 'ফ্ল্যাশের জন্য প্রস্তুত' },
  flashing: { en: 'Flashing', bn: 'ফ্ল্যাশ হচ্ছে' },
  flash_successful: { en: 'Flash Successful', bn: 'ফ্ল্যাশ সফল হয়েছে' },
  verification_successful: { en: 'Verification Successful', bn: 'যাচাইকরণ সফল হয়েছে' },
  failed: { en: 'Failed', bn: 'ব্যর্থ হয়েছে' },
};

export const ALLOWED_BAUD_RATES = [9600, 19200, 38400, 57600, 74880, 115200, 230400, 460800, 921600] as const;
export const ALLOWED_CHIP_TARGETS = [
  'esp8266',
  'esp32',
  'esp32s2',
  'esp32s3',
  'esp32c2',
  'esp32c3',
  'esp32c6',
  'esp32h2',
] as const;

export const DEFAULT_AGENT_URL = 'http://127.0.0.1:17842';
export const MAX_FIRMWARE_BYTES = 16 * 1024 * 1024;

const VALID_PORT_RE = /^(COM\d{1,3}|\/dev\/tty[A-Za-z0-9._-]+)$/i;
const VALID_OFFSET_RE = /^0x[0-9a-fA-F]{1,8}$/;
const VALID_SHA256_RE = /^[0-9a-fA-F]{64}$/;

const USB_ADAPTER_TABLE: Array<{ vid: number; pid: number; adapterName: string; familyHint: string }> = [
  { vid: 0x10c4, pid: 0xea60, adapterName: 'Silicon Labs CP210x USB-to-UART', familyHint: 'CP210x' },
  { vid: 0x10c4, pid: 0xea70, adapterName: 'Silicon Labs CP2105 Dual USB-to-UART', familyHint: 'CP210x' },
  { vid: 0x1a86, pid: 0x7523, adapterName: 'WCH CH340/CH341 USB-to-Serial', familyHint: 'CH340/CH341' },
  { vid: 0x1a86, pid: 0x55d4, adapterName: 'WCH CH9102F USB-to-Serial', familyHint: 'CH9102' },
  { vid: 0x0403, pid: 0x6001, adapterName: 'FTDI FT232R USB-to-UART', familyHint: 'FTDI' },
  { vid: 0x0403, pid: 0x6015, adapterName: 'FTDI FT231X USB-to-UART', familyHint: 'FTDI' },
  { vid: 0x303a, pid: 0x1001, adapterName: 'Espressif Native USB Serial/JTAG', familyHint: 'Espressif Native USB' },
  { vid: 0x303a, pid: 0x0002, adapterName: 'Espressif ESP32-S2 Native USB', familyHint: 'Espressif Native USB' },
];

export interface UsbAdapterInfo {
  adapterName: string;
  familyHint: string;
  vidHex: string | null;
  pidHex: string | null;
  mcuConfirmed: false;
  note: string;
}

export interface AgentHealthResponse {
  status: string;
  agent_version: string;
  host: string;
  port: number;
  python_version: string;
  pyserial_available: boolean;
  esptool_available: boolean;
  platformio_available: boolean;
}

export interface AgentPortRecord {
  port: string;
  vid: string | null;
  pid: string | null;
  adapter_name: string;
  description: string;
  note: string;
}

export interface ChipIdentificationResult {
  chip_family: 'ESP8266' | 'ESP32' | null;
  chip_target: string | null;
  chip_model: string | null;
  revision: string | null;
  mac_address: string | null;
  flash_id: string | null;
  flash_size: string | null;
  inferred_dev_board: string | null;
  dev_board_note: string;
  raw_output: string;
}

export interface FlashStatusResponse {
  status: 'idle' | 'flashing' | 'success' | 'failed' | 'cancelled';
  progress: number;
  logs: string[];
  error: string | null;
  verified: boolean;
}

export interface SerialLine {
  seq: string;
  ts: string;
  text: string;
}

export interface SerialReadResponse {
  connected: boolean;
  port: string | null;
  baud: number | null;
  error: string | null;
  seq: number;
  lines: SerialLine[];
}

export interface FirmwareValidationInput {
  filename: string;
  fileSizeBytes: number;
  chipTarget: string;
  detectedChipTarget?: string | null;
  flashOffset: string;
  expectedSha256?: string;
  actualSha256: string;
  detectedFlashSize?: string | null;
  userConfirmed: boolean;
  eraseFlash?: boolean;
  confirmEraseFlash?: boolean;
  allowEraseFlash?: boolean;
  port: string;
  baud: number;
}

export interface FirmwareValidationResult {
  valid: boolean;
  errors: string[];
}

export function classifyUsbAdapterFromVidPid(
  vid?: number | null,
  pid?: number | null,
  description = '',
): UsbAdapterInfo {
  const vidHex = typeof vid === 'number' ? `0x${vid.toString(16).toUpperCase().padStart(4, '0')}` : null;
  const pidHex = typeof pid === 'number' ? `0x${pid.toString(16).toUpperCase().padStart(4, '0')}` : null;
  const matched =
    typeof vid === 'number' && typeof pid === 'number'
      ? USB_ADAPTER_TABLE.find((entry) => entry.vid === vid && entry.pid === pid)
      : undefined;

  let adapterName = matched?.adapterName ?? '';
  let familyHint = matched?.familyHint ?? 'Unknown';

  if (!adapterName) {
    const desc = description.toLowerCase();
    if (desc.includes('cp210')) {
      adapterName = 'Silicon Labs CP210x USB-to-UART';
      familyHint = 'CP210x';
    } else if (desc.includes('ch340') || desc.includes('ch341')) {
      adapterName = 'WCH CH340/CH341 USB-to-Serial';
      familyHint = 'CH340/CH341';
    } else if (desc.includes('ch9102')) {
      adapterName = 'WCH CH9102 USB-to-Serial';
      familyHint = 'CH9102';
    } else if (desc.includes('ftdi') || desc.includes('ft232')) {
      adapterName = 'FTDI USB-to-UART';
      familyHint = 'FTDI';
    } else if (desc.includes('espressif') || desc.includes('jtag')) {
      adapterName = 'Espressif Native USB';
      familyHint = 'Espressif Native USB';
    } else {
      adapterName = description.trim() || 'Unknown USB-UART Adapter';
    }
  }

  return {
    adapterName,
    familyHint,
    vidHex,
    pidHex,
    mcuConfirmed: false,
    note: 'MCU model cannot be confirmed from USB VID/PID alone. Run esptool chip identification.',
  };
}

export function normalizeChipTarget(chipModel: string): string | null {
  const lower = chipModel.toLowerCase();
  const mapping: Array<[string, string]> = [
    ['esp32-s3', 'esp32s3'],
    ['esp32s3', 'esp32s3'],
    ['esp32-s2', 'esp32s2'],
    ['esp32s2', 'esp32s2'],
    ['esp32-c3', 'esp32c3'],
    ['esp32c3', 'esp32c3'],
    ['esp32-c2', 'esp32c2'],
    ['esp8684', 'esp32c2'],
    ['esp32-c6', 'esp32c6'],
    ['esp32-h2', 'esp32h2'],
    ['esp8266', 'esp8266'],
    ['esp32', 'esp32'],
  ];
  for (const [token, target] of mapping) {
    if (lower.includes(token)) return target;
  }
  return null;
}

export function parseEsptoolOutput(rawOutput: string): ChipIdentificationResult {
  const chipMatch = rawOutput.match(/Chip is\s+([^\r\n]+)/);
  const macMatch = rawOutput.match(/MAC:\s*([0-9a-fA-F:]{17})/);
  const revMatch = rawOutput.match(/\(revision\s+([^)]+)\)/i);
  const flashIdMatch = rawOutput.match(/Device:\s*([0-9a-fA-F]+)/);
  const flashSizeMatch = rawOutput.match(/Detected flash size:\s*([^\r\n]+)/i);

  const chipModel = chipMatch ? chipMatch[1].trim() : null;
  const chipTarget = chipModel ? normalizeChipTarget(chipModel) : null;
  const chipFamily = chipTarget === 'esp8266' ? 'ESP8266' : chipTarget ? 'ESP32' : null;

  return {
    chip_family: chipFamily,
    chip_target: chipTarget,
    chip_model: chipModel,
    revision: revMatch ? revMatch[1].trim() : null,
    mac_address: macMatch ? macMatch[1].toLowerCase() : null,
    flash_id: flashIdMatch ? flashIdMatch[1].toLowerCase() : null,
    flash_size: flashSizeMatch ? flashSizeMatch[1].trim() : null,
    inferred_dev_board: null,
    dev_board_note: 'Development board model cannot be confirmed solely from chip ID. Verify PCB silkscreen.',
    raw_output: rawOutput,
  };
}

export function parseFlashSizeBytes(flashSizeLabel?: string | null): number | null {
  if (!flashSizeLabel) return null;
  const match = flashSizeLabel.trim().toUpperCase().match(/^(\d+)\s*MB$/);
  if (!match) return null;
  return Number(match[1]) * 1024 * 1024;
}

export function validateFirmwareForTarget(input: FirmwareValidationInput): FirmwareValidationResult {
  const errors: string[] = [];
  const port = input.port.trim();
  const filename = input.filename.trim().toLowerCase();
  const chipTarget = input.chipTarget.trim().toLowerCase();
  const detectedChip = input.detectedChipTarget?.trim().toLowerCase() || '';
  const offset = input.flashOffset.trim();
  const actualSha = input.actualSha256.trim().toLowerCase();
  const expectedSha = input.expectedSha256?.trim().toLowerCase() || '';

  if (!VALID_PORT_RE.test(port)) {
    errors.push(`Invalid serial port format: "${port || '(empty)'}".`);
  }

  if (!(ALLOWED_BAUD_RATES as readonly number[]).includes(input.baud)) {
    errors.push(`Unsupported baud rate: ${input.baud}.`);
  }

  if (!(ALLOWED_CHIP_TARGETS as readonly string[]).includes(chipTarget)) {
    errors.push(`Unsupported chip target: "${chipTarget || '(empty)'}".`);
  }

  if (detectedChip && chipTarget && detectedChip !== chipTarget) {
    errors.push(
      `Chip mismatch: selected/firmware target "${chipTarget}" does not match detected chip "${detectedChip}".`,
    );
  }

  if (filename.endsWith('.zip')) {
    errors.push('Source .zip bundles cannot be flashed. Upload a compiled .bin firmware image only.');
  } else if (!filename.endsWith('.bin')) {
    errors.push('Only compiled .bin firmware images are permitted.');
  }

  if (input.fileSizeBytes <= 0) {
    errors.push('Firmware binary is empty (0 bytes).');
  } else if (input.fileSizeBytes > MAX_FIRMWARE_BYTES) {
    errors.push(`Firmware binary exceeds maximum allowed size (${MAX_FIRMWARE_BYTES} bytes).`);
  }

  if (!VALID_OFFSET_RE.test(offset)) {
    errors.push('Explicit valid hexadecimal flash offset is required (e.g., 0x0 or 0x1000). Offsets are never invented.');
  } else {
    const flashBytes = parseFlashSizeBytes(input.detectedFlashSize);
    if (flashBytes !== null) {
      const offsetInt = Number.parseInt(offset, 16);
      if (offsetInt + input.fileSizeBytes > flashBytes) {
        errors.push(
          `Firmware (${input.fileSizeBytes} bytes at ${offset}) exceeds detected flash size (${input.detectedFlashSize}).`,
        );
      }
    }
  }

  if (!VALID_SHA256_RE.test(actualSha)) {
    errors.push('Computed SHA-256 checksum is invalid.');
  }

  if (expectedSha) {
    if (!VALID_SHA256_RE.test(expectedSha)) {
      errors.push('Expected SHA-256 must be a 64-character hexadecimal string.');
    } else if (actualSha !== expectedSha) {
      errors.push(`SHA-256 mismatch: expected ${expectedSha}, got ${actualSha}.`);
    }
  }

  if (!input.userConfirmed) {
    errors.push('Explicit user confirmation is required before flashing.');
  }

  if (input.eraseFlash && !(input.allowEraseFlash && input.confirmEraseFlash)) {
    errors.push('Full flash erase is blocked unless explicitly enabled in agent config and confirmed.');
  }

  return { valid: errors.length === 0, errors };
}

export function buildEsptoolFlashArgs(params: {
  port: string;
  chipTarget: string;
  baud: number;
  flashOffset: string;
  binFilename: string;
  verify?: boolean;
}): string[] {
  const port = params.port.trim();
  const chip = params.chipTarget.trim().toLowerCase();
  const offset = params.flashOffset.trim();
  const filename = params.binFilename.trim();

  if (!VALID_PORT_RE.test(port)) {
    throw new Error(`Invalid port: ${port}`);
  }
  if (!(ALLOWED_CHIP_TARGETS as readonly string[]).includes(chip)) {
    throw new Error(`Unsupported chip target: ${chip}`);
  }
  if (!(ALLOWED_BAUD_RATES as readonly number[]).includes(params.baud)) {
    throw new Error(`Unsupported baud rate: ${params.baud}`);
  }
  if (!VALID_OFFSET_RE.test(offset)) {
    throw new Error(`Invalid flash offset: ${offset}`);
  }
  if (!filename.toLowerCase().endsWith('.bin')) {
    throw new Error('Only .bin files can be passed to esptool write_flash.');
  }

  const args = [
    '-m',
    'esptool',
    '--chip',
    chip,
    '--port',
    port,
    '--baud',
    String(params.baud),
    'write_flash',
    '--flash_size',
    'detect',
  ];
  if (params.verify !== false) {
    args.push('--verify');
  }
  args.push(offset, filename);
  return args;
}

export async function computeBinarySha256(buffer: ArrayBuffer): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

// ---------- Web Serial API fallback helpers ----------

export interface WebSerialPortLike {
  getInfo: () => { usbVendorId?: number; usbProductId?: number };
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
}

interface NavigatorWithSerial {
  serial?: {
    requestPort: () => Promise<WebSerialPortLike>;
  };
}

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator && Boolean((navigator as NavigatorWithSerial).serial);
}

export async function requestWebSerialPort(): Promise<{ port: WebSerialPortLike; adapter: UsbAdapterInfo }> {
  if (!isWebSerialSupported()) {
    throw new Error('Web Serial API is not supported in this browser. Use the Windows Local Device Agent instead.');
  }
  const nav = navigator as NavigatorWithSerial;
  const port = await nav.serial!.requestPort();
  const info = port.getInfo();
  return {
    port,
    adapter: classifyUsbAdapterFromVidPid(info.usbVendorId ?? null, info.usbProductId ?? null, 'Web Serial Device'),
  };
}

// ---------- Local Device Agent HTTP client ----------

function normalizeAgentUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  const parsed = new URL(trimmed);
  if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
    throw new Error('Security restriction: Local Device Agent URL must point to 127.0.0.1 or localhost.');
  }
  return trimmed;
}

async function agentRequest<T>(
  baseUrl: string,
  path: string,
  options: { method?: 'GET' | 'POST'; token?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<T> {
  const url = `${normalizeAgentUrl(baseUrl)}${path}`;
  const headers: Record<string, string> = {};
  if (options.token?.trim()) {
    headers.Authorization = `Bearer ${options.token.trim()}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);
  try {
    const res = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : {};
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || `Agent request failed (${res.status})`);
    }
    return data as T;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export function checkAgentHealth(baseUrl: string): Promise<AgentHealthResponse> {
  return agentRequest<AgentHealthResponse>(baseUrl, '/api/health', { timeoutMs: 5000 });
}

export function listAgentPorts(baseUrl: string, token: string): Promise<{ ports: AgentPortRecord[] }> {
  return agentRequest<{ ports: AgentPortRecord[] }>(baseUrl, '/api/ports', { token, timeoutMs: 8000 });
}

export function identifyAgentChip(
  baseUrl: string,
  token: string,
  port: string,
): Promise<ChipIdentificationResult> {
  return agentRequest<ChipIdentificationResult>(baseUrl, '/api/identify', {
    method: 'POST',
    token,
    body: { port },
    timeoutMs: 30000,
  });
}

export interface AgentFlashPayload {
  port: string;
  chip_target: string;
  detected_chip_target?: string;
  filename: string;
  flash_offset: string;
  baud: number;
  expected_sha256?: string;
  detected_flash_size?: string;
  firmware_base64: string;
  user_confirmed: boolean;
  erase_flash?: boolean;
  confirm_erase_flash?: boolean;
}

export function startAgentFlash(
  baseUrl: string,
  token: string,
  payload: AgentFlashPayload,
): Promise<{ status: string; sha256: string }> {
  return agentRequest<{ status: string; sha256: string }>(baseUrl, '/api/flash', {
    method: 'POST',
    token,
    body: payload,
    timeoutMs: 25000,
  });
}

export function getAgentFlashStatus(baseUrl: string, token: string): Promise<FlashStatusResponse> {
  return agentRequest<FlashStatusResponse>(baseUrl, '/api/flash/status', { token, timeoutMs: 5000 });
}

export function cancelAgentFlash(baseUrl: string, token: string): Promise<{ cancelled: boolean }> {
  return agentRequest<{ cancelled: boolean }>(baseUrl, '/api/flash/cancel', {
    method: 'POST',
    token,
    body: {},
    timeoutMs: 8000,
  });
}

export function verifyAgentFlash(
  baseUrl: string,
  token: string,
  payload: Omit<AgentFlashPayload, 'erase_flash' | 'confirm_erase_flash' | 'user_confirmed'>,
): Promise<{ verified: boolean; logs: string }> {
  return agentRequest<{ verified: boolean; logs: string }>(baseUrl, '/api/verify', {
    method: 'POST',
    token,
    body: { ...payload, user_confirmed: true },
    timeoutMs: 65000,
  });
}

export function openAgentSerial(
  baseUrl: string,
  token: string,
  port: string,
  baud: number,
): Promise<{ connected: boolean }> {
  return agentRequest<{ connected: boolean }>(baseUrl, '/api/serial/open', {
    method: 'POST',
    token,
    body: { port, baud },
    timeoutMs: 8000,
  });
}

export function readAgentSerial(baseUrl: string, token: string, sinceSeq = 0): Promise<SerialReadResponse> {
  return agentRequest<SerialReadResponse>(baseUrl, `/api/serial/read?since=${sinceSeq}`, {
    token,
    timeoutMs: 5000,
  });
}

export function writeAgentSerial(baseUrl: string, token: string, data: string): Promise<{ ok: boolean }> {
  return agentRequest<{ ok: boolean }>(baseUrl, '/api/serial/write', {
    method: 'POST',
    token,
    body: { data },
    timeoutMs: 5000,
  });
}

export function closeAgentSerial(baseUrl: string, token: string): Promise<{ connected: boolean }> {
  return agentRequest<{ connected: boolean }>(baseUrl, '/api/serial/close', {
    method: 'POST',
    token,
    body: {},
    timeoutMs: 5000,
  });
}
