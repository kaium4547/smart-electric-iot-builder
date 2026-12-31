import { BOARD_PROFILES } from '../data/boardRegistry';

export function HardwareConfigView() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Validated Hardware Profiles</h2>
        <p className="text-sm text-slate-500">Official Smart Electric Home board definitions used by the universal firmware architecture.</p>
      </div>

      <div className="grid lg:grid-cols-2 gap-6 items-stretch">
        {Object.values(BOARD_PROFILES).map((board) => {
          const safeCount = board.pins.filter((p) => p.restriction === 'safe').length;
          const reservedCount = board.pins.filter((p) => p.restriction.includes('reserved')).length;
          return (
            <div key={board.id} className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
              <div className="aspect-[16/9] bg-slate-100 overflow-hidden">
                <img src={board.imagePath} alt={board.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              </div>
              <div className="p-6 space-y-4 flex-1">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">{board.name}</h3>
                  <p className="text-xs font-mono text-slate-500 mt-0.5">{board.mcuFamily}</p>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">{board.summary}</p>
                <dl className="grid grid-cols-2 gap-3 pt-4 border-t border-slate-100 text-xs">
                  <div>
                    <dt className="text-slate-500">PlatformIO Env</dt>
                    <dd className="mt-0.5 font-mono text-slate-900">{board.platformioEnv}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Memory</dt>
                    <dd className="mt-0.5 font-mono text-slate-900 tabular-nums">
                      {board.flashSizeMb}MB Flash / {board.psramSizeMb}MB PSRAM
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Default I2C Bus</dt>
                    <dd className="mt-0.5 font-mono text-slate-900">
                      SDA GPIO{board.defaultI2cSda} · SCL GPIO{board.defaultI2cScl}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Registry Breakdown</dt>
                    <dd className="mt-0.5 font-mono text-slate-900 tabular-nums">
                      {safeCount} safe · {reservedCount} reserved
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
