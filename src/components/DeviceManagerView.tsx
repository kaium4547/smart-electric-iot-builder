import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { deleteLocalDevice, deleteLocalRecord, saveLocalRecord } from '../lib/localStore';
import { useAuth } from '../contexts/AuthContext';
import { HomeRecord, RoomRecord, UniversalDevice } from '../types/iot';

interface DeviceManagerViewProps {
  devices: UniversalDevice[];
  homes: HomeRecord[];
  rooms: RoomRecord[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onToggleChannel: (device: UniversalDevice, channelIndex: number) => Promise<void>;
  onSetChannelLevel: (device: UniversalDevice, channelIndex: number, level: number) => Promise<void>;
}

export function DeviceManagerView({
  devices,
  homes,
  rooms,
  loading,
  onRefresh,
  onToggleChannel,
  onSetChannelLevel,
}: DeviceManagerViewProps) {
  const { user } = useAuth();
  const [homeName, setHomeName] = useState('');
  const [roomName, setRoomName] = useState('');
  const [selectedHomeId, setSelectedHomeId] = useState('');
  const [filterHome, setFilterHome] = useState('all');

  const handleAddHome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!homeName.trim()) return;
    await saveLocalRecord('homes', {
      ownerId: user.uid,
      name: homeName.trim().slice(0, 80),
      timezone: 'Asia/Dhaka',
    });
    setHomeName('');
    await onRefresh();
  };

  const handleAddRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetHomeId = selectedHomeId || homes[0]?.id;
    if (!targetHomeId || !roomName.trim()) return;
    await saveLocalRecord('rooms', {
      homeId: targetHomeId,
      ownerId: user.uid,
      name: roomName.trim().slice(0, 80),
    });
    setRoomName('');
    await onRefresh();
  };

  const handleDeleteDevice = async (device: UniversalDevice) => {
    await deleteLocalDevice(device.id);
    await deleteLocalRecord('device_configs', device.id);
    await onRefresh();
  };

  const visibleDevices =
    filterHome === 'all' ? devices : devices.filter((d) => d.homeId === filterHome);

  return (
    <div className="space-y-6">
      <div className="grid lg:grid-cols-2 gap-4">
        <form onSubmit={handleAddHome} className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-2">
          <input
            value={homeName}
            onChange={(e) => setHomeName(e.target.value)}
            placeholder="Add home (e.g., Dhaka Residence)"
            className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md"
            required
          />
          <button type="submit" className="px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer">
            Add Home
          </button>
        </form>

        <form onSubmit={handleAddRoom} className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-2">
          <select
            value={selectedHomeId || homes[0]?.id || ''}
            onChange={(e) => setSelectedHomeId(e.target.value)}
            disabled={homes.length === 0}
            className="px-2.5 py-2 text-xs border border-slate-300 rounded-md bg-white max-w-[140px]"
          >
            {homes.length === 0 ? (
              <option value="">No home</option>
            ) : (
              homes.map((h) => (
                <option key={h.id} value={h.id}>{h.name}</option>
              ))
            )}
          </select>
          <input
            value={roomName}
            onChange={(e) => setRoomName(e.target.value)}
            placeholder="Add room (e.g., Bedroom)"
            className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md"
            required
          />
          <button type="submit" disabled={homes.length === 0} className="px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer">
            Add Room
          </button>
        </form>
      </div>

      {homes.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md w-fit">
          <button
            type="button"
            onClick={() => setFilterHome('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer ${
              filterHome === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            All Homes ({devices.length})
          </button>
          {homes.map((h) => (
            <button
              key={h.id}
              type="button"
              onClick={() => setFilterHome(h.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer ${
                filterHome === h.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {h.name}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="h-32 bg-white border border-slate-200 rounded-lg animate-pulse" />
      ) : visibleDevices.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-500">
          No devices registered in this view. Open <strong>Device Pairing</strong> to import a Device Descriptor JSON.
        </div>
      ) : (
        <div className="space-y-4">
          {visibleDevices.map((device) => {
            const hasDimmer = device.capabilities.includes('dimmer') || device.capabilities.includes('brightness');
            const hasFanSpeed = device.capabilities.includes('fan_speed');
            const roomLabel = rooms.find((r) => r.id === device.roomId)?.name;

            return (
              <div key={device.id} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">{device.name}</h3>
                    <p className="text-xs text-slate-500 font-mono">
                      {device.device_id} · {device.model} · {device.board_type} · {device.channel_count} ch
                      {roomLabel ? ` · ${roomLabel}` : ''}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Capabilities: {device.capabilities.join(', ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <span className="text-slate-600 capitalize">{device.status}</span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteDevice(device)}
                      className="p-1.5 text-slate-400 hover:text-red-700 rounded cursor-pointer"
                      title="Remove device"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
                  {device.channels.map((ch) => (
                    <div key={ch.index} className="border border-slate-200 rounded-md p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-800 truncate">{ch.name}</span>
                        <button
                          type="button"
                          onClick={() => void onToggleChannel(device, ch.index)}
                          className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                            ch.state ? 'bg-sky-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {ch.state ? 'ON' : 'OFF'}
                        </button>
                      </div>
                      {hasDimmer && (
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={ch.level ?? (ch.state ? 100 : 0)}
                          onChange={(e) => void onSetChannelLevel(device, ch.index, Number(e.target.value))}
                          className="w-full accent-sky-700"
                        />
                      )}
                      {hasFanSpeed && (
                        <div className="flex items-center gap-1">
                          {[0, 1, 2, 3, 4, 5].map((spd) => (
                            <button
                              key={spd}
                              type="button"
                              onClick={() => void onSetChannelLevel(device, ch.index, spd)}
                              className={`flex-1 py-1 text-xs font-mono rounded cursor-pointer ${
                                (ch.level ?? 0) === spd ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {spd}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
