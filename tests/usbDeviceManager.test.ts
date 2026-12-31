import assert from 'node:assert/strict';
import test from 'node:test';
import {
  USB_STATE_LABELS,
  buildEsptoolFlashArgs,
  classifyUsbAdapterFromVidPid,
  computeBinarySha256,
  parseEsptoolOutput,
  validateFirmwareForTarget,
} from '../src/lib/usbDeviceClient';

test('USB adapter classification identifies common bridges without confirming MCU', () => {
  const cp210x = classifyUsbAdapterFromVidPid(0x10c4, 0xea60);
  assert.match(cp210x.adapterName, /CP210x/);
  assert.equal(cp210x.mcuConfirmed, false);

  const ch340 = classifyUsbAdapterFromVidPid(0x1a86, 0x7523);
  assert.match(ch340.adapterName, /CH340/);
  assert.equal(ch340.mcuConfirmed, false);

  const ftdi = classifyUsbAdapterFromVidPid(0x0403, 0x6001);
  assert.match(ftdi.adapterName, /FTDI/);

  const nativeUsb = classifyUsbAdapterFromVidPid(0x303a, 0x1001);
  assert.match(nativeUsb.adapterName, /Espressif Native USB/);
});

test('esptool output parser extracts silicon info and never invents dev board', () => {
  const raw = `
Chip is ESP32-C3 (revision v0.4)
MAC: aa:bb:cc:dd:ee:ff
Device: 4016
Detected flash size: 4MB
`;
  const parsed = parseEsptoolOutput(raw);
  assert.equal(parsed.chip_family, 'ESP32');
  assert.equal(parsed.chip_target, 'esp32c3');
  assert.equal(parsed.revision, 'v0.4');
  assert.equal(parsed.mac_address, 'aa:bb:cc:dd:ee:ff');
  assert.equal(parsed.flash_id, '4016');
  assert.equal(parsed.flash_size, '4MB');
  assert.equal(parsed.inferred_dev_board, null);
});

test('firmware validator accepts valid .bin and rejects unsafe flashing attempts', async () => {
  const bytes = new TextEncoder().encode('mock-compiled-firmware-bytes');
  const sha = await computeBinarySha256(bytes.buffer);

  const ok = validateFirmwareForTarget({
    filename: 'smart-light-esp32s3.bin',
    fileSizeBytes: bytes.byteLength,
    chipTarget: 'esp32s3',
    detectedChipTarget: 'esp32s3',
    flashOffset: '0x10000',
    expectedSha256: sha,
    actualSha256: sha,
    detectedFlashSize: '8MB',
    userConfirmed: true,
    port: 'COM3',
    baud: 460800,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.errors.length, 0);

  const zipRejected = validateFirmwareForTarget({
    filename: 'firmware-source.zip',
    fileSizeBytes: bytes.byteLength,
    chipTarget: 'esp32s3',
    detectedChipTarget: 'esp32s3',
    flashOffset: '0x10000',
    actualSha256: sha,
    userConfirmed: true,
    port: 'COM3',
    baud: 115200,
  });
  assert.equal(zipRejected.valid, false);
  assert.ok(zipRejected.errors.some((e) => e.includes('.zip')));

  const targetMismatch = validateFirmwareForTarget({
    filename: 'esp32.bin',
    fileSizeBytes: bytes.byteLength,
    chipTarget: 'esp32',
    detectedChipTarget: 'esp8266',
    flashOffset: '0x1000',
    actualSha256: sha,
    userConfirmed: true,
    port: 'COM3',
    baud: 115200,
  });
  assert.equal(targetMismatch.valid, false);
  assert.ok(targetMismatch.errors.some((e) => e.toLowerCase().includes('mismatch')));

  const badSha = validateFirmwareForTarget({
    filename: 'esp32.bin',
    fileSizeBytes: bytes.byteLength,
    chipTarget: 'esp32',
    flashOffset: '0x1000',
    expectedSha256: 'a'.repeat(64),
    actualSha256: sha,
    userConfirmed: true,
    port: 'COM3',
    baud: 115200,
  });
  assert.equal(badSha.valid, false);
  assert.ok(badSha.errors.some((e) => e.includes('SHA-256 mismatch')));

  const missingOffsetAndConfirm = validateFirmwareForTarget({
    filename: 'esp32.bin',
    fileSizeBytes: bytes.byteLength,
    chipTarget: 'esp32',
    flashOffset: '',
    actualSha256: sha,
    userConfirmed: false,
    eraseFlash: true,
    confirmEraseFlash: true,
    allowEraseFlash: false,
    port: 'INVALID_PORT',
    baud: 115200,
  });
  assert.equal(missingOffsetAndConfirm.valid, false);
  assert.ok(missingOffsetAndConfirm.errors.length >= 4);
});

test('buildEsptoolFlashArgs enforces safe arguments and blocks bad inputs', () => {
  const args = buildEsptoolFlashArgs({
    port: 'COM7',
    chipTarget: 'esp8266',
    baud: 115200,
    flashOffset: '0x0',
    binFilename: 'firmware.bin',
    verify: true,
  });
  assert.ok(args.includes('--verify'));
  assert.ok(!args.includes('erase_flash'));
  assert.equal(args[args.length - 1], 'firmware.bin');

  assert.throws(() =>
    buildEsptoolFlashArgs({
      port: 'COM7;whoami',
      chipTarget: 'esp8266',
      baud: 115200,
      flashOffset: '0x0',
      binFilename: 'firmware.bin',
    }),
  );
  assert.throws(() =>
    buildEsptoolFlashArgs({
      port: 'COM7',
      chipTarget: 'esp8266',
      baud: 115200,
      flashOffset: '0x0',
      binFilename: 'bundle.zip',
    }),
  );
});

test('all 8 explicit USB connection states have English and Bangla labels', () => {
  const expectedKeys = [
    'not_connected',
    'connected',
    'chip_identified',
    'ready_to_flash',
    'flashing',
    'flash_successful',
    'verification_successful',
    'failed',
  ] as const;
  for (const key of expectedKeys) {
    assert.ok(USB_STATE_LABELS[key].en.length > 0);
    assert.ok(USB_STATE_LABELS[key].bn.length > 0);
  }
});
