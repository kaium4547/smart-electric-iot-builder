import React from 'react';
import { ChevronDown, ChevronUp, Terminal, Trash2 } from 'lucide-react';
import { BottomPanelTab, useStudio } from '../contexts/StudioContext';
import { AppRoute } from '../types/iot';

interface StudioBottomPanelProps {
  onNavigate: (route: AppRoute) => void;
}

const TABS: Array<{ id: BottomPanelTab; label: string }> = [
  { id: 'build', label: 'Build Logs' },
  { id: 'errors', label: 'Errors' },
  { id: 'warnings', label: 'Warnings' },
  { id: 'serial', label: 'Serial Monitor' },
  { id: 'device', label: 'Device Info' },
  { id: 'testing', label: 'Testing Results' },
];

export function StudioBottomPanel({ onNavigate }: StudioBottomPanelProps) {
  const {
    activeProject,
    runtime,
    bottomOpen,
    setBottomOpen,
    bottomTab,
    setBottomTab,
    buildLogs,
    clearBuildLogs,
    diagnostics,
    serialStatus,
    connectedBoardLabel,
  } = useStudio();

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = diagnostics.filter((d) => d.severity === 'warning').length;

  return (
    <section
      aria-label="IDE Output Panel"
      className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] shrink-0"
    >
      {/* Compact Header / Tab Strip */}
      <div className="flex items-center justify-between gap-3 px-3 h-9 border-b border-slate-200 dark:border-slate-800/90">
        <div className="flex items-center gap-1 overflow-x-auto">
          {TABS.map((t) => {
            const active = bottomOpen && bottomTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setBottomTab(t.id);
                  setBottomOpen(true);
                }}
                className={`px-2.5 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {t.label}
                {t.id === 'errors' && errorCount > 0 && (
                  <span className="ml-1.5 font-mono tabular-nums text-[10px] text-red-600 dark:text-red-400">
                    {errorCount}
                  </span>
                )}
                {t.id === 'warnings' && warningCount > 0 && (
                  <span className="ml-1.5 font-mono tabular-nums text-[10px] text-amber-700 dark:text-amber-400">
                    {warningCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
          <span className="hidden md:inline font-mono tabular-nums">
            USB: {serialStatus}
          </span>
          <span className="hidden lg:inline font-mono">
            FW: v{activeProject.identity.firmware_version}
          </span>
          {bottomOpen && bottomTab === 'build' && (
            <button
              type="button"
              onClick={clearBuildLogs}
              aria-label="Clear build logs"
              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setBottomOpen(!bottomOpen)}
            aria-label={bottomOpen ? 'Collapse bottom panel' : 'Expand bottom panel'}
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {bottomOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Expandable Drawer Body */}
      {bottomOpen && (
        <div className="h-40 overflow-y-auto px-4 py-2.5 font-mono text-[11px] leading-5 bg-slate-50 dark:bg-[#0b0f14] text-slate-800 dark:text-slate-200">
          {bottomTab === 'build' && (
            <div className="space-y-1">
              {buildLogs.length === 0 ? (
                <p className="text-slate-500">No build logs yet. Click Verify to run local project checks.</p>
              ) : (
                buildLogs.map((entry) => (
                  <div key={entry.id} className="flex gap-2.5">
                    <span className="text-slate-400 tabular-nums shrink-0">{entry.timestamp}</span>
                    <span
                      className={
                        entry.level === 'error'
                          ? 'text-red-600 dark:text-red-400'
                          : entry.level === 'warn'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-700 dark:text-slate-300'
                      }
                    >
                      {entry.text}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {(bottomTab === 'problems' || bottomTab === 'errors' || bottomTab === 'warnings') && (
            <div className="space-y-1.5">
              {(() => {
                const list =
                  bottomTab === 'errors'
                    ? diagnostics.filter((d) => d.severity === 'error')
                    : bottomTab === 'warnings'
                      ? diagnostics.filter((d) => d.severity === 'warning' || d.severity === 'info')
                      : diagnostics;
                if (list.length === 0) {
                  return (
                    <p className="text-emerald-700 dark:text-emerald-400">
                      {bottomTab === 'errors' ? 'Zero errors reported.' : 'Zero warnings reported.'}
                    </p>
                  );
                }
                return list.map((d) => (
                  <div key={d.id} className="flex items-start gap-2.5">
                    <span
                      className={`shrink-0 uppercase text-[10px] font-semibold w-14 ${
                        d.severity === 'error'
                          ? 'text-red-600 dark:text-red-400'
                          : d.severity === 'warning'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-sky-700 dark:text-sky-400'
                      }`}
                    >
                      {d.severity}
                    </span>
                    <span className="text-slate-400 shrink-0">[{d.source}]</span>
                    <span className="text-slate-700 dark:text-slate-200">{d.message}</span>
                  </div>
                ));
              })()}
            </div>
          )}

          {bottomTab === 'testing' && (
            <div className="flex flex-wrap items-center justify-between gap-3 py-2">
              <div className="space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                <p>
                  ESP32-S3: <strong className="text-sky-700 dark:text-sky-400">Simulation Passed</strong> · Physical bench test pending
                </p>
                <p>
                  ESP8266: <strong className="text-slate-500">Not Tested</strong> · Awaiting physical board validation
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('testing-validation')}
                className="px-3 py-1 rounded bg-sky-700 text-white hover:bg-sky-800 text-[11px] font-sans font-medium cursor-pointer"
              >
                Open Testing & Validation
              </button>
            </div>
          )}

          {bottomTab === 'serial' && (
            <div className="flex flex-wrap items-center justify-between gap-3 py-2">
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <Terminal className="w-4 h-4 text-slate-400" />
                <span>
                  Serial status: <strong>{serialStatus}</strong> · Bridge: {runtime.serial_bridge}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('usb-manager')}
                className="px-3 py-1 rounded bg-sky-700 text-white hover:bg-sky-800 text-[11px] font-sans font-medium cursor-pointer"
              >
                Open USB Serial Monitor
              </button>
            </div>
          )}

          {bottomTab === 'device' && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 py-1 text-[11px]">
              <div>
                <div className="text-slate-400">Connected Board</div>
                <div className="text-slate-800 dark:text-slate-200">{connectedBoardLabel}</div>
              </div>
              <div>
                <div className="text-slate-400">Active Target</div>
                <div className="text-slate-800 dark:text-slate-200">
                  {activeProject.identity.model_number} · {activeProject.descriptor.mcu_family}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Runtime Shell</div>
                <div className="text-slate-800 dark:text-slate-200">
                  {runtime.mode === 'tauri_desktop' ? `Tauri Desktop (${runtime.os})` : 'Browser Offline Mode'}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Local Toolchain</div>
                <div className="text-slate-800 dark:text-slate-200">
                  PIO: {runtime.pio_available ? 'Ready' : 'Not detected'} · esptool: {runtime.esptool_available ? 'Ready' : 'Not detected'}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
