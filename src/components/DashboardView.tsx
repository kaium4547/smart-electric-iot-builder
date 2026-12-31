import { ArrowRight } from 'lucide-react';
import { AppRoute, FirmwareBuildRecord, HomeRecord, UniversalDevice } from '../types/iot';
import { BOARD_PROFILES } from '../data/boardRegistry';

interface DashboardViewProps {
  devices: UniversalDevice[];
  homes: HomeRecord[];
  builds: FirmwareBuildRecord[];
  loading: boolean;
  onNavigate: (route: AppRoute) => void;
  onToggleChannel: (device: UniversalDevice, channelIndex: number) => Promise<void>;
}

export function DashboardView({
  devices,
  homes,
  builds,
  loading,
  onNavigate,
  onToggleChannel,
}: DashboardViewProps) {
  const totalChannels = devices.reduce((sum, d) => sum + d.channel_count, 0);
  const onlineCount = devices.filter((d) => d.status === 'online').length;
  const activeBuilds = builds.filter((b) => b.status === 'queued_external_worker' || b.status === 'compiling').length;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Paired Devices</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 tabular-nums">
            {loading ? '—' : devices.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">{onlineCount} reporting online</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Managed Channels</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 tabular-nums">
            {loading ? '—' : totalChannels}
          </p>
          <p className="mt-1 text-xs text-slate-500">Descriptor-driven 1–16 ch</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Smart Homes</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 tabular-nums">
            {loading ? '—' : homes.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Multi-room ownership</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Queued Builds</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 tabular-nums">
            {loading ? '—' : activeBuilds}
          </p>
          <p className="mt-1 text-xs text-slate-500">PlatformIO CI worker</p>
        </div>
      </div>

      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Universal MCU Families</h2>
            <p className="text-sm text-slate-500">One validated firmware core per board family with hardware profile configs.</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('firmware-builder')}
            className="flex items-center gap-1.5 text-sm font-medium text-sky-700 hover:text-sky-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Open Firmware Builder</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid md:grid-cols-2 gap-6 items-stretch">
          {Object.values(BOARD_PROFILES).map((board) => (
            <div
              key={board.id}
              className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col"
            >
              <div className="aspect-[16/9] bg-slate-100 overflow-hidden">
                <img
                  src={board.imagePath}
                  alt={board.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-base font-semibold text-slate-900">{board.name}</h3>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      {board.flashSizeMb}MB Flash{board.psramSizeMb > 0 ? ` · ${board.psramSizeMb}MB PSRAM` : ''}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{board.summary}</p>
                </div>
                <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span>Direct safe max: {board.directSafeMaxChannels} ch · MCP23017 up to 16 ch</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('pin-manager')}
                    className="font-medium text-sky-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Inspect Pins
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Quick Device Control</h2>
            <p className="text-sm text-slate-500">Controls render dynamically from each device&apos;s reported channel count and capabilities.</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('device-pairing')}
            className="text-sm font-medium text-sky-700 hover:text-sky-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Pair Device
          </button>
        </div>

        {loading ? (
          <div className="grid md:grid-cols-2 gap-4">
            <div className="h-28 bg-white border border-slate-200 rounded-lg animate-pulse" />
            <div className="h-28 bg-white border border-slate-200 rounded-lg animate-pulse" />
          </div>
        ) : devices.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg p-8 text-center">
            <h3 className="text-base font-medium text-slate-900">No devices paired yet</h3>
            <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
              Pair a real Smart Electric Home ESP32 device by importing its Device Descriptor JSON or registering its serial number.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('device-pairing')}
              className="mt-4 px-4 py-2 text-sm font-medium text-white bg-sky-700 rounded-md hover:bg-sky-800 transition-colors cursor-pointer"
            >
              Pair First Device
            </button>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {devices.slice(0, 4).map((device) => (
              <div key={device.id} className="bg-white border border-slate-200 rounded-lg p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{device.name}</h3>
                    <p className="text-xs text-slate-500 font-mono">
                      {device.model} · {device.channel_count} ch · {device.connection_mode}
                    </p>
                  </div>
                  <span className="text-xs font-medium text-slate-600 capitalize">{device.status}</span>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {device.channels.slice(0, 8).map((ch) => (
                    <button
                      key={ch.index}
                      type="button"
                      onClick={() => void onToggleChannel(device, ch.index)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        ch.state
                          ? 'bg-sky-700 text-white border-sky-700'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {ch.name}: {ch.state ? 'ON' : 'OFF'}
                    </button>
                  ))}
                  {device.channels.length > 8 && (
                    <button
                      type="button"
                      onClick={() => onNavigate('device-manager')}
                      className="px-3 py-1.5 text-xs font-medium text-sky-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      +{device.channels.length - 8} more
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
