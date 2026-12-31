export type IntegrationStatus =
  | 'not_configured'
  | 'configured'
  | 'connected'
  | 'connection_failed';

export interface IntegrationDescriptor {
  id: 'local_sqlite_agent' | 'platformio_cli' | 'esptool_usb' | 'external_artifact_host' | 'mqtt_broker';
  name: string;
  scope: 'local_only' | 'client_public' | 'server_private';
  required: boolean;
  envVars: string[];
  status: IntegrationStatus;
  detail: string;
  setupHint: string;
}

const PLACEHOLDER_PATTERNS = [
  /^MY_/i,
  /^YOUR_/i,
  /^REPLACE_/i,
  /^TODO/i,
  /^<.*>$/,
  /example\.com/i,
  /changeme/i,
];

export function readPublicEnv(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (PLACEHOLDER_PATTERNS.some((re) => re.test(trimmed))) return '';
  return trimmed;
}

export function getExternalArtifactBaseUrl(): string {
  const url = readPublicEnv(import.meta.env.VITE_EXTERNAL_ARTIFACT_BASE_URL);
  if (!url) return '';
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.toString().replace(/\/$/, '') : '';
  } catch {
    return '';
  }
}

export function validateExternalArtifactConfig(): {
  status: IntegrationStatus;
  detail: string;
} {
  const raw = readPublicEnv(import.meta.env.VITE_EXTERNAL_ARTIFACT_BASE_URL);
  if (!raw) {
    return {
      status: 'not_configured',
      detail: 'Optional. Not required in local-first offline mode.',
    };
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') {
      return {
        status: 'connection_failed',
        detail: 'VITE_EXTERNAL_ARTIFACT_BASE_URL must use https://.',
      };
    }
    return {
      status: 'configured',
      detail: `Optional HTTPS host configured (${parsed.host}).`,
    };
  } catch {
    return {
      status: 'connection_failed',
      detail: 'VITE_EXTERNAL_ARTIFACT_BASE_URL is not a valid URL.',
    };
  }
}

export function getInitialIntegrations(): IntegrationDescriptor[] {
  const artifact = validateExternalArtifactConfig();

  return [
    {
      id: 'local_sqlite_agent',
      name: 'Local Device Agent & SQLite Database',
      scope: 'local_only',
      required: false,
      envVars: [],
      status: 'not_configured',
      detail: 'Connects to 127.0.0.1:17842 (data/smart_electric_iot.db). Browser offline storage works automatically when disconnected.',
      setupHint: 'Run local-agent/install_local.bat then start_local.bat and paste the session token.',
    },
    {
      id: 'platformio_cli',
      name: 'Local PlatformIO CLI Compiler',
      scope: 'local_only',
      required: false,
      envVars: [],
      status: 'not_configured',
      detail: 'Optional local compiler for building ESP8266/ESP32 .bin binaries offline.',
      setupHint: 'Install via local-agent/install_local.bat and verify with check_environment.bat.',
    },
    {
      id: 'esptool_usb',
      name: 'Local esptool USB Flasher',
      scope: 'local_only',
      required: false,
      envVars: [],
      status: 'not_configured',
      detail: 'Used by Local Device Agent for silicon identification, flashing, and verification over COM ports.',
      setupHint: 'Installed inside local-agent/.venv by install_local.bat.',
    },
    {
      id: 'external_artifact_host',
      name: 'External Firmware Host (Optional)',
      scope: 'client_public',
      required: false,
      envVars: ['VITE_EXTERNAL_ARTIFACT_BASE_URL'],
      status: artifact.status,
      detail: artifact.detail,
      setupHint: 'Not needed for local-first offline work; firmware binaries are kept on local disk.',
    },
    {
      id: 'mqtt_broker',
      name: 'Local/Private MQTT Broker (Optional)',
      scope: 'server_private',
      required: false,
      envVars: ['MQTT_BROKER_URL', 'MQTT_USERNAME', 'MQTT_PASSWORD'],
      status: 'not_configured',
      detail: 'Not required. Local HTTP/WebSocket control and physical buttons work offline without MQTT.',
      setupHint: 'Optionally install Mosquitto on your local LAN later.',
    },
  ];
}

export const INTEGRATION_STATUS_LABELS: Record<IntegrationStatus, string> = {
  not_configured: 'Not Configured',
  configured: 'Configured',
  connected: 'Connected',
  connection_failed: 'Connection Failed',
};
