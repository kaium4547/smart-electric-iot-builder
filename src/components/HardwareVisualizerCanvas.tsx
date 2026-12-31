import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, ShieldAlert } from 'lucide-react';
import { McuBoardRegistryEntry } from '../data/mcuCompatibilityRegistry';
import { GpioAllocationEntry } from '../lib/hardwareFeasibilityEngine';
import { DesignerCanvasNode, buildInitialCanvasNodes } from '../lib/productDesignerEngine';

interface HardwareVisualizerCanvasProps {
  board: McuBoardRegistryEntry;
  allocations: GpioAllocationEntry[];
  manualOverrides: Record<string, number | null>;
  onOverridePin: (signalId: string, gpio: number | null) => void;
}

const NODE_W = 190;
const NODE_H = 54;

export function HardwareVisualizerCanvas({
  board,
  allocations,
  manualOverrides,
  onOverridePin,
}: HardwareVisualizerCanvasProps) {
  const [nodes, setNodes] = useState<DesignerCanvasNode[]>(() => buildInitialCanvasNodes(board, allocations));
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragOffset = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setNodes(buildInitialCanvasNodes(board, allocations));
  }, [board.id, allocations]);

  const mcuNode = nodes.find((n) => n.kind === 'mcu');
  const usablePins = board.pinMap.filter((p) => p.usable);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>, node: DesignerCanvasNode) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    dragOffset.current = {
      dx: e.clientX - rect.left - node.x,
      dy: e.clientY - rect.top - node.y,
    };
    setDraggingId(node.id);
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingId || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const nx = Math.max(8, Math.min(rect.width - NODE_W - 8, e.clientX - rect.left - dragOffset.current.dx));
    const ny = Math.max(8, Math.min(rect.height - NODE_H - 8, e.clientY - rect.top - dragOffset.current.dy));
    setNodes((prev) => prev.map((n) => (n.id === draggingId ? { ...n, x: Math.round(nx), y: Math.round(ny) } : n)));
  };

  const handlePointerUp = () => setDraggingId(null);

  const canvasHeight = Math.max(410, ...nodes.map((n) => n.y + NODE_H + 28));

  const nodeStyle = (node: DesignerCanvasNode): string => {
    if (node.kind === 'mcu') {
      return 'bg-slate-900 text-white border-slate-700';
    }
    if (node.kind === 'power' || node.kind === 'gnd') {
      return 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border-slate-300 dark:border-slate-600';
    }
    if (node.status === 'conflict') {
      return 'bg-red-50 dark:bg-red-950/60 text-red-900 dark:text-red-200 border-red-300 dark:border-red-700';
    }
    if (node.status === 'warning') {
      return 'bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700';
    }
    return 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-slate-300 dark:border-slate-700';
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-600 dark:text-slate-400">
          Drag nodes to organize the logical pin map. The connection table below is the authoritative source of pin assignments.
        </div>
        <button
          type="button"
          onClick={() => setNodes(buildInitialCanvasNodes(board, allocations))}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Layout</span>
        </button>
      </div>

      {/* Explicit anti-misleading wiring notice */}
      <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          Logical low-voltage pin connectivity only — NOT an AC mains wiring schematic. Always isolate mains relays/TRIACs using optocouplers, fuses, MOVs, and verified creepage/clearance in EasyEDA.
        </span>
      </div>

      {/* Interactive Drag-and-Drop Signal Canvas */}
      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50 dark:bg-[#0b0f14]">
        <div
          ref={containerRef}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          style={{ height: `${canvasHeight}px` }}
          className="relative min-w-[860px] select-none touch-none"
        >
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none"
            aria-hidden="true"
          >
            {mcuNode &&
              nodes
                .filter((n) => n.id !== mcuNode.id)
                .map((node) => {
                  const x1 = node.x + NODE_W / 2;
                  const y1 = node.y + NODE_H / 2;
                  const x2 = mcuNode.x + NODE_W / 2;
                  const y2 = mcuNode.y + NODE_H / 2;
                  const midX = (x1 + x2) / 2;
                  const strokeColor =
                    node.status === 'conflict'
                      ? '#dc2626'
                      : node.status === 'warning'
                        ? '#d97706'
                        : node.kind === 'power' || node.kind === 'gnd'
                          ? '#64748b'
                          : '#0369a1';
                  const dash = node.isolation === 'isolated_ac_driver' ? '5 4' : undefined;
                  return (
                    <path
                      key={`edge-${node.id}`}
                      d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={node.kind === 'power' || node.kind === 'gnd' ? 2 : 1.75}
                      strokeDasharray={dash}
                      opacity={0.75}
                    />
                  );
                })}
          </svg>

          {nodes.map((node) => (
            <div
              key={node.id}
              onPointerDown={(e) => handlePointerDown(e, node)}
              style={{
                left: `${node.x}px`,
                top: `${node.y}px`,
                width: `${NODE_W}px`,
                height: `${NODE_H}px`,
              }}
              className={`absolute rounded-md border px-3 py-1.5 shadow-xs cursor-grab active:cursor-grabbing flex flex-col justify-center ${nodeStyle(node)}`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-semibold truncate">{node.label}</span>
                {node.gpioLabel && (
                  <span className="text-[10px] font-mono tabular-nums opacity-80 shrink-0">
                    {node.gpioLabel}
                  </span>
                )}
              </div>
              <span className="text-[10px] opacity-70 truncate">{node.sublabel}</span>
            </div>
          ))}
        </div>
      </div>

      {allocations.length > 12 && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Showing first 12 signal nodes on the canvas for laptop performance. All {allocations.length} assignments appear in the authoritative table below.
        </p>
      )}

      {/* Authoritative Pin Connection Table */}
      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
            <tr>
              <th className="py-2.5 px-3 font-medium">Signal / Function</th>
              <th className="py-2.5 px-3 font-medium">Category</th>
              <th className="py-2.5 px-3 font-medium">Direction</th>
              <th className="py-2.5 px-3 font-medium">Isolation Domain</th>
              <th className="py-2.5 px-3 font-medium">Assigned Pin (Authoritative)</th>
              <th className="py-2.5 px-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {allocations.map((a) => {
              const overrideVal = manualOverrides[a.signalId];
              return (
                <tr key={a.signalId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2 px-3 font-medium text-slate-900 dark:text-slate-100">{a.function}</td>
                  <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-400">{a.product}</td>
                  <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-400">{a.direction}</td>
                  <td className="py-2 px-3 text-slate-600 dark:text-slate-400">
                    {a.isolationDomain === 'isolated_ac_driver' ? 'Isolated AC Driver' : 'Low-Voltage 3.3V'}
                  </td>
                  <td className="py-2 px-3">
                    {a.expanderPin ? (
                      <span className="font-mono text-sky-700 dark:text-sky-400">MCP23017 · {a.expanderPin}</span>
                    ) : (
                      <select
                        value={overrideVal !== undefined ? (overrideVal === null ? 'auto' : String(overrideVal)) : 'auto'}
                        onChange={(e) => {
                          const v = e.target.value;
                          onOverridePin(a.signalId, v === 'auto' ? null : Number(v));
                        }}
                        className="px-2 py-1 font-mono text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      >
                        <option value="auto">
                          Auto {a.gpio !== null ? `(GPIO${a.gpio})` : '(unassigned)'}
                        </option>
                        {usablePins.map((p) => (
                          <option key={p.gpio} value={String(p.gpio)}>
                            GPIO{p.gpio}{p.strapping ? ' (strapping)' : ''}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td className="py-2 px-3 font-mono text-[11px]">
                    <span
                      className={
                        a.validationStatus === 'conflict'
                          ? 'text-red-700 dark:text-red-400'
                          : a.validationStatus === 'warning' || a.validationStatus === 'unassigned'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                      }
                    >
                      {a.validationStatus}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
