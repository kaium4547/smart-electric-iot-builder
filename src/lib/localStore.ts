import { DEFAULT_AGENT_URL } from './usbDeviceClient';

export type LocalCollectionName =
  | 'homes'
  | 'rooms'
  | 'schedules'
  | 'automation_scenes'
  | 'device_commands'
  | 'firmware_library'
  | 'device_models'
  | 'hardware_configurations'
  | 'components'
  | 'bom_items'
  | 'product_channels'
  | 'pin_assignments'
  | 'mcu_profiles'
  | 'board_profiles'
  | 'device_configs';

export interface LocalDbHealth {
  status: string;
  engine: string;
  sqlite_version: string;
  schema_version: number;
  db_filename: string;
  db_size_bytes: number;
  table_counts: Record<string, number>;
}

export interface LocalBuildStatus {
  status: 'idle' | 'compiling' | 'compiled' | 'failed' | 'cancelled';
  build_record_id: string | null;
  env_name: string | null;
  logs: string[];
  error: string | null;
  binary_path: string | null;
  sha256: string | null;
  size_bytes: number | null;
}

export interface LocalProjectRecord {
  id: string;
  name: string;
  description: string;
  board_profile_id: string | null;
  mcu_target: string | null;
  status: string;
  is_provisional: boolean;
  data: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

// Held strictly in JS memory — never stored in localStorage or sessionStorage.
let memoryAgentUrl: string = DEFAULT_AGENT_URL;
let memoryAgentToken = '';
let memoryBackendMode: 'browser_offline' | 'sqlite_agent' = 'browser_offline';

const LS_PREFIX = 'seb_local_v1_';

function isLocalHostname(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, '');
  const parsed = new URL(trimmed);
  if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
    throw new Error('Local backend URL must strictly point to 127.0.0.1 or localhost.');
  }
  return trimmed;
}

export function setLocalAgentSession(url: string, token: string): void {
  memoryAgentUrl = isLocalHostname(url || DEFAULT_AGENT_URL);
  memoryAgentToken = token.trim();
}

export function getLocalAgentSession(): { url: string; tokenConfigured: boolean; mode: 'browser_offline' | 'sqlite_agent' } {
  return {
    url: memoryAgentUrl,
    tokenConfigured: Boolean(memoryAgentToken),
    mode: memoryBackendMode,
  };
}

export function createLocalId(prefix: string): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID().slice(0, 12)}`;
  }
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  return `${prefix}-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

async function agentFetch<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: unknown; timeoutMs?: number } = {},
): Promise<T> {
  if (!memoryAgentToken) {
    throw new Error('Local Agent session token is not configured.');
  }
  const url = `${isLocalHostname(memoryAgentUrl)}${path}`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${memoryAgentToken}`,
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
  try {
    const res = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : {};
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || `Local agent request failed (${res.status})`);
    }
    return data as T;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

function canUseLocalStorage(): boolean {
  try {
    return typeof globalThis.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

function readLsArray<T>(key: string): T[] {
  if (!canUseLocalStorage()) return [];
  try {
    const raw = globalThis.localStorage.getItem(`${LS_PREFIX}${key}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeLsArray<T>(key: string, items: T[]): void {
  if (!canUseLocalStorage()) return;
  try {
    globalThis.localStorage.setItem(`${LS_PREFIX}${key}`, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export async function connectLocalSqliteAgent(url: string, token: string): Promise<LocalDbHealth> {
  setLocalAgentSession(url, token);
  const health = await agentFetch<LocalDbHealth>('/api/db/health', { timeoutMs: 5000 });
  memoryBackendMode = 'sqlite_agent';
  return health;
}

export function disconnectLocalSqliteAgent(): void {
  memoryAgentToken = '';
  memoryBackendMode = 'browser_offline';
}

export async function getLocalDbHealth(): Promise<LocalDbHealth | null> {
  if (!memoryAgentToken) {
    memoryBackendMode = 'browser_offline';
    return null;
  }
  try {
    const health = await agentFetch<LocalDbHealth>('/api/db/health', { timeoutMs: 4000 });
    memoryBackendMode = 'sqlite_agent';
    return health;
  } catch {
    memoryBackendMode = 'browser_offline';
    return null;
  }
}

// ---------- Generic Collection CRUD (SQLite when connected, localStorage fallback offline) ----------

export async function listLocalRecords<T extends { id: string }>(
  collection: LocalCollectionName,
): Promise<T[]> {
  if (memoryAgentToken) {
    try {
      const res = await agentFetch<{ records: T[] }>(`/api/records/${collection}`);
      memoryBackendMode = 'sqlite_agent';
      writeLsArray(collection, res.records);
      return res.records;
    } catch {
      memoryBackendMode = 'browser_offline';
    }
  }
  return readLsArray<T>(collection);
}

export async function saveLocalRecord<T extends Record<string, unknown>>(
  collection: LocalCollectionName,
  data: T,
  explicitId?: string,
): Promise<T & { id: string; createdAt: string; updatedAt: string }> {
  const now = new Date().toISOString();
  const id = explicitId || (typeof data.id === 'string' && data.id ? data.id : createLocalId(collection.slice(0, 4)));
  const record = {
    ...data,
    id,
    createdAt: typeof data.createdAt === 'string' ? data.createdAt : now,
    updatedAt: now,
  };

  if (memoryAgentToken) {
    try {
      const path = explicitId ? `/api/records/${collection}/${encodeURIComponent(id)}` : `/api/records/${collection}`;
      const res = await agentFetch<{ record: T & { id: string; createdAt: string; updatedAt: string } }>(path, {
        method: explicitId ? 'PUT' : 'POST',
        body: record,
      });
      memoryBackendMode = 'sqlite_agent';
      const existing = readLsArray<typeof res.record>(collection).filter((item) => item.id !== res.record.id);
      writeLsArray(collection, [res.record, ...existing]);
      return res.record;
    } catch {
      memoryBackendMode = 'browser_offline';
    }
  }

  const existing = readLsArray<typeof record>(collection).filter((item) => item.id !== id);
  writeLsArray(collection, [record, ...existing]);
  return record;
}

export async function deleteLocalRecord(collection: LocalCollectionName, id: string): Promise<void> {
  if (memoryAgentToken) {
    try {
      await agentFetch(`/api/records/${collection}/${encodeURIComponent(id)}`, { method: 'DELETE' });
      memoryBackendMode = 'sqlite_agent';
    } catch {
      memoryBackendMode = 'browser_offline';
    }
  }
  const next = readLsArray<{ id: string }>(collection).filter((item) => item.id !== id);
  writeLsArray(collection, next);
}

// ---------- Devices (connected_devices SQLite table) ----------

export async function listLocalDevices<T extends { id: string }>(): Promise<T[]> {
  if (memoryAgentToken) {
    try {
      const res = await agentFetch<{ devices: T[] }>('/api/devices');
      memoryBackendMode = 'sqlite_agent';
      writeLsArray('devices', res.devices);
      return res.devices;
    } catch {
      memoryBackendMode = 'browser_offline';
    }
  }
  return readLsArray<T>('devices');
}

export async function saveLocalDevice<T extends Record<string, unknown>>(
  device: T,
  explicitId?: string,
): Promise<T & { id: string }> {
  const now = new Date().toISOString();
  const id =
    explicitId ||
    (typeof device.id === 'string' && device.id
      ? device.id
      : typeof device.device_id === 'string' && device.device_id
        ? device.device_id
        : createLocalId('DEV'));
  const record = {
    ...device,
    id,
    createdAt: typeof device.createdAt === 'string' ? device.createdAt : now,
    updatedAt: now,
  };

  if (memoryAgentToken) {
    try {
      const path = explicitId ? `/api/devices/${encodeURIComponent(id)}` : '/api/devices';
      const res = await agentFetch<{ device: T & { id: string } }>(path, {
        method: explicitId ? 'PUT' : 'POST',
        body: record,
      });
      memoryBackendMode = 'sqlite_agent';
      const existing = readLsArray<typeof res.device>('devices').filter((d) => d.id !== res.device.id);
      writeLsArray('devices', [res.device, ...existing]);
      return res.device;
    } catch {
      memoryBackendMode = 'browser_offline';
    }
  }

  const existing = readLsArray<typeof record>('devices').filter((d) => d.id !== id);
  writeLsArray('devices', [record, ...existing]);
  return record;
}

export async function deleteLocalDevice(id: string): Promise<void> {
  if (memoryAgentToken) {
    try {
      await agentFetch(`/api/devices/${encodeURIComponent(id)}`, { method: 'DELETE' });
      memoryBackendMode = 'sqlite_agent';
    } catch {
      memoryBackendMode = 'browser_offline';
    }
  }
  const next = readLsArray<{ id: string }>('devices').filter((d) => d.id !== id);
  writeLsArray('devices', next);
}

// ---------- Firmware Builds Metadata (NO binaries inside SQLite) ----------

export async function listLocalBuilds<T extends { id: string }>(): Promise<T[]> {
  if (memoryAgentToken) {
    try {
      const res = await agentFetch<{ builds: T[] }>('/api/builds');
      memoryBackendMode = 'sqlite_agent';
      writeLsArray('firmware_builds', res.builds);
      return res.builds;
    } catch {
      memoryBackendMode = 'browser_offline';
    }
  }
  return readLsArray<T>('firmware_builds');
}

export async function saveLocalBuildMetadata<T extends Record<string, unknown>>(
  build: T,
  explicitId?: string,
): Promise<T & { id: string }> {
  const now = new Date().toISOString();
  const id = explicitId || (typeof build.id === 'string' && build.id ? build.id : createLocalId('bld'));
  const sanitized = { ...build } as Record<string, unknown>;
  delete sanitized.binary_base64;
  delete sanitized.firmware_base64;
  delete sanitized.binary_blob;

  const record = {
    ...(sanitized as T),
    id,
    createdAt: typeof build.createdAt === 'string' ? build.createdAt : now,
    updatedAt: now,
  };

  if (memoryAgentToken) {
    try {
      const res = await agentFetch<{ build: T & { id: string } }>('/api/builds', {
        method: 'POST',
        body: record,
      });
      memoryBackendMode = 'sqlite_agent';
      const existing = readLsArray<typeof res.build>('firmware_builds').filter((b) => b.id !== res.build.id);
      writeLsArray('firmware_builds', [res.build, ...existing]);
      return res.build;
    } catch {
      memoryBackendMode = 'browser_offline';
    }
  }

  const existing = readLsArray<typeof record>('firmware_builds').filter((b) => b.id !== id);
  writeLsArray('firmware_builds', [record, ...existing]);
  return record;
}

// ---------- Projects ----------

export async function listLocalProjects(): Promise<LocalProjectRecord[]> {
  if (memoryAgentToken) {
    try {
      const res = await agentFetch<{ projects: LocalProjectRecord[] }>('/api/projects');
      memoryBackendMode = 'sqlite_agent';
      writeLsArray('projects', res.projects);
      return res.projects;
    } catch {
      memoryBackendMode = 'browser_offline';
    }
  }
  return readLsArray<LocalProjectRecord>('projects');
}

export async function saveLocalProject(
  project: Partial<LocalProjectRecord> & { name: string },
): Promise<LocalProjectRecord> {
  const now = new Date().toISOString();
  const id = project.id || createLocalId('proj');
  const full: LocalProjectRecord = {
    id,
    name: project.name,
    description: project.description || '',
    board_profile_id: project.board_profile_id ?? null,
    mcu_target: project.mcu_target ?? null,
    status: project.status || 'provisional',
    is_provisional: project.is_provisional ?? true,
    data: project.data || {},
    created_at: project.created_at || now,
    updated_at: now,
  };

  if (memoryAgentToken) {
    try {
      const res = await agentFetch<{ project: LocalProjectRecord }>('/api/projects', {
        method: 'POST',
        body: full,
      });
      memoryBackendMode = 'sqlite_agent';
      const existing = readLsArray<LocalProjectRecord>('projects').filter((p) => p.id !== res.project.id);
      writeLsArray('projects', [res.project, ...existing]);
      return res.project;
    } catch {
      memoryBackendMode = 'browser_offline';
    }
  }

  const existing = readLsArray<LocalProjectRecord>('projects').filter((p) => p.id !== id);
  writeLsArray('projects', [full, ...existing]);
  return full;
}

// ---------- Real Local PlatformIO Build Integration ----------

export function startLocalPioBuild(payload: {
  project_dir: string;
  env_name: string;
  chip_target: string;
  board_profile_id?: string;
  firmware_version?: string;
  project_id?: string;
}): Promise<{ build_record_id: string; status: string }> {
  return agentFetch<{ build_record_id: string; status: string }>('/api/build/start', {
    method: 'POST',
    body: payload,
    timeoutMs: 15000,
  });
}

export function getLocalPioBuildStatus(): Promise<LocalBuildStatus> {
  return agentFetch<LocalBuildStatus>('/api/build/status', { timeoutMs: 5000 });
}

export function cancelLocalPioBuild(): Promise<{ cancelled: boolean }> {
  return agentFetch<{ cancelled: boolean }>('/api/build/cancel', {
    method: 'POST',
    body: {},
    timeoutMs: 8000,
  });
}

// ---------- Local Workspace JSON Export ----------

export async function exportLocalWorkspaceSnapshot(): Promise<Record<string, unknown>> {
  if (memoryAgentToken) {
    try {
      return await agentFetch<Record<string, unknown>>('/api/export/bundle', { timeoutMs: 10000 });
    } catch {
      // Fallback to browser snapshot
    }
  }
  const collections: LocalCollectionName[] = [
    'homes',
    'rooms',
    'schedules',
    'automation_scenes',
    'device_commands',
    'firmware_library',
    'device_models',
    'hardware_configurations',
    'components',
    'bom_items',
    'pin_assignments',
  ];
  const snapshot: Record<string, unknown> = {
    source: 'browser_offline_storage',
    exported_at: new Date().toISOString(),
    projects: readLsArray('projects'),
    devices: readLsArray('devices'),
    builds: readLsArray('firmware_builds'),
    collections: {},
  };
  const colMap: Record<string, unknown> = {};
  for (const name of collections) {
    colMap[name] = readLsArray(name);
  }
  snapshot.collections = colMap;
  return snapshot;
}
