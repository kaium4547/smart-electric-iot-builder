import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCheck, ShieldAlert } from 'lucide-react';
import {
  HardwareTestRecord,
  TESTING_HISTORY_STORAGE_KEY,
  TESTING_STATUS_META,
  TestingLifecycleStatus,
  getBoardTestSummary,
  recordTestValidation,
  seedInitialTestingHistory,
} from '../lib/testingValidationStore';
import { loadStudioJson, saveStudioJson } from '../lib/studioStorage';

const ALL_STATUSES = Object.keys(TESTING_STATUS_META) as TestingLifecycleStatus[];

const STATUS_TEXT_COLOR: Record<TestingLifecycleStatus, string> = {
  not_tested: 'text-slate-500',
  simulation_passed: 'text-sky-700 dark:text-sky-400',
  firmware_generated: 'text-sky-700 dark:text-sky-400',
  compiled: 'text-indigo-700 dark:text-indigo-400',
  usb_connected: 'text-amber-700 dark:text-amber-400',
  flashed: 'text-amber-700 dark:text-amber-400',
  basic_test_passed: 'text-emerald-700 dark:text-emerald-400',
  hardware_tested: 'text-emerald-700 dark:text-emerald-400',
  verified: 'text-emerald-800 dark:text-emerald-300 font-semibold',
  failed: 'text-red-600 dark:text-red-400 font-semibold',
};

export function TestingValidationView() {
  const [records, setRecords] = useState<HardwareTestRecord[]>(() => seedInitialTestingHistory());
  const [productModel, setProductModel] = useState('SES-SW4');
  const [boardId, setBoardId] = useState('esp32-s3-n16r8-board');
  const [hardwareRevision, setHardwareRevision] = useState('A');
  const [firmwareVersion, setFirmwareVersion] = useState('1.0.0');
  const [status, setStatus] = useState<TestingLifecycleStatus>('simulation_passed');
  const [result, setResult] = useState<'pass' | 'fail' | 'pending'>('pass');
  const [errorLog, setErrorLog] = useState('');
  const [notes, setNotes] = useState('');
  const [physicalConfirmed, setPhysicalConfirmed] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    void (async () => {
      const saved = await loadStudioJson<HardwareTestRecord[]>(TESTING_HISTORY_STORAGE_KEY);
      if (Array.isArray(saved) && saved.length > 0) setRecords(saved);
    })();
  }, []);

  const s3Summary = getBoardTestSummary(records, 'esp32-s3-n16r8-board');
  const esp8266Summary = getBoardTestSummary(records, 'nodemcu-esp8266');

  const handleAddRecord = (e: React.FormEvent) => {
    e.preventDefault();
    const res = recordTestValidation(
      {
        productModel: productModel.trim() || 'SES-SW4',
        boardId,
        hardwareRevision: hardwareRevision.trim() || 'A',
        firmwareVersion: firmwareVersion.trim() || '1.0.0',
        status,
        result,
        errorLog: errorLog.trim(),
        notes: notes.trim() || TESTING_STATUS_META[status].description,
        physicalHardwareConfirmed: physicalConfirmed,
      },
      records,
    );
    if (!res.ok || !res.record) {
      setFeedback({ tone: 'err', text: res.error || 'Could not record test validation.' });
      return;
    }
    const next = [res.record, ...records];
    setRecords(next);
    void saveStudioJson(TESTING_HISTORY_STORAGE_KEY, next);
    setErrorLog('');
    setNotes('');
    setPhysicalConfirmed(false);
    setFeedback({ tone: 'ok', text: `Recorded "${TESTING_STATUS_META[status].label}" for ${res.record.boardId}.` });
  };

  const inputCls =
    'w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-sky-700 dark:text-sky-400" />
            Testing & Hardware Validation
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Simulation Passed ≠ Hardware Verified. Compiled ≠ Flashed. Flashed ≠ Hardware Tested.
          </p>
        </div>
        <span className="font-mono text-xs text-slate-500 tabular-nums">
          {records.length} recorded event(s)
        </span>
      </div>

      {/* First Hardware Testing Targets: ESP32-S3 & ESP8266 */}
      <div className="grid sm:grid-cols-2 gap-4">
        {[
          { label: 'Target #1: ESP32-S3 N16R8', boardId: 'esp32-s3-n16r8-board', summary: s3Summary },
          { label: 'Target #2: NodeMCU ESP8266', boardId: 'nodemcu-esp8266', summary: esp8266Summary },
        ].map((target) => (
          <div
            key={target.boardId}
            className="bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{target.label}</p>
              {target.summary.hasVerifiedHardware ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Hardware Verified
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                  <ShieldAlert className="w-3.5 h-3.5" /> Bench Test Pending
                </span>
              )}
            </div>
            <p className="text-xs font-mono text-slate-500 tabular-nums">
              Latest: {target.summary.latest ? TESTING_STATUS_META[target.summary.latest.status].label : 'Not Tested'} ·
              Pass: {target.summary.passed} · Fail: {target.summary.failed}
            </p>
          </div>
        ))}
      </div>

      {/* Record Test Form */}
      <form
        onSubmit={handleAddRecord}
        className="bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3"
      >
        <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">Log Validation / Hardware Test Result</p>
        <div className="grid sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Model</label>
            <input value={productModel} onChange={(e) => setProductModel(e.target.value)} className={`${inputCls} font-mono`} />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Board</label>
            <select value={boardId} onChange={(e) => setBoardId(e.target.value)} className={inputCls}>
              <option value="esp32-s3-n16r8-board">ESP32-S3 N16R8</option>
              <option value="nodemcu-esp8266">NodeMCU ESP8266</option>
              <option value="wemos-d1-mini">Wemos D1 Mini</option>
              <option value="esp32-c3-devkitm-1">ESP32-C3 DevKitM-1</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">HW Rev</label>
            <input value={hardwareRevision} onChange={(e) => setHardwareRevision(e.target.value)} className={`${inputCls} font-mono`} />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">FW Version</label>
            <input value={firmwareVersion} onChange={(e) => setFirmwareVersion(e.target.value)} className={`${inputCls} font-mono`} />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as TestingLifecycleStatus)}
              className={inputCls}
            >
              {ALL_STATUSES.map((st) => (
                <option key={st} value={st}>{TESTING_STATUS_META[st].label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Result</label>
            <select value={result} onChange={(e) => setResult(e.target.value as 'pass' | 'fail' | 'pending')} className={inputCls}>
              <option value="pass">Pass</option>
              <option value="fail">Fail</option>
              <option value="pending">Pending</option>
            </select>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notes (relay switching check, boot voltage, serial output)..."
            className={inputCls}
          />
          <input
            value={errorLog}
            onChange={(e) => setErrorLog(e.target.value)}
            placeholder="Error log (optional if failed)..."
            className={`${inputCls} font-mono`}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={physicalConfirmed}
              onChange={(e) => setPhysicalConfirmed(e.target.checked)}
            />
            <span>I confirm physical hardware was connected / bench-tested for this entry</span>
          </label>
          <button
            type="submit"
            className="px-4 py-1.5 text-xs font-medium rounded bg-sky-700 text-white hover:bg-sky-800 cursor-pointer"
          >
            Record Result
          </button>
        </div>

        {feedback && (
          <div
            className={`px-3 py-2 rounded text-xs flex items-center gap-2 border ${
              feedback.tone === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
                : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-800 dark:text-red-300'
            }`}
          >
            {feedback.tone === 'err' && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
            {feedback.text}
          </div>
        )}
      </form>

      {/* History Table */}
      <div className="bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-slate-500">
            <tr>
              <th className="py-2.5 px-3 font-medium">Date</th>
              <th className="py-2.5 px-3 font-medium">Model / Rev</th>
              <th className="py-2.5 px-3 font-medium">Board / FW</th>
              <th className="py-2.5 px-3 font-medium">Status</th>
              <th className="py-2.5 px-3 font-medium">Result</th>
              <th className="py-2.5 px-3 font-medium">Notes / Error</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {records.map((r) => (
              <tr key={r.id}>
                <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                  {r.testDate.slice(0, 10)}
                </td>
                <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                  {r.productModel} Rev {r.hardwareRevision}
                </td>
                <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">
                  {r.boardId} · v{r.firmwareVersion}
                </td>
                <td className={`py-2.5 px-3 whitespace-nowrap ${STATUS_TEXT_COLOR[r.status]}`}>
                  {TESTING_STATUS_META[r.status].label}
                </td>
                <td className="py-2.5 px-3 uppercase font-mono text-[11px] whitespace-nowrap">
                  {r.result}
                </td>
                <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                  {r.notes}
                  {r.errorLog && (
                    <span className="block font-mono text-[11px] text-red-600 dark:text-red-400 mt-0.5">
                      {r.errorLog}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
