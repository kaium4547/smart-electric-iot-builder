import test from 'node:test';
import assert from 'node:assert/strict';
import { MCU_COMPATIBILITY_REGISTRY } from '../src/data/mcuCompatibilityRegistry';
import {
  FUTURE_MCU_ROADMAP,
  createCustomBoardTemplate,
  exportCustomBoardsJson,
  getCascadeOptions,
  importCustomBoardsJson,
  mergeRegistryEntries,
  validateCustomBoardEntry,
} from '../src/lib/customBoardRegistry';
import {
  autoAllocateGpioPins,
  createDefaultPinConfig,
  exportGpioProfileJson,
  createDefaultGpioProfile,
  importGpioProfileJson,
  validateGpioProfile,
} from '../src/lib/customGpioManager';
import {
  createVersionSnapshot,
  diffVersionSnapshots,
  duplicateSnapshotAsNewVersion,
} from '../src/lib/versionHistoryStore';
import {
  TESTING_STATUS_META,
  getBoardTestSummary,
  recordTestValidation,
  seedInitialTestingHistory,
} from '../src/lib/testingValidationStore';

test('custom board registry validates, cascades 5 levels, imports/exports, and blocks fake verified pinmaps', () => {
  const custom = createCustomBoardTemplate({
    id: 'se-s3-proto-r2',
    name: 'SE Custom S3 Proto',
    familyGroup: 'ESP32',
    mcuFamily: 'ESP32-S3',
    revision: 'Rev B',
    flashMb: 16,
    psramMb: 8,
    schematicRef: 'SE-SCH-002',
  });
  assert.equal(custom.validationStatus, 'untested');
  assert.equal(custom.pinMapStatus, 'pending_schematic');
  assert.equal(custom.pinMap.length, 0);
  assert.equal(validateCustomBoardEntry(custom).valid, true);

  // Attempting to mark a pending_schematic board as verified must fail
  const fakeVerified = { ...custom, validationStatus: 'verified' as const };
  assert.equal(validateCustomBoardEntry(fakeVerified).valid, false);

  // Round-trip export/import & binary rejection
  const exported = exportCustomBoardsJson([custom]);
  const imported = importCustomBoardsJson(exported);
  assert.equal(imported.valid, true);
  assert.equal(imported.entries?.length, 1);
  assert.equal(imported.entries?.[0].id, 'se-s3-proto-r2');

  const withBinary = JSON.stringify({ entries: [custom], binary_base64: 'AAAA' });
  assert.equal(importCustomBoardsJson(withBinary).valid, false);

  // 5-step cascade selector works across merged built-in + custom boards
  const merged = mergeRegistryEntries([custom]);
  const cascade = getCascadeOptions(merged, { familyGroup: 'ESP32', mcuModel: 'ESP32-S3' });
  assert.ok(cascade.families.includes('ESP8266'));
  assert.ok(cascade.families.includes('ESP32'));
  assert.ok(cascade.boards.some((b) => b.id === 'esp32-s3-n16r8-board'));
  assert.ok(cascade.boards.some((b) => b.id === 'se-s3-proto-r2'));

  // Future MCU roadmap never claims verified status
  assert.ok(FUTURE_MCU_ROADMAP.length >= 5);
  assert.ok(FUTURE_MCU_ROADMAP.every((r) => r.status === 'untested'));
});

test('custom GPIO manager catches reserved pins, duplicate channels, strapping warnings, and 5V notices', () => {
  const s3 = MCU_COMPATIBILITY_REGISTRY.find((b) => b.id === 'esp32-s3-n16r8-board')!;
  const reservedSpec = s3.pinMap.find((p) => !p.usable)!;
  const strappingSpec = s3.pinMap.find((p) => p.usable && p.strapping)!;
  const safeSpecs = s3.pinMap.filter((p) => p.usable && !p.strapping && p.digitalOut);
  assert.ok(safeSpecs.length >= 2);

  const configs = s3.pinMap.map(createDefaultPinConfig).map((cfg) => {
    if (cfg.gpio === reservedSpec.gpio) return { ...cfg, fn: 'relay' as const, direction: 'output' as const, channelId: 'bad_pin' };
    if (cfg.gpio === strappingSpec.gpio) return { ...cfg, fn: 'led' as const, direction: 'output' as const, channelId: 'strap_led' };
    if (cfg.gpio === safeSpecs[0].gpio) return { ...cfg, fn: 'relay' as const, direction: 'output' as const, channelId: 'light_01', initialState: 'ON' as const };
    if (cfg.gpio === safeSpecs[1].gpio) return { ...cfg, fn: 'buzzer' as const, direction: 'output' as const, channelId: 'light_01', logicVoltage: '5V_shifted' as const };
    return cfg;
  });

  const res = validateGpioProfile(s3, configs);
  assert.equal(res.valid, false);
  assert.ok(res.messages.some((m) => m.code === 'RESERVED_PIN'));
  assert.ok(res.messages.some((m) => m.code === 'DUPLICATE_CHANNEL_ID'));
  assert.ok(res.messages.some((m) => m.code === 'STRAPPING_PIN'));
  assert.ok(res.messages.some((m) => m.code === 'LEVEL_SHIFTER_REQUIRED'));
  assert.ok(res.messages.some((m) => m.code === 'UNSAFE_INITIAL_ON'));
});

test('custom GPIO auto-allocate works cleanly on both ESP32-S3 and NodeMCU ESP8266 and round-trips JSON', () => {
  for (const boardId of ['esp32-s3-n16r8-board', 'nodemcu-esp8266']) {
    const board = MCU_COMPATIBILITY_REGISTRY.find((b) => b.id === boardId)!;
    const allocated = autoAllocateGpioPins(board, [
      { fn: 'relay', channelId: 'light_01' },
      { fn: 'push_button', channelId: 'btn_01' },
      { fn: 'status_led', channelId: 'led_01' },
    ]);
    assert.equal(allocated.unassigned.length, 0);
    const val = validateGpioProfile(board, allocated.pins);
    assert.equal(val.valid, true);

    const prof = { ...createDefaultGpioProfile(board, `${boardId} test`), pins: allocated.pins };
    const imp = importGpioProfileJson(exportGpioProfileJson(prof));
    assert.equal(imp.valid, true);
    assert.equal(imp.profile?.boardId, boardId);
  }
});

test('version history snapshots stay immutable across duplication and produce accurate diffs', () => {
  const v1 = createVersionSnapshot({
    productModel: 'SES-SW4',
    hardwareVersion: '1.0',
    hardwareRevision: 'A',
    firmwareVersion: '1.0.0',
    boardId: 'esp32-s3-n16r8-board',
    componentSummary: [{ id: 'c1', name: 'Lights', type: 'light', quantity: 4 }],
    gpioMap: { GPIO4: 'relay (light_01)', GPIO5: 'relay (light_02)' },
    changeNotes: 'Baseline',
  });

  const v2 = duplicateSnapshotAsNewVersion(v1, {
    hardwareVersion: '1.1',
    hardwareRevision: 'B',
    firmwareVersion: '1.1.0',
    changeNotes: 'Moved light_02 to GPIO6 and added buzzer',
  });
  v2.componentSummary.push({ id: 'c2', name: 'Buzzer', type: 'buzzer', quantity: 1 });
  v2.gpioMap.GPIO5 = '(unassigned)';
  v2.gpioMap.GPIO6 = 'relay (light_02)';

  // Ensure v1 remains completely unmutated
  assert.equal(v1.componentSummary.length, 1);
  assert.equal(v1.gpioMap.GPIO5, 'relay (light_02)');

  const diff = diffVersionSnapshots(v1, v2);
  assert.equal(diff.hasChanges, true);
  assert.equal(diff.hardwareChanged, true);
  assert.equal(diff.firmwareChanged, true);
  assert.equal(diff.addedComponents.length, 1);
  assert.equal(diff.gpioChanges.length, 2);
});

test('testing validation ledger enforces all 10 statuses and honesty gates', () => {
  assert.equal(Object.keys(TESTING_STATUS_META).length, 10);
  const seeded = seedInitialTestingHistory();

  // Simulation passed cannot pretend physical verification
  const fakeVerified = recordTestValidation(
    {
      productModel: 'SES-SW4',
      boardId: 'esp32-s3-n16r8-board',
      hardwareRevision: 'A',
      firmwareVersion: '1.0.0',
      status: 'verified',
      result: 'pass',
      errorLog: '',
      notes: 'Simulated only',
      physicalHardwareConfirmed: false,
    },
    seeded,
  );
  assert.equal(fakeVerified.ok, false);

  // Flashed requires physical confirmation
  const fakeFlash = recordTestValidation(
    {
      productModel: 'SES-SW4',
      boardId: 'nodemcu-esp8266',
      hardwareRevision: 'A',
      firmwareVersion: '1.0.0',
      status: 'flashed',
      result: 'pass',
      errorLog: '',
      notes: '',
      physicalHardwareConfirmed: false,
    },
    seeded,
  );
  assert.equal(fakeFlash.ok, false);

  // Failed cannot have result="pass"
  const badFail = recordTestValidation(
    {
      productModel: 'SES-SW4',
      boardId: 'nodemcu-esp8266',
      hardwareRevision: 'A',
      firmwareVersion: '1.0.0',
      status: 'failed',
      result: 'pass',
      errorLog: 'timeout',
      notes: '',
      physicalHardwareConfirmed: true,
    },
    seeded,
  );
  assert.equal(badFail.ok, false);

  // Real hardware_tested followed by verified succeeds honestly
  const hwPass = recordTestValidation(
    {
      productModel: 'SES-SW4',
      boardId: 'esp32-s3-n16r8-board',
      hardwareRevision: 'A',
      firmwareVersion: '1.0.0',
      status: 'hardware_tested',
      result: 'pass',
      errorLog: '',
      notes: 'Bench tested relay switching at 5V isolated.',
      physicalHardwareConfirmed: true,
    },
    seeded,
  );
  assert.equal(hwPass.ok, true);

  const verifiedOk = recordTestValidation(
    {
      productModel: 'SES-SW4',
      boardId: 'esp32-s3-n16r8-board',
      hardwareRevision: 'A',
      firmwareVersion: '1.0.0',
      status: 'verified',
      result: 'pass',
      errorLog: '',
      notes: 'Hardware & safety inspection passed.',
      physicalHardwareConfirmed: true,
    },
    [hwPass.record!, ...seeded],
  );
  assert.equal(verifiedOk.ok, true);
  assert.equal(
    getBoardTestSummary([verifiedOk.record!, hwPass.record!, ...seeded], 'esp32-s3-n16r8-board').hasVerifiedHardware,
    true,
  );
});
