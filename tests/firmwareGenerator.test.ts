import assert from 'node:assert/strict';
import test from 'node:test';
import { computeSha256 } from '../src/lib/firmwareGenerator';
import {
  applyPresetToConfig,
  createDefaultSensorModule,
  createExampleConfig4L2F1P,
} from '../src/lib/hardwareConfigModel';
import { evaluateHardwareFeasibility } from '../src/lib/hardwareFeasibilityEngine';
import { runFirmwareBuildPipeline } from '../src/lib/universalFirmwareEngine';

const DEFAULT_OPTS = {
  firmwareVersion: '1.2.0',
  includeMqtt: true,
  includeLocalApi: true,
  includeProvisioning: true,
  includeOta: true,
  relayActiveLow: true,
  mainsFrequencyHz: 50 as const,
};

test('generates modular ESP32-S3 N16R8 firmware with TRIAC, zero-cross failsafe, and offline pump logic', async () => {
  const cfg = createExampleConfig4L2F1P('esp32-s3-n16r8-board');
  const res = runFirmwareBuildPipeline(cfg, DEFAULT_OPTS);

  assert.equal(res.blocked, false);
  assert.equal(res.targetFamily, 'esp32');
  assert.equal(res.framework, 'arduino');
  assert.equal(res.stages.generated, 'complete');
  assert.equal(res.stages.compiled, 'not_run');
  assert.equal(res.stages.hardwareTested, 'not_run');
  assert.equal(res.stages.verified, 'pending');
  assert.equal(res.requiresManualHardwareValidation, true); // S3 DevKit clone is partially_verified
  assert.equal(res.localCompilerAvailable, false);
  assert.equal(res.binarySha256, null);

  assert.ok(res.enabledModules.includes('smart_light'));
  assert.ok(res.enabledModules.includes('smart_fan'));
  assert.ok(res.enabledModules.includes('triac_controller'));
  assert.ok(res.enabledModules.includes('zero_cross_detector'));
  assert.ok(res.enabledModules.includes('pump_controller'));
  assert.ok(res.enabledModules.includes('float_sensor'));
  assert.ok(!res.enabledModules.includes('dimmer'));

  const pioIni = res.files.find((f) => f.path === 'platformio.ini')!.content;
  assert.match(pioIni, /espressif32 @ 6\.9\.0/);
  assert.match(pioIni, /qio_opi/);
  assert.doesNotMatch(pioIni, /espressif8266/);

  const triacHeader = res.files.find((f) => f.path === 'include/modules/triac_controller.h')!.content;
  assert.match(triacHeader, /ZeroCrossDetector::isSignalHealthy/);
  assert.match(triacHeader, /forceAllOff/);
  assert.match(triacHeader, /SES_MCU_FAMILY_ESP8266/);

  const pumpHeader = res.files.find((f) => f.path === 'include/modules/pump_controller.h')!.content;
  assert.match(pumpHeader, /SES_RELAY_OFF/);
  assert.match(pumpHeader, /FAULT_DRY_RUN/);
  assert.match(pumpHeader, /FAULT_SENSOR/);

  const digest = await computeSha256(res.files.map((f) => f.content).join('\n'));
  assert.match(digest, /^[a-f0-9]{64}$/);
});

test('keeps ESP8266 build target strictly isolated and blocks ESP8266 AC TRIAC/Dimmer', () => {
  const triac8266 = createExampleConfig4L2F1P('nodemcu-esp8266');
  const blockedRes = runFirmwareBuildPipeline(triac8266, DEFAULT_OPTS);
  assert.equal(blockedRes.blocked, true);
  assert.equal(blockedRes.stages.generated, 'blocked');
  assert.equal(blockedRes.files.length, 0);

  // Audit fix: AC dimmer on ESP8266 must also be blocked even with fans disabled
  const dimmer8266 = applyPresetToConfig('8L_ONLY', createExampleConfig4L2F1P('nodemcu-esp8266'));
  dimmer8266.products.dimmer.enabled = true;
  dimmer8266.products.dimmer.channels = 1;
  dimmer8266.products.dimmer.dimmerType = 'leading_edge_triac';
  const dimReport = evaluateHardwareFeasibility(dimmer8266);
  assert.equal(dimReport.status, 'NOT COMPATIBLE');
  assert.ok(dimReport.issues.some((i) => i.code === 'ESP8266_AC_DIMMER_UNSUITABLE'));

  // Valid ESP8266 relay-only build uses espressif8266 ONLY
  const relayOnly8266 = applyPresetToConfig('8L_ONLY', createExampleConfig4L2F1P('wemos-d1-mini'));
  relayOnly8266.products.light.channels = 4;
  relayOnly8266.products.light.manualSwitchCount = 0;
  relayOnly8266.products.light.manualSwitchSynced = false;
  const ok8266 = runFirmwareBuildPipeline(relayOnly8266, DEFAULT_OPTS);
  assert.equal(ok8266.blocked, false);
  assert.equal(ok8266.targetFamily, 'esp8266');
  const pioIni = ok8266.files.find((f) => f.path === 'platformio.ini')!.content;
  assert.match(pioIni, /espressif8266 @ 4\.2\.1/);
  assert.doesNotMatch(pioIni, /espressif32/);
  assert.ok(!ok8266.enabledModules.includes('triac_controller'));
});

test('resolves only required pinned dependencies and never marks them locally installed', () => {
  const cfg = applyPresetToConfig('8L_ONLY', createExampleConfig4L2F1P('esp32-c3-supermini-board'));
  cfg.products.sensors.enabled = true;
  cfg.products.sensors.modules = [createDefaultSensorModule('temperature')]; // I2C BME280
  const res = runFirmwareBuildPipeline(cfg, {
    ...DEFAULT_OPTS,
    includeMqtt: false,
  });

  assert.equal(res.blocked, false);
  assert.ok(res.manifest);
  const depIds = new Set(res.manifest.dependencies.map((d) => d.id));
  assert.ok(depIds.has('mcp23017'));
  assert.ok(depIds.has('sensor_bme280') || depIds.has('bme280'));
  assert.ok(!depIds.has('pubsub_client')); // MQTT disabled
  assert.ok(!depIds.has('onewire')); // 1-Wire not selected
  assert.ok(res.manifest.dependencies.every((d) => d.installedLocally === false));
});

test('selects ESP-IDF automatically for ESP-IDF-only targets like ESP32-C6 and omits Wi-Fi modules on H2', () => {
  const c6 = createExampleConfig4L2F1P('esp32-c6-silicon');
  const c6Res = runFirmwareBuildPipeline(c6, DEFAULT_OPTS);
  assert.equal(c6Res.blocked, false);
  assert.equal(c6Res.framework, 'espidf');
  assert.equal(c6Res.requiresManualHardwareValidation, true);

  const h2 = applyPresetToConfig('8L_ONLY', createExampleConfig4L2F1P('esp32-h2-silicon'));
  h2.products.light.channels = 2;
  const h2Res = runFirmwareBuildPipeline(h2, DEFAULT_OPTS);
  assert.equal(h2Res.blocked, false);
  assert.ok(!h2Res.enabledModules.includes('wifi'));
  assert.ok(!h2Res.enabledModules.includes('mqtt'));
});

test('blocks firmware generation when manual GPIO conflicts exist', () => {
  const cfg = createExampleConfig4L2F1P('esp32-s3-wroom-1-n16r8');
  cfg.manual_pin_overrides = { LIGHT_RELAY_1: 35 }; // PSRAM reserved
  const res = runFirmwareBuildPipeline(cfg, DEFAULT_OPTS);
  assert.equal(res.blocked, true);
  assert.equal(res.stages.generated, 'blocked');
  assert.equal(res.files.length, 0);
});
