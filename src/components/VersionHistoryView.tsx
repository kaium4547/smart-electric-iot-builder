import React, { useEffect, useMemo, useState } from 'react';
import { Copy, GitCompare, History, Plus, RotateCcw } from 'lucide-react';
import {
  ProductVersionSnapshot,
  VERSION_HISTORY_STORAGE_KEY,
  createVersionSnapshot,
  diffVersionSnapshots,
  duplicateSnapshotAsNewVersion,
  seedInitialVersionHistory,
} from '../lib/versionHistoryStore';
import { useStudio } from '../contexts/StudioContext';
import { loadStudioJson, saveStudioJson } from '../lib/studioStorage';

export function VersionHistoryView() {
  const { activeProject, appendBuildLog } = useStudio();
  const [snapshots, setSnapshots] = useState<ProductVersionSnapshot[]>(() => seedInitialVersionHistory());
  const [selectedA, setSelectedA] = useState<string>('');
  const [selectedB, setSelectedB] = useState<string>('');
  const [newHwVer, setNewHwVer] = useState('1.1');
  const [newHwRev, setNewHwRev] = useState('B');
  const [newFwVer, setNewFwVer] = useState('1.1.0');
  const [notes, setNotes] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const saved = await loadStudioJson<ProductVersionSnapshot[]>(VERSION_HISTORY_STORAGE_KEY);
      if (Array.isArray(saved) && saved.length > 0) {
        setSnapshots(saved);
        setSelectedA(saved[0].id);
        setSelectedB(saved[1]?.id || saved[0].id);
      } else {
        const seeded = seedInitialVersionHistory();
        setSnapshots(seeded);
        setSelectedA(seeded[0].id);
        setSelectedB(seeded[0].id);
      }
    })();
  }, []);

  const persist = (next: ProductVersionSnapshot[]) => {
    setSnapshots(next);
    void saveStudioJson(VERSION_HISTORY_STORAGE_KEY, next);
  };

  const snapA = snapshots.find((s) => s.id === selectedA) ?? snapshots[0];
  const snapB = snapshots.find((s) => s.id === selectedB) ?? snapshots[0];
  const diff = useMemo(
    () => (snapA && snapB ? diffVersionSnapshots(snapB, snapA) : null),
    [snapA, snapB],
  );

  const handleCaptureActive = () => {
    const channels = activeProject.descriptor.channels || [];
    const snap = createVersionSnapshot({
      productModel: activeProject.identity.model_number,
      hardwareVersion: newHwVer,
      hardwareRevision: newHwRev,
      firmwareVersion: newFwVer,
      protocolVersion: activeProject.identity.protocol_version,
      boardId: activeProject.identity.mcu_board_id,
      componentSummary: [
        {
          id: `cmp-${activeProject.identity.model_number.toLowerCase()}`,
          name: `${activeProject.name} Channels`,
          type: 'product_channels',
          quantity: channels.length || activeProject.identity.channel_count,
        },
      ],
      gpioMap: Object.fromEntries(
        channels.map((ch, idx) => [
          ch.gpio !== null ? `GPIO${ch.gpio}` : ch.expander_pin || `CH${idx + 1}`,
          `${ch.kind} (${ch.name})`,
        ]),
      ),
      changeNotes: notes.trim() || `Captured snapshot from active project ${activeProject.identity.model_number}.`,
      parentVersionId: snapshots[0]?.id ?? null,
    });
    const next = [snap, ...snapshots];
    persist(next);
    setSelectedB(snapshots[0]?.id || snap.id);
    setSelectedA(snap.id);
    setNotes('');
    setFeedback(`Saved immutable snapshot ${snap.productModel} HW ${snap.hardwareVersion} Rev ${snap.hardwareRevision} · FW ${snap.firmwareVersion}.`);
    appendBuildLog(`Captured version snapshot ${snap.productModel} FW v${snap.firmwareVersion}.`);
  };

  const handleDuplicate = (source: ProductVersionSnapshot) => {
    const cloned = duplicateSnapshotAsNewVersion(source, {
      hardwareVersion: newHwVer,
      hardwareRevision: newHwRev,
      firmwareVersion: newFwVer,
      changeNotes: notes.trim() || `Branched from HW ${source.hardwareVersion} Rev ${source.hardwareRevision} · FW ${source.firmwareVersion}.`,
    });
    const next = [cloned, ...snapshots];
    persist(next);
    setSelectedB(source.id);
    setSelectedA(cloned.id);
    setFeedback(`Created new isolated version from ${source.productModel} Rev ${source.hardwareRevision}. Prior version remains untouched.`);
  };

  const handleRestoreNote = (source: ProductVersionSnapshot) => {
    const restored = createVersionSnapshot({
      productModel: source.productModel,
      hardwareVersion: source.hardwareVersion,
      hardwareRevision: source.hardwareRevision,
      firmwareVersion: source.firmwareVersion,
      protocolVersion: source.protocolVersion,
      boardId: source.boardId,
      componentSummary: source.componentSummary,
      gpioMap: source.gpioMap,
      changeNotes: `Restored configuration from ${source.createdAt.slice(0, 10)} (${source.id}).`,
      parentVersionId: source.id,
    });
    const next = [restored, ...snapshots];
    persist(next);
    setSelectedA(restored.id);
    setFeedback(`Restored ${source.productModel} HW ${source.hardwareVersion} Rev ${source.hardwareRevision} as a new active snapshot.`);
  };

  const inputCls =
    'px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <History className="w-5 h-5 text-sky-700 dark:text-sky-400" />
            Product Version & Hardware History
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Immutable snapshots isolate hardware revisions, GPIO changes, and firmware upgrades so old configurations are never corrupted.
          </p>
        </div>
        <span className="font-mono text-xs text-slate-500 tabular-nums">
          {snapshots.length} snapshot(s) stored locally
        </span>
      </div>

      {/* Create New Snapshot Form */}
      <div className="bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
        <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
          Capture New Snapshot ({activeProject.identity.model_number})
        </p>
        <div className="grid sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">HW Version</label>
            <input value={newHwVer} onChange={(e) => setNewHwVer(e.target.value)} className={`${inputCls} w-full font-mono`} />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">HW Revision</label>
            <input value={newHwRev} onChange={(e) => setNewHwRev(e.target.value)} className={`${inputCls} w-full font-mono`} />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">FW Version</label>
            <input value={newFwVer} onChange={(e) => setNewFwVer(e.target.value)} className={`${inputCls} w-full font-mono`} />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={handleCaptureActive}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-sky-700 text-white hover:bg-sky-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Save Snapshot
            </button>
          </div>
        </div>
        <input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Change notes (e.g., moved Relay 3 off strapping pin to GPIO14, upgraded TRIAC snubber)..."
          className={`${inputCls} w-full`}
        />
        {feedback && (
          <p className="text-xs text-emerald-700 dark:text-emerald-400">{feedback}</p>
        )}
      </div>

      {/* Main Split: History List + Diff Comparator */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-2.5">
          {snapshots.map((snap) => (
            <div
              key={snap.id}
              className="bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {snap.productModel} · HW {snap.hardwareVersion} Rev {snap.hardwareRevision} · FW {snap.firmwareVersion}
                </div>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  {snap.createdAt.slice(0, 10)}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">{snap.changeNotes}</p>
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-500">
                <span>Board: {snap.boardId}</span>
                <span>Protocol: v{snap.protocolVersion}</span>
                <span>Pins: {Object.keys(snap.gpioMap).length}</span>
              </div>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleDuplicate(snap)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Copy className="w-3 h-3" /> Duplicate as New Version
                </button>
                <button
                  type="button"
                  onClick={() => handleRestoreNote(snap)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Restore
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Diff Panel */}
        <div className="lg:col-span-5 bg-white dark:bg-[#131920] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <GitCompare className="w-4 h-4 text-sky-600" />
            Compare Snapshots
          </p>
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div>
              <label className="block text-slate-500 mb-1">Baseline (Older)</label>
              <select value={selectedB} onChange={(e) => setSelectedB(e.target.value)} className={`${inputCls} w-full font-mono`}>
                {snapshots.map((s) => (
                  <option key={s.id} value={s.id}>
                    HW {s.hardwareVersion}/{s.hardwareRevision} · FW {s.firmwareVersion}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Target (Newer)</label>
              <select value={selectedA} onChange={(e) => setSelectedA(e.target.value)} className={`${inputCls} w-full font-mono`}>
                {snapshots.map((s) => (
                  <option key={s.id} value={s.id}>
                    HW {s.hardwareVersion}/{s.hardwareRevision} · FW {s.firmwareVersion}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {diff && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
              {!diff.hasChanges ? (
                <p className="text-slate-500">No differences between selected snapshots.</p>
              ) : (
                <>
                  {diff.hardwareChanged && (
                    <p className="text-amber-700 dark:text-amber-400">
                      Hardware: {snapB.hardwareVersion}/{snapB.hardwareRevision} → {snapA.hardwareVersion}/{snapA.hardwareRevision}
                    </p>
                  )}
                  {diff.firmwareChanged && (
                    <p className="text-sky-700 dark:text-sky-400">
                      Firmware: {snapB.firmwareVersion} → {snapA.firmwareVersion}
                    </p>
                  )}
                  {diff.boardChanged && (
                    <p className="text-amber-700 dark:text-amber-400">
                      Board: {snapB.boardId} → {snapA.boardId}
                    </p>
                  )}
                  {diff.addedComponents.length > 0 && (
                    <div className="text-emerald-700 dark:text-emerald-400">
                      + Added: {diff.addedComponents.join(', ')}
                    </div>
                  )}
                  {diff.removedComponents.length > 0 && (
                    <div className="text-red-600 dark:text-red-400">
                      − Removed: {diff.removedComponents.join(', ')}
                    </div>
                  )}
                  {diff.modifiedComponents.length > 0 && (
                    <div className="text-amber-700 dark:text-amber-400">
                      ~ Modified: {diff.modifiedComponents.join(', ')}
                    </div>
                  )}
                  {diff.gpioChanges.length > 0 && (
                    <div className="space-y-1">
                      <p className="font-medium text-slate-700 dark:text-slate-300">GPIO Changes:</p>
                      {diff.gpioChanges.map((g) => (
                        <p key={g.pin} className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                          {g.pin}: {g.before} → {g.after}
                        </p>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
