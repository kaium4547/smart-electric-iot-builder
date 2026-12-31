import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  SAMPLE_EASYEDA_CSV,
  auditSchematicProfile,
  createProvisionalEsp32S3Profile,
  createSaferEsp32S3Alternative,
  generateSchematicBom,
  parseEasyEdaPinCsv,
} from '../src/lib/schematicPinValidator';
import { saveLocalProject, listLocalProjects, saveLocalRecord, listLocalRecords } from '../src/lib/localStore';

test('ESP32-S3 N16R8 proposed pin map flags GPIO0/GPIO3 strapping errors and GPIO8 LED warning', () => {
  const proposed = createProvisionalEsp32S3Profile();
  assert.equal(proposed.isProvisional, true);
  assert.equal(proposed.boardProfileId, 'esp32-s3-n16r8-board');

  const report = auditSchematicProfile(proposed);
  assert.equal(report.safetyApprovalGranted, false);
  assert.ok(report.findings.some((f) => f.gpio === 0 && f.severity === 'error' && f.code === 'BOOT_STRAPPING_CONFLICT'));
  assert.ok(report.findings.some((f) => f.gpio === 3 && f.severity === 'error' && f.code === 'BOOT_STRAPPING_CONFLICT'));
  assert.ok(report.findings.some((f) => f.gpio === 8 && f.severity === 'warning' && f.code === 'DO_NOT_ASSUME_ONBOARD_LED_GPIO8'));
});

test('Safer ESP32-S3 alternative removes all GPIO errors and keeps GPIO8 free', () => {
  const proposed = createProvisionalEsp32S3Profile();
  const safer = createSaferEsp32S3Alternative(proposed);
  const report = auditSchematicProfile(safer);

  assert.equal(report.errorCount, 0);
  assert.equal(report.safetyApprovalGranted, false);
  assert.ok(!safer.pins.some((p) => p.gpio === 0 || p.gpio === 3 || p.gpio === 8));
  assert.equal(report.passCount, 5); // 4 buttons + 1 external status LED on GPIO21
});

test('validator catches duplicate GPIOs, 5V logic, PSRAM reserved, and native USB conflicts', () => {
  const base = createSaferEsp32S3Alternative(createProvisionalEsp32S3Profile());
  base.pins.push(
    { id: 'dup', label: 'Dup', mcuPinLabel: 'GPIO4', gpio: 4, componentName: 'Extra Relay', kind: 'relay_output', electricalLogic: 'active_low', voltageLevel: '5V', notes: '' },
    { id: 'psram', label: 'PSRAM', mcuPinLabel: 'GPIO35', gpio: 35, componentName: 'Relay PSRAM', kind: 'relay_output', electricalLogic: 'active_low', voltageLevel: '3.3V', notes: '' },
    { id: 'usb', label: 'USB', mcuPinLabel: 'GPIO19', gpio: 19, componentName: 'Button USB', kind: 'button_input_pullup', electricalLogic: 'input_pullup', voltageLevel: '3.3V', notes: '' },
  );
  const report = auditSchematicProfile(base);
  assert.ok(report.findings.some((f) => f.code === 'DUPLICATE_GPIO'));
  assert.ok(report.findings.some((f) => f.code === 'GPIO_NOT_5V_TOLERANT'));
  assert.ok(report.findings.some((f) => f.code === 'PSRAM_RESERVED'));
  assert.ok(report.findings.some((f) => f.code === 'USB_OR_UART_CONFLICT'));
});

test('EasyEDA structured CSV import parser and BOM generator work cleanly', () => {
  const parsed = parseEasyEdaPinCsv(SAMPLE_EASYEDA_CSV);
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.entries.length, 9);
  assert.equal(parsed.entries[0].gpio, 0);
  assert.equal(parsed.entries[8].resistorOhms, 220);

  const bad = parseEasyEdaPinCsv('foo,bar\n1,2');
  assert.ok(bad.error);

  const bom = generateSchematicBom(createProvisionalEsp32S3Profile());
  assert.ok(bom.some((b) => b.part.includes('Relay') && b.qty === 4));
  assert.ok(bom.some((b) => b.part.includes('Tactile Switch') && b.qty === 4));
});

test('offline localStore works cleanly without Firebase or backend server', async () => {
  const saved = await saveLocalProject({ name: 'Offline Test Project', mcu_target: 'esp32s3' });
  assert.equal(saved.name, 'Offline Test Project');
  const projects = await listLocalProjects();
  assert.ok(Array.isArray(projects));

  const rec = await saveLocalRecord('homes', { name: 'Local Home' });
  assert.equal(rec.name, 'Local Home');
  const homes = await listLocalRecords('homes');
  assert.ok(Array.isArray(homes));
});

test('no Firebase runtime imports remain in src/', () => {
  const srcDir = path.resolve(process.cwd(), 'src');
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(ts|tsx)$/.test(entry.name)) {
        const text = fs.readFileSync(full, 'utf8');
        if (/from\s+['"]firebase\//.test(text) || /from\s+['"][^'"]*lib\/firebase['"]/.test(text)) {
          offenders.push(full);
        }
      }
    }
  };
  walk(srcDir);
  assert.deepEqual(offenders, []);
});
