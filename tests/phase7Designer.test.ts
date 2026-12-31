import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DESIGNER_PROJECT_SCHEMA,
  DESIGNER_TEMPLATES,
  buildInitialCanvasNodes,
  calculateDesignerPowerBudget,
  createDefaultFirmwareSettings,
  exportDesignerProjectJson,
  generateDesignerFirmwareBundle,
  importDesignerProjectJson,
  selectDesignerFirmwareModules,
} from '../src/lib/productDesignerEngine';
import { applyPresetToConfig } from '../src/lib/hardwareConfigModel';
import { createInitialSequenceState, generateUniqueProductIdentity } from '../src/lib/productIdentity';

test('All 7 editable Phase 7 templates exist and generate isolated modular firmware bundles', () => {
  const expectedCodes = ['SES-SW4', 'SES-SW6', 'SES-FAN1', 'SES-PUMP1', 'SES-DIM1', 'SES-SENSOR1', 'SES-CUSTOM'];
  assert.deepEqual(
    DESIGNER_TEMPLATES.map((t) => t.code),
    expectedCodes,
  );

  for (const tpl of DESIGNER_TEMPLATES) {
    const cfg = tpl.buildConfig();
    const settings = createDefaultFirmwareSettings(cfg);
    const bundle = generateDesignerFirmwareBundle(cfg, settings);

    assert.equal(bundle.stages.compiled, 'not_run');
    assert.equal(bundle.stages.flashed, 'not_run');
    assert.equal(bundle.binarySizeBytes, null);
    assert.equal(bundle.binarySha256, null);
    assert.ok(bundle.files.some((f) => f.path === 'include/device_identity.h'));
    assert.ok(bundle.files.some((f) => f.path === 'include/safe_boot.h'));
    assert.ok(bundle.files.some((f) => f.path === 'include/error_logging.h'));
    assert.ok(bundle.files.some((f) => f.path === 'include/device_protocol.h'));
    assert.ok(bundle.files.some((f) => f.path === 'platformio.ini'));
    assert.ok(bundle.files.some((f) => f.path === 'src/main.cpp'));
  }
});

test('Independent channel presets allocate GPIOs and calculate power budget accurately', () => {
  const base = DESIGNER_TEMPLATES[0].buildConfig();
  const mix = applyPresetToConfig('4L2F1P', base);
  assert.equal(mix.products.light.channels, 4);
  assert.equal(mix.products.fan.channels, 2);
  assert.equal(mix.products.pump.channels, 1);

  const settings = createDefaultFirmwareSettings(mix);
  const bundle = generateDesignerFirmwareBundle(mix, settings);
  assert.ok(bundle.powerBreakdown.totalEstimatedMa > 0);
  assert.ok(bundle.powerBreakdown.recommendedRailMa > bundle.powerBreakdown.totalEstimatedMa);

  const budget = calculateDesignerPowerBudget(mix, bundle.report);
  assert.equal(budget.totalEstimatedMa, bundle.powerBreakdown.totalEstimatedMa);

  const nodes = buildInitialCanvasNodes(bundle.report.board, bundle.report.allocations);
  assert.ok(nodes.some((n) => n.kind === 'mcu'));
  assert.ok(nodes.some((n) => n.kind === 'power'));
  assert.ok(nodes.some((n) => n.kind === 'gnd'));

  const lights8 = applyPresetToConfig('8L_ONLY', base);
  assert.equal(lights8.products.light.channels, 8);
  assert.equal(lights8.products.fan.enabled, false);
  assert.equal(lights8.products.pump.enabled, false);

  const fans6 = applyPresetToConfig('6F_ONLY', base);
  assert.equal(fans6.products.fan.channels, 6);
  assert.equal(fans6.products.light.enabled, false);

  const pumps4 = applyPresetToConfig('4P_ONLY', base);
  assert.equal(pumps4.products.pump.channels, 4);
  assert.equal(pumps4.products.light.enabled, false);
});

test('Incompatible hardware (ESP8266 AC TRIAC fan) is flagged and blocks firmware generation', () => {
  const fanCfg = DESIGNER_TEMPLATES.find((t) => t.code === 'SES-FAN1')!.buildConfig();
  fanCfg.mcu_id = 'nodemcu-esp8266';
  const settings = createDefaultFirmwareSettings(fanCfg);
  const bundle = generateDesignerFirmwareBundle(fanCfg, settings);

  assert.equal(bundle.targetFamily, 'esp8266');
  assert.equal(bundle.report.status, 'NOT COMPATIBLE');
  assert.equal(bundle.blocked, true);
  assert.equal(bundle.stages.generated, 'blocked');
});

test('Modular firmware only includes modules required by selected hardware', () => {
  const sensorCfg = DESIGNER_TEMPLATES.find((t) => t.code === 'SES-SENSOR1')!.buildConfig();
  const sensorSettings = createDefaultFirmwareSettings(sensorCfg);
  const sensorBundle = generateDesignerFirmwareBundle(sensorCfg, sensorSettings);
  const mods = selectDesignerFirmwareModules(sensorCfg, sensorBundle.report, sensorSettings);

  assert.ok(mods.includes('sensor_manager'));
  assert.ok(mods.includes('safe_boot'));
  assert.ok(mods.includes('error_logging'));
  assert.ok(!mods.includes('relay_controller'));
  assert.ok(!sensorBundle.files.some((f) => f.path === 'include/relay_controller.h'));
});

test('Safe boot blocks default ON outputs unless explicit override is enabled', () => {
  const sw4 = DESIGNER_TEMPLATES[0].buildConfig();
  const settings = createDefaultFirmwareSettings(sw4);
  assert.ok(settings.defaultStates.every((s) => s === 'off'));

  // Enable default ON without override -> blocked
  const unsafeSettings = {
    ...settings,
    defaultStates: ['on', ...settings.defaultStates.slice(1)] as Array<'off' | 'on'>,
    allowUnsafePowerRestore: false,
  };
  const blockedBundle = generateDesignerFirmwareBundle(sw4, unsafeSettings);
  assert.equal(blockedBundle.blocked, true);
  assert.ok(blockedBundle.blockReasons.some((r) => r.includes('Safe Boot')));

  // Enable explicit override -> allowed with warning
  const overrideBundle = generateDesignerFirmwareBundle(sw4, {
    ...unsafeSettings,
    allowUnsafePowerRestore: true,
  });
  assert.ok(overrideBundle.safetyWarnings.length > 0);
});

test('Product Identity integrates cleanly into generated headers and excludes secrets from JSON exports', () => {
  const state = createInitialSequenceState(2026);
  const { identity, pairingSecret } = generateUniqueProductIdentity(state, {
    familyCode: 'SW',
    modelNumber: 'SES-SW4',
    channelCount: 4,
    mcuBoardId: 'esp32-s3-n16r8-board',
  });
  const cfg = DESIGNER_TEMPLATES[0].buildConfig();
  const settings = createDefaultFirmwareSettings(cfg, identity);
  const bundle = generateDesignerFirmwareBundle(cfg, settings);

  const idHeader = bundle.files.find((f) => f.path === 'include/device_identity.h')!.content;
  assert.ok(idHeader.includes(identity.product_id));
  assert.ok(idHeader.includes(identity.serial_number));
  assert.ok(idHeader.includes(identity.device_uuid));
  assert.ok(!idHeader.includes(pairingSecret.token));

  const exported = exportDesignerProjectJson('SES-SW4', cfg, settings);
  assert.ok(!exported.includes(pairingSecret.token));
  const parsed = JSON.parse(exported);
  assert.equal(parsed.schema, DESIGNER_PROJECT_SCHEMA);
  assert.equal(parsed.contains_private_secrets, false);

  const imported = importDesignerProjectJson(exported);
  assert.equal(imported.valid, true);
  assert.equal(imported.templateCode, 'SES-SW4');

  const invalid = importDesignerProjectJson('{"schema":"bad"}');
  assert.equal(invalid.valid, false);
});
