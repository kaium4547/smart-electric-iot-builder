import React, { useRef, useState } from 'react';
import { Copy, Download, FolderOpen, Plus, Trash2, Upload } from 'lucide-react';
import { PRODUCT_TEMPLATES, ProductTemplateSpec } from '../lib/productTemplates';
import { useStudio } from '../contexts/StudioContext';
import { triggerFileDownload } from '../lib/studioStorage';
import { AppRoute } from '../types/iot';

interface ProjectsWorkspaceViewProps {
  onNavigate: (route: AppRoute) => void;
}

export function ProjectsWorkspaceView({ onNavigate }: ProjectsWorkspaceViewProps) {
  const {
    projects,
    activeProject,
    setActiveProjectId,
    createProject,
    cloneProjectIdentity,
    deleteProject,
    exportBundleJson,
    importBundleJson,
    appendBuildLog,
  } = useStudio();

  const [customName, setCustomName] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleCreateFromTemplate = (tpl: ProductTemplateSpec) => {
    const res = createProject(tpl, customName.trim() || undefined);
    setCustomName('');
    setFeedback({
      type: 'ok',
      text: `Created ${res.project.name} · Serial ${res.project.identity.serial_number} · Product ID ${res.project.identity.product_id}.`,
    });
  };

  const handleExportBundle = () => {
    const json = exportBundleJson();
    triggerFileDownload(
      `smart-electric-studio-bundle-${new Date().toISOString().slice(0, 10)}.json`,
      json,
      'application/json',
    );
    appendBuildLog('Exported portable v1.0.0 Ecosystem JSON bundle (pairing secrets stripped).');
    setFeedback({
      type: 'ok',
      text: 'Exported portable JSON bundle (schema v1.0.0). Private one-time pairing tokens were stripped.',
    });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = importBundleJson(text);
    setFeedback({ type: res.ok ? 'ok' : 'err', text: res.message });
    e.target.value = '';
  };

  const handleMintUnit = (id: string) => {
    const res = cloneProjectIdentity(id);
    if (res) {
      setFeedback({
        type: 'ok',
        text: `Minted new manufacturing unit ${res.project.identity.serial_number} with a unique UUID and one-time pairing token.`,
      });
    }
  };

  return (
    <div className="space-y-8">
      <section className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Projects & Product Templates
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Offline JSON workspace · Portable across Desktop, Android APK, and Website
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('product-designer')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Visual Designer</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import JSON</span>
          </button>
          <button
            type="button"
            onClick={handleExportBundle}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-sky-700 text-white hover:bg-sky-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Bundle</span>
          </button>
        </div>
      </section>

      {feedback && (
        <div
          className={`px-4 py-3 text-xs rounded-md border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Active Project Summary */}
      <section className="grid lg:grid-cols-3 gap-6 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="lg:col-span-2 space-y-3">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Project</p>
          <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{activeProject.name}</h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">{activeProject.description}</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 pt-1">
            <span>{activeProject.identity.model_number}</span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
            <span>{activeProject.identity.product_id}</span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
            <span>{activeProject.identity.serial_number}</span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
            <span>{activeProject.descriptor.mcu_family}</span>
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('schematic-mapping')}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Open Pin Mapping
            </button>
            <button
              type="button"
              onClick={() => onNavigate('code-editor')}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Open Code Editor
            </button>
            <button
              type="button"
              onClick={() => onNavigate('product-identity')}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Identity & Label Designer
            </button>
            <button
              type="button"
              onClick={() => onNavigate('protocol-inspector')}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Protocol v{activeProject.identity.protocol_version}
            </button>
          </div>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Software status</span>
            <span className="font-mono text-slate-800 dark:text-slate-200">
              {activeProject.identity.manufacturing_record.software_status}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Hardware status</span>
            <span className="font-mono text-amber-700 dark:text-amber-400">
              {activeProject.identity.manufacturing_record.hardware_status}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Hardware revision</span>
            <span className="font-mono text-slate-800 dark:text-slate-200">{activeProject.identity.hardware_revision}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Firmware version</span>
            <span className="font-mono text-slate-800 dark:text-slate-200">v{activeProject.identity.firmware_version}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Safe boot policy</span>
            <span className="font-mono text-slate-800 dark:text-slate-200">{activeProject.safe_boot_policy}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Channels</span>
            <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
              {activeProject.descriptor.channels.length}
            </span>
          </div>
        </div>
      </section>

      {/* Saved Projects Table */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Local Workspace Projects ({projects.length})
          </h3>
        </div>
        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-2.5 px-3 font-medium">Project</th>
                <th className="py-2.5 px-3 font-medium">Model</th>
                <th className="py-2.5 px-3 font-medium">Product ID</th>
                <th className="py-2.5 px-3 font-medium">Serial Number</th>
                <th className="py-2.5 px-3 font-medium">MCU</th>
                <th className="py-2.5 px-3 font-medium">HW Test</th>
                <th className="py-2.5 px-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {projects.map((p) => {
                const isActive = p.id === activeProject.id;
                return (
                  <tr
                    key={p.id}
                    className={
                      isActive
                        ? 'bg-sky-50/60 dark:bg-sky-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }
                  >
                    <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                      <button
                        type="button"
                        onClick={() => setActiveProjectId(p.id)}
                        className="inline-flex items-center gap-1.5 hover:text-sky-700 dark:hover:text-sky-400 cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{p.name}</span>
                      </button>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300">{p.identity.model_number}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">{p.identity.product_id}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">{p.identity.serial_number}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400">{p.descriptor.mcu_family}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400">
                      {p.identity.manufacturing_record.hardware_status}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleMintUnit(p.id)}
                          title="Mint new unit with unique serial number"
                          className="p-1.5 rounded text-slate-500 hover:text-sky-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        {projects.length > 1 && (
                          <button
                            type="button"
                            onClick={() => deleteProject(p.id)}
                            title="Remove project from workspace"
                            className="p-1.5 rounded text-slate-500 hover:text-red-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Reusable Product Templates */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              New Project from Product Template
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Each template generates an independent configuration with a unique Product ID, Serial Number, and UUID.
            </p>
          </div>
          <input
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            placeholder="Optional custom project name..."
            className="px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 w-64"
          />
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {PRODUCT_TEMPLATES.map((tpl) => (
            <div
              key={tpl.id}
              className="flex flex-col justify-between p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
            >
              <div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {tpl.model_number} · {tpl.mcu_family} · {tpl.channel_count} ch
                </div>
                <h4 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{tpl.name}</h4>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{tpl.description}</p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{tpl.input_voltage}</span>
                <button
                  type="button"
                  onClick={() => handleCreateFromTemplate(tpl)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded bg-slate-900 dark:bg-sky-700 text-white hover:bg-slate-800 dark:hover:bg-sky-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
