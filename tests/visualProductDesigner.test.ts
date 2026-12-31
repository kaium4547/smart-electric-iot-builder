import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VISUAL_COMPONENT_LIBRARY,
  VISUAL_PRODUCT_SCHEMA,
  VISUAL_PRODUCT_SCHEMA_VERSION,
  buildChannelIds,
  compileVisualProductToHardwareConfig,
  createVisualComponent,
  duplicateVisualComponent,
  evaluateVisualProduct,
  exportVisualProjectJson,
  getBuiltInVisualTemplates,
  instantiateVisualProject,
  migrateAndImportVisualProjectJson,
  validateVisualComponentList,
  type FanProps,
  type GenericIoProps,
  type LightProps,
  type PumpProps,
  type SensorProps,
  type VisualComponentType,
} from '../src/lib/visualProductModel';

function makeProjectFromComponents(
  name: string,
  mcuId: string,
  components: ReturnType<typeof createVisualComponent>[],
) {
  const templates = getBuiltInVisualTemplates();
  const base = instantiateVisualProject(templates[0], name);
  return {
    ...base,
    mcu_id: mcuId,
    components,
  };
}

test('visual component library exposes all 14 required component types', () => {
  const expected: VisualComponentType[] = [
    'light',
    'fan',
    'pump',
    'dimmer',
    'temp_sensor',
    'humidity_sensor',
    'motion_sensor',
    'float_sensor',
    'relay',
    'button',
    'touch_input',
    'led',
    'buzzer',
    'custom_gpio',
  ];
  const actual = VISUAL_COMPONENT_LIBRARY.map((item) => item.type);
  assert.equal(actual.length, 14);
  for (const t of expected) {
    assert.ok(actual.includes(t), `Missing component type: ${t}`);
    const comp = createVisualComponent(t);
    assert.ok(comp.id.startsWith('cmp-'));
    assert.equal(comp.type, t);
    assert.equal(comp.channelIds.length, comp.quantity);
  }
});

test('component identity remains stable across rename and duplicate gets unique ID', () => {
  const light = createVisualComponent('light', { displayName: 'Living Room Light', quantity: 2 });
  const originalId = light.id;
  const originalChannels = [...light.channelIds];

  // Simulate renaming display name without mutating identity
  const renamed = { ...light, displayName: 'Kitchen Ceiling Light' };
  assert.equal(renamed.id, originalId);
  assert.deepEqual(renamed.channelIds, originalChannels);

  // Duplicate generates a distinct ID and distinct channel IDs
  const copy = duplicateVisualComponent(renamed);
  assert.notEqual(copy.id, renamed.id);
  assert.equal(copy.displayName, 'Kitchen Ceiling Light Copy');
  assert.notDeepEqual(copy.channelIds, renamed.channelIds);
  assert.deepEqual(buildChannelIds(copy.id, copy.type, copy.quantity), copy.channelIds);

  // Duplicate ID detection blocks validation
  const dupList = [renamed, { ...copy, id: renamed.id }];
  const validation = validateVisualComponentList(dupList);
  assert.equal(validation.valid, false);
  assert.deepEqual(validation.duplicateIds, [renamed.id]);
});

test('independent combinations (4L+2F+1P, 8L, 6F, 4P) evaluate without forcing unused products', () => {
  const combo = makeProjectFromComponents('4L+2F+1P Combo', 'esp32-s3-n16r8-board', [
    createVisualComponent('light', { displayName: 'Lights', quantity: 4 }),
    createVisualComponent('fan', { displayName: 'Fans', quantity: 2 }),
    createVisualComponent('pump', { displayName: 'Pump', quantity: 1 }),
  ]);
  const comboCfg = compileVisualProductToHardwareConfig(combo);
  assert.equal(comboCfg.products.light.enabled, true);
  assert.equal(comboCfg.products.light.channels, 4);
  assert.equal(comboCfg.products.fan.enabled, true);
  assert.equal(comboCfg.products.fan.channels, 2);
  assert.equal(comboCfg.products.pump.enabled, true);
  assert.equal(comboCfg.products.pump.channels, 1);
  assert.equal(comboCfg.products.dimmer.enabled, false);

  const lightsOnly = makeProjectFromComponents('8 Lights Only', 'esp32-s3-n16r8-board', [
    createVisualComponent('light', { displayName: 'Lights', quantity: 8 }),
  ]);
  const lightsCfg = compileVisualProductToHardwareConfig(lightsOnly);
  assert.equal(lightsCfg.products.light.channels, 8);
  assert.equal(lightsCfg.products.fan.enabled, false);
  assert.equal(lightsCfg.products.pump.enabled, false);

  const fansOnly = makeProjectFromComponents('6 Fans Only', 'esp32-s3-n16r8-board', [
    createVisualComponent('fan', { displayName: 'Fans', quantity: 6 }),
  ]);
  const fansCfg = compileVisualProductToHardwareConfig(fansOnly);
  assert.equal(fansCfg.products.fan.channels, 6);
  assert.equal(fansCfg.products.light.enabled, false);
  assert.equal(fansCfg.products.pump.enabled, false);

  const pumpsOnly = makeProjectFromComponents('4 Pumps Only', 'esp32-s3-n16r8-board', [
    createVisualComponent('pump', { displayName: 'Pumps', quantity: 4 }),
  ]);
  const pumpsCfg = compileVisualProductToHardwareConfig(pumpsOnly);
  assert.equal(pumpsCfg.products.pump.channels, 4);
  assert.equal(pumpsCfg.products.light.enabled, false);
  assert.equal(pumpsCfg.products.fan.enabled, false);
});

test('component property validation flags TRIAC without ZCD, fast sensors, and 5V logic warnings', () => {
  const badFan = createVisualComponent('fan', {
    displayName: 'Unsafe Fan',
    props: {
      speedControlMethod: 'triac_phase_angle',
      zeroCrossRequired: false,
    } as Partial<FanProps>,
  });
  const badSensor = createVisualComponent('temp_sensor', {
    displayName: 'Fast 5V Temp',
    props: {
      operatingVoltage: '5V',
      samplingIntervalMs: 20,
    } as Partial<SensorProps>,
  });
  const shiftedCustom = createVisualComponent('custom_gpio', {
    displayName: '5V Line',
    props: {
      logicLevel: '5V_shifted',
    } as Partial<GenericIoProps>,
  });

  const res = validateVisualComponentList([badFan, badSensor, shiftedCustom]);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes('Zero-Cross Detection')));
  assert.ok(res.errors.some((e) => e.includes('too fast')));
  assert.ok(res.warnings.some((w) => w.includes('5V logic')));
  assert.ok(res.warnings.some((w) => w.includes('level shifter')));
});

test('empty canvas fails validation and blocks firmware generation', () => {
  const emptyProj = makeProjectFromComponents('Empty', 'esp32-s3-n16r8-board', []);
  const evaluation = evaluateVisualProduct(emptyProj);
  assert.equal(evaluation.componentValidation.valid, false);
  assert.equal(evaluation.canGenerateFirmware, false);
  assert.equal(evaluation.canFlashHardware, false);
});

test('safe boot blocks default-ON lights or non-off pump resume without explicit override', () => {
  const unsafeLight = createVisualComponent('light', {
    displayName: 'Night Light',
    props: { initialSafeState: 'on' } as Partial<LightProps>,
  });
  const unsafePump = createVisualComponent('pump', {
    displayName: 'Booster Pump',
    props: { safeBootState: 'resume_if_safe' } as Partial<PumpProps>,
  });

  const blocked = makeProjectFromComponents('Unsafe Boot', 'esp32-s3-n16r8-board', [unsafeLight, unsafePump]);
  const evalBlocked = evaluateVisualProduct(blocked);
  assert.equal(evalBlocked.safeBootViolations.length, 2);
  assert.equal(evalBlocked.canGenerateFirmware, false);
  assert.equal(evalBlocked.canFlashHardware, false);

  const overridden = { ...blocked, allow_unsafe_power_restore: true };
  const evalOverride = evaluateVisualProduct(overridden);
  assert.equal(evalOverride.safeBootViolations.length, 0);
});

test('single firmware pipeline includes only required modules and keeps flash honesty gate closed', () => {
  const lightOnlyProj = makeProjectFromComponents('Light Only FW', 'esp32-s3-n16r8-board', [
    createVisualComponent('light', { displayName: 'Room Light', quantity: 2 }),
  ]);
  const lightEval = evaluateVisualProduct(lightOnlyProj);
  assert.equal(lightEval.canGenerateFirmware, true);
  assert.equal(lightEval.canFlashHardware, false);
  const lightPaths = lightEval.firmware.files.map((f) => f.path);
  assert.ok(lightEval.firmware.enabledModules.includes('smart_light'));
  assert.ok(!lightEval.firmware.enabledModules.includes('smart_fan'));
  assert.ok(!lightEval.firmware.enabledModules.includes('pump_controller'));
  assert.ok(lightPaths.some((p) => p.includes('light')));
  assert.ok(!lightPaths.some((p) => p.includes('fan')));
  assert.ok(!lightPaths.some((p) => p.includes('pump')));
  assert.ok(lightEval.flashBlockReasons.some((r) => r.includes('.bin')));

  const sensorOnlyProj = makeProjectFromComponents('Sensor Node FW', 'esp32-c3-devkitm-1', [
    createVisualComponent('temp_sensor', { displayName: 'Ambient Temp', quantity: 1 }),
  ]);
  const sensorEval = evaluateVisualProduct(sensorOnlyProj);
  assert.equal(sensorEval.canGenerateFirmware, true);
  assert.ok(!sensorEval.firmware.enabledModules.includes('smart_light'));
  assert.ok(!sensorEval.firmware.enabledModules.includes('smart_fan'));
  assert.ok(!sensorEval.firmware.enabledModules.includes('pump_controller'));
  const sensorPaths = sensorEval.firmware.files.map((f) => f.path);
  assert.ok(!sensorPaths.some((p) => p.includes('light')));
  assert.ok(!sensorPaths.some((p) => p.includes('fan')));
  assert.ok(!sensorPaths.some((p) => p.includes('pump')));
});

test('manual pin override conflict is caught by feasibility engine', () => {
  const proj = makeProjectFromComponents('Pin Conflict Test', 'esp32-s3-n16r8-board', [
    createVisualComponent('light', { displayName: 'Lights', quantity: 2 }),
  ]);
  const baseEval = evaluateVisualProduct(proj);
  assert.ok(baseEval.feasibility.allocations.length >= 2);

  // Force two different allocations onto the exact same GPIO pin
  const firstKey = baseEval.feasibility.allocations[0].signalId;
  const secondKey = baseEval.feasibility.allocations[1].signalId;
  const conflictedProj = {
    ...proj,
    manual_pin_overrides: {
      [firstKey]: 10,
      [secondKey]: 10,
    },
  };
  const conflictEval = evaluateVisualProduct(conflictedProj);
  assert.equal(conflictEval.feasibility.status, 'NOT COMPATIBLE');
  assert.equal(conflictEval.canFlashHardware, false);
});

test('ESP8266 NodeMCU rejects multi-fan TRIAC configuration when unsupported or pin-constrained', () => {
  const heavyFanProj = makeProjectFromComponents('ESP8266 4 TRIAC Fans', 'nodemcu-esp8266', [
    createVisualComponent('fan', { displayName: 'Ceiling Fans', quantity: 4 }),
    createVisualComponent('light', { displayName: 'Lights', quantity: 4 }),
    createVisualComponent('pump', { displayName: 'Pump', quantity: 1 }),
  ]);
  const evaluation = evaluateVisualProduct(heavyFanProj);
  assert.equal(evaluation.feasibility.status, 'NOT COMPATIBLE');
  assert.equal(evaluation.canFlashHardware, false);
});

test('built-in templates cover all 7 studio SKUs and remain immutable when instantiated', () => {
  const templates = getBuiltInVisualTemplates();
  const codes = templates.map((t) => t.code);
  assert.deepEqual(codes, [
    'SES-SW4',
    'SES-SW6',
    'SES-FAN1',
    'SES-PUMP1',
    'SES-DIM1',
    'SES-SENSOR1',
    'SES-CUSTOM',
  ]);

  const sw4 = templates.find((t) => t.code === 'SES-SW4')!;
  const origName = sw4.projectSnapshot.components[0].displayName;
  const proj = instantiateVisualProject(sw4, 'My Custom Switch');
  proj.components[0].displayName = 'Modified In Project';
  assert.equal(sw4.projectSnapshot.components[0].displayName, origName);
});

test('portable JSON export/import round-trip, migration, and binary payload rejection', () => {
  const proj = makeProjectFromComponents('Export Test', 'esp32-s3-n16r8-board', [
    createVisualComponent('light', { displayName: 'Desk Light', quantity: 2 }),
  ]);
  // Ensure export strips forbidden binary/secret fields even if injected at runtime
  const dirty = {
    ...proj,
    binary_base64: 'AAAA',
    pairing_token: 'secret-token',
    firmware_blob: 'blob',
  } as typeof proj & { binary_base64: string; pairing_token: string; firmware_blob: string };

  const json = exportVisualProjectJson(dirty);
  assert.ok(!json.includes('binary_base64'));
  assert.ok(!json.includes('pairing_token'));
  assert.ok(!json.includes('firmware_blob'));

  const imported = migrateAndImportVisualProjectJson(json);
  assert.equal(imported.valid, true);
  assert.equal(imported.migrated, false);
  assert.equal(imported.project?.schema, VISUAL_PRODUCT_SCHEMA);
  assert.equal(imported.project?.schema_version, VISUAL_PRODUCT_SCHEMA_VERSION);
  assert.equal(imported.project?.components.length, 1);

  // Schema migration for older JSON missing schema/version/safety/overrides
  const legacyObj = JSON.parse(json) as Record<string, unknown>;
  delete legacyObj.schema;
  delete legacyObj.schema_version;
  delete legacyObj.allow_unsafe_power_restore;
  delete legacyObj.manual_pin_overrides;
  const migratedRes = migrateAndImportVisualProjectJson(JSON.stringify(legacyObj));
  assert.equal(migratedRes.valid, true);
  assert.equal(migratedRes.migrated, true);
  assert.equal(migratedRes.project?.schema_version, VISUAL_PRODUCT_SCHEMA_VERSION);
  assert.equal(migratedRes.project?.allow_unsafe_power_restore, false);
  assert.deepEqual(migratedRes.project?.manual_pin_overrides, {});

  // Binary payload rejection on import
  const withBinary = { ...legacyObj, binary_base64: 'deadbeef' };
  const rejected = migrateAndImportVisualProjectJson(JSON.stringify(withBinary));
  assert.equal(rejected.valid, false);
  assert.ok(rejected.error?.includes('binary payloads'));
});
