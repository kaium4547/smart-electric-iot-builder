import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MCU_COMPATIBILITY_REGISTRY,
  MCU_REGISTRY_DATA_VERSION,
  MCU_REGISTRY_SCHEMA_VERSION,
  McuBoardRegistryEntry,
} from '../src/data/mcuCompatibilityRegistry';
import {
  filterMcuRegistry,
  getRegistryCounts,
  getUsableOutputPins,
  validateRegistryEntry,
  validateRegistryIntegrity,
} from '../src/lib/mcuRegistrySchema';

test('registry exposes version metadata and passes full integrity validation', () => {
  assert.match(MCU_REGISTRY_SCHEMA_VERSION, /^\d+\.\d+\.\d+$/);
  assert.match(MCU_REGISTRY_DATA_VERSION, /^\d{4}\.\d{2}\.\d+$/);
  const issues = validateRegistryIntegrity(MCU_COMPATIBILITY_REGISTRY);
  assert.deepEqual(issues, [], `Unexpected registry integrity issues: ${JSON.stringify(issues)}`);
});

test('includes required ESP8266 and ESP32 variants and separates silicon, modules, and dev boards', () => {
  const ids = new Set(MCU_COMPATIBILITY_REGISTRY.map((e) => e.id));
  const requiredIds = [
    'esp8266-ex-silicon',
    'esp-01',
    'esp-01s',
    'esp-07',
    'esp-12e',
    'esp-12f',
    'nodemcu-esp8266',
    'wemos-d1-mini',
    'esp32-classic-silicon',
    'esp32-wroom-32e',
    'esp32-devkitc-v4',
    'esp32-s2-silicon',
    'esp32-s3-silicon',
    'esp32-s3-wroom-1-n16r8',
    'esp32-s3-n16r8-board',
    'esp32-c3-silicon',
    'esp32-c3-mini-1',
    'esp32-c3-supermini-board',
  ];

  for (const id of requiredIds) {
    assert.ok(ids.has(id), `Missing required registry entry: ${id}`);
  }

  const counts = getRegistryCounts(MCU_COMPATIBILITY_REGISTRY);
  assert.ok(counts.silicon >= 5);
  assert.ok(counts.modules >= 6);
  assert.ok(counts.devBoards >= 4);
  assert.equal(counts.total, MCU_COMPATIBILITY_REGISTRY.length);
});

test('keeps ESP8266 and ESP32 build targets strictly separated', () => {
  for (const entry of MCU_COMPATIBILITY_REGISTRY) {
    if (entry.familyGroup === 'ESP8266') {
      assert.equal(entry.buildTarget.familyTarget, 'esp8266');
      assert.equal(entry.buildTarget.platformioPlatform, 'espressif8266');
      assert.equal(entry.connectivity.bluetooth, false);
    } else {
      assert.equal(entry.buildTarget.familyTarget, 'esp32');
      assert.equal(entry.buildTarget.platformioPlatform, 'espressif32');
    }
  }
});

test('enforces datasheet-accurate GPIO restrictions and never invents pending pinouts', () => {
  const byId = new Map(MCU_COMPATIBILITY_REGISTRY.map((e) => [e.id, e]));

  // ESP-01 only exposes GPIO0 and GPIO2 as usable GPIOs
  const esp01 = byId.get('esp-01')!;
  const esp01Usable = esp01.pinMap.filter((p) => p.usable).map((p) => p.gpio).sort((a, b) => a - b);
  assert.deepEqual(esp01Usable, [0, 2]);

  // NodeMCU GPIO16 (D0) lacks PWM and interrupt
  const nodemcu = byId.get('nodemcu-esp8266')!;
  const d0 = nodemcu.pinMap.find((p) => p.gpio === 16)!;
  assert.equal(d0.boardLabel, 'D0');
  assert.equal(d0.pwm, false);
  assert.equal(d0.interrupt, false);

  // ESP32-S3 N16R8 reserves GPIO35-37 for Octal PSRAM and GPIO19-20 for native USB
  const s3Board = byId.get('esp32-s3-n16r8-board')!;
  for (const gpio of [35, 36, 37]) {
    const pin = s3Board.pinMap.find((p) => p.gpio === gpio)!;
    assert.equal(pin.role, 'psram_reserved');
    assert.equal(pin.usable, false);
  }
  for (const gpio of [19, 20]) {
    const pin = s3Board.pinMap.find((p) => p.gpio === gpio)!;
    assert.equal(pin.role, 'usb_native');
    assert.equal(pin.usable, false);
  }
  const s3Gpio46 = s3Board.pinMap.find((p) => p.gpio === 46)!;
  assert.equal(s3Gpio46.digitalOut, false);

  // ESP32-C3 Super Mini reserves GPIO11-17 (flash) and GPIO18-19 (USB)
  const c3Mini = byId.get('esp32-c3-supermini-board')!;
  for (const gpio of [11, 12, 13, 14, 15, 16, 17]) {
    const pin = c3Mini.pinMap.find((p) => p.gpio === gpio)!;
    assert.equal(pin.role, 'flash_reserved');
    assert.equal(pin.usable, false);
  }
  assert.ok(getUsableOutputPins(c3Mini).length >= 8);

  // Classic ESP32 GPIO34-39 are input-only
  const wroom32 = byId.get('esp32-wroom-32e')!;
  for (const gpio of [34, 35, 36, 39]) {
    const pin = wroom32.pinMap.find((p) => p.gpio === gpio)!;
    assert.equal(pin.role, 'input_only');
    assert.equal(pin.digitalOut, false);
  }

  // Pending schematic entries must not fabricate pins or claim verified status
  for (const entry of MCU_COMPATIBILITY_REGISTRY) {
    if (entry.pinMapStatus === 'pending_schematic') {
      assert.equal(entry.pinMap.length, 0);
      assert.notEqual(entry.validationStatus, 'verified');
    }
  }
});

test('reports honest radio capabilities for non-Wi-Fi and non-BLE variants', () => {
  const byId = new Map(MCU_COMPATIBILITY_REGISTRY.map((e) => [e.id, e]));
  assert.equal(byId.get('esp32-s2-silicon')!.connectivity.bluetooth, false);
  assert.equal(byId.get('esp32-h2-silicon')!.connectivity.wifi, false);
  assert.equal(byId.get('esp32-h4-silicon')!.connectivity.wifi, false);
  assert.equal(byId.get('esp32-p4-silicon')!.connectivity.wifi, false);
  assert.equal(byId.get('esp32-p4-silicon')!.connectivity.bluetooth, false);
  assert.equal(byId.get('esp32-p4-silicon')!.validationStatus, 'unsupported');
});

test('validator catches build-target mismatch, duplicate GPIOs, and usable reserved pins', () => {
  const base = structuredClone(
    MCU_COMPATIBILITY_REGISTRY.find((e) => e.id === 'esp-12f')!,
  ) as McuBoardRegistryEntry;

  base.buildTarget.platformioPlatform = 'espressif32';
  base.pinMap.push({ ...base.pinMap[0] }); // duplicate GPIO0
  const flashPin = base.pinMap.find((p) => p.role === 'flash_reserved')!;
  flashPin.usable = true;

  const issues = validateRegistryEntry(base);
  const codes = new Set(issues.map((i) => i.code));
  assert.ok(codes.has('BUILD_TARGET_MISMATCH'));
  assert.ok(codes.has('DUPLICATE_GPIO'));
  assert.ok(codes.has('RESERVED_PIN_USABLE'));
});

test('filterMcuRegistry supports search, family, level, status, wireless, and USB filters', () => {
  assert.ok(filterMcuRegistry(MCU_COMPATIBILITY_REGISTRY, { familyGroup: 'ESP8266' }).length >= 8);
  assert.ok(filterMcuRegistry(MCU_COMPATIBILITY_REGISTRY, { search: 'n16r8' }).some((e) => e.id === 'esp32-s3-n16r8-board'));
  assert.ok(filterMcuRegistry(MCU_COMPATIBILITY_REGISTRY, { search: 'd1_mini' }).some((e) => e.id === 'wemos-d1-mini'));

  const noWifi = filterMcuRegistry(MCU_COMPATIBILITY_REGISTRY, { wireless: 'no_wifi' });
  assert.ok(noWifi.length >= 3);
  assert.ok(noWifi.every((e) => !e.connectivity.wifi));

  const nativeUsb = filterMcuRegistry(MCU_COMPATIBILITY_REGISTRY, { usb: 'native' });
  assert.ok(nativeUsb.some((e) => e.id === 'esp32-s3-n16r8-board'));
  assert.ok(nativeUsb.every((e) => e.usb.type === 'native_cdc_jtag' || e.usb.type === 'native_otg_hs_fs'));

  const unsupported = filterMcuRegistry(MCU_COMPATIBILITY_REGISTRY, { validationStatus: 'unsupported' });
  assert.deepEqual(
    unsupported.map((e) => e.id),
    ['esp32-p4-silicon'],
  );
});
