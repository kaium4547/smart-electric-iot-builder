import React, { useState } from 'react';
import { deleteLocalRecord, saveLocalRecord } from '../lib/localStore';
import { useAuth } from '../contexts/AuthContext';
import { UNIVERSAL_API_ENDPOINTS } from '../lib/deviceAdapter';
import {
  AutomationSceneRecord,
  DeviceCommandRecord,
  ScheduleRecord,
  UniversalDevice,
} from '../types/iot';

export function LocalControlView() {
  const [endpoint, setEndpoint] = useState('/api/v1/device/info');
  const [hostIp, setHostIp] = useState('http://192.168.1.50');
  const [note, setNote] = useState('');

  const handleTest = (e: React.FormEvent) => {
    e.preventDefault();
    setNote(`Ready to request ${hostIp}${endpoint} directly from your LAN browser. HTTPS web previews block insecure HTTP LAN requests unless accessed locally or over the Android Capacitor app.`);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Local Control &amp; Universal Device API</h2>
        <p className="text-sm text-slate-500">Shared HTTP and WebSocket REST contract implemented across all Smart Electric Home ESP32 firmware.</p>
      </div>

      <form onSubmit={handleTest} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div className="grid sm:grid-cols-3 gap-3">
          <input value={hostIp} onChange={(e) => setHostIp(e.target.value)} className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-md" placeholder="http://192.168.1.50" />
          <select value={endpoint} onChange={(e) => setEndpoint(e.target.value)} className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-md bg-white">
            {UNIVERSAL_API_ENDPOINTS.map((ep) => (
              <option key={`${ep.method}-${ep.path}`} value={ep.path}>{ep.method} {ep.path}</option>
            ))}
          </select>
          <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer">
            Inspect Request
          </button>
        </div>
        {note && <p className="text-xs text-slate-600">{note}</p>}
      </form>

      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
            <tr>
              <th className="py-3 px-4 font-medium">Method</th>
              <th className="py-3 px-4 font-medium">Endpoint</th>
              <th className="py-3 px-4 font-medium">Purpose</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {UNIVERSAL_API_ENDPOINTS.map((ep) => (
              <tr key={`${ep.method}-${ep.path}`} className="hover:bg-slate-50">
                <td className="py-3 px-4 font-mono font-semibold text-sky-700">{ep.method}</td>
                <td className="py-3 px-4 font-mono text-slate-900">{ep.path}</td>
                <td className="py-3 px-4 text-slate-600">{ep.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function CloudControlView({ commands, loading }: { commands: DeviceCommandRecord[]; loading: boolean }) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Cloud Control &amp; Anti-Replay Queue</h2>
        <p className="text-sm text-slate-500">Every remote command includes a unique commandId and cryptographic nonce ready for MQTT over TLS relay.</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-5 text-xs text-slate-600 space-y-1 font-mono">
        <p className="text-slate-900 font-semibold font-sans text-sm mb-2">MQTT over TLS Topic Convention</p>
        <p>Command: ses/v1/&#123;ownerId&#125;/&#123;deviceId&#125;/cmd</p>
        <p>State:   ses/v1/&#123;ownerId&#125;/&#123;deviceId&#125;/state</p>
        <p>LWT:     ses/v1/&#123;ownerId&#125;/&#123;deviceId&#125;/availability</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
            <tr>
              <th className="py-3 px-4 font-medium">Command ID</th>
              <th className="py-3 px-4 font-medium">Device</th>
              <th className="py-3 px-4 font-medium">Action</th>
              <th className="py-3 px-4 font-medium">Source</th>
              <th className="py-3 px-4 font-medium">Nonce</th>
              <th className="py-3 px-4 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={6} className="py-8 text-center text-slate-500">Loading commands...</td></tr>
            ) : commands.length === 0 ? (
              <tr><td colSpan={6} className="py-8 text-center text-slate-500">No cloud commands dispatched yet. Toggle a channel in Device Manager to enqueue an anti-replay command.</td></tr>
            ) : (
              commands.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono text-slate-900">{c.commandId}</td>
                  <td className="py-3 px-4 font-mono text-slate-600">{c.deviceId}</td>
                  <td className="py-3 px-4 font-mono text-slate-800">{c.action}{c.value ? ` (${c.value})` : ''}</td>
                  <td className="py-3 px-4 capitalize text-slate-600">{c.source}</td>
                  <td className="py-3 px-4 font-mono text-slate-500">{c.nonce.slice(0, 12)}...</td>
                  <td className="py-3 px-4 capitalize text-slate-700">{c.status.replace('_', ' ')}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AutomationView({
  devices,
  schedules,
  scenes,
  onRefresh,
}: {
  devices: UniversalDevice[];
  schedules: ScheduleRecord[];
  scenes: AutomationSceneRecord[];
  onRefresh: () => Promise<void>;
}) {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [deviceId, setDeviceId] = useState('');
  const [time, setTime] = useState('18:30');
  const [action, setAction] = useState('power_on');
  const [sceneName, setSceneName] = useState('');

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetDevice = deviceId || devices[0]?.device_id;
    if (!targetDevice || !name.trim()) return;
    await saveLocalRecord('schedules', {
      ownerId: user.uid,
      deviceId: targetDevice,
      name: name.trim().slice(0, 80),
      channelIndex: 0,
      action,
      time,
      days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      enabled: true,
    });
    setName('');
    await onRefresh();
  };

  const handleToggleSchedule = async (s: ScheduleRecord) => {
    await saveLocalRecord('schedules', { ...s, enabled: !s.enabled }, s.id);
    await onRefresh();
  };

  const handleCreateScene = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sceneName.trim()) return;
    await saveLocalRecord('automation_scenes', {
      ownerId: user.uid,
      name: sceneName.trim().slice(0, 80),
      description: 'Multi-device local automation scene',
      actions: devices.slice(0, 3).map((d) => ({
        deviceId: d.device_id,
        channelIndex: 0,
        action: 'power_off',
      })),
    });
    setSceneName('');
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">Recurring Schedules &amp; Timers</h3>
          <form onSubmit={handleCreateSchedule} className="space-y-3">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Schedule name (e.g., Sunset Lights)" className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" required />
            <div className="grid grid-cols-3 gap-2">
              <select value={deviceId || devices[0]?.device_id || ''} onChange={(e) => setDeviceId(e.target.value)} className="px-2.5 py-2 text-xs border border-slate-300 rounded-md bg-white">
                {devices.length === 0 ? <option value="">No device</option> : devices.map((d) => <option key={d.id} value={d.device_id}>{d.name}</option>)}
              </select>
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-md" />
              <select value={action} onChange={(e) => setAction(e.target.value)} className="px-2.5 py-2 text-xs border border-slate-300 rounded-md bg-white">
                <option value="power_on">Turn ON</option>
                <option value="power_off">Turn OFF</option>
              </select>
            </div>
            <button type="submit" disabled={devices.length === 0} className="px-3 py-2 text-xs font-medium text-white bg-sky-700 rounded-md hover:bg-sky-800 disabled:opacity-40 cursor-pointer">
              Save Schedule
            </button>
          </form>

          <div className="divide-y divide-slate-100 pt-2">
            {schedules.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">No schedules created yet.</p>
            ) : (
              schedules.map((s) => (
                <div key={s.id} className="py-2.5 flex items-center justify-between text-xs gap-3">
                  <div>
                    <p className="font-medium text-slate-900">{s.name}</p>
                    <p className="font-mono text-slate-500">{s.time} · {s.deviceId} · {s.action}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => void handleToggleSchedule(s)} className={`px-2.5 py-1 rounded text-xs cursor-pointer ${s.enabled ? 'bg-sky-700 text-white' : 'bg-slate-100 text-slate-600'}`}>
                      {s.enabled ? 'Enabled' : 'Paused'}
                    </button>
                    <button type="button" onClick={() => void deleteLocalRecord('schedules', s.id).then(onRefresh)} className="text-red-700 hover:underline cursor-pointer">
                      Delete
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">Automation Scenes</h3>
          <form onSubmit={handleCreateScene} className="flex gap-2">
            <input value={sceneName} onChange={(e) => setSceneName(e.target.value)} placeholder="Scene name (e.g., Goodnight)" className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md" required />
            <button type="submit" className="px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer">
              Add Scene
            </button>
          </form>
          <div className="divide-y divide-slate-100 pt-2">
            {scenes.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">No scenes configured yet.</p>
            ) : (
              scenes.map((sc) => (
                <div key={sc.id} className="py-2.5 flex items-center justify-between text-xs gap-2">
                  <div>
                    <p className="font-medium text-slate-900">{sc.name}</p>
                    <p className="text-slate-500">{sc.actions.length} linked device action(s)</p>
                  </div>
                  <button type="button" onClick={() => void deleteLocalRecord('automation_scenes', sc.id).then(onRefresh)} className="text-red-700 hover:underline cursor-pointer">
                    Delete
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
