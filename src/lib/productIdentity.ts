export type ProductFamilyCode = 'SW' | 'FN' | 'PM' | 'DM' | 'SN' | 'CU';

export type SoftwareVerificationStatus = 'untested' | 'schema_validated' | 'simulated' | 'software_tested' | 'compiled';
export type HardwareVerificationStatus = 'not_tested' | 'bench_tested' | 'hardware_tested' | 'verified';

export interface ManufacturingRecord {
  batch_id: string;
  manufactured_date: string;
  assembled_by: string;
  qa_notes: string;
  software_status: SoftwareVerificationStatus;
  hardware_status: HardwareVerificationStatus;
  safety_approval_granted: boolean;
  warranty_months: number;
  service_history: Array<{
    date: string;
    action: string;
    notes: string;
    technician: string;
  }>;
}

export interface ProductIdentityRecord {
  brand_id: string;
  brand_name: string;
  product_family_id: ProductFamilyCode;
  model_number: string;
  product_id: string;
  serial_number: string;
  device_uuid: string;
  hardware_revision: string;
  firmware_version: string;
  protocol_version: string;
  qr_pairing_code: string;
  input_voltage: string;
  output_spec: string;
  channel_count: number;
  mcu_board_id: string;
  manufacturing_record: ManufacturingRecord;
  created_at: string;
  updated_at: string;
}

/**
 * Private provisioning token kept strictly separate from public serial numbers
 * and public warranty / manufacturing labels.
 */
export interface OneTimePairingSecret {
  device_uuid: string;
  token: string;
  created_at: string;
  expires_at: string;
  consumed: boolean;
}

export interface SerialSequenceState {
  brand_prefix: string;
  year_two_digit: string;
  counters: Record<string, number>;
  issued_serials: string[];
  issued_product_ids: string[];
}

export const DEFAULT_BRAND_ID = 'SE';
export const DEFAULT_BRAND_NAME = 'SMART ELECTRIC';
export const DEFAULT_SERIAL_PREFIX = 'SES';
export const CURRENT_PROTOCOL_VERSION = '1.0.0';

function getCryptoRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
    return bytes;
  }
  throw new Error('Cryptographically secure random generator is unavailable in this runtime.');
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateDeviceUuid(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = getCryptoRandomBytes(16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytesToHex(bytes);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Generates a high-entropy one-time pairing token (never derived from serial number).
 */
export function generateOneTimePairingToken(
  deviceUuid: string,
  ttlHours = 24,
): OneTimePairingSecret {
  const rawBytes = getCryptoRandomBytes(16);
  const token = `SE-OTP-${bytesToHex(rawBytes).toUpperCase()}`;
  const now = new Date();
  const expires = new Date(now.getTime() + Math.max(1, ttlHours) * 60 * 60 * 1000);
  return {
    device_uuid: deviceUuid,
    token,
    created_at: now.toISOString(),
    expires_at: expires.toISOString(),
    consumed: false,
  };
}

/**
 * Rejects any attempt to reuse a serial number or product ID as a secret pairing credential.
 */
export function isSafePairingToken(token: string, serialNumber: string, productId?: string): {
  safe: boolean;
  reason?: string;
} {
  const trimmed = token.trim();
  if (!trimmed) {
    return { safe: false, reason: 'Pairing token cannot be empty.' };
  }
  if (trimmed.toUpperCase() === serialNumber.trim().toUpperCase()) {
    return { safe: false, reason: 'Serial number must never be used as a secret authentication token.' };
  }
  if (productId && trimmed.toUpperCase() === productId.trim().toUpperCase()) {
    return { safe: false, reason: 'Product ID must never be used as a secret authentication token.' };
  }
  if (trimmed.length < 24) {
    return { safe: false, reason: 'Pairing token is too short; generate a cryptographic 128-bit one-time token.' };
  }
  return { safe: true };
}

export function createInitialSequenceState(year?: number): SerialSequenceState {
  const yr = String(year ?? new Date().getFullYear()).slice(-2);
  return {
    brand_prefix: DEFAULT_SERIAL_PREFIX,
    year_two_digit: yr,
    counters: {},
    issued_serials: [],
    issued_product_ids: [],
  };
}

function normalizeModelToken(modelNumber: string): string {
  const cleaned = modelNumber.toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const parts = cleaned.split('-');
  return parts.length > 1 ? parts.slice(1).join('') : cleaned;
}

export interface GenerateIdentityParams {
  brandId?: string;
  brandName?: string;
  familyCode: ProductFamilyCode;
  modelNumber: string;
  hardwareRevision?: string;
  firmwareVersion?: string;
  protocolVersion?: string;
  inputVoltage?: string;
  outputSpec?: string;
  channelCount: number;
  mcuBoardId: string;
  batchId?: string;
  assembledBy?: string;
  includePairingTokenInQr?: boolean;
}

/**
 * Generates a guaranteed-unique Product ID and Serial Number against the provided sequence state.
 * Also returns a separate one-time pairing secret that is NOT stored inside the public identity record.
 */
export function generateUniqueProductIdentity(
  state: SerialSequenceState,
  params: GenerateIdentityParams,
): {
  identity: ProductIdentityRecord;
  pairingSecret: OneTimePairingSecret;
  nextState: SerialSequenceState;
} {
  const brandId = (params.brandId || DEFAULT_BRAND_ID).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'SE';
  const brandName = (params.brandName || DEFAULT_BRAND_NAME).trim();
  const modelToken = normalizeModelToken(params.modelNumber).slice(0, 8) || params.familyCode;
  const counterKey = `${brandId}_${params.familyCode}_${modelToken}_${state.year_two_digit}`;

  const issuedSerialSet = new Set(state.issued_serials.map((s) => s.toUpperCase()));
  const issuedProductSet = new Set(state.issued_product_ids.map((p) => p.toUpperCase()));

  let seq = (state.counters[counterKey] ?? 0) + 1;
  let productId = '';
  let serialNumber = '';

  // Bounded monotonic search guaranteeing zero collisions within the registry.
  for (let attempts = 0; attempts < 100000; attempts++) {
    const padded = String(seq).padStart(6, '0');
    productId = `${brandId}-${modelToken}-${padded}`;
    serialNumber = `${state.brand_prefix}${state.year_two_digit}${modelToken}${padded}`;
    if (!issuedSerialSet.has(serialNumber.toUpperCase()) && !issuedProductSet.has(productId.toUpperCase())) {
      break;
    }
    seq += 1;
  }

  const deviceUuid = generateDeviceUuid();
  const pairingSecret = generateOneTimePairingToken(deviceUuid, 24);
  const nowIso = new Date().toISOString();

  const qrPairingCode = buildQrPairingPayload({
    brand: brandId,
    productId,
    serialNumber,
    model: params.modelNumber,
    hwRev: params.hardwareRevision || 'REV 1.0',
    fwVer: params.firmwareVersion || '1.0.0',
    proto: params.protocolVersion || CURRENT_PROTOCOL_VERSION,
    uuid: deviceUuid,
    oneTimeToken: params.includePairingTokenInQr ? pairingSecret.token : undefined,
  });

  const identity: ProductIdentityRecord = {
    brand_id: brandId,
    brand_name: brandName,
    product_family_id: params.familyCode,
    model_number: params.modelNumber.toUpperCase(),
    product_id: productId,
    serial_number: serialNumber,
    device_uuid: deviceUuid,
    hardware_revision: params.hardwareRevision || 'REV 1.0',
    firmware_version: params.firmwareVersion || '1.0.0',
    protocol_version: params.protocolVersion || CURRENT_PROTOCOL_VERSION,
    qr_pairing_code: qrPairingCode,
    input_voltage: params.inputVoltage || '100-240V AC 50/60Hz',
    output_spec: params.outputSpec || `${params.channelCount} Channel Output`,
    channel_count: params.channelCount,
    mcu_board_id: params.mcuBoardId,
    manufacturing_record: {
      batch_id: params.batchId || `B${state.year_two_digit}${params.familyCode}-001`,
      manufactured_date: nowIso.slice(0, 10),
      assembled_by: params.assembledBy || 'Local Bench',
      qa_notes: 'Generated offline in Smart Electric Studio. Hardware testing pending physical bench run.',
      software_status: 'schema_validated',
      hardware_status: 'not_tested',
      safety_approval_granted: false,
      warranty_months: 12,
      service_history: [],
    },
    created_at: nowIso,
    updated_at: nowIso,
  };

  const nextState: SerialSequenceState = {
    ...state,
    counters: {
      ...state.counters,
      [counterKey]: seq,
    },
    issued_serials: [...state.issued_serials, serialNumber],
    issued_product_ids: [...state.issued_product_ids, productId],
  };

  return { identity, pairingSecret, nextState };
}

/**
 * Compact deterministic QR payload string. Never puts a permanent secret inside.
 * `oneTimeToken` is only included when explicitly generating a temporary pairing card.
 */
export function buildQrPairingPayload(input: {
  brand: string;
  productId: string;
  serialNumber: string;
  model: string;
  hwRev: string;
  fwVer: string;
  proto: string;
  uuid: string;
  oneTimeToken?: string;
}): string {
  const payload: Record<string, string> = {
    b: input.brand,
    pid: input.productId,
    sn: input.serialNumber,
    m: input.model,
    hw: input.hwRev,
    fw: input.fwVer,
    pv: input.proto,
    uid: input.uuid,
  };
  if (input.oneTimeToken) {
    payload.otp = input.oneTimeToken;
  }
  return `SE1:${JSON.stringify(payload)}`;
}

export function validateIdentityUniqueness(records: ProductIdentityRecord[]): {
  valid: boolean;
  duplicateSerials: string[];
  duplicateProductIds: string[];
  duplicateUuids: string[];
} {
  const serialSeen = new Set<string>();
  const productSeen = new Set<string>();
  const uuidSeen = new Set<string>();
  const duplicateSerials: string[] = [];
  const duplicateProductIds: string[] = [];
  const duplicateUuids: string[] = [];

  for (const r of records) {
    const sn = r.serial_number.toUpperCase();
    const pid = r.product_id.toUpperCase();
    const uid = r.device_uuid.toLowerCase();

    if (serialSeen.has(sn)) duplicateSerials.push(r.serial_number);
    serialSeen.add(sn);

    if (productSeen.has(pid)) duplicateProductIds.push(r.product_id);
    productSeen.add(pid);

    if (uuidSeen.has(uid)) duplicateUuids.push(r.device_uuid);
    uuidSeen.add(uid);
  }

  return {
    valid: duplicateSerials.length === 0 && duplicateProductIds.length === 0 && duplicateUuids.length === 0,
    duplicateSerials,
    duplicateProductIds,
    duplicateUuids,
  };
}

/**
 * Strips any one-time pairing token from a QR string before exporting public/warranty labels.
 */
export function sanitizePublicQrPayload(qrCode: string): string {
  if (!qrCode.startsWith('SE1:')) return qrCode;
  try {
    const obj = JSON.parse(qrCode.slice(4)) as Record<string, unknown>;
    delete obj.otp;
    return `SE1:${JSON.stringify(obj)}`;
  } catch {
    return qrCode;
  }
}

/**
 * Generates a real, self-contained binary PDF 1.4 document embedding a JPEG image
 * at exact physical millimeter dimensions — zero popups, zero external libraries.
 */
export function buildSinglePagePdfFromJpeg(params: {
  jpegBytes: Uint8Array;
  pixelWidth: number;
  pixelHeight: number;
  pageWidthMm: number;
  pageHeightMm: number;
  title?: string;
}): Uint8Array {
  const MM_TO_PT = 72 / 25.4;
  const pageW = Number((params.pageWidthMm * MM_TO_PT).toFixed(2));
  const pageH = Number((params.pageHeightMm * MM_TO_PT).toFixed(2));
  const safeTitle = (params.title || 'SMART ELECTRIC Label').replace(/[()\\]/g, ' ');

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteLength = 0;

  const pushBytes = (data: Uint8Array) => {
    chunks.push(data);
    byteLength += data.length;
  };
  const pushText = (text: string) => {
    pushBytes(encoder.encode(text));
  };

  pushText('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  const writeObj = (num: number, content: string | Uint8Array[]) => {
    offsets[num] = byteLength;
    pushText(`${num} 0 obj\n`);
    if (typeof content === 'string') {
      pushText(content);
    } else {
      for (const c of content) pushBytes(c);
    }
    pushText('\nendobj\n');
  };

  writeObj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  writeObj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  writeObj(
    3,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`,
  );
  writeObj(4, [
    encoder.encode(
      `<< /Type /XObject /Subtype /Image /Width ${params.pixelWidth} /Height ${params.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${params.jpegBytes.length} >>\nstream\n`,
    ),
    params.jpegBytes,
    encoder.encode('\nendstream'),
  ]);

  const contentStream = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ`;
  writeObj(5, `<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream`);
  writeObj(6, `<< /Title (${safeTitle}) /Producer (Smart Electric Studio Offline PDF Engine) >>`);

  const xrefOffset = byteLength;
  pushText(`xref\n0 7\n0000000000 65535 f \n`);
  for (let i = 1; i <= 6; i++) {
    pushText(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushText(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  const out = new Uint8Array(byteLength);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}

export function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64Idx = dataUrl.indexOf(',');
  const base64 = base64Idx >= 0 ? dataUrl.slice(base64Idx + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
