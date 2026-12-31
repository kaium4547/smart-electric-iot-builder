import React, { useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Cpu,
  FolderKanban,
  IdCard,
  Settings,
  Usb,
  Wrench,
  X,
} from 'lucide-react';
import { AppRoute } from '../types/iot';
import { useStudio } from '../contexts/StudioContext';

interface SidebarProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface SidebarSection {
  id: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  defaultRoute: AppRoute;
  items: Array<{ id: AppRoute; label: string }>;
}

const IDE_SECTIONS: SidebarSection[] = [
  {
    id: 'projects',
    title: 'Projects',
    icon: FolderKanban,
    defaultRoute: 'product-designer',
    items: [
      { id: 'product-designer', label: 'Visual Product Designer' },
      { id: 'projects', label: 'Project Explorer & Templates' },
      { id: 'dashboard', label: 'Studio Overview' },
    ],
  },
  {
    id: 'hardware',
    title: 'Hardware',
    icon: Cpu,
    defaultRoute: 'schematic-mapping',
    items: [
      { id: 'schematic-mapping', label: 'Hardware Designer / EasyEDA' },
      { id: 'hardware-configurator', label: 'Hardware Configurator' },
      { id: 'pin-manager', label: 'Custom GPIO Manager' },
      { id: 'hardware-config', label: 'Hardware Profiles' },
    ],
  },
  {
    id: 'firmware',
    title: 'Firmware',
    icon: Wrench,
    defaultRoute: 'code-editor',
    items: [
      { id: 'code-editor', label: 'Code Editor' },
      { id: 'firmware-builder', label: 'Firmware Generator' },
      { id: 'firmware-library', label: 'Firmware Library' },
      { id: 'build-history', label: 'Build History' },
    ],
  },
  {
    id: 'libraries',
    title: 'Libraries',
    icon: BookOpen,
    defaultRoute: 'mcu-registry',
    items: [
      { id: 'mcu-registry', label: 'MCU & Board Registry' },
      { id: 'protocol-inspector', label: 'Protocol v1.0 & Transports' },
    ],
  },
  {
    id: 'devices',
    title: 'Device Manager',
    icon: Usb,
    defaultRoute: 'usb-manager',
    items: [
      { id: 'usb-manager', label: 'USB Flasher & Serial' },
      { id: 'offline-devices', label: 'Offline LAN Devices' },
      { id: 'device-manager', label: 'Local Devices' },
      { id: 'device-pairing', label: 'Device Pairing' },
      { id: 'local-control', label: 'Local Control' },
      { id: 'cloud-control', label: 'Command History' },
      { id: 'automation', label: 'Smart Automation' },
    ],
  },
  {
    id: 'identity',
    title: 'Identity & History',
    icon: IdCard,
    defaultRoute: 'product-identity',
    items: [
      { id: 'product-identity', label: 'Product Identity & PDF' },
      { id: 'version-history', label: 'Version History' },
      { id: 'testing-validation', label: 'Testing & Validation' },
      { id: 'product-management', label: 'Product Models' },
    ],
  },
  {
    id: 'settings',
    title: 'Settings',
    icon: Settings,
    defaultRoute: 'security-center',
    items: [
      { id: 'security-center', label: 'Runtime & Security' },
      { id: 'admin-portal', label: 'Workspace Mode' },
    ],
  },
];

export function Sidebar({ activeRoute, onNavigate, mobileOpen, onCloseMobile }: SidebarProps) {
  const { activeProject, runtime } = useStudio();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    projects: true,
    hardware: true,
    firmware: true,
    libraries: false,
    devices: true,
    identity: true,
    settings: false,
  });

  const toggleSection = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const content = (
    <div className="flex flex-col h-full bg-white dark:bg-[#131920] border-r border-slate-200 dark:border-slate-800 w-60">
      <div className="flex items-center justify-between px-4 h-12 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <span className="font-semibold text-sm tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          SMART ELECTRIC
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-1">
        {IDE_SECTIONS.map((section) => {
          const Icon = section.icon;
          const isOpen = expanded[section.id];
          const sectionActive = section.items.some((item) => item.id === activeRoute);

          return (
            <div key={section.id} className="space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  toggleSection(section.id);
                  if (!isOpen) onNavigate(section.defaultRoute);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                  sectionActive
                    ? 'text-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${sectionActive ? 'text-sky-700 dark:text-sky-400' : 'text-slate-400'}`} />
                  <span className="truncate">{section.title}</span>
                </span>
                {isOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
              </button>

              {isOpen && (
                <div className="pl-5 pr-1 space-y-0.5 pb-1">
                  {section.items.map((item) => {
                    const active = activeRoute === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onNavigate(item.id);
                          onCloseMobile();
                        }}
                        className={`w-full text-left px-2 py-1.5 text-xs rounded transition-colors truncate cursor-pointer ${
                          active
                            ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 font-medium'
                            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 text-[11px] shrink-0 space-y-0.5">
        <p className="font-mono font-medium text-slate-800 dark:text-slate-200 truncate">
          {activeProject.identity.model_number} · {activeProject.descriptor.mcu_family}
        </p>
        <p className="text-slate-500 dark:text-slate-400 truncate">
          {runtime.mode === 'tauri_desktop' ? 'Tauri Local JSON' : 'Offline JSON Workspace'}
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/50" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
