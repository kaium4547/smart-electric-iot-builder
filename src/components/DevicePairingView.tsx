import React, { useState } from 'react';
import { z } from 'zod';
import { saveLocalDevice } from '../lib/localStore';
import { useAuth } from '../contexts/AuthContext';
import { DEFAULT_DEVICE_MODELS, PRODUCT_TYPES } from '../data/boardRegistry';
import { HomeRecord, RoomRecord } from '../types/iot';

const DescriptorSchema = z.object({
  protocol_version: z.string().min(1).max(16).default('1.0'),
  device_id: z.string().regex(/^[a-zA-Z0-9_-]+$/).min(3).max(64),
  brand: z.string().min(1).max(64).default('Smart Electric Home'),
  model: z.string().min(1).max(40),
  device_type: z.string().min(1).max(48),
  board_type: z.string().min(1).max(48).default('ESP32-S3 N16R8'),
  hardware_version: z.string().min(1).max(32).default('rev2.0'),
  firmware_version: z.string().min(1).max(32).default('1.0.0'),
  channel_count: z.number().int().min(0).max(16),
  capabilities: z.array(z.string()).max(20),
  supported_commands: z.array(z.string()).max(20).optional(),
});

const SAMPLE_DESCRIPTOR = JSON.stringify(
  {
    protocol_version: '1.0',
    device_id: 'SES-104920',
    brand: 'Smart Electric Home',
    model: 'SES-SW04',
    device_type: 'smart_switch',
    board_type: 'ESP32-S3 N16R8',
    hardware_version: 'rev2.0',
    firmware_version: '1.0.0',
    channel_count: 4,
    capabilities: ['relay', 'manual_control', 'timer', 'schedule', 'offline_control', 'ota'],
    supported_commands: ['set_power', 'toggle', 'set_timer', 'get_state'],
  },
  null,
  2,
);

export function DevicePairingView({
  homes,
  rooms,
  onPaired,
}: {
  homes: HomeRecord[];
  rooms: RoomRecord[];
  onPaired: () => Promise<void>;
}) {
  const { user } = useAuth();
  const [deviceName, setDeviceName] = useState('Living Room Switch');
  const [homeId, setHomeId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [localIp, setLocalIp] = useState('');
  const [descriptorText, setDescriptorText] = useState(SAMPLE_DESCRIPTOR);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const webSerialSupported = typeof navigator !== 'undefined' && 'serial' in navigator;

  const loadTemplateFromModel = (modelCode: string) => {
    const model = DEFAULT_DEVICE_MODELS.find((m) => m.modelCode === modelCode);
    if (!model) return;
    const product = PRODUCT_TYPES.find((p) => p.id === model.productType) ?? PRODUCT_TYPES[0];
    const rand = Math.floor(100000 + Math.random() * 899999);
    setDeviceName(model.name);
    setDescriptorText(
      JSON.stringify(
        {
          protocol_version: '1.0',
          device_id: `SES-${rand}`,
          brand: 'Smart Electric Home',
          model: model.modelCode,
          device_type: product.deviceType,
          board_type: model.recommendedBoard === 'esp32-s3-n16r8' ? 'ESP32-S3 N16R8' : 'ESP32-C3 Super Mini',
          hardware_version: model.hardwareRevision,
          firmware_version: '1.0.0',
          channel_count: model.channelCount,
          capabilities: product.defaultCapabilities,
          supported_commands: product.defaultCommands,
        },
        null,
        2,
      ),
    );
  };

  const handlePair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setFeedback(null);
    setBusy(true);
    try {
      const parsed = DescriptorSchema.parse(JSON.parse(descriptorText));
      const channels = Array.from({ length: parsed.channel_count }, (_, idx) => ({
        index: idx,
        name: `Channel ${idx + 1}`,
        state: false,
      }));
      await saveLocalDevice(
        {
          device_id: parsed.device_id,
          ownerId: user.uid,
          homeId: homeId || homes[0]?.id || '',
          roomId: roomId || '',
          name: deviceName.trim().slice(0, 80) || parsed.model,
          brand: parsed.brand,
          model: parsed.model,
          device_type: parsed.device_type,
          board_type: parsed.board_type,
          hardware_version: parsed.hardware_version,
          firmware_version: parsed.firmware_version,
          protocol_version: parsed.protocol_version,
          channel_count: parsed.channel_count,
          connection_mode: localIp.trim() ? 'local' : 'offline',
          local_ip: localIp.trim().slice(0, 45),
          status: 'provisioning',
          capabilities: parsed.capabilities,
          supported_commands: parsed.supported_commands || ['set_power', 'get_state'],
          channels,
        },
        parsed.device_id,
      );
      await onPaired();
      setFeedback({ type: 'ok', text: `Paired ${parsed.device_id} (${parsed.channel_count} channels) in local workspace.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Invalid Device Descriptor JSON.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Device Pairing &amp; Flashing Readiness</h2>
        <p className="text-sm text-slate-500">Register an ESP32 device using its Universal Device Descriptor JSON. Interfaces generate dynamically from channel_count.</p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handlePair} className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Pair via Device Descriptor</h3>
            <select
              onChange={(e) => loadTemplateFromModel(e.target.value)}
              defaultValue=""
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="" disabled>Load model descriptor...</option>
              {DEFAULT_DEVICE_MODELS.map((m) => (
                <option key={m.modelCode} value={m.modelCode}>{m.modelCode} ({m.channelCount} ch)</option>
              ))}
            </select>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <input value={deviceName} onChange={(e) => setDeviceName(e.target.value)} placeholder="Friendly device name" className="px-3 py-2 text-xs border border-slate-300 rounded-md" required />
            <input value={localIp} onChange={(e) => setLocalIp(e.target.value)} placeholder="Optional LAN IP (e.g., 192.168.1.42)" className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-md" />
            <select value={homeId} onChange={(e) => setHomeId(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
              <option value="">Default home</option>
              {homes.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
            <select value={roomId} onChange={(e) => setRoomId(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
              <option value="">No room assigned</option>
              {rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </div>

          <textarea
            value={descriptorText}
            onChange={(e) => setDescriptorText(e.target.value)}
            rows={13}
            className="w-full p-3 text-xs font-mono bg-slate-950 text-slate-100 rounded-md border border-slate-800"
          />

          {feedback && (
            <div className={`p-3 rounded-md border text-xs ${feedback.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
              {feedback.text}
            </div>
          )}

          <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-medium text-white bg-sky-700 rounded-md hover:bg-sky-800 disabled:opacity-50 cursor-pointer">
            {busy ? 'Pairing...' : 'Pair Device to Account'}
          </button>
        </form>

        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2 text-xs text-slate-600">
            <h3 className="text-sm font-semibold text-slate-900">USB Serial Flashing</h3>
            <p>
              Browser Web Serial API:{' '}
              <strong className={webSerialSupported ? 'text-emerald-700' : 'text-amber-700'}>
                {webSerialSupported ? 'Available in this browser' : 'Not supported in this browser'}
              </strong>
            </p>
            <p>
              Desktop Chrome/Edge can flash compiled <code className="font-mono">.bin</code> files from your external CI worker. On Android, use the planned native Capacitor USB-OTG module.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2 text-xs text-slate-600">
            <h3 className="text-sm font-semibold text-slate-900">Offline &amp; AP Provisioning</h3>
            <p>Devices boot into SoftAP setup mode (<code className="font-mono">SES-SETUP-XXXX</code>) when unconfigured. Physical relay controls and local timers always run offline without cloud access.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
