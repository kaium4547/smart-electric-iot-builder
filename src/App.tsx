import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Menu, Moon, Sun } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { StudioProvider, useStudio } from './contexts/StudioContext';
import {
  listLocalBuilds,
  listLocalDevices,
  listLocalRecords,
} from './lib/localStore';
import { dispatchLocalCommand, updateDeviceChannelsLocally } from './lib/deviceAdapter';
import { validateDeviceDescriptor } from './lib/deviceProtocol';
import { validateIdentityUniqueness } from './lib/productIdentity';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Sidebar } from './components/Sidebar';
import { StudioBottomPanel } from './components/StudioBottomPanel';
import { ProjectsWorkspaceView } from './components/ProjectsWorkspaceView';
import {
  AdminLogRecord,
  AppRoute,
  AutomationSceneRecord,
  DeviceCommandRecord,
  DeviceModelRecord,
  FirmwareBuildRecord,
  FirmwareLibraryRecord,
  HomeRecord,
  RoomRecord,
  ScheduleRecord,
  UniversalDevice,
} from './types/iot';

// Lazy-load heavy views to keep memory & startup footprint light on 4GB RAM laptops.
const VisualProductDesignerView = lazy(() =>
  import('./components/VisualProductDesignerView').then((m) => ({ default: m.VisualProductDesignerView })),
);
const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView })),
);
const ProductIdentityView = lazy(() =>
  import('./components/ProductIdentityView').then((m) => ({ default: m.ProductIdentityView })),
);
const VersionHistoryView = lazy(() =>
  import('./components/VersionHistoryView').then((m) => ({ default: m.VersionHistoryView })),
);
const TestingValidationView = lazy(() =>
  import('./components/TestingValidationView').then((m) => ({ default: m.TestingValidationView })),
);
const ProtocolInspectorView = lazy(() =>
  import('./components/ProtocolAndCodeViews').then((m) => ({ default: m.ProtocolInspectorView })),
);
const CodeEditorView = lazy(() =>
  import('./components/ProtocolAndCodeViews').then((m) => ({ default: m.CodeEditorView })),
);
const HardwareConfiguratorView = lazy(() =>
  import('./components/HardwareConfiguratorView').then((m) => ({ default: m.HardwareConfiguratorView })),
);
const SchematicPinMappingView = lazy(() =>
  import('./components/SchematicPinMappingView').then((m) => ({ default: m.SchematicPinMappingView })),
);
const McuRegistryView = lazy(() =>
  import('./components/McuRegistryView').then((m) => ({ default: m.McuRegistryView })),
);
const UsbDeviceManagerView = lazy(() =>
  import('./components/UsbDeviceManagerView').then((m) => ({ default: m.UsbDeviceManagerView })),
);
const OfflineDeviceManagerView = lazy(() =>
  import('./components/OfflineDeviceManagerView').then((m) => ({ default: m.OfflineDeviceManagerView })),
);
const FirmwareBuilderView = lazy(() =>
  import('./components/FirmwareBuilderView').then((m) => ({ default: m.FirmwareBuilderView })),
);
const HardwareConfigView = lazy(() =>
  import('./components/HardwareConfigView').then((m) => ({ default: m.HardwareConfigView })),
);
const PinManagerView = lazy(() =>
  import('./components/PinManagerView').then((m) => ({ default: m.PinManagerView })),
);
const FirmwareLibraryView = lazy(() =>
  import('./components/FirmwareLibraryAndHistory').then((m) => ({ default: m.FirmwareLibraryView })),
);
const BuildHistoryView = lazy(() =>
  import('./components/FirmwareLibraryAndHistory').then((m) => ({ default: m.BuildHistoryView })),
);
const DeviceManagerView = lazy(() =>
  import('./components/DeviceManagerView').then((m) => ({ default: m.DeviceManagerView })),
);
const DevicePairingView = lazy(() =>
  import('./components/DevicePairingView').then((m) => ({ default: m.DevicePairingView })),
);
const LocalControlView = lazy(() =>
  import('./components/ControlViews').then((m) => ({ default: m.LocalControlView })),
);
const CloudControlView = lazy(() =>
  import('./components/ControlViews').then((m) => ({ default: m.CloudControlView })),
);
const AutomationView = lazy(() =>
  import('./components/ControlViews').then((m) => ({ default: m.AutomationView })),
);
const VoiceAssistantView = lazy(() =>
  import('./components/VoiceAndRobotViews').then((m) => ({ default: m.VoiceAssistantView })),
);
const RobotManagerView = lazy(() =>
  import('./components/VoiceAndRobotViews').then((m) => ({ default: m.RobotManagerView })),
);
const SecurityCenterView = lazy(() =>
  import('./components/GovernanceViews').then((m) => ({ default: m.SecurityCenterView })),
);
const ProductManagementView = lazy(() =>
  import('./components/GovernanceViews').then((m) => ({ default: m.ProductManagementView })),
);
const AdminPortalView = lazy(() =>
  import('./components/GovernanceViews').then((m) => ({ default: m.AdminPortalView })),
);

const ROUTE_TITLES: Record<AppRoute, string> = {
  'product-designer': 'Visual Product Designer',
  projects: 'Projects',
  'product-identity': 'Product Identity',
  'version-history': 'Version History',
  'testing-validation': 'Testing & Validation',
  'protocol-inspector': 'Protocol v1.0',
  'code-editor': 'Code Editor',
  dashboard: 'Studio Overview',
  'hardware-configurator': 'Hardware Configurator',
  'schematic-mapping': 'EasyEDA Pin Mapping',
  'mcu-registry': 'MCU & Board Registry',
  'usb-manager': 'USB Flasher & Serial',
  'offline-devices': 'Offline LAN Devices',
  'firmware-builder': 'Firmware Generator',
  'hardware-config': 'Hardware Profiles',
  'pin-manager': 'Pin Manager',
  'firmware-library': 'Firmware Library',
  'build-history': 'Build History',
  'device-manager': 'Device Manager',
  'device-pairing': 'Device Pairing',
  'local-control': 'Local Control',
  'cloud-control': 'Command History',
  automation: 'Smart Automation',
  'voice-assistant': 'Voice Assistant',
  'robot-manager': 'Robot Manager',
  'security-center': 'Runtime & Security',
  'product-management': 'Product Models',
  'admin-portal': 'Workspace Mode',
};

function WorkspaceShell() {
  const { user, profile, backendMode } = useAuth();
  const {
    theme,
    toggleTheme,
    projects,
    activeProject,
    setBottomOpen,
    setBottomTab,
    appendBuildLog,
    setDiagnostics,
  } = useStudio();

  const [route, setRoute] = useState<AppRoute>('projects');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [loadingData, setLoadingData] = useState(true);
  const [homes, setHomes] = useState<HomeRecord[]>([]);
  const [rooms, setRooms] = useState<RoomRecord[]>([]);
  const [devices, setDevices] = useState<UniversalDevice[]>([]);
  const [builds, setBuilds] = useState<FirmwareBuildRecord[]>([]);
  const [library, setLibrary] = useState<FirmwareLibraryRecord[]>([]);
  const [commands, setCommands] = useState<DeviceCommandRecord[]>([]);
  const [schedules, setSchedules] = useState<ScheduleRecord[]>([]);
  const [scenes, setScenes] = useState<AutomationSceneRecord[]>([]);
  const [models, setModels] = useState<DeviceModelRecord[]>([]);
  const [adminLogs] = useState<AdminLogRecord[]>([]);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [h, r, d, b, lib, cmd, sch, scn, mod] = await Promise.all([
        listLocalRecords<HomeRecord>('homes'),
        listLocalRecords<RoomRecord>('rooms'),
        listLocalDevices<UniversalDevice>(),
        listLocalBuilds<FirmwareBuildRecord>(),
        listLocalRecords<FirmwareLibraryRecord>('firmware_library'),
        listLocalRecords<DeviceCommandRecord>('device_commands'),
        listLocalRecords<ScheduleRecord>('schedules'),
        listLocalRecords<AutomationSceneRecord>('automation_scenes'),
        listLocalRecords<DeviceModelRecord>('device_models'),
      ]);
      setHomes(h);
      setRooms(r);
      setDevices(d);
      setBuilds(b);
      setLibrary(lib);
      setCommands(cmd);
      setSchedules(sch);
      setScenes(scn);
      setModels(mod);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData, backendMode]);

  const handleRunVerify = () => {
    const now = new Date().toISOString().slice(11, 19);
    const descRes = validateDeviceDescriptor(activeProject.descriptor);
    const uniqRes = validateIdentityUniqueness(projects.map((p) => p.identity));
    const nextDiags = [];

    if (!descRes.valid) {
      for (const msg of descRes.errors) {
        nextDiags.push({ id: `d-${Math.random()}`, severity: 'error' as const, source: 'Protocol', message: msg, timestamp: now });
      }
    }
    if (!uniqRes.valid) {
      nextDiags.push({
        id: `u-${Math.random()}`,
        severity: 'error' as const,
        source: 'Identity',
        message: `Duplicate identity detected: ${[...uniqRes.duplicateSerials, ...uniqRes.duplicateProductIds].join(', ')}`,
        timestamp: now,
      });
    }
    if (activeProject.identity.manufacturing_record.hardware_status === 'not_tested') {
      nextDiags.push({
        id: `hw-${Math.random()}`,
        severity: 'warning' as const,
        source: 'Hardware QA',
        message: `${activeProject.identity.serial_number} is software-validated only — physical bench testing pending.`,
        timestamp: now,
      });
    }

    setDiagnostics(nextDiags);
    setBottomOpen(true);
    setBottomTab(nextDiags.some((d) => d.severity === 'error') ? 'problems' : 'build');
    appendBuildLog(
      `Verify complete for ${activeProject.identity.model_number} (${activeProject.identity.serial_number}): ` +
        `Descriptor ${descRes.valid ? 'OK' : 'FAIL'}, Uniqueness ${uniqRes.valid ? 'OK' : 'FAIL'}.`,
      descRes.valid && uniqRes.valid ? 'info' : 'error',
    );
  };

  const handleToggleChannel = async (device: UniversalDevice, channelIndex: number) => {
    const nextChannels = device.channels.map((ch) =>
      ch.index === channelIndex ? { ...ch, state: !ch.state } : ch,
    );
    const target = nextChannels.find((ch) => ch.index === channelIndex);
    setDevices((prev) => prev.map((d) => (d.id === device.id ? { ...d, channels: nextChannels } : d)));
    await updateDeviceChannelsLocally(device.id, nextChannels, device as unknown as Record<string, unknown>);
    await dispatchLocalCommand({
      ownerId: user.uid,
      deviceId: device.device_id,
      channelIndex,
      action: target?.state ? 'power_on' : 'power_off',
      value: target?.state ? '1' : '0',
      source: 'manual',
    });
    await loadWorkspaceData();
  };

  const handleSetChannelLevel = async (device: UniversalDevice, channelIndex: number, level: number) => {
    const nextChannels = device.channels.map((ch) =>
      ch.index === channelIndex ? { ...ch, level, state: level > 0 } : ch,
    );
    setDevices((prev) => prev.map((d) => (d.id === device.id ? { ...d, channels: nextChannels } : d)));
    await updateDeviceChannelsLocally(device.id, nextChannels, device as unknown as Record<string, unknown>);
    await dispatchLocalCommand({
      ownerId: user.uid,
      deviceId: device.device_id,
      channelIndex,
      action: device.capabilities.includes('fan_speed') ? 'set_speed' : 'set_brightness',
      value: String(level),
      source: 'manual',
    });
  };

  return (
    <div className="h-screen flex overflow-hidden bg-[#f4f5f7] dark:bg-[#0f1419] text-slate-900 dark:text-slate-100">
      <Sidebar
        activeRoute={route}
        onNavigate={setRoute}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col h-screen overflow-hidden">
        {/* Clean 3-zone IDE Top Bar */}
        <header className="h-12 shrink-0 bg-white dark:bg-[#131920] border-b border-slate-200 dark:border-slate-800 px-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 min-w-0 text-sm">
              <span className="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
                Smart Electric Studio
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">/</span>
              <span className="text-slate-600 dark:text-slate-400 truncate">
                {ROUTE_TITLES[route]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRunVerify}
              className="px-3 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Verify
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark IDE mode' : 'Switch to light IDE mode'}
              className="p-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setRoute('usb-manager')}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-sky-700 rounded hover:bg-sky-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Flash USB
            </button>
          </div>
        </header>

        {/* Scrollable Main Workspace Pane */}
        <main className="flex-1 overflow-y-auto px-5 py-6 lg:px-8">
          <div className="max-w-6xl mx-auto">
            <Suspense
              fallback={
                <div className="p-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-500">
                  Loading workspace module...
                </div>
              }
            >
              {route === 'product-designer' && <VisualProductDesignerView onNavigate={setRoute} />}
              {route === 'projects' && <ProjectsWorkspaceView onNavigate={setRoute} />}
              {route === 'product-identity' && <ProductIdentityView />}
              {route === 'version-history' && <VersionHistoryView />}
              {route === 'testing-validation' && <TestingValidationView />}
              {route === 'protocol-inspector' && <ProtocolInspectorView />}
              {route === 'code-editor' && <CodeEditorView />}
              {route === 'dashboard' && (
                <DashboardView
                  devices={devices}
                  homes={homes}
                  builds={builds}
                  loading={loadingData}
                  onNavigate={setRoute}
                  onToggleChannel={handleToggleChannel}
                />
              )}
              {route === 'schematic-mapping' && <SchematicPinMappingView />}
              {route === 'hardware-configurator' && (
                <HardwareConfiguratorView lang="en" onSaved={loadWorkspaceData} />
              )}
              {route === 'mcu-registry' && <McuRegistryView lang="en" />}
              {route === 'usb-manager' && <UsbDeviceManagerView lang="en" />}
              {route === 'offline-devices' && (
                <OfflineDeviceManagerView
                  devices={devices}
                  builds={builds}
                  loading={loadingData}
                  onRefresh={loadWorkspaceData}
                />
              )}
              {route === 'firmware-builder' && <FirmwareBuilderView onBuildQueued={loadWorkspaceData} />}
              {route === 'hardware-config' && <HardwareConfigView />}
              {route === 'pin-manager' && <PinManagerView />}
              {route === 'firmware-library' && (
                <FirmwareLibraryView items={library} loading={loadingData} onRefresh={loadWorkspaceData} />
              )}
              {route === 'build-history' && (
                <BuildHistoryView builds={builds} loading={loadingData} onRefresh={loadWorkspaceData} />
              )}
              {route === 'device-manager' && (
                <DeviceManagerView
                  devices={devices}
                  homes={homes}
                  rooms={rooms}
                  loading={loadingData}
                  onRefresh={loadWorkspaceData}
                  onToggleChannel={handleToggleChannel}
                  onSetChannelLevel={handleSetChannelLevel}
                />
              )}
              {route === 'device-pairing' && (
                <DevicePairingView homes={homes} rooms={rooms} onPaired={loadWorkspaceData} />
              )}
              {route === 'local-control' && <LocalControlView />}
              {route === 'cloud-control' && <CloudControlView commands={commands} loading={loadingData} />}
              {route === 'automation' && (
                <AutomationView devices={devices} schedules={schedules} scenes={scenes} onRefresh={loadWorkspaceData} />
              )}
              {route === 'voice-assistant' && (
                <VoiceAssistantView devices={devices} onCommandSent={loadWorkspaceData} />
              )}
              {route === 'robot-manager' && <RobotManagerView devices={devices} />}
              {route === 'security-center' && <SecurityCenterView />}
              {route === 'product-management' && (
                <ProductManagementView models={models} onRefresh={loadWorkspaceData} />
              )}
              {route === 'admin-portal' && (
                <AdminPortalView users={[profile]} logs={adminLogs} onRefresh={loadWorkspaceData} />
              )}
            </Suspense>
          </div>
        </main>

        {/* Collapsible IDE Output & Diagnostics Bottom Panel */}
        <StudioBottomPanel onNavigate={setRoute} />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <StudioProvider>
          <WorkspaceShell />
        </StudioProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
