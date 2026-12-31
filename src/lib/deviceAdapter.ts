import { saveLocalDevice, saveLocalRecord } from './localStore';
import { DeviceChannel } from '../types/iot';

export function createCommandId(): string {
  const random = crypto.getRandomValues(new Uint32Array(2));
  return `CMD-${random[0].toString(16).toUpperCase()}${random[1].toString(16).toUpperCase()}`;
}

export function createAntiReplayNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function dispatchLocalCommand(params: {
  ownerId: string;
  deviceId: string;
  channelIndex?: number;
  action: string;
  value?: string;
  source: 'manual' | 'voice' | 'schedule' | 'scene' | 'api';
}): Promise<string> {
  const commandId = createCommandId();
  const nonce = createAntiReplayNonce();
  await saveLocalRecord(
    'device_commands',
    {
      commandId,
      nonce,
      deviceId: params.deviceId,
      ownerId: params.ownerId,
      channelIndex: params.channelIndex ?? 0,
      action: params.action,
      value: params.value ?? '',
      source: params.source,
      status: 'queued_local',
    },
    commandId,
  );
  return commandId;
}

// Keep alias exported so any caller migrating from cloud naming works without breakage.
export const dispatchCloudCommand = dispatchLocalCommand;

export async function updateDeviceChannelsLocally(
  deviceDocId: string,
  channels: DeviceChannel[],
  existingDevice?: Record<string, unknown>,
): Promise<void> {
  await saveLocalDevice(
    {
      ...(existingDevice ?? {}),
      id: deviceDocId,
      device_id: (existingDevice?.device_id as string) || deviceDocId,
      channels,
    },
    deviceDocId,
  );
}

export const updateDeviceChannelsInFirestore = updateDeviceChannelsLocally;

export const UNIVERSAL_API_ENDPOINTS = [
  { method: 'GET', path: '/api/v1/device/info', description: 'Returns full universal Device Descriptor JSON.' },
  { method: 'GET', path: '/api/v1/device/capabilities', description: 'Lists hardware-reported capabilities & commands.' },
  { method: 'GET', path: '/api/v1/device/state', description: 'Returns live relay/dimmer/fan states and uptime.' },
  { method: 'GET', path: '/api/v1/device/channels', description: 'Returns configured channels array (1–16).' },
  { method: 'POST', path: '/api/v1/device/command', description: 'Executes anti-replay command with commandId + nonce.' },
  { method: 'GET', path: '/api/v1/device/status', description: 'Network RSSI, local Wi-Fi status, and heap diagnostics.' },
  { method: 'GET', path: '/api/v1/device/config', description: 'Reads active device_config.h runtime profile.' },
  { method: 'POST', path: '/api/v1/device/config', description: 'Updates runtime parameters with validation.' },
  { method: 'POST', path: '/api/v1/device/reset', description: 'Reboots device or enters AP provisioning mode.' },
  { method: 'GET', path: '/api/v1/device/ota/status', description: 'Reports current firmware version and OTA integrity state.' },
];
