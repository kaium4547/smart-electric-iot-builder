import React, { useMemo, useState } from 'react';
import { Cpu, HardDrive, Plus, RefreshCw, Trash2, Wifi } from 'lucide-react';
import { MCU_COMPATIBILITY_REGISTRY } from '../data/mcuCompatibilityRegistry';
import { deleteLocalDevice, saveLocalDevice } from '../lib/localStore';
import { FirmwareBuildRecord, UniversalDevice } from '../types/iot';

interface OfflineDeviceManagerViewProps {
  devices: UniversalDevice[];
  builds: FirmwareBuildRecord[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

export function OfflineDeviceManagerView({
  devices,
  builds,
  loading,
  onRefresh,
}: OfflineDeviceManagerViewProps) {
  const [deviceId, setDeviceId] = useState('ESP32S3-PROTOTYPE-01');
  const [name, setName] = useState('4-Relay Prototype');
  const [boardProfileId, setBoardProfileId] = useState('esp32-s3-n16r8-board');
  const [firmwareVersion, setFirmwareVersion] = useState('0.1.0');
  const [channelCount, setChannelCount] = useState(4);
  const [localIp, setLocalIp] = useState('');
  const [mdnsHostname, setMdnsHostname] = useState('smart-electric-01.local');
  const [pinSummary, setPinSummary] = useState('Relays: GPIO4-7 (proposed safer), Buttons: GPIO10-13, LED: GPIO21');
  const [notice, setNotice] = useState<string | null>(null);
  const [probeUrl, setProbeUrl] = useState('');
  const [probeResult, setProbeResult] = useState<string | null>(null);

  const selectedBoard = useMemo(
    () => MCU_COMPATIBILITY_REGISTRY.find((b) => b.id === boardProfileId) ?? null,
    [boardProfileId],
  );

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = deviceId.trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanId) return;
    await saveLocalDevice(
      {
        device_id: cleanId,
        name: name.trim() || cleanId,
        mcuModel: selectedBoard?.buildTarget.chipTarget || 'esp32s3',
        boardProfileId,
        board_type: selectedBoard?.name || boardProfileId,
        firmware_version: firmwareVersion.trim() || '0.1.0',
        firmwareVersion: firmwareVersion.trim() || '0.1.0',
        channel_count: channelCount,
        channelCount,
        connection_mode: 'offline',
        connectionStatus: localIp.trim() ? 'configured_lan' : 'offline',
        localIp: localIp.trim() || null,
        local_ip: localIp.trim(),
        mdnsHostname: mdnsHostname.trim() || null,
        pinSummary: pinSummary.trim(),
        lastSeenAt: null,
        status: 'offline',
        capabilities: ['relay', 'manual_control', 'offline_control', 'local_http'],
        supported_commands: ['set_power', 'toggle', 'get_state'],
        channels: Array.from({ length: Math.max(0, Math.min(16, channelCount)) }, (_, i) => ({
          index: i,
          name: `Relay ${i + 1}`,
          state: false,
        })),
      },
      cleanId,
    );
    setNotice(`Saved "${cleanId}" to local device inventory (SQLite when connected, browser offline storage otherwise).`);
    await onRefresh();
  };

  const handleProbeLocalDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = probeUrl.trim().replace(/\/+$/, '');
    if (!trimmed) return;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setProbeResult('Only http:// or https:// local LAN addresses are allowed.');
        return;
      }
      setProbeResult(`Checking ${parsed.origin}/api/v1/device/info ...`);
      const controller = new AbortController();
      const t = globalThis.setTimeout(() => controller.abort(), 3500);
      try {
        const res = await fetch(`${parsed.origin}/api/v1/device/info`, { signal: controller.signal });
        if (!res.ok) {
          setProbeResult(`Device responded HTTP ${res.status}. Verify firmware local HTTP server.`);
        } else {
          const text = await res.text();
          setProbeResult(`Device reachable! Response: ${text.slice(0, 240)}`);
        }
      } finally {
        globalThis.clearTimeout(t);
      }
    } catch {
      setProbeResult(
        'Could not reach device directly from this browser. Confirm device power, Wi-Fi LAN IP, or open the app locally over http://127.0.0.1.',
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              <HardDrive className="w-5 h-5 text-sky-700" />
              Offline Local Device Manager
            </h2>
            <p className="text-xs text-slate-600">
              Manage local ESP devices with zero cloud dependency. Physical buttons and relays continue operating without internet access.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
        {notice && (
          <div className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded">
            {notice}
          </div>
        )}
      </div>

      {/* Add Local Device */}
      <form onSubmit={(e) => void handleRegister(e)} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
        <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
          <Plus className="w-4 h-4 text-sky-700" />
          Register Local Device Profile
        </h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input value={deviceId} onChange={(e) => setDeviceId(e.target.value)} placeholder="Device ID" className="px-3 py-2 border border-slate-300 rounded-md font-mono" required />
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Display Name" className="px-3 py-2 border border-slate-300 rounded-md" required />
          <select value={boardProfileId} onChange={(e) => setBoardProfileId(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-md bg-white">
            {MCU_COMPATIBILITY_REGISTRY.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          <input value={firmwareVersion} onChange={(e) => setFirmwareVersion(e.target.value)} placeholder="Firmware Version" className="px-3 py-2 border border-slate-300 rounded-md font-mono" />
          <input type="number" min={0} max={16} value={channelCount} onChange={(e) => setChannelCount(Number(e.target.value))} placeholder="Channels" className="px-3 py-2 border border-slate-300 rounded-md font-mono" />
          <input value={localIp} onChange={(e) => setLocalIp(e.target.value)} placeholder="Optional LAN IP (192.168.1.x)" className="px-3 py-2 border border-slate-300 rounded-md font-mono" />
          <input value={mdnsHostname} onChange={(e) => setMdnsHostname(e.target.value)} placeholder="mDNS (device.local)" className="px-3 py-2 border border-slate-300 rounded-md font-mono" />
          <button type="submit" className="px-3 py-2 font-medium bg-sky-700 text-white rounded-md hover:bg-sky-800 cursor-pointer">
            Save Device
          </button>
        </div>
        <input value={pinSummary} onChange={(e) => setPinSummary(e.target.value)} placeholder="Pin assignment summary" className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono text-[11px]" />
      </form>

      {/* Local HTTP / mDNS / SoftAP Check */}
      <div className="grid lg:grid-cols-2 gap-6">
        <form onSubmit={(e) => void handleProbeLocalDevice(e)} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Wifi className="w-4 h-4 text-sky-700" />
            Direct LAN HTTP Device Check
          </h3>
          <div className="flex gap-2">
            <input
              value={probeUrl}
              onChange={(e) => setProbeUrl(e.target.value)}
              placeholder="http://192.168.1.50 or http://smart-electric-01.local"
              className="flex-1 px-3 py-2 border border-slate-300 rounded-md font-mono"
            />
            <button type="submit" className="px-3 py-2 font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 cursor-pointer">
              Ping LAN
            </button>
          </div>
          {probeResult && <p className="font-mono text-[11px] text-slate-700 break-all">{probeResult}</p>}
        </form>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2 text-xs text-slate-600">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Cpu className="w-4 h-4 text-sky-700" />
            ESP32 SoftAP Provisioning &amp; Offline Guarantee
          </h3>
          <ul className="list-disc pl-4 space-y-1">
            <li>When Wi-Fi is unconfigured, ESP32 firmware can open a local SoftAP hotspot (e.g., <code className="font-mono">SmartElectric-Setup</code>) at <code className="font-mono">http://192.168.4.1</code> for offline Wi-Fi entry.</li>
            <li>mDNS hostnames (<code className="font-mono">*.local</code>) resolve on LANs without DNS or internet.</li>
            <li>Physical button inputs (<code className="font-mono">INPUT_PULLUP</code>) and relay control operate locally even if Wi-Fi and router are completely off.</li>
          </ul>
        </div>
      </div>

      {/* Inventory Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <div className="px-5 py-3 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Saved Local Devices ({devices.length})</h3>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
            <tr>
              <th className="py-2.5 px-4 font-medium">Device ID / Name</th>
              <th className="py-2.5 px-4 font-medium">Board / MCU</th>
              <th className="py-2.5 px-4 font-medium">Firmware</th>
              <th className="py-2.5 px-4 font-medium">Channels</th>
              <th className="py-2.5 px-4 font-medium">LAN / mDNS</th>
              <th className="py-2.5 px-4 font-medium">Status</th>
              <th className="py-2.5 px-4 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={7} className="py-8 text-center text-slate-500">Loading local device inventory...</td></tr>
            ) : devices.length === 0 ? (
              <tr><td colSpan={7} className="py-8 text-center text-slate-500">No devices registered yet. Add your ESP32-S3 prototype above.</td></tr>
            ) : (
              devices.map((d) => {
                const raw = d as unknown as Record<string, unknown>;
                const fwVer = (raw.firmwareVersion as string) || d.firmware_version || '—';
                const mdns = (raw.mdnsHostname as string) || '';
                return (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <div className="font-mono font-semibold text-slate-900">{d.device_id}</div>
                      <div className="text-slate-600">{d.name}</div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">
                      <div>{d.board_type}</div>
                      <div className="font-mono text-[11px] text-slate-500">{(raw.mcuModel as string) || ''}</div>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">v{fwVer}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">{d.channel_count}</td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600">
                      <div>{d.local_ip || 'No IP'}</div>
                      {mdns && <div>{mdns}</div>}
                    </td>
                    <td className="py-2.5 px-4 capitalize text-slate-600">{d.status}</td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => void deleteLocalDevice(d.id).then(onRefresh)}
                        className="p-1 text-slate-400 hover:text-red-700 cursor-pointer"
                        title="Remove local device"
                      >
                        <Trash2 className="w-4 h-4 inline" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Upload / Build History Summary */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2 text-xs">
        <h3 className="text-sm font-semibold text-slate-900">Recorded Local Firmware Builds ({builds.length})</h3>
        {builds.length === 0 ? (
          <p className="text-slate-500">No build metadata recorded yet. Generate firmware in Hardware Configurator → Firmware.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {builds.slice(0, 8).map((b) => (
              <div key={b.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-slate-800">{b.model} · v{b.firmwareVersion} · {b.boardId}</span>
                <span className="text-slate-600 capitalize">{b.status.replace(/_/g, ' ')}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
