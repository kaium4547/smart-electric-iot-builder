import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  FolderPlus,
  IdCard,
  Plus,
  Redo2,
  Save,
  ShieldAlert,
  Trash2,
  Undo2,
  Upload,
  Usb,
  XCircle,
} from 'lucide-react';
import { MCU_COMPATIBILITY_REGISTRY } from '../data/mcuCompatibilityRegistry';
import { useStudio } from '../contexts/StudioContext';
import { loadStudioJson, saveStudioJson, triggerFileDownload } from '../lib/studioStorage';
import { downloadPhase3FirmwareZip } from '../lib/universalFirmwareEngine';
import {
  VISUAL_COMPONENT_LIBRARY,
  VisualComponentType,
  VisualDesignerTemplate,
  VisualProductComponent,
  VisualProductProject,
  buildChannelIds,
  computeComponentIo,
  createVisualComponent,
  duplicateVisualComponent,
  evaluateVisualProduct,
  exportVisualProjectJson,
  generateStableId,
  getBuiltInVisualTemplates,
  instantiateVisualProject,
  migrateAndImportVisualProjectJson,
} from '../lib/visualProductModel';
import { AppRoute } from '../types/iot';
import { VisualPropertiesInspector } from './VisualPropertiesInspector';

type WorkspaceTab = 'canvas' | 'hardware' | 'firmware' | 'build' | 'templates';

const LS_SAVED_PROJECTS = 'visual_designer_projects_v1';
const LS_CUSTOM_TEMPLATES = 'visual_designer_custom_templates_v1';

export function VisualProductDesignerView({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const { createProject, appendBuildLog, setDiagnostics, setBottomOpen, setBottomTab } = useStudio();

  const builtInTemplates = useMemo(() => getBuiltInVisualTemplates(), []);
  const [customTemplates, setCustomTemplates] = useState<VisualDesignerTemplate[]>([]);
  const [savedProjects, setSavedProjects] = useState<VisualProductProject[]>([]);

  const [project, setProject] = useState<VisualProductProject>(() =>
    instantiateVisualProject(getBuiltInVisualTemplates()[0], 'Smart 4ch Light Switch'),
  );
  const [history, setHistory] = useState<{ past: VisualProductProject[]; future: VisualProductProject[] }>({
    past: [],
    future: [],
  });
  const [selectedComponentId, setSelectedComponentId] = useState<string | null>(() =>
    project.components[0]?.id ?? null,
  );
  const [tab, setTab] = useState<WorkspaceTab>('canvas');
  const [activeFileIdx, setActiveFileIdx] = useState(0);
  const [sourceDigest, setSourceDigest] = useState<string | null>(null);
  const [savedTimestamp, setSavedTimestamp] = useState<string | null>(null);
  const [customTemplateName, setCustomTemplateName] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const importInputRef = useRef<HTMLInputElement>(null);

  // Load persisted offline projects & custom templates on mount
  useEffect(() => {
    void (async () => {
      const [projs, tpls] = await Promise.all([
        loadStudioJson<VisualProductProject[]>(LS_SAVED_PROJECTS),
        loadStudioJson<VisualDesignerTemplate[]>(LS_CUSTOM_TEMPLATES),
      ]);
      if (Array.isArray(projs) && projs.length > 0) {
        setSavedProjects(projs);
      }
      if (Array.isArray(tpls)) {
        setCustomTemplates(tpls);
      }
    })();
  }, []);

  const evaluation = useMemo(() => evaluateVisualProduct(project), [project]);
  const selectedComponent = project.components.find((c) => c.id === selectedComponentId) ?? null;
  const allTemplates = useMemo(() => [...builtInTemplates, ...customTemplates], [builtInTemplates, customTemplates]);

  // Undo-aware mutation helper
  const mutateProject = (updater: (prev: VisualProductProject) => VisualProductProject) => {
    setProject((prev) => {
      const next = { ...updater(prev), updated_at: new Date().toISOString() };
      setHistory((h) => ({ past: [...h.past.slice(-24), prev], future: [] }));
      return next;
    });
  };

  const handleUndo = () => {
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const previous = h.past[h.past.length - 1];
      setProject(previous);
      return { past: h.past.slice(0, -1), future: [project, ...h.future.slice(0, 24)] };
    });
  };

  const handleRedo = () => {
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      setProject(next);
      return { past: [...h.past.slice(-24), project], future: h.future.slice(1) };
    });
  };

  // Component Canvas Operations
  const addComponent = (type: VisualComponentType) => {
    const item = createVisualComponent(type);
    mutateProject((prev) => ({
      ...prev,
      components: [...prev.components, item],
    }));
    setSelectedComponentId(item.id);
    setTab('canvas');
    appendBuildLog(`Added ${item.displayName} (${item.id}) to Product Canvas.`);
  };

  const removeComponent = (id: string) => {
    mutateProject((prev) => ({
      ...prev,
      components: prev.components.filter((c) => c.id !== id),
    }));
    if (selectedComponentId === id) setSelectedComponentId(null);
  };

  const duplicateComponent = (source: VisualProductComponent) => {
    const copy = duplicateVisualComponent(source);
    mutateProject((prev) => {
      const idx = prev.components.findIndex((c) => c.id === source.id);
      const next = [...prev.components];
      next.splice(idx + 1, 0, copy);
      return { ...prev, components: next };
    });
    setSelectedComponentId(copy.id);
  };

  const moveComponent = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= project.components.length || fromIdx === toIdx) return;
    mutateProject((prev) => {
      const next = [...prev.components];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...prev, components: next };
    });
  };

  const updateSelectedComponent = (patch: {
    displayName?: string;
    quantity?: number;
    props?: Partial<VisualProductComponent['props']>;
  }) => {
    if (!selectedComponentId) return;
    mutateProject((prev) => ({
      ...prev,
      components: prev.components.map((c) => {
        if (c.id !== selectedComponentId) return c;
        const nextQty = patch.quantity ?? c.quantity;
        const nextProps = patch.props ? ({ ...c.props, ...patch.props } as VisualProductComponent['props']) : c.props;
        return {
          ...c,
          // Stable ID never changes on rename/edit!
          displayName: patch.displayName ?? c.displayName,
          quantity: nextQty,
          channelIds: buildChannelIds(c.id, c.type, nextQty),
          ioRequirements: computeComponentIo(c.type, nextQty, nextProps),
          props: nextProps,
        };
      }),
    }));
  };

  const applyQuickMix = (preset: '4L2F1P' | '8L' | '6F' | '4P') => {
    const comps: VisualProductComponent[] =
      preset === '4L2F1P'
        ? [
            createVisualComponent('light', { displayName: 'Lights', quantity: 4 }),
            createVisualComponent('fan', { displayName: 'Ceiling Fans', quantity: 2 }),
            createVisualComponent('pump', { displayName: 'Water Pump', quantity: 1 }),
            createVisualComponent('led', { displayName: 'Status LED', quantity: 1 }),
          ]
        : preset === '8L'
          ? [createVisualComponent('light', { displayName: 'Lights', quantity: 8 }), createVisualComponent('led', { displayName: 'Status LED', quantity: 1 })]
          : preset === '6F'
            ? [createVisualComponent('fan', { displayName: 'Ceiling Fans', quantity: 6 })]
            : [createVisualComponent('pump', { displayName: 'Water Pumps', quantity: 4 })];
    mutateProject((prev) => ({ ...prev, components: comps, manual_pin_overrides: {} }));
    setSelectedComponentId(comps[0]?.id ?? null);
    setFeedback({ type: 'ok', text: `Loaded independent configuration preset: ${preset}.` });
  };

  // Local Project Storage Operations
  const persistProject = async (target: VisualProductProject, label = 'Saved') => {
    const rest = savedProjects.filter((p) => p.project_id !== target.project_id);
    const nextList = [target, ...rest];
    setSavedProjects(nextList);
    await saveStudioJson(LS_SAVED_PROJECTS, nextList);
    const ts = new Date().toISOString().slice(11, 19);
    setSavedTimestamp(ts);
    setFeedback({ type: 'ok', text: `${label} "${target.name}" locally (${ts}).` });
    appendBuildLog(`${label} visual product project "${target.name}" (${target.project_id}).`);
  };

  const handleSaveAs = async () => {
    const now = new Date().toISOString();
    const copy: VisualProductProject = {
      ...structuredClone(project),
      project_id: generateStableId('vproj'),
      name: `${project.name} (Copy)`,
      created_at: now,
      updated_at: now,
    };
    setProject(copy);
    await persistProject(copy, 'Saved copy');
  };

  const handleExportJson = () => {
    const json = exportVisualProjectJson(project);
    triggerFileDownload(`${project.model_code.toLowerCase()}-${project.project_id}.seproj.json`, json, 'application/json');
    setFeedback({ type: 'ok', text: 'Exported portable JSON project file (no binaries or secrets).' });
  };

  const handleBackupAll = () => {
    const backup = JSON.stringify(
      {
        backup_schema: 'smart-electric-studio/visual-backup',
        exported_at: new Date().toISOString(),
        projects: [project, ...savedProjects.filter((p) => p.project_id !== project.project_id)],
        custom_templates: customTemplates,
      },
      null,
      2,
    );
    triggerFileDownload(`smart-electric-visual-backup-${new Date().toISOString().slice(0, 10)}.json`, backup, 'application/json');
    setFeedback({ type: 'ok', text: 'Downloaded full offline JSON backup of projects and custom templates.' });
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = migrateAndImportVisualProjectJson(text);
    if (!res.valid || !res.project) {
      setFeedback({ type: 'err', text: res.error || 'Import failed.' });
    } else {
      setProject(res.project);
      setSelectedComponentId(res.project.components[0]?.id ?? null);
      setHistory({ past: [], future: [] });
      setFeedback({
        type: 'ok',
        text: `Imported "${res.project.name}"${res.migrated ? ' (migrated to current schema v1.0.0)' : ''}.`,
      });
    }
    e.target.value = '';
  };

  const handleSaveAsCustomTemplate = async () => {
    const label = customTemplateName.trim() || `${project.model_code} Custom`;
    const newTpl: VisualDesignerTemplate = {
      id: generateStableId('ctpl'),
      code: project.model_code.toUpperCase(),
      name: label,
      description: `Custom template saved from "${project.name}" (${project.components.length} components).`,
      builtIn: false,
      projectSnapshot: structuredClone({
        schema: project.schema,
        schema_version: project.schema_version,
        name: label,
        model_code: project.model_code,
        template_source_id: null,
        mcu_id: project.mcu_id,
        firmware_version: project.firmware_version,
        hardware_revision: project.hardware_revision,
        wifi_enabled: project.wifi_enabled,
        include_local_api: project.include_local_api,
        include_mqtt: project.include_mqtt,
        relay_active_low: project.relay_active_low,
        mains_frequency_hz: project.mains_frequency_hz,
        allow_unsafe_power_restore: false,
        manual_pin_overrides: {},
        components: project.components,
        notes: project.notes,
      }),
    };
    const next = [newTpl, ...customTemplates];
    setCustomTemplates(next);
    await saveStudioJson(LS_CUSTOM_TEMPLATES, next);
    setCustomTemplateName('');
    setFeedback({ type: 'ok', text: `Saved custom template "${label}". Existing saved products were not modified.` });
  };

  const handleDownloadFirmwareZip = async () => {
    if (!evaluation.canGenerateFirmware) {
      setFeedback({ type: 'err', text: 'Resolve configuration, safe-boot, or hardware compatibility errors first.' });
      return;
    }
    const sha = await downloadPhase3FirmwareZip(evaluation.firmware);
    setSourceDigest(sha);
    appendBuildLog(`Generated firmware source ZIP (${evaluation.firmware.buildId}, SHA-256: ${sha.slice(0, 16)}...).`);
    setFeedback({
      type: 'ok',
      text: `Downloaded source ZIP from Universal Firmware Generator (${evaluation.firmware.enabledModules.length} modules). SHA-256: ${sha.slice(0, 16)}...`,
    });
  };

  const handleAssignIdentity = () => {
    import('../lib/productTemplates').then(({ PRODUCT_TEMPLATES }) => {
      const hasFan = project.components.some((c) => c.type === 'fan');
      const hasPump = project.components.some((c) => c.type === 'pump');
      const hasDimmer = project.components.some((c) => c.type === 'dimmer');
      const tpl =
        PRODUCT_TEMPLATES.find((t) =>
          hasPump ? t.family_code === 'PM' : hasFan ? t.family_code === 'FN' : hasDimmer ? t.family_code === 'DM' : t.family_code === 'SW',
        ) ?? PRODUCT_TEMPLATES[0];

      const totalCh = Math.max(
        1,
        project.components
          .filter((c) => ['light', 'fan', 'pump', 'dimmer', 'relay', 'custom_gpio'].includes(c.type))
          .reduce((s, c) => s + c.quantity, 0),
      );

      const created = createProject(
        {
          ...tpl,
          model_number: project.model_code.toUpperCase(),
          mcu_board_id: evaluation.feasibility.board.id,
          mcu_family:
            evaluation.firmware.targetFamily === 'esp8266'
              ? 'esp8266'
              : evaluation.feasibility.board.id.includes('c3')
                ? 'esp32c3'
                : 'esp32s3',
          channel_count: totalCh,
        },
        project.name,
      );

      mutateProject((prev) => ({
        ...prev,
        product_identity: {
          product_id: created.project.identity.product_id,
          serial_number: created.project.identity.serial_number,
          device_uuid: created.project.identity.device_uuid,
        },
      }));
      setDiagnostics([
        {
          id: `vid-${Date.now()}`,
          severity: 'info',
          source: 'Product Identity',
          message: `Assigned ${created.project.identity.product_id} · S/N ${created.project.identity.serial_number}. Pairing token kept strictly in memory.`,
          timestamp: new Date().toISOString().slice(11, 19),
        },
      ]);
      setBottomOpen(true);
      setBottomTab('build');
      setFeedback({
        type: 'ok',
        text: `Assigned unique identity: ${created.project.identity.product_id} · S/N ${created.project.identity.serial_number}.`,
      });
    });
  };

  const fwFiles = evaluation.firmware.files;
  const currentFwFile = fwFiles[activeFileIdx] ?? fwFiles[0];
  const usablePins = evaluation.feasibility.board.pinMap.filter((p) => p.usable);

  return (
    <div className="space-y-4">
      {/* Header & Project Toolbar */}
      <section className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <input
            value={project.name}
            onChange={(e) => mutateProject((p) => ({ ...p, name: e.target.value }))}
            aria-label="Project Name"
            className="text-base font-semibold bg-transparent border-b border-transparent hover:border-slate-300 focus:border-sky-700 focus:outline-none text-slate-900 dark:text-slate-100 px-1"
          />
          <input
            value={project.model_code}
            onChange={(e) => mutateProject((p) => ({ ...p, model_code: e.target.value.toUpperCase() }))}
            aria-label="Model Code"
            className="w-28 px-2 py-1 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
          />
          <select
            value={project.mcu_id}
            onChange={(e) => mutateProject((p) => ({ ...p, mcu_id: e.target.value, manual_pin_overrides: {} }))}
            aria-label="Target MCU"
            className="px-2.5 py-1 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 max-w-[230px]"
          >
            {MCU_COMPATIBILITY_REGISTRY.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={handleUndo} disabled={history.past.length === 0} title="Undo" className="p-1.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-35 cursor-pointer">
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={handleRedo} disabled={history.future.length === 0} title="Redo" className="p-1.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-35 cursor-pointer">
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => void persistProject(project)} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded bg-sky-700 text-white hover:bg-sky-800 cursor-pointer">
            <Save className="w-3.5 h-3.5" />
            <span>Save</span>
          </button>
          <button type="button" onClick={() => void handleSaveAs()} className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            Save As
          </button>
          <input ref={importInputRef} type="file" accept=".json,application/json" onChange={(e) => void handleImportJson(e)} className="hidden" />
          <button type="button" onClick={() => importInputRef.current?.click()} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>Import</span>
          </button>
          <button type="button" onClick={handleExportJson} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>
          <button type="button" onClick={handleBackupAll} className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            Backup
          </button>
        </div>
      </section>

      {/* Live Status & Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-md bg-slate-200/70 dark:bg-slate-800 overflow-x-auto">
          {([
            ['canvas', 'Visual Designer'],
            ['hardware', 'Hardware & Pin Map'],
            ['firmware', 'Firmware Preview'],
            ['build', 'Build Workflow'],
            ['templates', 'Templates & Projects'],
          ] as Array<[WorkspaceTab, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                tab === id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs font-mono">
          {evaluation.feasibility.status === 'COMPATIBLE' && evaluation.canGenerateFirmware ? (
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              COMPATIBLE
            </span>
          ) : evaluation.feasibility.status === 'COMPATIBLE WITH ADDITIONAL HARDWARE' && evaluation.canGenerateFirmware ? (
            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-semibold">
              <AlertTriangle className="w-3.5 h-3.5" />
              COMPATIBLE WITH ADDITIONAL HARDWARE
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400 font-semibold">
              <XCircle className="w-3.5 h-3.5" />
              NOT COMPATIBLE
            </span>
          )}
          <span className="text-slate-400">·</span>
          <span className="text-slate-600 dark:text-slate-300 tabular-nums">
            {evaluation.firmware.targetFamily}
          </span>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-3.5 py-2 rounded border text-xs ${
            feedback.type === 'ok'
              ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-200'
              : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* TAB 1: 3-PANE VISUAL DESIGNER (Component Library | Product Canvas | Properties Inspector) */}
      {tab === 'canvas' && (
        <div className="grid lg:grid-cols-[230px_1fr_290px] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden bg-white dark:bg-slate-900 min-h-[540px]">
          {/* A. Component Library */}
          <aside className="border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 p-3 space-y-3 overflow-y-auto bg-slate-50/70 dark:bg-[#10161d]">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Component Library</h3>
              <span className="text-[10px] font-mono text-slate-400">{VISUAL_COMPONENT_LIBRARY.length}</span>
            </div>
            {(['Load Controllers', 'Sensors', 'IO & Hardware'] as const).map((cat) => (
              <div key={cat} className="space-y-1.5">
                <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{cat}</p>
                {VISUAL_COMPONENT_LIBRARY.filter((m) => m.category === cat).map((item) => (
                  <button
                    key={item.type}
                    type="button"
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('application/x-se-component', item.type)}
                    onClick={() => addComponent(item.type)}
                    className="w-full text-left px-2.5 py-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-500 dark:hover:border-sky-600 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-medium text-slate-900 dark:text-slate-100">{item.label}</span>
                      <Plus className="w-3 h-3 text-slate-400 shrink-0" />
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">{item.ioSummary}</p>
                  </button>
                ))}
              </div>
            ))}
          </aside>

          {/* B. Product Canvas */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const rawType = e.dataTransfer.getData('application/x-se-component') as VisualComponentType;
              if (rawType && VISUAL_COMPONENT_LIBRARY.some((m) => m.type === rawType)) {
                addComponent(rawType);
              }
            }}
            className="p-4 space-y-4 overflow-y-auto bg-[#f8fafc] dark:bg-[#0b0f14]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Product Canvas ({project.components.length} components)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Click or drag from library. Each card is a live configuration object.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['4L2F1P', '8L', '6F', '4P'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => applyQuickMix(preset)}
                    className="px-2 py-1 text-[10px] font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {project.components.length === 0 ? (
              <div className="p-10 text-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500">
                Canvas is empty. Click or drag components from the left library to design your IoT product.
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                {project.components.map((comp, idx) => {
                  const active = comp.id === selectedComponentId;
                  const meta = VISUAL_COMPONENT_LIBRARY.find((m) => m.type === comp.type)!;
                  return (
                    <div
                      key={comp.id}
                      draggable
                      onDragStart={() => setDragIndex(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.stopPropagation();
                        if (dragIndex !== null && dragIndex !== idx) {
                          moveComponent(dragIndex, idx);
                        }
                        setDragIndex(null);
                      }}
                      onClick={() => setSelectedComponentId(comp.id)}
                      className={`p-3.5 rounded-lg border bg-white dark:bg-slate-900 transition-colors cursor-pointer space-y-2 ${
                        active
                          ? 'border-sky-600 ring-1 ring-sky-600'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[10px] font-mono text-sky-700 dark:text-sky-400">
                            {meta.label} · ×{comp.quantity}
                          </p>
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {comp.displayName}
                          </p>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button type="button" onClick={() => moveComponent(idx, idx - 1)} disabled={idx === 0} title="Move up" className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 disabled:opacity-25 cursor-pointer">
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button type="button" onClick={() => moveComponent(idx, idx + 1)} disabled={idx === project.components.length - 1} title="Move down" className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 disabled:opacity-25 cursor-pointer">
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button type="button" onClick={() => duplicateComponent(comp)} title="Duplicate" className="p-1 text-slate-400 hover:text-sky-700 cursor-pointer">
                            <Copy className="w-3 h-3" />
                          </button>
                          <button type="button" onClick={() => removeComponent(comp.id)} title="Remove" className="p-1 text-slate-400 hover:text-red-600 cursor-pointer">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        IN {comp.ioRequirements.inputs} · OUT {comp.ioRequirements.outputs}
                        {comp.ioRequirements.pwm > 0 ? ` · PWM ${comp.ioRequirements.pwm}` : ''}
                        {comp.ioRequirements.i2c ? ' · I2C' : ''}
                        {comp.ioRequirements.adc > 0 ? ` · ADC ${comp.ioRequirements.adc}` : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {(evaluation.componentValidation.errors.length > 0 || evaluation.safeBootViolations.length > 0) && (
              <div className="space-y-1.5 pt-2">
                {[...evaluation.componentValidation.errors, ...evaluation.safeBootViolations].map((msg, i) => (
                  <div key={i} className="flex items-start gap-2 px-3 py-2 rounded border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-200">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{msg}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* C. Properties Inspector */}
          <aside className="border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <VisualPropertiesInspector
              component={selectedComponent}
              onUpdate={updateSelectedComponent}
              onDuplicate={() => selectedComponent && duplicateComponent(selectedComponent)}
              onRemove={() => selectedComponent && removeComponent(selectedComponent.id)}
            />
          </aside>
        </div>
      )}

      {/* TAB 2: Automatic Hardware Integration & Manual Pin Override */}
      {tab === 'hardware' && (
        <div className="space-y-5 p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {[
              ['GPIO In / Out', `${evaluation.feasibility.resources.gpioInputRequired} in / ${evaluation.feasibility.resources.gpioOutputRequired} out`],
              ['PWM / ADC / Timers', `${evaluation.feasibility.resources.pwmRequired} PWM · ${evaluation.feasibility.resources.adcRequired} ADC · ${evaluation.feasibility.resources.timerRequired} Timer`],
              ['Buses', `I2C:${evaluation.feasibility.resources.i2cBusRequired ? 'Yes' : 'No'} · SPI:${evaluation.feasibility.resources.spiRequired ? 'Yes' : 'No'} · UART:${evaluation.feasibility.resources.uartRequired ? 'Yes' : 'No'}`],
              ['Power Budget', `${evaluation.feasibility.wiringPrep.powerBudget.estimatedLowVoltageCurrentMa} mA (rec ≥ ${evaluation.feasibility.wiringPrep.powerBudget.recommended5vRailMa} mA)`],
            ].map(([label, val]) => (
              <div key={label} className="p-3 rounded border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500 dark:text-slate-400">{label}</p>
                <p className="mt-1 font-mono font-semibold tabular-nums">{val}</p>
              </div>
            ))}
          </div>

          {evaluation.feasibility.issues.length > 0 && (
            <div className="space-y-2">
              {evaluation.feasibility.issues.map((issue) => (
                <div
                  key={issue.id}
                  className={`flex items-start gap-2 px-3 py-2 rounded border text-xs ${
                    issue.severity === 'error'
                      ? 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200'
                      : 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span><strong>{issue.code}:</strong> {issue.reason} — {issue.solution}</span>
                </div>
              ))}
            </div>
          )}

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2 px-3 font-medium">Signal</th>
                  <th className="py-2 px-3 font-medium">Product</th>
                  <th className="py-2 px-3 font-medium">Direction</th>
                  <th className="py-2 px-3 font-medium">Pin (Manual Override)</th>
                  <th className="py-2 px-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {evaluation.feasibility.allocations.map((a) => (
                  <tr key={a.signalId}>
                    <td className="py-2 px-3 font-medium">{a.function}</td>
                    <td className="py-2 px-3 font-mono text-slate-500">{a.product}</td>
                    <td className="py-2 px-3 font-mono text-slate-500">{a.direction}</td>
                    <td className="py-2 px-3">
                      {a.expanderPin ? (
                        <span className="font-mono text-sky-700 dark:text-sky-400">MCP23017 · {a.expanderPin}</span>
                      ) : (
                        <select
                          value={
                            project.manual_pin_overrides[a.signalId] !== undefined &&
                            project.manual_pin_overrides[a.signalId] !== null
                              ? String(project.manual_pin_overrides[a.signalId])
                              : 'auto'
                          }
                          onChange={(e) => {
                            const v = e.target.value;
                            mutateProject((prev) => {
                              const next = { ...prev.manual_pin_overrides };
                              if (v === 'auto') delete next[a.signalId];
                              else next[a.signalId] = Number(v);
                              return { ...prev, manual_pin_overrides: next };
                            });
                          }}
                          className="px-2 py-1 text-[11px] font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        >
                          <option value="auto">Auto ({a.gpio !== null ? `GPIO${a.gpio}` : 'unassigned'})</option>
                          {usablePins.map((p) => (
                            <option key={p.gpio} value={String(p.gpio)}>
                              GPIO{p.gpio}{p.strapping ? ' (strapping)' : ''}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className={`py-2 px-3 font-mono text-[11px] ${a.validationStatus === 'conflict' ? 'text-red-600' : a.validationStatus === 'warning' ? 'text-amber-600' : 'text-emerald-600'}`}>
                      {a.validationStatus}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Existing Universal Firmware Generator Output */}
      {tab === 'firmware' && (
        <div className="space-y-4 p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold">Generated via Universal Firmware Engine ({evaluation.firmware.enabledModules.length} modules)</h3>
              <p className="text-xs text-slate-500">
                Single generator source · Target: <span className="font-mono">{evaluation.firmware.targetFamily}</span> · Framework: <span className="font-mono">{evaluation.firmware.framework}</span>
              </p>
            </div>
            <button
              type="button"
              disabled={!evaluation.canGenerateFirmware}
              onClick={() => void handleDownloadFirmwareZip()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-45 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Firmware ZIP</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono text-slate-500">
            {evaluation.firmware.enabledModules.map((m) => (
              <span key={m}>{m}</span>
            ))}
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden bg-slate-950 text-slate-100">
            <div className="flex items-center gap-1 px-2 py-1.5 bg-slate-900 border-b border-slate-800 overflow-x-auto">
              {fwFiles.map((f, idx) => (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => setActiveFileIdx(idx)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono rounded whitespace-nowrap shrink-0 cursor-pointer ${
                    idx === activeFileIdx ? 'bg-slate-800 text-sky-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <FileCode2 className="w-3 h-3" />
                  <span>{f.path}</span>
                </button>
              ))}
            </div>
            <pre className="p-4 text-[11px] font-mono leading-relaxed overflow-x-auto max-h-96">
              {currentFwFile?.content}
            </pre>
          </div>
        </div>
      )}

      {/* TAB 4: 9-Step Product Build Workflow */}
      {tab === 'build' && (
        <div className="space-y-4 p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h3 className="text-sm font-semibold">9-Step Product Build Workflow (Real Status Gates)</h3>
          <ol className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {[
              { step: '1. Save Project', status: savedTimestamp ? `Saved (${savedTimestamp})` : 'Unsaved changes', ok: Boolean(savedTimestamp) },
              { step: '2. Validate Product Configuration', status: evaluation.componentValidation.valid ? 'Passed' : `${evaluation.componentValidation.errors.length} error(s)`, ok: evaluation.componentValidation.valid },
              { step: '3. Validate Hardware', status: evaluation.feasibility.status, ok: evaluation.feasibility.status !== 'NOT COMPATIBLE' },
              { step: '4. Generate Firmware', status: evaluation.canGenerateFirmware ? `${evaluation.firmware.files.length} files ready${sourceDigest ? ` (ZIP SHA ${sourceDigest.slice(0, 10)}...)` : ''}` : 'Blocked', ok: evaluation.canGenerateFirmware },
              { step: '5. Compile Firmware', status: 'Not compiled (run local PlatformIO CLI)', ok: false },
              { step: '6. Select USB Device', status: 'Open USB Device Manager', ok: false },
              { step: '7. Flash Firmware', status: 'Blocked until compiled .bin, verified target, offset & confirmation', ok: false },
              { step: '8. Verify Firmware', status: 'Pending physical flash', ok: false },
              { step: '9. Assign/Confirm Product Identity', status: project.product_identity ? `${project.product_identity.product_id} · ${project.product_identity.serial_number}` : 'Not assigned yet', ok: Boolean(project.product_identity) },
            ].map((row) => (
              <li key={row.step} className="py-2.5 flex items-center justify-between gap-4">
                <span className="font-medium text-slate-900 dark:text-slate-100">{row.step}</span>
                <span className={`font-mono text-[11px] ${row.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                  {row.status}
                </span>
              </li>
            ))}
          </ol>

          <div className="flex flex-wrap gap-2.5 pt-2">
            <button type="button" onClick={() => void persistProject(project)} className="px-3.5 py-2 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 cursor-pointer">
              Save Project
            </button>
            <button type="button" disabled={!evaluation.canGenerateFirmware} onClick={() => void handleDownloadFirmwareZip()} className="px-3.5 py-2 text-xs font-medium rounded bg-sky-700 text-white disabled:opacity-45 cursor-pointer">
              Download Source ZIP
            </button>
            <button type="button" onClick={() => onNavigate('usb-manager')} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 cursor-pointer">
              <Usb className="w-3.5 h-3.5" />
              <span>Open USB Device Manager</span>
            </button>
            <button type="button" onClick={handleAssignIdentity} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 cursor-pointer">
              <IdCard className="w-3.5 h-3.5" />
              <span>Assign Product Identity</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 5: Templates & Saved Projects */}
      {tab === 'templates' && (
        <div className="space-y-6 p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold">Editable Templates (Built-in & Custom)</h3>
              <p className="text-xs text-slate-500">Loading or updating a template never overwrites existing saved products.</p>
            </div>
            <div className="flex items-center gap-2">
              <input
                value={customTemplateName}
                onChange={(e) => setCustomTemplateName(e.target.value)}
                placeholder="New custom template name..."
                className="px-3 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={() => void handleSaveAsCustomTemplate()}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded bg-sky-700 text-white hover:bg-sky-800 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>Save as Template</span>
              </button>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {allTemplates.map((tpl) => (
              <div key={tpl.id} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
                <div>
                  <p className="text-[11px] font-mono text-sky-700 dark:text-sky-400">
                    {tpl.code} · {tpl.builtIn ? 'Built-in' : 'Custom'}
                  </p>
                  <p className="text-sm font-semibold mt-0.5">{tpl.name}</p>
                  <p className="text-xs text-slate-500 mt-1">{tpl.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = instantiateVisualProject(tpl);
                    setProject(next);
                    setSelectedComponentId(next.components[0]?.id ?? null);
                    setHistory({ past: [], future: [] });
                    setTab('canvas');
                    setFeedback({ type: 'ok', text: `Created new project "${next.name}" from ${tpl.code}.` });
                  }}
                  className="px-3 py-1.5 text-xs font-medium rounded bg-slate-900 dark:bg-sky-700 text-white cursor-pointer"
                >
                  New Product from Template
                </button>
              </div>
            ))}
          </div>

          {savedProjects.length > 0 && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">Saved Local Products ({savedProjects.length})</h4>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md">
                {savedProjects.map((sp) => (
                  <div key={sp.project_id} className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <span className="font-medium">{sp.name}</span>
                      <span className="ml-2 font-mono text-[11px] text-slate-500">{sp.model_code} · {sp.components.length} comps</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setProject(sp);
                        setSelectedComponentId(sp.components[0]?.id ?? null);
                        setTab('canvas');
                      }}
                      className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Open
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
