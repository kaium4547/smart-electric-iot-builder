export const TESTING_HISTORY_SCHEMA = 'smart-electric-studio/testing-history' as const;
export const TESTING_HISTORY_VERSION = '1.0.0' as const;
export const TESTING_HISTORY_STORAGE_KEY = 'studio_testing_history_v1';

export type TestingLifecycleStatus =
  | 'not_tested'
  | 'simulation_passed'
  | 'firmware_generated'
  | 'compiled'
  | 'usb_connected'
  | 'flashed'
  | 'basic_test_passed'
  | 'hardware_tested'
  | 'verified'
  | 'failed';

export const TESTING_STATUS_META: Record<
  TestingLifecycleStatus,
  { label: string; isPhysicalHardwareStage: boolean; description: string }
> = {
  not_tested: { label: 'Not Tested', isPhysicalHardwareStage: false, description: 'No validation run recorded yet.' },
  simulation_passed: { label: 'Simulation Passed', isPhysicalHardwareStage: false, description: 'Software logic/feasibility passed — NOT physically verified.' },
  firmware_generated: { label: 'Firmware Generated', isPhysicalHardwareStage: false, description: 'PlatformIO source bundle generated — NOT compiled.' },
  compiled: { label: 'Compiled', isPhysicalHardwareStage: false, description: 'Binary (.bin) built by compiler — NOT flashed to hardware.' },
  usb_connected: { label: 'USB Connected', isPhysicalHardwareStage: true, description: 'Board detected over serial port.' },
  flashed: { label: 'Flashed', isPhysicalHardwareStage: true, description: 'Verified .bin written to board — NOT functional tested.' },
  basic_test_passed: { label: 'Basic Test Passed', isPhysicalHardwareStage: true, description: 'Boot log & basic low-voltage I/O verified.' },
  hardware_tested: { label: 'Hardware Tested', isPhysicalHardwareStage: true, description: 'Physical PCB/relay/sensor bench testing completed.' },
  verified: { label: 'Verified', isPhysicalHardwareStage: true, description: 'Full hardware test + safety review completed.' },
  failed: { label: 'Failed', isPhysicalHardwareStage: false, description: 'Test failed; inspect error log before proceeding.' },
};

export interface HardwareTestRecord {
  id: string;
  productModel: string;
  boardId: string;
  hardwareRevision: string;
  firmwareVersion: string;
  status: TestingLifecycleStatus;
  result: 'pass' | 'fail' | 'pending';
  testDate: string;
  errorLog: string;
  notes: string;
  physicalHardwareConfirmed: boolean;
}

/**
 * Enforces strict engineering honesty so simulation or compilation can never
 * masquerade as physical hardware verification.
 */
export function recordTestValidation(
  input: Omit<HardwareTestRecord, 'id' | 'testDate'>,
  existingHistory: HardwareTestRecord[],
): { ok: boolean; error?: string; record?: HardwareTestRecord } {
  if (input.status === 'verified') {
    const hasPriorHwTest = existingHistory.some(
      (r) =>
        r.boardId === input.boardId &&
        r.hardwareRevision === input.hardwareRevision &&
        r.firmwareVersion === input.firmwareVersion &&
        r.status === 'hardware_tested' &&
        r.result === 'pass',
    );
    if (!input.physicalHardwareConfirmed || (!hasPriorHwTest && !input.notes.trim())) {
      return {
        ok: false,
        error:
          'Cannot mark "Verified" without confirming physical hardware testing and a passing hardware_tested record on the same board, revision, and firmware version.',
      };
    }
  }

  if (
    (input.status === 'hardware_tested' || input.status === 'flashed' || input.status === 'usb_connected') &&
    !input.physicalHardwareConfirmed
  ) {
    return {
      ok: false,
      error: `Status "${TESTING_STATUS_META[input.status].label}" requires explicit confirmation that physical hardware was connected/tested.`,
    };
  }

  if (input.status === 'failed' && input.result === 'pass') {
    return { ok: false, error: 'A "Failed" status cannot have result="pass".' };
  }

  const record: HardwareTestRecord = {
    ...input,
    id: `tst-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    testDate: new Date().toISOString(),
  };

  return { ok: true, record };
}

export function getBoardTestSummary(records: HardwareTestRecord[], boardId: string) {
  const boardRecords = records.filter((r) => r.boardId === boardId);
  const passed = boardRecords.filter((r) => r.result === 'pass').length;
  const failed = boardRecords.filter((r) => r.result === 'fail').length;
  const latest = boardRecords[0] ?? null;
  const hasVerifiedHardware = boardRecords.some((r) => r.status === 'verified' && r.result === 'pass');
  return { total: boardRecords.length, passed, failed, latest, hasVerifiedHardware };
}

export function seedInitialTestingHistory(): HardwareTestRecord[] {
  return [
    {
      id: 'tst-seed-s3',
      productModel: 'SES-SW4',
      boardId: 'esp32-s3-n16r8-board',
      hardwareRevision: 'A',
      firmwareVersion: '1.0.0',
      status: 'simulation_passed',
      result: 'pass',
      testDate: new Date().toISOString(),
      errorLog: '',
      notes: 'Software feasibility & automated tests passed. Physical ESP32-S3 USB & bench testing NOT yet performed.',
      physicalHardwareConfirmed: false,
    },
    {
      id: 'tst-seed-8266',
      productModel: 'SES-SW4',
      boardId: 'nodemcu-esp8266',
      hardwareRevision: 'A',
      firmwareVersion: '1.0.0',
      status: 'not_tested',
      result: 'pending',
      testDate: new Date().toISOString(),
      errorLog: '',
      notes: 'Primary Phase 2 target board — awaiting physical NodeMCU ESP8266 bench test.',
      physicalHardwareConfirmed: false,
    },
  ];
}
