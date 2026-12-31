import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSinglePagePdfFromJpeg,
  createInitialSequenceState,
  generateOneTimePairingToken,
  generateUniqueProductIdentity,
  isSafePairingToken,
  sanitizePublicQrPayload,
  validateIdentityUniqueness,
} from '../src/lib/productIdentity';
import {
  PRODUCT_TEMPLATES,
  createProjectFromTemplate,
  exportPortableProjectBundle,
  importPortableProjectBundle,
} from '../src/lib/productTemplates';
import {
  PROTOCOL_COMMANDS,
  buildCommandEnvelope,
  validateCommandEnvelope,
  validateDeviceDescriptor,
} from '../src/lib/deviceProtocol';
import { validateFirmwareForTarget } from '../src/lib/usbDeviceClient';

test('Product Identity Engine generates 500 unique serials, product IDs, and UUIDs without collision', () => {
  let state = createInitialSequenceState(2026);
  const records = [];

  for (let i = 0; i < 500; i++) {
    const res = generateUniqueProductIdentity(state, {
      familyCode: 'SW',
      modelNumber: 'SES-SW4',
      channelCount: 4,
      mcuBoardId: 'esp32-s3-n16r8-board',
    });
    records.push(res.identity);
    state = res.nextState;
  }

  assert.equal(records[0].product_id, 'SE-SW4-000001');
  assert.equal(records[0].serial_number, 'SES26SW4000001');
  assert.equal(records[499].product_id, 'SE-SW4-000500');
  assert.equal(records[499].serial_number, 'SES26SW4000500');

  const uniq = validateIdentityUniqueness(records);
  assert.equal(uniq.valid, true);
  assert.equal(uniq.duplicateSerials.length, 0);
  assert.equal(uniq.duplicateProductIds.length, 0);
  assert.equal(uniq.duplicateUuids.length, 0);
});

test('Pairing tokens remain strictly separate from serial numbers and public QR labels', () => {
  const state = createInitialSequenceState(2026);
  const { identity, pairingSecret } = generateUniqueProductIdentity(state, {
    familyCode: 'PM',
    modelNumber: 'SES-PM1',
    channelCount: 1,
    mcuBoardId: 'esp32-s3-n16r8-board',
    includePairingTokenInQr: true,
  });

  // Serial number must be rejected as an authentication token
  const serialAsToken = isSafePairingToken(identity.serial_number, identity.serial_number, identity.product_id);
  assert.equal(serialAsToken.safe, false);

  // Generated cryptographic OTP must pass
  const otpCheck = isSafePairingToken(pairingSecret.token, identity.serial_number, identity.product_id);
  assert.equal(otpCheck.safe, true);

  // Public sanitizer removes OTP from QR string
  assert.ok(identity.qr_pairing_code.includes('"otp"'));
  const sanitized = sanitizePublicQrPayload(identity.qr_pairing_code);
  assert.ok(!sanitized.includes('"otp"'));

  // Separate rotation creates distinct tokens
  const second = generateOneTimePairingToken(identity.device_uuid);
  assert.notEqual(second.token, pairingSecret.token);
});

test('All 7 Product Templates generate valid independent projects with unique identities', () => {
  assert.equal(PRODUCT_TEMPLATES.length, 7);
  let state = createInitialSequenceState(2026);
  const projects = [];

  for (const tpl of PRODUCT_TEMPLATES) {
    const created = createProjectFromTemplate(tpl, state);
    state = created.nextSequenceState;
    projects.push(created.project);

    const descCheck = validateDeviceDescriptor(created.project.descriptor);
    assert.equal(descCheck.valid, true, `Template ${tpl.id} descriptor failed: ${descCheck.errors.join(', ')}`);
    assert.equal(created.project.safe_boot_policy, 'always_off');
    assert.equal(created.project.identity.manufacturing_record.hardware_status, 'not_tested');
  }

  assert.equal(validateIdentityUniqueness(projects.map((p) => p.identity)).valid, true);
});

test('Portable Ecosystem JSON bundle round-trips cleanly and strips private pairing secrets', () => {
  let state = createInitialSequenceState(2026);
  const created = createProjectFromTemplate(PRODUCT_TEMPLATES[0], state);
  state = created.nextSequenceState;

  // Deliberately inject an OTP into QR before exporting
  created.project.identity.qr_pairing_code = `SE1:${JSON.stringify({
    pid: created.project.identity.product_id,
    sn: created.project.identity.serial_number,
    otp: created.pairingToken,
  })}`;

  const bundle = exportPortableProjectBundle([created.project], state);
  assert.equal(bundle.schema, 'smart-electric-studio/project-bundle');
  assert.equal(bundle.schema_version, '1.0.0');
  assert.equal(bundle.metadata.contains_private_secrets, false);
  assert.ok(!JSON.stringify(bundle).includes(created.pairingToken));

  const imported = importPortableProjectBundle(JSON.stringify(bundle));
  assert.equal(imported.valid, true);
  assert.equal(imported.projects?.length, 1);
  assert.equal(imported.projects?.[0].identity.serial_number, created.project.identity.serial_number);

  const badImport = importPortableProjectBundle('{"schema":"unknown"}');
  assert.equal(badImport.valid, false);
});

test('Universal Device Protocol validates all 9 commands and rejects unsafe inputs', () => {
  const state = createInitialSequenceState(2026);
  const { project, pairingToken } = createProjectFromTemplate(PRODUCT_TEMPLATES[0], state);
  const desc = project.descriptor;

  assert.equal(PROTOCOL_COMMANDS.length, 9);

  // Valid SET_STATE
  const setOk = buildCommandEnvelope({
    deviceId: desc.device_id,
    command: 'SET_STATE',
    payload: { channel_index: 1, state: true },
  });
  assert.equal(validateCommandEnvelope(setOk, desc).valid, true);

  // Out-of-range channel rejected
  const setBadCh = buildCommandEnvelope({
    deviceId: desc.device_id,
    command: 'SET_STATE',
    payload: { channel_index: 99, state: true },
  });
  const badChRes = validateCommandEnvelope(setBadCh, desc);
  assert.equal(badChRes.valid, false);
  assert.equal(badChRes.error_code, 'CHANNEL_OUT_OF_RANGE');

  // Serial number rejected as token
  const serialAuth = buildCommandEnvelope({
    deviceId: desc.device_id,
    command: 'UPDATE_CONFIG',
    payload: { button_debounce_ms: 40 },
    pairingToken: desc.serial_number,
  });
  const serialAuthRes = validateCommandEnvelope(serialAuth, desc);
  assert.equal(serialAuthRes.valid, false);
  assert.equal(serialAuthRes.error_code, 'INSECURE_SERIAL_AS_TOKEN');

  // Unsafe always_on boot default rejected
  const unsafeBoot = buildCommandEnvelope({
    deviceId: desc.device_id,
    command: 'UPDATE_CONFIG',
    payload: { power_restore_policy: 'always_on' },
    pairingToken,
  });
  const unsafeBootRes = validateCommandEnvelope(unsafeBoot, desc);
  assert.equal(unsafeBootRes.valid, false);
  assert.equal(unsafeBootRes.error_code, 'UNSAFE_BOOT_DEFAULT');

  // Wrong protocol major version rejected
  const badProto = buildCommandEnvelope({
    deviceId: desc.device_id,
    command: 'GET_STATUS',
    protocolVersion: '2.0.0',
  });
  assert.equal(validateCommandEnvelope(badProto, desc).error_code, 'UNSUPPORTED_PROTOCOL_VERSION');

  // OTA target mismatch rejected
  const otaMismatch = buildCommandEnvelope({
    deviceId: desc.device_id,
    command: 'OTA_UPDATE',
    pairingToken,
    payload: {
      firmware_version: '1.1.0',
      target_mcu_family: 'esp8266',
      sha256: 'a'.repeat(64),
      size_bytes: 256000,
      source: 'local_usb',
      artifact_ref: 'firmware.bin',
      user_confirmed: true,
    },
  });
  const otaRes = validateCommandEnvelope(otaMismatch, desc);
  assert.equal(otaRes.valid, false);
  assert.equal(otaRes.error_code, 'TARGET_MISMATCH');

  // Valid OTA passes
  const otaOk = buildCommandEnvelope({
    deviceId: desc.device_id,
    command: 'OTA_UPDATE',
    pairingToken,
    payload: {
      firmware_version: '1.1.0',
      target_mcu_family: 'esp32s3',
      sha256: 'b'.repeat(64),
      size_bytes: 256000,
      source: 'local_usb',
      artifact_ref: 'ses-sw4-v1.1.0.bin',
      user_confirmed: true,
    },
  });
  assert.equal(validateCommandEnvelope(otaOk, desc).valid, true);
});

test('Minimal offline PDF label generator emits valid PDF-1.4 binary structure', () => {
  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
  const pdf = buildSinglePagePdfFromJpeg({
    jpegBytes: fakeJpeg,
    pixelWidth: 840,
    pixelHeight: 480,
    pageWidthMm: 70,
    pageHeightMm: 40,
    title: 'SMART ELECTRIC TEST LABEL',
  });
  const text = new TextDecoder().decode(pdf);
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.ok(text.includes('/Subtype /Image'));
  assert.ok(text.includes('%%EOF'));
});

test('USB/Serial validation blocks mismatched chips, zip files, and unconfirmed flashes', () => {
  const res = validateFirmwareForTarget({
    filename: 'bundle.zip',
    fileSizeBytes: 1024,
    chipTarget: 'esp32s3',
    detectedChipTarget: 'esp8266',
    flashOffset: '0x0',
    actualSha256: 'c'.repeat(64),
    userConfirmed: false,
    port: 'COM3',
    baud: 115200,
  });
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes('.zip')));
  assert.ok(res.errors.some((e) => e.includes('mismatch')));
  assert.ok(res.errors.some((e) => e.includes('confirmation')));
});
