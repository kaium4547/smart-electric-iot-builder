import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Save,
  ShieldAlert,
  Upload,
  XCircle,
} from 'lucide-react';
import { MCU_COMPATIBILITY_REGISTRY } from '../data/mcuCompatibilityRegistry';
import {
  ESP32S3_PROVISIONAL_PROJECT_ID,
  PinFunctionKind,
  SAMPLE_EASYEDA_CSV,
  SchematicPinEntry,
  SchematicProjectProfile,
  auditSchematicProfile,
  createProvisionalEsp32S3Profile,
  createSaferEsp32S3Alternative,
  generateSchematicBom,
  parseEasyEdaPinCsv,
} from '../lib/schematicPinValidator';
import { saveLocalProject, saveLocalRecord } from '../lib/localStore';

export function SchematicPinMappingView() {
  const [profile, setProfile] = useState<SchematicProjectProfile>(() => createProvisionalEsp32S3Profile());
  const [importText, setImportText] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [pendingAlternative, setPendingAlternative] = useState<SchematicProjectProfile | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const report = useMemo(() => auditSchematicProfile(profile), [profile]);
  const bom = useMemo(() => generateSchematicBom(profile), [profile]);

  const updatePin = (id: string, patch: Partial<SchematicPinEntry>) => {
    setProfile((prev) => ({
      ...prev,
      isProvisional: true,
      pins: prev.pins.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  };

  const handleImportSubmit = () => {
    setFeedback(null);
    const trimmed = importText.trim();
    if (!trimmed) {
      setFeedback({ type: 'err', text: 'Paste structured EasyEDA CSV or JSON mapping data first.' });
      return;
    }
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed.pins)) {
          setProfile((prev) => ({
            ...prev,
            isProvisional: true,
            sourceReference: 'Imported structured JSON schematic reference',
            pins: parsed.pins,
          }));
          setShowImport(false);
          setFeedback({ type: 'ok', text: `Imported ${parsed.pins.length} pin rows from JSON. Marked as provisional.` });
          return;
        }
        setFeedback({ type: 'err', text: 'JSON must contain a "pins" array.' });
      } catch (err) {
        setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Invalid JSON.' });
      }
      return;
    }

    const res = parseEasyEdaPinCsv(trimmed);
    if (res.error) {
      setFeedback({ type: 'err', text: res.error });
      return;
    }
    setProfile((prev) => ({
      ...prev,
      isProvisional: true,
      sourceReference: 'Imported structured CSV reference (EasyEDA export)',
      pins: res.entries,
    }));
    setShowImport(false);
    setFeedback({ type: 'ok', text: `Imported ${res.entries.length} pin rows from CSV. Review audit results below.` });
  };

  const handleSaveLocally = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await saveLocalProject({
        id: profile.id || ESP32S3_PROVISIONAL_PROJECT_ID,
        name: profile.name,
        description: profile.sourceReference,
        board_profile_id: profile.boardProfileId,
        mcu_target: report.board?.buildTarget.chipTarget ?? 'esp32s3',
        status: report.errorCount > 0 ? 'provisional_conflicts' : 'provisional_reviewed',
        is_provisional: profile.isProvisional,
        data: {
          power: profile.power,
          pins: profile.pins,
          auditSummary: {
            errors: report.errorCount,
            warnings: report.warningCount,
            safetyApprovalGranted: false,
          },
        },
      });
      await saveLocalRecord('bom_items', {
        projectId: profile.id,
        partName: `${profile.name} BOM (${bom.length} items)`,
        quantity: bom.length,
        items: bom,
      }, `bom-${profile.id}`);
      setFeedback({
        type: 'ok',
        text: 'Saved provisional schematic and BOM to local workspace (SQLite when connected, browser offline storage otherwise).',
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save schematic.' });
    } finally {
      setSaving(false);
    }
  };

  const handleExportJson = () => {
    const payload = JSON.stringify({ profile, audit: report, bom }, null, 2);
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${profile.id}-schematic-audit.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleApplyAlternative = () => {
    if (!pendingAlternative) return;
    setProfile(pendingAlternative);
    setPendingAlternative(null);
    setFeedback({
      type: 'ok',
      text: 'Applied safer alternative pin map after your confirmation. Remember to update your EasyEDA schematic and verify PCB silkscreen.',
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-slate-900">
              Hardware Design — Schematic &amp; Pin Mapping (EasyEDA Reference)
            </h2>
            <p className="text-xs text-slate-600 max-w-3xl">
              Audit proposed pin maps against the real MCU Compatibility Registry. Supports manual mapping and structured CSV/JSON imports exported from EasyEDA (does not claim to parse proprietary binary EasyEDA schematic files).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowImport((v) => !v)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-md hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Import CSV/JSON
            </button>
            <button
              type="button"
              onClick={() => setPendingAlternative(createSaferEsp32S3Alternative(profile))}
              className="px-3 py-1.5 text-xs font-medium bg-amber-600 text-white rounded-md hover:bg-amber-700 cursor-pointer"
            >
              Propose Safer Pin Map
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-md hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Audit JSON
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveLocally()}
              className="px-3 py-1.5 text-xs font-medium bg-sky-700 text-white rounded-md hover:bg-sky-800 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Locally'}
            </button>
          </div>
        </div>

        {/* Status Summary Banner */}
        <div
          className={`p-3 rounded-md border text-xs flex flex-wrap items-center justify-between gap-2 ${
            report.errorCount > 0
              ? 'bg-red-50 border-red-200 text-red-900'
              : report.warningCount > 0
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <span className="font-semibold">
            {profile.isProvisional ? 'PROVISIONAL SCHEMATIC' : 'SCHEMATIC'} · {report.errorCount} Conflict(s) · {report.warningCount} Warning(s) · {report.passCount} Passed
          </span>
          <span className="text-[11px]">{report.safetyDisclaimer}</span>
        </div>

        {feedback && (
          <div
            className={`p-3 rounded-md border text-xs ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {/* Explicit confirmation before replacing schematic with safer alternative */}
      {pendingAlternative && (
        <div className="bg-amber-50 border border-amber-300 rounded-lg p-5 space-y-3 text-xs">
          <div className="font-semibold text-amber-950 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4" />
            Confirm Before Replacing Proposed Pin Map
          </div>
          <p className="text-amber-900">
            The safer alternative moves relays off strapping pins (GPIO0/GPIO3) to <strong>GPIO4, GPIO5, GPIO6, GPIO7</strong>, buttons to <strong>GPIO10, GPIO11, GPIO12, GPIO13</strong>, and external Status LED (with 220Ω resistor) to <strong>GPIO21</strong> (leaving GPIO8/GPIO9 free for I2C). Your saved schematic will only change after confirmation.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleApplyAlternative}
              className="px-3 py-1.5 font-medium bg-amber-800 text-white rounded-md hover:bg-amber-900 cursor-pointer"
            >
              Confirm &amp; Apply Safer Pin Map
            </button>
            <button
              type="button"
              onClick={() => setPendingAlternative(null)}
              className="px-3 py-1.5 font-medium bg-white border border-amber-300 text-amber-900 rounded-md hover:bg-amber-100 cursor-pointer"
            >
              Keep Proposed Map
            </button>
          </div>
        </div>
      )}

      {/* Structured CSV / JSON Import */}
      {showImport && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-sky-700" />
              Structured EasyEDA CSV / JSON Import
            </h3>
            <button
              type="button"
              onClick={() => setImportText(SAMPLE_EASYEDA_CSV)}
              className="text-sky-700 hover:underline cursor-pointer"
            >
              Load ESP32-S3 Sample CSV
            </button>
          </div>
          <textarea
            rows={7}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder="Paste structured CSV (label,gpio,component,kind,logic,voltage,resistor_ohms,notes) or JSON { pins: [...] }"
            className="w-full p-2.5 border border-slate-300 rounded-md font-mono text-[11px]"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleImportSubmit}
              className="px-3 py-1.5 font-medium bg-sky-700 text-white rounded-md hover:bg-sky-800 cursor-pointer"
            >
              Parse &amp; Audit
            </button>
            <button
              type="button"
              onClick={() => setShowImport(false)}
              className="px-3 py-1.5 border border-slate-300 rounded-md cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Board & Power Settings */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 grid md:grid-cols-3 gap-4 text-xs">
        <div>
          <label className="block text-slate-600 mb-1">Board Profile (from MCU Registry)</label>
          <select
            value={profile.boardProfileId}
            onChange={(e) => setProfile((prev) => ({ ...prev, boardProfileId: e.target.value, isProvisional: true }))}
            className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white"
          >
            {MCU_COMPATIBILITY_REGISTRY.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-slate-600 mb-1">Power Source</label>
          <input
            value={profile.power.powerSource}
            onChange={(e) =>
              setProfile((prev) => ({ ...prev, power: { ...prev.power, powerSource: e.target.value } }))
            }
            className="w-full px-2.5 py-2 border border-slate-300 rounded-md"
          />
        </div>
        <div className="flex flex-col justify-center gap-1.5">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={profile.power.commonGroundConnected}
              onChange={(e) =>
                setProfile((prev) => ({
                  ...prev,
                  power: { ...prev.power, commonGroundConnected: e.target.checked },
                }))
              }
            />
            Common GND confirmed
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={profile.power.usbBackfeedProtection}
              onChange={(e) =>
                setProfile((prev) => ({
                  ...prev,
                  power: { ...prev.power, usbBackfeedProtection: e.target.checked },
                }))
              }
            />
            USB ↔ 5V backfeed diode installed
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={profile.power.mainsFuseAndEnclosureConfirmed}
              onChange={(e) =>
                setProfile((prev) => ({
                  ...prev,
                  power: { ...prev.power, mainsFuseAndEnclosureConfirmed: e.target.checked },
                }))
              }
            />
            Fuse / isolation / enclosure reviewed
          </label>
        </div>
      </div>

      {/* Editable Connection Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <div className="px-5 py-3 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Connection Table (Editable)</h3>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
            <tr>
              <th className="py-2.5 px-3 font-medium">Pin / Label</th>
              <th className="py-2.5 px-3 font-medium">GPIO</th>
              <th className="py-2.5 px-3 font-medium">Component</th>
              <th className="py-2.5 px-3 font-medium">Function</th>
              <th className="py-2.5 px-3 font-medium">Logic</th>
              <th className="py-2.5 px-3 font-medium">Voltage</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {profile.pins.map((pin) => (
              <tr key={pin.id} className="hover:bg-slate-50">
                <td className="py-2 px-3 font-medium text-slate-900">{pin.label}</td>
                <td className="py-2 px-3">
                  {pin.kind === 'power_rail' || pin.kind === 'ground' ? (
                    <span className="font-mono text-slate-500">{pin.mcuPinLabel}</span>
                  ) : (
                    <input
                      type="number"
                      min={0}
                      max={48}
                      value={pin.gpio ?? ''}
                      onChange={(e) =>
                        updatePin(pin.id, {
                          gpio: e.target.value === '' ? null : Number(e.target.value),
                          mcuPinLabel: e.target.value === '' ? '' : `GPIO${e.target.value}`,
                        })
                      }
                      className="w-16 px-2 py-1 font-mono border border-slate-300 rounded"
                    />
                  )}
                </td>
                <td className="py-2 px-3">
                  <input
                    value={pin.componentName}
                    onChange={(e) => updatePin(pin.id, { componentName: e.target.value })}
                    className="w-full min-w-[160px] px-2 py-1 border border-slate-200 rounded"
                  />
                </td>
                <td className="py-2 px-3">
                  <select
                    value={pin.kind}
                    onChange={(e) => updatePin(pin.id, { kind: e.target.value as PinFunctionKind })}
                    className="px-2 py-1 border border-slate-200 rounded bg-white"
                  >
                    <option value="relay_output">Relay Output</option>
                    <option value="button_input_pullup">Button INPUT_PULLUP</option>
                    <option value="status_led">Status LED</option>
                    <option value="sensor">Sensor</option>
                    <option value="custom_io">Custom I/O</option>
                    <option value="power_rail">Power Rail</option>
                    <option value="ground">Ground</option>
                  </select>
                </td>
                <td className="py-2 px-3 font-mono text-[11px] text-slate-600">{pin.electricalLogic}</td>
                <td className="py-2 px-3 font-mono text-[11px] text-slate-600">{pin.voltageLevel}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Audit Findings */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">Pin-by-Pin Hardware Audit Findings</h3>
        <div className="space-y-2 text-xs">
          {report.findings.map((f, idx) => (
            <div
              key={`${f.entryId}-${f.code}-${idx}`}
              className={`p-3 rounded-md border flex items-start gap-2.5 ${
                f.severity === 'error'
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : f.severity === 'warning'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              {f.severity === 'error' ? (
                <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : f.severity === 'warning' ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div className="space-y-0.5">
                <div className="font-semibold">
                  [{f.code}] {f.gpio !== null ? `GPIO${f.gpio} — ` : ''}
                  {f.componentName}
                </div>
                <p>{f.message}</p>
                <p className="text-[11px] opacity-90">
                  <strong>Action:</strong> {f.recommendation}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Safety Checklist & BOM */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Hardware &amp; Mains Safety Checklist</h3>
          <div className="space-y-2 text-xs">
            {report.safetyChecklist.map((item) => (
              <div key={item.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded space-y-0.5">
                <div className="font-semibold text-slate-900 flex items-center justify-between">
                  <span>{item.title}</span>
                  <span
                    className={`uppercase text-[10px] font-mono ${
                      item.severity === 'error'
                        ? 'text-red-700'
                        : item.severity === 'warning'
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                    }`}
                  >
                    {item.severity}
                  </span>
                </div>
                <p className="text-slate-600 text-[11px]">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Generated BOM Preview</h3>
          <ul className="divide-y divide-slate-100 text-xs">
            {bom.map((item) => (
              <li key={item.part} className="py-2 flex items-start justify-between gap-3">
                <div>
                  <div className="font-medium text-slate-900">{item.part}</div>
                  <div className="text-[11px] text-slate-500">{item.notes}</div>
                </div>
                <span className="font-mono font-semibold text-slate-700 shrink-0">×{item.qty}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
