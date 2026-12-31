/**
 * Unified local JSON workspace storage adapter for Smart Electric Studio.
 *
 * Works seamlessly across:
 * 1. Tauri Desktop shell (invokes native Rust commands via window.__TAURI_INTERNALS__)
 * 2. Browser offline mode (localStorage + direct JSON file import/export)
 *
 * Zero Firebase, zero cloud databases, zero mandatory background servers.
 */

export type StudioRuntimeMode = 'tauri_desktop' | 'browser_offline';

export interface StudioRuntimeInfo {
  mode: StudioRuntimeMode;
  os: string;
  tauri_version: string | null;
  pio_available: boolean;
  esptool_available: boolean;
  serial_bridge: 'native_rust' | 'web_serial_or_agent';
}

interface TauriInternalsLike {
  invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

function getTauriInvoke(): (<T>(cmd: string, args?: Record<string, unknown>) => Promise<T>) | null {
  if (typeof window === 'undefined') return null;
  const internals = (window as unknown as { __TAURI_INTERNALS__?: TauriInternalsLike }).__TAURI_INTERNALS__;
  return typeof internals?.invoke === 'function' ? internals.invoke : null;
}

export function detectStudioRuntime(): StudioRuntimeMode {
  return getTauriInvoke() ? 'tauri_desktop' : 'browser_offline';
}

export async function getStudioRuntimeInfo(): Promise<StudioRuntimeInfo> {
  const invoke = getTauriInvoke();
  if (invoke) {
    try {
      const info = await invoke<StudioRuntimeInfo>('studio_health');
      return { ...info, mode: 'tauri_desktop' };
    } catch {
      // Fallback safely if command failed
    }
  }
  return {
    mode: 'browser_offline',
    os: typeof navigator !== 'undefined' ? navigator.platform || 'Browser' : 'Node',
    tauri_version: null,
    pio_available: false,
    esptool_available: false,
    serial_bridge: 'web_serial_or_agent',
  };
}

export async function listNativeSerialPorts(): Promise<Array<{ port: string; description: string }>> {
  const invoke = getTauriInvoke();
  if (!invoke) return [];
  try {
    return await invoke<Array<{ port: string; description: string }>>('list_serial_ports');
  } catch {
    return [];
  }
}

const STUDIO_LS_PREFIX = 'ses_studio_v1_';

function hasLocalStorage(): boolean {
  try {
    return typeof globalThis.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export async function saveStudioJson<T>(key: string, value: T): Promise<void> {
  const safeKey = key.replace(/[^a-zA-Z0-9._-]/g, '_');
  const serialized = JSON.stringify(value, null, 2);

  const invoke = getTauriInvoke();
  if (invoke) {
    try {
      await invoke('save_project_json', { filename: `${safeKey}.json`, content: serialized });
      return;
    } catch {
      // Fallback to browser cache if desktop write fails
    }
  }

  if (hasLocalStorage()) {
    try {
      globalThis.localStorage.setItem(`${STUDIO_LS_PREFIX}${safeKey}`, serialized);
    } catch {
      // Ignore quota errors gracefully
    }
  }
}

export async function loadStudioJson<T>(key: string): Promise<T | null> {
  const safeKey = key.replace(/[^a-zA-Z0-9._-]/g, '_');
  const invoke = getTauriInvoke();
  if (invoke) {
    try {
      const content = await invoke<string | null>('load_project_json', { filename: `${safeKey}.json` });
      if (content) return JSON.parse(content) as T;
    } catch {
      // Fallback cleanly
    }
  }

  if (!hasLocalStorage()) return null;
  try {
    const raw = globalThis.localStorage.getItem(`${STUDIO_LS_PREFIX}${safeKey}`);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function triggerFileDownload(filename: string, content: Blob | string, mimeType = 'application/json'): void {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
