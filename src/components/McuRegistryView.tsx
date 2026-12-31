import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Cpu, Download, GitBranch, Plus, Search, ShieldCheck, Upload, X } from 'lucide-react';
import {
  MCU_COMPATIBILITY_REGISTRY,
  MCU_REGISTRY_DATA_VERSION,
  MCU_REGISTRY_SCHEMA_VERSION,
  MCU_REGISTRY_UPDATED_AT,
  McuBoardRegistryEntry,
  McuFamilyGroup,
  McuLevel,
  ValidationStatus,
} from '../data/mcuCompatibilityRegistry';
import {
  filterMcuRegistry,
  getRegistryCounts,
  getUsableOutputPins,
  LEVEL_LABELS,
  PIN_MAP_STATUS_LABELS,
  VALIDATION_STATUS_LABELS,
  validateRegistryIntegrity,
} from '../lib/mcuRegistrySchema';
import {
  CUSTOM_BOARDS_STORAGE_KEY,
  FUTURE_MCU_ROADMAP,
  createCustomBoardTemplate,
  exportCustomBoardsJson,
  getCascadeOptions,
  importCustomBoardsJson,
  mergeRegistryEntries,
  validateCustomBoardEntry,
} from '../lib/customBoardRegistry';
import { loadStudioJson, saveStudioJson, triggerFileDownload } from '../lib/studioStorage';

const STATUS_STYLES: Record<ValidationStatus, string> = {
  verified: 'text-emerald-700',
  partially_verified: 'text-amber-700',
  untested: 'text-slate-600',
  unsupported: 'text-red-700',
};

const ROLE_STYLES: Record<string, string> = {
  general_io: 'text-emerald-700',
  strapping: 'text-amber-700',
  rtc_wake: 'text-sky-700',
  input_only: 'text-slate-700',
  adc_only: 'text-slate-700',
  flash_reserved: 'text-red-700',
  psram_reserved: 'text-red-700',
  usb_native: 'text-red-700',
  uart0_boot: 'text-red-700',
};

type DetailTab = 'overview' | 'pinout' | 'build' | 'compatibility';
type PinFilter = 'all' | 'usable' | 'reserved' | 'strapping' | 'adc';

export function McuRegistryView({ lang = 'en' }: { lang?: 'en' | 'bn' }) {
  const [search, setSearch] = useState('');
  const [familyFilter, setFamilyFilter] = useState<'all' | McuFamilyGroup>('all');
  const [levelFilter, setLevelFilter] = useState<'all' | McuLevel>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ValidationStatus>('all');
  const [wirelessFilter, setWirelessFilter] = useState<'all' | 'wifi' | 'ble' | 'ieee802154' | 'no_wifi'>('all');
  const [usbFilter, setUsbFilter] = useState<'all' | 'native' | 'bridge' | 'none'>('all');
  const [detailTab, setDetailTab] = useState<DetailTab>('overview');
  const [pinFilter, setPinFilter] = useState<PinFilter>('all');
  const [selectedId, setSelectedId] = useState<string>('esp32-s3-n16r8-board');
  const [customBoards, setCustomBoards] = useState<McuBoardRegistryEntry[]>([]);
  const [showAddBoard, setShowAddBoard] = useState(false);
  const [newBoardName, setNewBoardName] = useState('');
  const [newBoardId, setNewBoardId] = useState('');
  const [newBoardFamily, setNewBoardFamily] = useState<McuFamilyGroup>('ESP32');
  const [newBoardMcu, setNewBoardMcu] = useState('ESP32-S3');
  const [newBoardRev, setNewBoardRev] = useState('Rev 1.0');
  const [newBoardRef, setNewBoardRef] = useState('');
  const [registryMsg, setRegistryMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [cascadeMcu, setCascadeMcu] = useState('');
  const [cascadeModule, setCascadeModule] = useState('all');
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void (async () => {
      const saved = await loadStudioJson<McuBoardRegistryEntry[]>(CUSTOM_BOARDS_STORAGE_KEY);
      if (Array.isArray(saved)) setCustomBoards(saved);
    })();
  }, []);

  const allEntries = useMemo(() => mergeRegistryEntries(customBoards), [customBoards]);
  const counts = useMemo(() => getRegistryCounts(allEntries), [allEntries]);
  const integrityIssues = useMemo(() => validateRegistryIntegrity(allEntries), [allEntries]);

  const cascade = useMemo(
    () =>
      getCascadeOptions(allEntries, {
        familyGroup: familyFilter === 'all' ? undefined : familyFilter,
        mcuModel: cascadeMcu || undefined,
        moduleId: cascadeModule,
        boardId: selectedId,
      }),
    [allEntries, familyFilter, cascadeMcu, cascadeModule, selectedId],
  );

  const filtered = useMemo(
    () =>
      filterMcuRegistry(allEntries, {
        search,
        familyGroup: familyFilter,
        level: levelFilter,
        validationStatus: statusFilter,
        wireless: wirelessFilter,
        usb: usbFilter,
      }),
    [allEntries, search, familyFilter, levelFilter, statusFilter, wirelessFilter, usbFilter],
  );

  const selected: McuBoardRegistryEntry = useMemo(() => {
    const byId = allEntries.find((x) => x.id === selectedId);
    if (byId) return byId;
    return filtered[0] || allEntries[0];
  }, [allEntries, selectedId, filtered]);

  const parentSilicon = selected.parentSiliconId
    ? allEntries.find((x) => x.id === selected.parentSiliconId)
    : undefined;
  const parentModule = selected.parentModuleId
    ? allEntries.find((x) => x.id === selected.parentModuleId)
    : undefined;
  const derivedEntries = useMemo(
    () =>
      allEntries.filter(
        (x) => x.parentSiliconId === selected.id || x.parentModuleId === selected.id,
      ),
    [allEntries, selected.id],
  );

  const handleAddCustomBoard = () => {
    const entry = createCustomBoardTemplate({
      id: newBoardId.trim() || newBoardName.trim(),
      name: newBoardName.trim(),
      familyGroup: newBoardFamily,
      mcuFamily: newBoardMcu,
      revision: newBoardRev,
      schematicRef: newBoardRef,
    });
    const check = validateCustomBoardEntry(entry);
    if (!check.valid) {
      setRegistryMsg({ tone: 'err', text: check.errors.join(' | ') });
      return;
    }
    if (allEntries.some((e) => e.id === entry.id)) {
      setRegistryMsg({ tone: 'err', text: `Board ID "${entry.id}" already exists.` });
      return;
    }
    const next = [...customBoards, entry];
    setCustomBoards(next);
    void saveStudioJson(CUSTOM_BOARDS_STORAGE_KEY, next);
    setSelectedId(entry.id);
    setShowAddBoard(false);
    setNewBoardName('');
    setNewBoardId('');
    setNewBoardRef('');
    setRegistryMsg({ tone: 'ok', text: `Added custom board "${entry.name}" (status: Untested, pending schematic).` });
  };

  const handleImportBoards = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importCustomBoardsJson(String(reader.result || ''));
      if (!res.valid || !res.entries) {
        setRegistryMsg({ tone: 'err', text: res.error || 'Import failed.' });
        return;
      }
      const existing = new Set(customBoards.map((b) => b.id));
      const next = [...customBoards, ...res.entries.filter((b) => !existing.has(b.id))];
      setCustomBoards(next);
      void saveStudioJson(CUSTOM_BOARDS_STORAGE_KEY, next);
      setRegistryMsg({ tone: 'ok', text: `Imported ${res.entries.length} custom board profile(s).` });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const filteredPins = useMemo(() => {
    return selected.pinMap.filter((pin) => {
      if (pinFilter === 'usable') return pin.usable;
      if (pinFilter === 'reserved') return !pin.usable;
      if (pinFilter === 'strapping') return pin.strapping;
      if (pinFilter === 'adc') return pin.adc;
      return true;
    });
  }, [selected, pinFilter]);

  const usableOutCount = useMemo(() => getUsableOutputPins(selected).length, [selected]);

  const hasActiveFilters =
    search.trim().length > 0 ||
    familyFilter !== 'all' ||
    levelFilter !== 'all' ||
    statusFilter !== 'all' ||
    wirelessFilter !== 'all' ||
    usbFilter !== 'all';

  const clearFilters = () => {
    setSearch('');
    setFamilyFilter('all');
    setLevelFilter('all');
    setStatusFilter('all');
    setWirelessFilter('all');
    setUsbFilter('all');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {lang === 'bn' ? 'MCU এবং বোর্ড কম্প্যাটিবিলিটি রেজিস্ট্রি' : 'MCU & Board Compatibility Registry'}
          </h2>
          <p className="text-sm text-slate-500">
            {lang === 'bn'
              ? 'সিলিকন চিপ, মডিউল ও ডেভ বোর্ড আলাদা রাখা হয়েছে। ESP8266 এবং ESP32 বিল্ড টার্গেট সম্পূর্ণ আলাদা।'
              : 'Versioned hardware registry separating silicon, modules, and dev boards with isolated ESP8266 and ESP32 build targets.'}
          </p>
        </div>
        <div className="text-right font-mono text-xs text-slate-500">
          <p>
            Schema v{MCU_REGISTRY_SCHEMA_VERSION} · Data v{MCU_REGISTRY_DATA_VERSION}
          </p>
          <p className="mt-0.5 flex items-center justify-end gap-1.5">
            {integrityIssues.length === 0 ? (
              <>
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-700">Registry integrity clean ({MCU_REGISTRY_UPDATED_AT})</span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
                <span className="text-red-700">{integrityIssues.length} validation issue(s)</span>
              </>
            )}
          </p>
        </div>
      </div>

      {/* Compact metric strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-px bg-slate-200 border border-slate-200 rounded-lg overflow-hidden">
        {[
          { label: 'Total Entries', value: counts.total, tone: 'text-slate-900' },
          { label: 'ESP8266', value: counts.esp8266, tone: 'text-slate-900' },
          { label: 'ESP32', value: counts.esp32, tone: 'text-slate-900' },
          { label: 'Verified', value: counts.verified, tone: 'text-emerald-700' },
          { label: 'Partially Verified', value: counts.partiallyVerified, tone: 'text-amber-700' },
          { label: 'Untested', value: counts.untested, tone: 'text-slate-600' },
          { label: 'Unsupported', value: counts.unsupported, tone: 'text-red-700' },
        ].map((stat) => (
          <div key={stat.label} className="bg-white px-3 py-2.5">
            <p className="text-[11px] text-slate-500">{stat.label}</p>
            <p className={`mt-0.5 text-base font-semibold font-mono ${stat.tone}`}>{stat.value}</p>
          </div>
        ))}
      </div>

      {/* 5-step Cascading Selector + Custom Board Actions */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-800">
            Guided Selector: Family → MCU Model → Module → Board → Revision
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowAddBoard((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-sky-700 text-white hover:bg-sky-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Custom Board
            </button>
            <button
              type="button"
              onClick={() => triggerFileDownload('custom-boards.json', exportCustomBoardsJson(customBoards))}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export ({customBoards.length})
            </button>
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" /> Import JSON
            </button>
            <input ref={importRef} type="file" accept=".json" onChange={handleImportBoards} className="hidden" />
          </div>
        </div>

        <div className="grid sm:grid-cols-5 gap-2 text-[11px]">
          <select
            value={cascade.familyGroup}
            onChange={(e) => {
              const fam = e.target.value as McuFamilyGroup;
              setFamilyFilter(fam);
              setCascadeMcu('');
              setCascadeModule('all');
            }}
            className="px-2 py-1.5 rounded border border-slate-300 bg-white"
          >
            {cascade.families.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
          <select
            value={cascade.mcuModel}
            onChange={(e) => {
              setCascadeMcu(e.target.value);
              setCascadeModule('all');
            }}
            className="px-2 py-1.5 rounded border border-slate-300 bg-white"
          >
            {cascade.mcuModels.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <select
            value={cascade.moduleId}
            onChange={(e) => setCascadeModule(e.target.value)}
            className="px-2 py-1.5 rounded border border-slate-300 bg-white"
          >
            <option value="all">All Modules</option>
            {cascade.modules.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <select
            value={cascade.boardId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="px-2 py-1.5 rounded border border-slate-300 bg-white"
          >
            {cascade.boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <select
            value={cascade.revision}
            onChange={() => {}}
            className="px-2 py-1.5 rounded border border-slate-300 bg-white font-mono"
          >
            {cascade.revisions.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>

        {showAddBoard && (
          <div className="pt-3 border-t border-slate-200 grid sm:grid-cols-6 gap-2 text-xs">
            <input
              value={newBoardName}
              onChange={(e) => setNewBoardName(e.target.value)}
              placeholder="Board Name"
              className="sm:col-span-2 px-2.5 py-1.5 border border-slate-300 rounded"
            />
            <input
              value={newBoardId}
              onChange={(e) => setNewBoardId(e.target.value)}
              placeholder="id-slug (e.g. my-s3-rev2)"
              className="px-2.5 py-1.5 border border-slate-300 rounded font-mono"
            />
            <select
              value={newBoardFamily}
              onChange={(e) => setNewBoardFamily(e.target.value as McuFamilyGroup)}
              className="px-2 py-1.5 border border-slate-300 rounded bg-white"
            >
              <option value="ESP32">ESP32</option>
              <option value="ESP8266">ESP8266</option>
            </select>
            <input
              value={newBoardRev}
              onChange={(e) => setNewBoardRev(e.target.value)}
              placeholder="Rev 1.0"
              className="px-2.5 py-1.5 border border-slate-300 rounded font-mono"
            />
            <button
              type="button"
              onClick={handleAddCustomBoard}
              className="px-3 py-1.5 rounded bg-emerald-700 text-white font-medium hover:bg-emerald-800 cursor-pointer"
            >
              Save Profile
            </button>
            <input
              value={newBoardMcu}
              onChange={(e) => setNewBoardMcu(e.target.value)}
              placeholder="MCU Model (e.g. ESP32-S3)"
              className="sm:col-span-2 px-2.5 py-1.5 border border-slate-300 rounded"
            />
            <input
              value={newBoardRef}
              onChange={(e) => setNewBoardRef(e.target.value)}
              placeholder="Schematic / Datasheet Reference"
              className="sm:col-span-4 px-2.5 py-1.5 border border-slate-300 rounded"
            />
          </div>
        )}

        {registryMsg && (
          <p className={`text-xs ${registryMsg.tone === 'ok' ? 'text-emerald-700' : 'text-red-700'}`}>
            {registryMsg.text}
          </p>
        )}
      </div>

      {/* Search and filter controls */}
      <div className="space-y-3 bg-white border border-slate-200 rounded-lg p-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                lang === 'bn'
                  ? 'বোর্ড, চিপ, PlatformIO target বা datasheet খুঁজুন...'
                  : 'Search name, ID, chip, PlatformIO target, flash, or datasheet...'
              }
              className="w-full pl-9 pr-8 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(['all', 'ESP8266', 'ESP32'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFamilyFilter(tab)}
                className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap cursor-pointer ${
                  familyFilter === tab ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {tab === 'all' ? 'All Families' : tab}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value as 'all' | McuLevel)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-700"
          >
            <option value="all">All Levels (Silicon / Module / Board)</option>
            <option value="silicon">MCU Silicon only</option>
            <option value="module">Modules only</option>
            <option value="dev_board">Dev Boards only</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | ValidationStatus)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-700"
          >
            <option value="all">All Compatibility Statuses</option>
            <option value="verified">Verified</option>
            <option value="partially_verified">Partially Verified</option>
            <option value="untested">Untested</option>
            <option value="unsupported">Unsupported</option>
          </select>

          <select
            value={wirelessFilter}
            onChange={(e) =>
              setWirelessFilter(e.target.value as 'all' | 'wifi' | 'ble' | 'ieee802154' | 'no_wifi')
            }
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-700"
          >
            <option value="all">All Wireless Radios</option>
            <option value="wifi">Has Wi-Fi</option>
            <option value="ble">Has Bluetooth / BLE</option>
            <option value="ieee802154">Has 802.15.4 (Thread/Zigbee)</option>
            <option value="no_wifi">No Wi-Fi (H2 / H4 / P4)</option>
          </select>

          <select
            value={usbFilter}
            onChange={(e) => setUsbFilter(e.target.value as 'all' | 'native' | 'bridge' | 'none')}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-700"
          >
            <option value="all">All USB Interfaces</option>
            <option value="native">Native USB</option>
            <option value="bridge">USB-UART Bridge</option>
            <option value="none">No USB (External adapter)</option>
          </select>

          <span className="ml-auto text-xs text-slate-500 font-mono">
            {filtered.length} / {MCU_COMPATIBILITY_REGISTRY.length} shown
          </span>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-medium text-sky-700 hover:underline cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>
      </div>

      {/* Main split table + inspector */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2.5 px-3.5 font-medium">Name / Target</th>
                <th className="py-2.5 px-3 font-medium">Type</th>
                <th className="py-2.5 px-3 font-medium">Radio</th>
                <th className="py-2.5 px-3 font-medium">Pinout</th>
                <th className="py-2.5 px-3.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((item) => (
                <tr
                  key={item.id}
                  onClick={() => {
                    setSelectedId(item.id);
                    setPinFilter('all');
                  }}
                  className={`cursor-pointer transition-colors ${
                    selected.id === item.id ? 'bg-sky-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <td className="py-2.5 px-3.5">
                    <p className="font-semibold text-slate-900">{item.name}</p>
                    <p className="text-slate-500 font-mono">
                      {item.buildTarget.platformioPlatform} · {item.revision}
                    </p>
                  </td>
                  <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                    {lang === 'bn' ? LEVEL_LABELS[item.level].bn : LEVEL_LABELS[item.level].en}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                    {item.connectivity.wifi ? 'Wi-Fi' : 'No Wi-Fi'} / {item.connectivity.bluetooth ? 'BLE' : 'No BT'}
                    {item.connectivity.ieee802154 ? ' / 15.4' : ''}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                    {item.pinMap.length > 0 ? `${item.pinMap.length} pins` : 'Pending'}
                  </td>
                  <td className={`py-2.5 px-3.5 font-medium whitespace-nowrap ${STATUS_STYLES[item.validationStatus]}`}>
                    {VALIDATION_STATUS_LABELS[item.validationStatus].en}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    No matching MCU, module, or board entries. Try clearing filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Details Inspector */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-5 border-b border-slate-100 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <span className="text-slate-500">
                {selected.familyGroup} · {lang === 'bn' ? LEVEL_LABELS[selected.level].bn : LEVEL_LABELS[selected.level].en} ·{' '}
                {selected.id}
              </span>
              <span className={`font-semibold ${STATUS_STYLES[selected.validationStatus]}`}>
                {lang === 'bn'
                  ? VALIDATION_STATUS_LABELS[selected.validationStatus].bn
                  : VALIDATION_STATUS_LABELS[selected.validationStatus].en}
              </span>
            </div>
            <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-sky-700 shrink-0" />
              {selected.name}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {lang === 'bn' ? selected.summaryBn : selected.summaryEn}
            </p>

            {/* Silicon -> Module -> Board hierarchy links */}
            {(parentSilicon || parentModule || derivedEntries.length > 0) && (
              <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-600 border-t border-slate-100">
                <span className="inline-flex items-center gap-1 font-medium text-slate-500">
                  <GitBranch className="w-3.5 h-3.5" /> Hierarchy:
                </span>
                {parentSilicon && (
                  <button
                    type="button"
                    onClick={() => setSelectedId(parentSilicon.id)}
                    className="text-sky-700 hover:underline font-mono cursor-pointer"
                  >
                    Silicon: {parentSilicon.name}
                  </button>
                )}
                {parentModule && (
                  <button
                    type="button"
                    onClick={() => setSelectedId(parentModule.id)}
                    className="text-sky-700 hover:underline font-mono cursor-pointer"
                  >
                    Module: {parentModule.name}
                  </button>
                )}
                {derivedEntries.length > 0 && (
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <span className="text-slate-400">Used by:</span>
                    {derivedEntries.map((child) => (
                      <button
                        key={child.id}
                        type="button"
                        onClick={() => setSelectedId(child.id)}
                        className="text-sky-700 hover:underline font-mono cursor-pointer"
                      >
                        {child.name}
                      </button>
                    ))}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Inspector Tabs */}
          <div className="flex border-b border-slate-200 bg-slate-50 px-3">
            {(
              [
                { id: 'overview', label: 'Overview & Specs' },
                { id: 'pinout', label: `GPIO Pinout (${selected.pinMap.length})` },
                { id: 'build', label: 'Build & Boot' },
                { id: 'compatibility', label: 'Compatibility' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDetailTab(tab.id)}
                className={`px-3 py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  detailTab === tab.id
                    ? 'border-sky-600 text-sky-800 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="p-5">
            {detailTab === 'overview' && (
              <dl className="space-y-2.5 text-xs">
                <div className="grid grid-cols-3 gap-2">
                  <dt className="text-slate-500">Architecture</dt>
                  <dd className="col-span-2 font-mono text-slate-900">{selected.cpuArch}</dd>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <dt className="text-slate-500">Clock / Voltage</dt>
                  <dd className="col-span-2 font-mono text-slate-900">
                    {selected.clockMhz} · {selected.operatingVoltage}
                  </dd>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <dt className="text-slate-500">Flash</dt>
                  <dd className="col-span-2 font-mono text-slate-900">
                    {selected.flash.label} ({selected.flash.interface})
                  </dd>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <dt className="text-slate-500">PSRAM</dt>
                  <dd className="col-span-2 font-mono text-slate-900">{selected.psram.label}</dd>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <dt className="text-slate-500">USB Interface</dt>
                  <dd className="col-span-2 font-mono text-slate-900">{selected.usb.label}</dd>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <dt className="text-slate-500">Wi-Fi</dt>
                  <dd className={`col-span-2 font-mono ${selected.connectivity.wifi ? 'text-slate-900' : 'text-red-700'}`}>
                    {selected.connectivity.wifiDetail}
                  </dd>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <dt className="text-slate-500">Bluetooth</dt>
                  <dd className="col-span-2 font-mono text-slate-900">{selected.connectivity.bluetoothDetail}</dd>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <dt className="text-slate-500">802.15.4</dt>
                  <dd className="col-span-2 font-mono text-slate-900">{selected.connectivity.ieee802154Detail}</dd>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <dt className="text-slate-500">Available GPIO</dt>
                  <dd className="col-span-2 font-mono text-slate-900">{selected.availableGpio}</dd>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <dt className="text-slate-500">Reserved GPIO</dt>
                  <dd className="col-span-2 font-mono text-red-700">{selected.reservedGpio}</dd>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <dt className="text-slate-500">Strapping Pins</dt>
                  <dd className="col-span-2 font-mono text-amber-700">{selected.strappingPins}</dd>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <dt className="text-slate-500">UART</dt>
                  <dd className="col-span-2 font-mono text-slate-900">{selected.uartPins}</dd>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <dt className="text-slate-500">I2C / SPI</dt>
                  <dd className="col-span-2 font-mono text-slate-900">
                    {selected.i2cSupport} · {selected.spiSupport}
                  </dd>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <dt className="text-slate-500">PWM / ADC</dt>
                  <dd className="col-span-2 font-mono text-slate-900">
                    {selected.pwmSupport} · {selected.adcSupport}
                  </dd>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <dt className="text-slate-500">Reference</dt>
                  <dd className="col-span-2 text-slate-700">{selected.datasheetRef}</dd>
                </div>
              </dl>
            )}

            {detailTab === 'pinout' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600">{PIN_MAP_STATUS_LABELS[selected.pinMapStatus]}</span>
                  {selected.pinMap.length > 0 && (
                    <span className="font-mono text-emerald-700">{usableOutCount} usable outputs</span>
                  )}
                </div>

                {selected.pinMap.length === 0 ? (
                  <div className="border border-slate-200 bg-slate-50 rounded-md p-4 text-xs text-slate-600 leading-relaxed">
                    <p className="font-medium text-slate-800">No board-specific GPIO map assumed for this entry.</p>
                    <p className="mt-1">
                      {selected.pinMapStatus === 'silicon_reference_only'
                        ? 'This is a raw MCU silicon entry. Select a module or development board under Hierarchy above to inspect its exact pinout.'
                        : 'A verified schematic has not been loaded yet for this variant. Pinouts are intentionally left blank instead of inventing GPIO assignments.'}
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-1.5">
                      {(['all', 'usable', 'reserved', 'strapping', 'adc'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setPinFilter(f)}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded border cursor-pointer capitalize ${
                            pinFilter === f
                              ? 'border-sky-600 bg-sky-50 text-sky-800'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {f === 'all' ? 'All Pins' : f}
                        </button>
                      ))}
                    </div>

                    <div className="max-h-[420px] overflow-auto border border-slate-200 rounded-md">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 sticky top-0">
                          <tr>
                            <th className="py-2 px-2.5 font-medium">Pin</th>
                            <th className="py-2 px-2 font-medium">Role</th>
                            <th className="py-2 px-2 font-medium">Capabilities</th>
                            <th className="py-2 px-2.5 font-medium">Notes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredPins.map((pin) => {
                            const caps = [
                              pin.digitalOut ? 'OUT' : null,
                              pin.digitalIn ? 'IN' : null,
                              pin.pwm ? 'PWM' : null,
                              pin.interrupt ? 'INT' : null,
                              pin.adc ? 'ADC' : null,
                              pin.i2cCapable ? 'I2C' : null,
                              pin.spiCapable ? 'SPI' : null,
                              pin.uartCapable ? 'UART' : null,
                            ].filter(Boolean);
                            return (
                              <tr key={pin.gpio} className={pin.usable ? '' : 'bg-red-50/40'}>
                                <td className="py-2 px-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                                  GPIO{pin.gpio}
                                  {pin.boardLabel && <span className="ml-1 text-slate-500">({pin.boardLabel})</span>}
                                </td>
                                <td className={`py-2 px-2 font-mono whitespace-nowrap ${ROLE_STYLES[pin.role] || 'text-slate-700'}`}>
                                  {pin.role.replace('_', ' ')}
                                </td>
                                <td className="py-2 px-2 font-mono text-slate-600">
                                  {caps.length > 0 ? caps.join(' · ') : 'Reserved'}
                                </td>
                                <td className="py-2 px-2.5 text-slate-600 leading-snug">
                                  {pin.strappingNote && (
                                    <span className="block font-medium text-amber-800">{pin.strappingNote}</span>
                                  )}
                                  {pin.adcNote && <span className="block text-slate-500">{pin.adcNote}</span>}
                                  {pin.note}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            )}

            {detailTab === 'build' && (
              <div className="space-y-4 text-xs">
                <dl className="space-y-2.5">
                  <div className="grid grid-cols-3 gap-2">
                    <dt className="text-slate-500">Family Build Target</dt>
                    <dd className="col-span-2 font-mono font-semibold text-slate-900">
                      {selected.buildTarget.familyTarget} (strictly isolated)
                    </dd>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <dt className="text-slate-500">PlatformIO Platform</dt>
                    <dd className="col-span-2 font-mono text-slate-900">{selected.buildTarget.platformioPlatform}</dd>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <dt className="text-slate-500">Chip Target</dt>
                    <dd className="col-span-2 font-mono text-slate-900">{selected.buildTarget.chipTarget}</dd>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <dt className="text-slate-500">Default Board ID</dt>
                    <dd className="col-span-2 font-mono text-slate-900">{selected.buildTarget.defaultBoardId}</dd>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <dt className="text-slate-500">Flash Mode / Proto</dt>
                    <dd className="col-span-2 font-mono text-slate-900">
                      {selected.buildTarget.flashMode} · {selected.buildTarget.uploadProtocol}
                    </dd>
                  </div>
                  {selected.buildTarget.psramBuildFlag && (
                    <div className="grid grid-cols-3 gap-2">
                      <dt className="text-slate-500">PSRAM Build Flag</dt>
                      <dd className="col-span-2 font-mono text-sky-800">{selected.buildTarget.psramBuildFlag}</dd>
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-2">
                    <dt className="text-slate-500">Frameworks</dt>
                    <dd className="col-span-2 text-slate-900">{selected.buildTarget.availableFrameworks.join(', ')}</dd>
                  </div>
                </dl>

                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <p className="font-semibold text-slate-800">Boot & Strapping Behavior</p>
                  <p className="text-slate-600">{selected.boot.summary}</p>
                  <p className="font-mono text-slate-700">Download mode: {selected.boot.downloadModeHint}</p>
                  {selected.boot.flashVoltageNote && (
                    <p className="text-amber-800 font-medium">{selected.boot.flashVoltageNote}</p>
                  )}
                  <p className="text-slate-500 pt-1">{selected.buildTarget.buildTargetNote}</p>
                </div>
              </div>
            )}

            {detailTab === 'compatibility' && (
              <div className="space-y-4 text-xs">
                <div>
                  <p className="font-semibold text-slate-800">Verification Status & Evidence</p>
                  <p className={`mt-1 font-medium ${STATUS_STYLES[selected.validationStatus]}`}>
                    {VALIDATION_STATUS_LABELS[selected.validationStatus].en}
                  </p>
                  <p className="mt-1 text-slate-600 leading-relaxed">{selected.verificationNotes}</p>
                </div>

                <div className="pt-3 border-t border-slate-100">
                  <p className="font-semibold text-slate-800">Known Limitations & Cautions</p>
                  {selected.limitations.length === 0 ? (
                    <p className="mt-1 text-slate-500">No additional limitations recorded.</p>
                  ) : (
                    <ul className="mt-2 space-y-1.5 list-disc list-inside text-slate-600">
                      {selected.limitations.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100">
                  <p className="font-semibold text-slate-800">Datasheet / Schematic Reference</p>
                  <p className="mt-1 font-mono text-slate-700">{selected.datasheetRef}</p>
                  <p className="mt-2 text-slate-500">
                    USB flashing is intentionally not enabled in Phase 1. Verify board selection and pin assignments before proceeding to firmware generation.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Expandable Future MCU Roadmap (honest: zero invented pinouts) */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
        <p className="text-xs font-semibold text-slate-800">
          Future Expandable MCU Roadmap (Not Implemented / Zero Pinouts Assumed)
        </p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-[11px]">
          {FUTURE_MCU_ROADMAP.map((item) => (
            <div key={item.id} className="border border-slate-200 rounded p-2.5 bg-slate-50/70 space-y-1">
              <p className="font-semibold text-slate-800">{item.family}</p>
              <p className="font-mono text-slate-500">{item.manufacturer} · Untested</p>
              <p className="text-slate-600 leading-snug">{item.note}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
