import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  OneTimePairingSecret,
  SerialSequenceState,
  createInitialSequenceState,
  generateOneTimePairingToken,
  generateUniqueProductIdentity,
  buildQrPairingPayload,
} from '../lib/productIdentity';
import {
  PRODUCT_TEMPLATES,
  ProductTemplateSpec,
  StudioProject,
  createProjectFromTemplate,
  exportPortableProjectBundle,
  importPortableProjectBundle,
} from '../lib/productTemplates';
import { StudioRuntimeInfo, getStudioRuntimeInfo, loadStudioJson, saveStudioJson } from '../lib/studioStorage';

export type BottomPanelTab = 'build' | 'problems' | 'errors' | 'warnings' | 'serial' | 'device' | 'testing';
export type StudioTheme = 'light' | 'dark';

export interface StudioDiagnostic {
  id: string;
  severity: 'error' | 'warning' | 'info';
  source: string;
  message: string;
  timestamp: string;
}

export interface StudioLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  text: string;
}

interface StudioContextValue {
  theme: StudioTheme;
  toggleTheme: () => void;
  runtime: StudioRuntimeInfo;
  projects: StudioProject[];
  activeProject: StudioProject;
  setActiveProjectId: (id: string) => void;
  sequenceState: SerialSequenceState;
  createProject: (template: ProductTemplateSpec, customName?: string) => { project: StudioProject; pairingToken: string };
  updateProject: (projectId: string, updater: (prev: StudioProject) => StudioProject) => void;
  deleteProject: (projectId: string) => void;
  cloneProjectIdentity: (projectId: string) => { project: StudioProject; pairingToken: string } | null;
  rotatePairingToken: (deviceUuid: string) => OneTimePairingSecret;
  getActivePairingSecret: (deviceUuid: string) => OneTimePairingSecret | null;
  exportBundleJson: () => string;
  importBundleJson: (rawJson: string) => { ok: boolean; message: string };
  bottomOpen: boolean;
  setBottomOpen: (open: boolean) => void;
  bottomTab: BottomPanelTab;
  setBottomTab: (tab: BottomPanelTab) => void;
  buildLogs: StudioLogEntry[];
  appendBuildLog: (text: string, level?: 'info' | 'warn' | 'error') => void;
  clearBuildLogs: () => void;
  diagnostics: StudioDiagnostic[];
  setDiagnostics: (items: StudioDiagnostic[]) => void;
  serialStatus: string;
  setSerialStatus: (status: string) => void;
  connectedBoardLabel: string;
  setConnectedBoardLabel: (label: string) => void;
}

const STORAGE_KEYS = {
  projects: 'studio_projects_v1',
  sequence: 'studio_sequence_v1',
  activeId: 'studio_active_project_v1',
  theme: 'studio_theme_v1',
};

function makeSeedWorkspace(): {
  projects: StudioProject[];
  sequenceState: SerialSequenceState;
  initialSecret: OneTimePairingSecret;
} {
  let seq = createInitialSequenceState(2026);
  const first = createProjectFromTemplate(PRODUCT_TEMPLATES[0], seq, 'Smart 4 Channel Switch');
  seq = first.nextSequenceState;
  const second = createProjectFromTemplate(PRODUCT_TEMPLATES[2], seq, 'Ceiling Fan Controller');
  seq = second.nextSequenceState;
  const third = createProjectFromTemplate(PRODUCT_TEMPLATES[3], seq, 'Water Pump Controller');
  seq = third.nextSequenceState;

  return {
    projects: [first.project, second.project, third.project],
    sequenceState: seq,
    initialSecret: {
      device_uuid: first.project.identity.device_uuid,
      token: first.pairingToken,
      created_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      consumed: false,
    },
  };
}

const StudioContext = createContext<StudioContextValue | null>(null);

export function StudioProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<StudioTheme>('light');
  const [runtime, setRuntime] = useState<StudioRuntimeInfo>({
    mode: 'browser_offline',
    os: 'Browser',
    tauri_version: null,
    pio_available: false,
    esptool_available: false,
    serial_bridge: 'web_serial_or_agent',
  });

  const [seed] = useState(() => makeSeedWorkspace());
  const [projects, setProjects] = useState<StudioProject[]>(seed.projects);
  const [sequenceState, setSequenceState] = useState<SerialSequenceState>(seed.sequenceState);
  const [activeProjectId, setActiveProjectId] = useState<string>(seed.projects[0].id);

  // Pairing secrets are strictly kept in JS memory (never written to localStorage / public exports).
  const [memorySecrets, setMemorySecrets] = useState<Record<string, OneTimePairingSecret>>(() => ({
    [seed.initialSecret.device_uuid]: seed.initialSecret,
  }));

  const [bottomOpen, setBottomOpen] = useState(true);
  const [bottomTab, setBottomTab] = useState<BottomPanelTab>('problems');
  const [serialStatus, setSerialStatus] = useState('Not connected');
  const [connectedBoardLabel, setConnectedBoardLabel] = useState('No board detected over USB');
  const [buildLogs, setBuildLogs] = useState<StudioLogEntry[]>([
    {
      id: 'init-1',
      timestamp: new Date().toISOString().slice(11, 19),
      level: 'info',
      text: 'Smart Electric Studio initialized in offline mode. Zero cloud dependencies active.',
    },
    {
      id: 'init-2',
      timestamp: new Date().toISOString().slice(11, 19),
      level: 'warn',
      text: 'No local PlatformIO binary detected in browser preview. Export config ZIP or build inside Tauri/Windows desktop.',
    },
  ]);

  const [diagnostics, setDiagnostics] = useState<StudioDiagnostic[]>([
    {
      id: 'diag-1',
      severity: 'warning',
      source: 'Hardware Audit',
      message: 'Provisional ESP32-S3 N16R8 relay design has GPIO0/GPIO3 strapping conflicts in EasyEDA draft — review in Hardware > Pin Mapping.',
      timestamp: new Date().toISOString().slice(11, 19),
    },
    {
      id: 'diag-2',
      severity: 'info',
      source: 'Safety Policy',
      message: 'All new templates default to power_restore_policy: always_off and safety_approval_granted: false until physical bench verification.',
      timestamp: new Date().toISOString().slice(11, 19),
    },
  ]);

  useEffect(() => {
    void (async () => {
      const [info, savedProjects, savedSeq, savedActive, savedTheme] = await Promise.all([
        getStudioRuntimeInfo(),
        loadStudioJson<StudioProject[]>(STORAGE_KEYS.projects),
        loadStudioJson<SerialSequenceState>(STORAGE_KEYS.sequence),
        loadStudioJson<string>(STORAGE_KEYS.activeId),
        loadStudioJson<StudioTheme>(STORAGE_KEYS.theme),
      ]);
      setRuntime(info);
      if (savedProjects && Array.isArray(savedProjects) && savedProjects.length > 0) {
        setProjects(savedProjects);
        if (savedActive && savedProjects.some((p) => p.id === savedActive)) {
          setActiveProjectId(savedActive);
        } else {
          setActiveProjectId(savedProjects[0].id);
        }
      }
      if (savedSeq && typeof savedSeq.counters === 'object') {
        setSequenceState(savedSeq);
      }
      if (savedTheme === 'dark' || savedTheme === 'light') {
        setTheme(savedTheme);
      }
    })();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    void saveStudioJson(STORAGE_KEYS.theme, theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const persistWorkspace = useCallback((nextProjects: StudioProject[], nextSeq: SerialSequenceState, nextActive?: string) => {
    void saveStudioJson(STORAGE_KEYS.projects, nextProjects);
    void saveStudioJson(STORAGE_KEYS.sequence, nextSeq);
    if (nextActive) void saveStudioJson(STORAGE_KEYS.activeId, nextActive);
  }, []);

  const appendBuildLog = useCallback((text: string, level: 'info' | 'warn' | 'error' = 'info') => {
    const entry: StudioLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      timestamp: new Date().toISOString().slice(11, 19),
      level,
      text,
    };
    setBuildLogs((prev) => [...prev.slice(-199), entry]);
  }, []);

  const clearBuildLogs = useCallback(() => setBuildLogs([]), []);

  const createProject = useCallback(
    (template: ProductTemplateSpec, customName?: string) => {
      const created = createProjectFromTemplate(template, sequenceState, customName);
      const nextProjects = [created.project, ...projects];
      setProjects(nextProjects);
      setSequenceState(created.nextSequenceState);
      setActiveProjectId(created.project.id);
      setMemorySecrets((prev) => ({
        ...prev,
        [created.project.identity.device_uuid]: {
          device_uuid: created.project.identity.device_uuid,
          token: created.pairingToken,
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          consumed: false,
        },
      }));
      persistWorkspace(nextProjects, created.nextSequenceState, created.project.id);
      appendBuildLog(`Created project "${created.project.name}" (${created.project.identity.serial_number}).`);
      return { project: created.project, pairingToken: created.pairingToken };
    },
    [projects, sequenceState, persistWorkspace, appendBuildLog],
  );

  const updateProject = useCallback(
    (projectId: string, updater: (prev: StudioProject) => StudioProject) => {
      setProjects((prev) => {
        const next = prev.map((p) => {
          if (p.id !== projectId) return p;
          const updated = updater(p);
          return {
            ...updated,
            updated_at: new Date().toISOString(),
            identity: {
              ...updated.identity,
              updated_at: new Date().toISOString(),
              qr_pairing_code: buildQrPairingPayload({
                brand: updated.identity.brand_id,
                productId: updated.identity.product_id,
                serialNumber: updated.identity.serial_number,
                model: updated.identity.model_number,
                hwRev: updated.identity.hardware_revision,
                fwVer: updated.identity.firmware_version,
                proto: updated.identity.protocol_version,
                uuid: updated.identity.device_uuid,
              }),
            },
          };
        });
        void saveStudioJson(STORAGE_KEYS.projects, next);
        return next;
      });
    },
    [],
  );

  const deleteProject = useCallback(
    (projectId: string) => {
      setProjects((prev) => {
        if (prev.length <= 1) return prev;
        const next = prev.filter((p) => p.id !== projectId);
        const nextActive = activeProjectId === projectId ? next[0].id : activeProjectId;
        setActiveProjectId(nextActive);
        void saveStudioJson(STORAGE_KEYS.projects, next);
        void saveStudioJson(STORAGE_KEYS.activeId, nextActive);
        return next;
      });
    },
    [activeProjectId],
  );

  const cloneProjectIdentity = useCallback(
    (projectId: string) => {
      const source = projects.find((p) => p.id === projectId);
      if (!source) return null;
      const { identity, pairingSecret, nextState } = generateUniqueProductIdentity(sequenceState, {
        brandId: source.identity.brand_id,
        brandName: source.identity.brand_name,
        familyCode: source.identity.product_family_id,
        modelNumber: source.identity.model_number,
        hardwareRevision: source.identity.hardware_revision,
        firmwareVersion: source.identity.firmware_version,
        channelCount: source.identity.channel_count,
        mcuBoardId: source.identity.mcu_board_id,
        inputVoltage: source.identity.input_voltage,
        outputSpec: source.identity.output_spec,
      });
      const cloned: StudioProject = {
        ...source,
        id: `proj-${identity.product_id.toLowerCase()}`,
        name: `${source.identity.model_number} Unit ${identity.serial_number.slice(-4)}`,
        identity,
        descriptor: {
          ...source.descriptor,
          device_id: identity.device_uuid,
          product_id: identity.product_id,
          serial_number: identity.serial_number,
        },
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      const nextProjects = [cloned, ...projects];
      setProjects(nextProjects);
      setSequenceState(nextState);
      setActiveProjectId(cloned.id);
      setMemorySecrets((prev) => ({ ...prev, [identity.device_uuid]: pairingSecret }));
      persistWorkspace(nextProjects, nextState, cloned.id);
      appendBuildLog(`Minted new unit identity ${identity.serial_number} from ${source.identity.model_number}.`);
      return { project: cloned, pairingToken: pairingSecret.token };
    },
    [projects, sequenceState, persistWorkspace, appendBuildLog],
  );

  const rotatePairingToken = useCallback(
    (deviceUuid: string) => {
      const next = generateOneTimePairingToken(deviceUuid, 24);
      setMemorySecrets((prev) => ({ ...prev, [deviceUuid]: next }));
      appendBuildLog(`Rotated one-time pairing token for device ${deviceUuid.slice(0, 8)}...`);
      return next;
    },
    [appendBuildLog],
  );

  const getActivePairingSecret = useCallback(
    (deviceUuid: string) => memorySecrets[deviceUuid] ?? null,
    [memorySecrets],
  );

  const exportBundleJson = useCallback(() => {
    const bundle = exportPortableProjectBundle(projects, sequenceState);
    return JSON.stringify(bundle, null, 2);
  }, [projects, sequenceState]);

  const importBundleJson = useCallback(
    (rawJson: string) => {
      const res = importPortableProjectBundle(rawJson);
      if (!res.valid || !res.projects) {
        return { ok: false, message: res.errors.join(' | ') };
      }
      const existingIds = new Set(projects.map((p) => p.id));
      const existingSerials = new Set(projects.map((p) => p.identity.serial_number.toUpperCase()));
      const incoming = res.projects.filter(
        (p) => !existingIds.has(p.id) && !existingSerials.has(p.identity.serial_number.toUpperCase()),
      );
      if (incoming.length === 0) {
        return { ok: false, message: 'No new unique projects found in bundle (all IDs/serials already exist).' };
      }
      const nextProjects = [...incoming, ...projects];
      const nextSeq: SerialSequenceState = {
        ...sequenceState,
        issued_serials: Array.from(new Set([...sequenceState.issued_serials, ...incoming.map((p) => p.identity.serial_number)])),
        issued_product_ids: Array.from(new Set([...sequenceState.issued_product_ids, ...incoming.map((p) => p.identity.product_id)])),
      };
      setProjects(nextProjects);
      setSequenceState(nextSeq);
      setActiveProjectId(incoming[0].id);
      persistWorkspace(nextProjects, nextSeq, incoming[0].id);
      appendBuildLog(`Imported ${incoming.length} portable project(s) from JSON bundle.`);
      return { ok: true, message: `Imported ${incoming.length} unique project(s) successfully.` };
    },
    [projects, sequenceState, persistWorkspace, appendBuildLog],
  );

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0];

  return (
    <StudioContext.Provider
      value={{
        theme,
        toggleTheme,
        runtime,
        projects,
        activeProject,
        setActiveProjectId: (id: string) => {
          setActiveProjectId(id);
          void saveStudioJson(STORAGE_KEYS.activeId, id);
        },
        sequenceState,
        createProject,
        updateProject,
        deleteProject,
        cloneProjectIdentity,
        rotatePairingToken,
        getActivePairingSecret,
        exportBundleJson,
        importBundleJson,
        bottomOpen,
        setBottomOpen,
        bottomTab,
        setBottomTab,
        buildLogs,
        appendBuildLog,
        clearBuildLogs,
        diagnostics,
        setDiagnostics,
        serialStatus,
        setSerialStatus,
        connectedBoardLabel,
        setConnectedBoardLabel,
      }}
    >
      {children}
    </StudioContext.Provider>
  );
}

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used inside StudioProvider');
  return ctx;
}
