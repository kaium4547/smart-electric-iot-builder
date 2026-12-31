import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyPresetToConfig,
  createDefaultSensorModule,
  createExampleConfig4L2F1P,
} from '../src/lib/hardwareConfigModel';
import { evaluateHardwareFeasibility } from '../src/lib/hardwareFeasibilityEngine';

test('example 4L + 2F (TRIAC + zero-cross + touch) + 1P + 0D allocates safely on ESP32-S3 N16R8', () => {
  const cfg = createExampleConfig4L2F1P('esp32-s3-n16r8-board');
  const report = evaluateHardwareFeasibility(cfg);

  assert.equal(report.status, 'COMPATIBLE');
  assert.equal(report.verificationStages.compiled, 'not_run');
  assert.equal(report.verificationStages.hardwareTested, 'not_run');
  assert.equal(report.verificationStages.verified, 'pending');
  assert.equal(report.boardVerificationPending, true); // S3 DevKit clone is partially_verified

  // Light: 4 relays + 4 switches + 1 status LED
  assert.equal(report.allocations.filter((a) => a.signalId.startsWith('LIGHT_RELAY_')).length, 4);
  assert.equal(report.allocations.filter((a) => a.signalId.startsWith('LIGHT_SW_')).length, 4);
  // Fan: 1 zero-cross + 2 TRIAC + 2 touch
  assert.ok(report.allocations.some((a) => a.signalId === 'FAN_ZERO_CROSS'));
  assert.equal(report.allocations.filter((a) => a.signalId.startsWith('FAN_TRIAC_')).length, 2);
  assert.equal(report.allocations.filter((a) => a.signalId.startsWith('FAN_TOUCH_')).length, 2);
  // Pump: 1 relay + 2 float + 1 manual
  assert.equal(report.allocations.filter((a) => a.signalId.startsWith('PUMP_RELAY_')).length, 1);
  assert.equal(report.allocations.filter((a) => a.signalId.startsWith('PUMP_FLOAT_')).length, 2);
  // Dimmer disabled
  assert.equal(report.allocations.filter((a) => a.product === 'dimmer').length, 0);

  // Never allocates PSRAM (35-37) or USB (19-20) or UART0 (43-44)
  const usedGpios = report.allocations.filter((a) => a.gpio !== null).map((a) => a.gpio!);
  for (const forbidden of [19, 20, 26, 27, 28, 29, 30, 31, 32, 35, 36, 37, 43, 44]) {
    assert.ok(!usedGpios.includes(forbidden), `Forbidden GPIO${forbidden} was allocated!`);
  }
  // Zero duplicate GPIOs
  assert.equal(new Set(usedGpios).size, usedGpios.length);
});

test('independent product addition/removal and editable manual switch counts work', () => {
  let cfg = createExampleConfig4L2F1P('esp32-s3-wroom-1-n16r8');
  cfg = applyPresetToConfig('8L_ONLY', cfg);
  cfg.products.light.manualSwitchSynced = false;
  cfg.products.light.manualSwitchCount = 2;

  const report = evaluateHardwareFeasibility(cfg);
  assert.equal(report.allocations.filter((a) => a.signalId.startsWith('LIGHT_RELAY_')).length, 8);
  assert.equal(report.allocations.filter((a) => a.signalId.startsWith('LIGHT_SW_')).length, 2);
  assert.equal(report.allocations.filter((a) => a.product === 'fan').length, 0);
  assert.equal(report.allocations.filter((a) => a.product === 'pump').length, 0);

  const pumpOnly = applyPresetToConfig('4P_ONLY', cfg);
  const pumpReport = evaluateHardwareFeasibility(pumpOnly);
  assert.equal(pumpReport.allocations.filter((a) => a.product === 'light').length, 0);
  assert.equal(pumpReport.allocations.filter((a) => a.signalId.startsWith('PUMP_RELAY_')).length, 4);
  assert.equal(pumpReport.allocations.filter((a) => a.signalId.startsWith('PUMP_FLOAT_')).length, 8);
});

test('detects manual GPIO conflict, reserved PSRAM pin, and input-only output violations', () => {
  const cfg = createExampleConfig4L2F1P('esp32-s3-wroom-1-n16r8');
  // Duplicate GPIO4 on two signals + reserved PSRAM GPIO35 + input-only GPIO46 for output
  cfg.manual_pin_overrides = {
    LIGHT_RELAY_1: 4,
    LIGHT_RELAY_2: 4,
    LIGHT_RELAY_3: 35,
    LIGHT_RELAY_4: 46,
  };

  const report = evaluateHardwareFeasibility(cfg);
  assert.equal(report.status, 'NOT COMPATIBLE');
  assert.equal(report.verificationStages.simulated, 'failed');

  const codes = new Set(report.issues.map((i) => i.code));
  assert.ok(codes.has('DUPLICATE_GPIO_CONFLICT'));
  assert.ok(codes.has('MANUAL_PIN_CONFLICT'));
});

test('enforces zero-cross requirement and flags ESP8266 AC TRIAC control as NOT COMPATIBLE', () => {
  const s3NoZcd = createExampleConfig4L2F1P('esp32-s3-wroom-1-n16r8');
  s3NoZcd.products.fan.zeroCrossRequired = false;
  const r1 = evaluateHardwareFeasibility(s3NoZcd);
  assert.equal(r1.status, 'NOT COMPATIBLE');
  assert.ok(r1.issues.some((i) => i.code === 'ZERO_CROSS_REQUIRED'));

  const s3MissingDriver = createExampleConfig4L2F1P('esp32-s3-wroom-1-n16r8');
  s3MissingDriver.selected_components = s3MissingDriver.selected_components.filter(
    (c) => c.componentId !== 'triac-moc3021-bta16' && c.componentId !== 'zcd-h11aa1',
  );
  const r2 = evaluateHardwareFeasibility(s3MissingDriver);
  assert.equal(r2.status, 'COMPATIBLE WITH ADDITIONAL HARDWARE');
  assert.ok(r2.issues.some((i) => i.code === 'MISSING_ZCD_MODULE'));
  assert.ok(r2.issues.some((i) => i.code === 'MISSING_TRIAC_DRIVER'));

  const esp8266Triac = createExampleConfig4L2F1P('nodemcu-esp8266');
  const r3 = evaluateHardwareFeasibility(esp8266Triac);
  assert.equal(r3.status, 'NOT COMPATIBLE');
  assert.ok(r3.issues.some((i) => i.code === 'ESP8266_TRIAC_UNSUITABLE'));
});

test('detects NodeMCU GPIO16 peripheral limits (no PWM / no interrupt)', () => {
  const cfg = applyPresetToConfig('6F_ONLY', createExampleConfig4L2F1P('nodemcu-esp8266'));
  cfg.products.fan.controlType = 'dc_pwm';
  cfg.products.fan.channels = 1;
  cfg.manual_pin_overrides = {
    FAN_PWM_1: 16,
  };
  const report = evaluateHardwareFeasibility(cfg);
  assert.equal(report.status, 'NOT COMPATIBLE');
  assert.ok(report.issues.some((i) => i.code === 'MANUAL_PIN_CONFLICT' && i.gpio === 16));
});

test('routes overflow low-speed signals to MCP23017 expander on compact ESP32-C3 Super Mini', () => {
  const cfg = applyPresetToConfig('8L_ONLY', createExampleConfig4L2F1P('esp32-c3-supermini-board'));
  // Remove MCP23017 from selected components to confirm engine flags additional hardware needed
  cfg.selected_components = cfg.selected_components.filter((c) => c.componentId !== 'expander-mcp23017');

  const report = evaluateHardwareFeasibility(cfg);
  assert.equal(report.status, 'COMPATIBLE WITH ADDITIONAL HARDWARE');
  assert.ok(report.resources.mcp23017ChipsNeeded >= 1);
  assert.ok(report.allocations.some((a) => Boolean(a.expanderPin)));
  assert.ok(report.issues.some((i) => i.code === 'EXPANDER_REQUIRED'));
  assert.ok(report.wiringPrep.bomItems.some((b) => b.componentId === 'expander-mcp23017' && b.source === 'auto_required'));
});

test('validates pump float sensor modes, thresholds, and 5V sensor voltage warnings', () => {
  const cfg = applyPresetToConfig('4P_ONLY', createExampleConfig4L2F1P('esp32-wroom-32e'));
  cfg.products.pump.channels = 1;
  cfg.products.pump.relayOutputCount = 1;
  cfg.products.pump.floatSensorMode = 'single';
  cfg.products.pump.floatSensorCount = 1;
  cfg.products.pump.dryRunProtection = true;
  cfg.products.pump.overflowProtection = true;
  cfg.products.pump.startThresholdPct = 80;
  cfg.products.pump.stopThresholdPct = 40;
  cfg.products.sensors.enabled = true;
  cfg.products.sensors.modules = [createDefaultSensorModule('current')]; // 5V ACS712

  const report = evaluateHardwareFeasibility(cfg);
  assert.equal(report.status, 'NOT COMPATIBLE');
  const codes = new Set(report.issues.map((i) => i.code));
  assert.ok(codes.has('PUMP_SINGLE_FLOAT_LIMIT'));
  assert.ok(codes.has('INVALID_PUMP_THRESHOLDS'));
  assert.ok(codes.has('VOLTAGE_LEVEL_SHIFT_REQUIRED'));
});

test('never invents GPIO assignments for pending-schematic boards like ESP32-C6', () => {
  const cfg = createExampleConfig4L2F1P('esp32-c6-silicon');
  const report = evaluateHardwareFeasibility(cfg);

  assert.equal(report.boardVerificationPending, true);
  assert.ok(report.allocations.every((a) => a.gpio === null));
  assert.ok(report.allocations.every((a) => a.validationStatus === 'pending_verification'));
  assert.ok(report.issues.some((i) => i.code === 'PENDING_BOARD_PINMAP'));
});
