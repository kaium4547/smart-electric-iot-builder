import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  Terminal,
  Trash2,
  Usb,
  XCircle,
} from 'lucide-react';
import { MCU_COMPATIBILITY_REGISTRY } from '../data/mcuCompatibilityRegistry';
import {
  ALLOWED_BAUD_RATES,
  AgentHealthResponse,
  AgentPortRecord,
  ChipIdentificationResult,
  DEFAULT_AGENT_URL,
  USB_STATE_LABELS,
  UsbAdapterInfo,
  UsbConnectionState,
  arrayBufferToBase64,
  buildEsptoolFlashArgs,
  cancelAgentFlash,
  checkAgentHealth,
  closeAgentSerial,
  computeBinarySha256,
  getAgentFlashStatus,
  identifyAgentChip,
  isWebSerialSupported,
  listAgentPorts,
  openAgentSerial,
  readAgentSerial,
  requestWebSerialPort,
  startAgentFlash,
  validateFirmwareForTarget,
  verifyAgentFlash,
  writeAgentSerial,
} from '../lib/usbDeviceClient';

interface UsbDeviceManagerViewProps {
  lang?: 'en' | 'bn';
}

interface MonitorEntry {
  seq: string;
  ts: string;
  text: string;
}

const STATE_ORDER: UsbConnectionState[] = [
  'not_connected',
  'connected',
  'chip_identified',
  'ready_to_flash',
  'flashing',
  'flash_successful',
  'verification_successful',
  'failed',
];

function stateBadgeClass(state: UsbConnectionState, active: boolean): string {
  if (!active) return 'bg-slate-50 text-slate-400 border-slate-200';
  if (state === 'failed') return 'bg-red-50 text-red-700 border-red-300 font-semibold';
  if (state === 'verification_successful' || state === 'flash_successful') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-300 font-semibold';
  }
  if (state === 'flashing') return 'bg-amber-50 text-amber-800 border-amber-300 font-semibold';
  return 'bg-sky-50 text-sky-800 border-sky-300 font-semibold';
}

export function UsbDeviceManagerView({ lang = 'en' }: UsbDeviceManagerViewProps) {
  const [mode, setMode] = useState<'agent' | 'webserial'>('agent');
  const [usbState, setUsbState] = useState<UsbConnectionState>('not_connected');
  const [agentUrl, setAgentUrl] = useState<string>(DEFAULT_AGENT_URL);
  const [agentToken, setAgentToken] = useState<string>('');
  const [health, setHealth] = useState<AgentHealthResponse | null>(null);
  const [busyHealth, setBusyHealth] = useState(false);

  const [ports, setPorts] = useState<AgentPortRecord[]>([]);
  const [selectedPort, setSelectedPort] = useState<string>('');
  const [busyPorts, setBusyPorts] = useState(false);

  const [webSerialAdapter, setWebSerialAdapter] = useState<UsbAdapterInfo | null>(null);
  const webSerialSupported = useMemo(() => isWebSerialSupported(), []);

  const [chipInfo, setChipInfo] = useState<ChipIdentificationResult | null>(null);
  const [busyIdentify, setBusyIdentify] = useState(false);
  const [selectedBoardId, setSelectedBoardId] = useState<string>(
    MCU_COMPATIBILITY_REGISTRY[0]?.id ?? '',
  );

  // Firmware flashing state
  const [firmwareFile, setFirmwareFile] = useState<{
    name: string;
    size: number;
    buffer: ArrayBuffer;
    sha256: string;
  } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [expectedSha256, setExpectedSha256] = useState<string>('');
  const [flashOffset, setFlashOffset] = useState<string>('');
  const [flashBaud, setFlashBaud] = useState<number>(460800);
  const [userConfirmed, setUserConfirmed] = useState(false);
  const [eraseFlash, setEraseFlash] = useState(false);
  const [confirmEraseFlash, setConfirmEraseFlash] = useState(false);
  const [flashProgress, setFlashProgress] = useState<number>(0);
  const [flashLogs, setFlashLogs] = useState<string[]>([]);
  const [busyFlash, setBusyFlash] = useState(false);
  const [busyVerify, setBusyVerify] = useState(false);

  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Serial monitor state
  const [serialBaud, setSerialBaud] = useState<number>(115200);
  const [serialConnected, setSerialConnected] = useState(false);
  const [serialPaused, setSerialPaused] = useState(false);
  const [showTimestamps, setShowTimestamps] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);
  const [serialLines, setSerialLines] = useState<MonitorEntry[]>([]);
  const [serialTx, setSerialTx] = useState<string>('');
  const [serialError, setSerialError] = useState<string | null>(null);
  const serialSeqRef = useRef<number>(0);
  const monitorEndRef = useRef<HTMLDivElement | null>(null);

  const selectedBoard = useMemo(
    () => MCU_COMPATIBILITY_REGISTRY.find((entry) => entry.id === selectedBoardId) ?? null,
    [selectedBoardId],
  );

  const targetChip = useMemo(
    () => selectedBoard?.buildTarget.chipTarget.toLowerCase() ?? '',
    [selectedBoard],
  );

  const validationResult = useMemo(() => {
    if (!firmwareFile) return null;
    return validateFirmwareForTarget({
      filename: firmwareFile.name,
      fileSizeBytes: firmwareFile.size,
      chipTarget: targetChip,
      detectedChipTarget: chipInfo?.chip_target ?? null,
      flashOffset,
      expectedSha256,
      actualSha256: firmwareFile.sha256,
      detectedFlashSize: chipInfo?.flash_size ?? null,
      userConfirmed,
      eraseFlash,
      confirmEraseFlash,
      allowEraseFlash: false,
      port: selectedPort,
      baud: flashBaud,
    });
  }, [
    firmwareFile,
    targetChip,
    chipInfo,
    flashOffset,
    expectedSha256,
    userConfirmed,
    eraseFlash,
    confirmEraseFlash,
    selectedPort,
    flashBaud,
  ]);

  const commandPreview = useMemo(() => {
    if (!firmwareFile || !validationResult?.valid) return null;
    try {
      const args = buildEsptoolFlashArgs({
        port: selectedPort,
        chipTarget: targetChip,
        baud: flashBaud,
        flashOffset,
        binFilename: firmwareFile.name,
        verify: true,
      });
      return `python -m ${args.slice(1).join(' ')}`;
    } catch {
      return null;
    }
  }, [firmwareFile, validationResult, selectedPort, targetChip, flashBaud, flashOffset]);

  // Move to ready_to_flash automatically when chip identified and validation passes
  useEffect(() => {
    if (busyFlash || usbState === 'flash_successful' || usbState === 'verification_successful') {
      return;
    }
    if (chipInfo && validationResult?.valid) {
      setUsbState('ready_to_flash');
    } else if (chipInfo && usbState === 'ready_to_flash') {
      setUsbState('chip_identified');
    }
  }, [chipInfo, validationResult, busyFlash, usbState]);

  // Poll flash progress while flashing
  useEffect(() => {
    if (!busyFlash) return;
    let active = true;
    const timer = globalThis.setInterval(async () => {
      try {
        const st = await getAgentFlashStatus(agentUrl, agentToken);
        if (!active) return;
        setFlashProgress(st.progress);
        setFlashLogs(st.logs);
        if (st.status === 'success') {
          setBusyFlash(false);
          setUsbState(st.verified ? 'verification_successful' : 'flash_successful');
          setStatusNotice(
            st.verified
              ? 'Firmware flashed and hash verified by esptool.'
              : 'Firmware flashed. Run Verify Flash to confirm contents.',
          );
        } else if (st.status === 'failed' || st.status === 'cancelled') {
          setBusyFlash(false);
          setUsbState('failed');
          setStatusError(st.error || 'Flashing failed.');
        }
      } catch (err) {
        if (!active) return;
        setBusyFlash(false);
        setUsbState('failed');
        setStatusError(err instanceof Error ? err.message : 'Lost connection to Local Device Agent.');
      }
    }, 800);
    return () => {
      active = false;
      globalThis.clearInterval(timer);
    };
  }, [busyFlash, agentUrl, agentToken]);

  // Poll serial monitor lines when connected
  useEffect(() => {
    if (!serialConnected) return;
    let active = true;
    const timer = globalThis.setInterval(async () => {
      if (serialPaused) return;
      try {
        const res = await readAgentSerial(agentUrl, agentToken, serialSeqRef.current);
        if (!active) return;
        serialSeqRef.current = res.seq;
        if (res.lines.length > 0) {
          setSerialLines((prev) => [...prev, ...res.lines].slice(-500));
        }
        if (res.error) {
          setSerialError(res.error);
          setSerialConnected(false);
        } else if (!res.connected) {
          setSerialConnected(false);
          setSerialError('Serial connection closed by agent or device unplugged.');
        }
      } catch (err) {
        if (!active) return;
        setSerialConnected(false);
        setSerialError(err instanceof Error ? err.message : 'Serial monitor read failed.');
      }
    }, 350);
    return () => {
      active = false;
      globalThis.clearInterval(timer);
    };
  }, [serialConnected, serialPaused, agentUrl, agentToken]);

  useEffect(() => {
    if (autoScroll && monitorEndRef.current) {
      monitorEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [serialLines, autoScroll]);

  const handleCheckHealth = async () => {
    setBusyHealth(true);
    setStatusError(null);
    setStatusNotice(null);
    try {
      const res = await checkAgentHealth(agentUrl);
      setHealth(res);
      setUsbState('connected');
      setStatusNotice(`Local Device Agent v${res.agent_version} responded on ${res.host}:${res.port}.`);
    } catch (err) {
      setHealth(null);
      setUsbState('failed');
      setStatusError(
        err instanceof Error
          ? `Cannot reach Local Device Agent: ${err.message}`
          : 'Cannot reach Local Device Agent.',
      );
    } finally {
      setBusyHealth(false);
    }
  };

  const handleRefreshPorts = async () => {
    if (!agentToken.trim()) {
      setStatusError('Paste the session token printed by start_agent.bat before listing ports.');
      return;
    }
    setBusyPorts(true);
    setStatusError(null);
    try {
      const res = await listAgentPorts(agentUrl, agentToken);
      setPorts(res.ports);
      if (res.ports.length > 0 && !res.ports.some((p) => p.port === selectedPort)) {
        setSelectedPort(res.ports[0].port);
      }
      if (res.ports.length === 0) {
        setStatusNotice('No USB serial ports detected. Check USB data cable and Windows driver.');
      } else {
        setUsbState('connected');
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to list serial ports.');
    } finally {
      setBusyPorts(false);
    }
  };

  const handleRequestWebSerial = async () => {
    setStatusError(null);
    try {
      const { adapter } = await requestWebSerialPort();
      setWebSerialAdapter(adapter);
      setUsbState('connected');
      setStatusNotice(
        'Browser granted access to a serial device. Note: Chip identification and esptool flashing require the Local Device Agent.',
      );
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Web Serial port selection cancelled or failed.');
    }
  };

  const handleIdentifyChip = async () => {
    if (!selectedPort || !agentToken.trim()) {
      setStatusError('Select a COM port and provide the agent session token first.');
      return;
    }
    setBusyIdentify(true);
    setStatusError(null);
    setStatusNotice(null);
    setSerialConnected(false);
    try {
      const info = await identifyAgentChip(agentUrl, agentToken, selectedPort);
      setChipInfo(info);
      setUsbState('chip_identified');
      setStatusNotice(
        info.chip_model
          ? `Identified silicon: ${info.chip_model}. Verify your dev-board PCB silkscreen separately.`
          : 'esptool completed, but chip model could not be parsed from output.',
      );
    } catch (err) {
      setChipInfo(null);
      setUsbState('failed');
      setStatusError(err instanceof Error ? err.message : 'Chip identification failed.');
    } finally {
      setBusyIdentify(false);
    }
  };

  const handleFirmwareFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    setStatusNotice(null);
    setUserConfirmed(false);
    const file = e.target.files?.[0];
    if (!file) {
      setFirmwareFile(null);
      return;
    }
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.zip')) {
      setFirmwareFile(null);
      setFileError(
        'Source ZIP bundles cannot be flashed. Compile the project with PlatformIO/ESP-IDF and upload the .bin image.',
      );
      return;
    }
    if (!lower.endsWith('.bin')) {
      setFirmwareFile(null);
      setFileError('Only compiled .bin firmware files are accepted.');
      return;
    }
    const buffer = await file.arrayBuffer();
    const sha256 = await computeBinarySha256(buffer);
    setFirmwareFile({ name: file.name, size: file.size, buffer, sha256 });
  };

  const handleStartFlash = async () => {
    if (!firmwareFile || !validationResult?.valid) {
      setStatusError('Fix all firmware validation errors before flashing.');
      return;
    }
    setBusyFlash(true);
    setStatusError(null);
    setStatusNotice(null);
    setFlashProgress(5);
    setFlashLogs(['Submitting validated .bin payload to Local Device Agent...']);
    setSerialConnected(false);
    setUsbState('flashing');
    try {
      await startAgentFlash(agentUrl, agentToken, {
        port: selectedPort,
        chip_target: targetChip,
        detected_chip_target: chipInfo?.chip_target ?? undefined,
        filename: firmwareFile.name,
        flash_offset: flashOffset.trim(),
        baud: flashBaud,
        expected_sha256: expectedSha256.trim() || firmwareFile.sha256,
        detected_flash_size: chipInfo?.flash_size ?? undefined,
        firmware_base64: arrayBufferToBase64(firmwareFile.buffer),
        user_confirmed: true,
        erase_flash: eraseFlash,
        confirm_erase_flash: confirmEraseFlash,
      });
    } catch (err) {
      setBusyFlash(false);
      setUsbState('failed');
      setStatusError(err instanceof Error ? err.message : 'Failed to start flash job.');
    }
  };

  const handleCancelFlash = async () => {
    try {
      await cancelAgentFlash(agentUrl, agentToken);
      setBusyFlash(false);
      setUsbState('failed');
      setStatusNotice('Flash cancellation requested.');
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to cancel flashing.');
    }
  };

  const handleVerifyFlash = async () => {
    if (!firmwareFile || !selectedPort || !targetChip || !flashOffset.trim()) {
      setStatusError('Port, target chip, explicit flash offset, and .bin image are required to verify.');
      return;
    }
    setBusyVerify(true);
    setStatusError(null);
    setStatusNotice(null);
    setSerialConnected(false);
    try {
      const res = await verifyAgentFlash(agentUrl, agentToken, {
        port: selectedPort,
        chip_target: targetChip,
        detected_chip_target: chipInfo?.chip_target ?? undefined,
        filename: firmwareFile.name,
        flash_offset: flashOffset.trim(),
        baud: flashBaud,
        expected_sha256: expectedSha256.trim() || firmwareFile.sha256,
        detected_flash_size: chipInfo?.flash_size ?? undefined,
        firmware_base64: arrayBufferToBase64(firmwareFile.buffer),
      });
      setFlashLogs((prev) => [...prev, '--- VERIFY OUTPUT ---', res.logs]);
      if (res.verified) {
        setUsbState('verification_successful');
        setStatusNotice('Flash contents verified successfully (verify OK).');
      } else {
        setUsbState('failed');
        setStatusError('Flash verification did not report verify OK.');
      }
    } catch (err) {
      setUsbState('failed');
      setStatusError(err instanceof Error ? err.message : 'Flash verification failed.');
    } finally {
      setBusyVerify(false);
    }
  };

  const handleSerialToggle = async () => {
    setSerialError(null);
    if (serialConnected) {
      try {
        await closeAgentSerial(agentUrl, agentToken);
      } catch {
        // Ignore close errors if device already disconnected
      }
      setSerialConnected(false);
      return;
    }
    if (!selectedPort || !agentToken.trim()) {
      setSerialError('Select a COM port and provide the session token first.');
      return;
    }
    try {
      serialSeqRef.current = 0;
      await openAgentSerial(agentUrl, agentToken, selectedPort, serialBaud);
      setSerialConnected(true);
    } catch (err) {
      setSerialError(err instanceof Error ? err.message : 'Failed to open serial monitor.');
    }
  };

  const handleSerialSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serialConnected || !serialTx) return;
    try {
      await writeAgentSerial(agentUrl, agentToken, `${serialTx}\n`);
      setSerialTx('');
    } catch (err) {
      setSerialError(err instanceof Error ? err.message : 'Failed to send serial data.');
    }
  };

  const handleSaveSerialLogs = () => {
    const content = serialLines
      .map((line) => (showTimestamps ? `[${line.ts}] ${line.text}` : line.text))
      .join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `serial-log-${selectedPort || 'device'}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header & Honest Hardware Notice */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              <Usb className="w-5 h-5 text-sky-700" />
              {lang === 'bn'
                ? 'USB ডিভাইস ম্যানেজার ও সিরিয়াল মনিটর'
                : 'USB Device Manager & Serial Monitor'}
            </h2>
            <p className="text-xs text-slate-600 max-w-3xl">
              {lang === 'bn'
                ? 'Windows Local Device Agent (প্রধান মাধ্যম) অথবা Web Serial API এর মাধ্যমে লোকাল USB বোর্ড শনাক্ত, নিরাপদ .bin ফ্ল্যাশ, যাচাইকরণ এবং সিরিয়াল লগ মনিটরিং।'
                : 'Detect USB serial ports, identify real ESP silicon via esptool, safely flash compiled .bin images, verify flash contents, and monitor live serial logs.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMode('agent')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                mode === 'agent'
                  ? 'bg-sky-700 text-white border-sky-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Local Device Agent
            </button>
            <button
              type="button"
              onClick={() => setMode('webserial')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                mode === 'webserial'
                  ? 'bg-sky-700 text-white border-sky-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Web Serial API
            </button>
          </div>
        </div>

        {/* 8-State Explicit Lifecycle Bar */}
        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
          {STATE_ORDER.map((state) => (
            <span
              key={state}
              className={`px-2.5 py-1 text-[11px] rounded border ${stateBadgeClass(
                state,
                usbState === state,
              )}`}
            >
              {USB_STATE_LABELS[state][lang]}
            </span>
          ))}
        </div>

        {statusError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-md flex items-start gap-2 text-xs text-red-800">
            <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{statusError}</span>
          </div>
        )}
        {statusNotice && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md flex items-start gap-2 text-xs text-emerald-800">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{statusNotice}</span>
          </div>
        )}
      </div>

      {/* Connection Setup Panel */}
      {mode === 'agent' ? (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Windows Local Device Agent (127.0.0.1 only)
            </h3>
            <span className="text-[11px] text-slate-500">
              {lang === 'bn'
                ? 'ফাইল: local-agent/install_agent.bat → start_agent.bat'
                : 'Files: local-agent/install_agent.bat → start_agent.bat'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Agent URL (localhost only)
              </label>
              <input
                type="text"
                value={agentUrl}
                onChange={(e) => setAgentUrl(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Session Bearer Token (from start_agent.bat console)
              </label>
              <input
                type="password"
                value={agentToken}
                onChange={(e) => setAgentToken(e.target.value)}
                placeholder="Paste per-session token"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={handleCheckHealth}
                disabled={busyHealth}
                className="px-3 py-2 text-xs font-medium bg-sky-700 text-white rounded-md hover:bg-sky-800 disabled:opacity-60 flex items-center gap-1.5 cursor-pointer"
              >
                {busyHealth ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                Check Health
              </button>
              <button
                type="button"
                onClick={handleRefreshPorts}
                disabled={busyPorts}
                className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-md hover:bg-slate-50 disabled:opacity-60 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busyPorts ? 'animate-spin' : ''}`} />
                Refresh Ports
              </button>
            </div>
          </div>

          {health && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 border-t border-slate-100 text-[11px]">
              <div className="p-2 bg-slate-50 rounded border border-slate-200">
                <div className="text-slate-500">Agent</div>
                <div className="font-mono font-medium text-slate-900">v{health.agent_version}</div>
              </div>
              <div className="p-2 bg-slate-50 rounded border border-slate-200">
                <div className="text-slate-500">Python</div>
                <div className="font-mono font-medium text-slate-900">{health.python_version}</div>
              </div>
              <div className="p-2 bg-slate-50 rounded border border-slate-200">
                <div className="text-slate-500">pyserial</div>
                <div className={health.pyserial_available ? 'font-medium text-emerald-700' : 'font-medium text-red-700'}>
                  {health.pyserial_available ? 'Available' : 'Missing'}
                </div>
              </div>
              <div className="p-2 bg-slate-50 rounded border border-slate-200">
                <div className="text-slate-500">esptool</div>
                <div className={health.esptool_available ? 'font-medium text-emerald-700' : 'font-medium text-red-700'}>
                  {health.esptool_available ? 'Available' : 'Missing'}
                </div>
              </div>
              <div className="p-2 bg-slate-50 rounded border border-slate-200">
                <div className="text-slate-500">PlatformIO</div>
                <div className={health.platformio_available ? 'font-medium text-emerald-700' : 'font-medium text-amber-700'}>
                  {health.platformio_available ? 'Available' : 'Optional / Not Found'}
                </div>
              </div>
            </div>
          )}

          {/* USB Port Selection */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="text-xs font-medium text-slate-700">Detected COM / Serial Ports</div>
            {ports.length === 0 ? (
              <p className="text-xs text-slate-500">
                No ports listed yet. Run <span className="font-mono">start_agent.bat</span>, enter the token, and click Refresh Ports.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {ports.map((p) => (
                  <button
                    key={p.port}
                    type="button"
                    onClick={() => setSelectedPort(p.port)}
                    className={`text-left p-3 rounded-md border text-xs cursor-pointer transition-colors ${
                      selectedPort === p.port
                        ? 'bg-sky-50 border-sky-400 text-slate-900'
                        : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono font-semibold">
                      <span>{p.port}</span>
                      <span className="text-[11px] font-normal text-slate-500">
                        {p.vid && p.pid ? `${p.vid}:${p.pid}` : 'VID/PID unavailable'}
                      </span>
                    </div>
                    <div className="text-slate-600 mt-0.5">{p.adapter_name}</div>
                    <div className="text-[11px] text-amber-700 mt-1">{p.note}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Browser Web Serial API (Fallback)</h3>
          {webSerialSupported ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-600">
                This browser exposes <span className="font-mono">navigator.serial</span>. Web Serial can request port permission and read USB VID/PID, but real <span className="font-mono">esptool</span> chip identification and reliable Windows flashing require the Local Device Agent.
              </p>
              <button
                type="button"
                onClick={handleRequestWebSerial}
                className="px-3 py-2 text-xs font-medium bg-sky-700 text-white rounded-md hover:bg-sky-800 cursor-pointer"
              >
                Request USB Serial Port
              </button>
              {webSerialAdapter && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs space-y-1">
                  <div className="font-medium text-slate-900">{webSerialAdapter.adapterName}</div>
                  <div className="font-mono text-slate-600">
                    VID: {webSerialAdapter.vidHex ?? 'N/A'} · PID: {webSerialAdapter.pidHex ?? 'N/A'}
                  </div>
                  <div className="text-amber-700 text-[11px]">{webSerialAdapter.note}</div>
                </div>
              )}
            </div>
          ) : (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Web Serial API is NOT supported in this browser or context (requires Chromium desktop over HTTPS/localhost). Switch to the Windows Local Device Agent tab.
              </span>
            </div>
          )}
        </div>
      )}

      {/* Chip Identification & Board Separation */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Cpu className="w-4 h-4 text-sky-700" />
            Chip Identification & Board Separation
          </h3>
          <button
            type="button"
            onClick={handleIdentifyChip}
            disabled={busyIdentify || !selectedPort || mode !== 'agent'}
            className="px-3 py-2 text-xs font-medium bg-sky-700 text-white rounded-md hover:bg-sky-800 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
          >
            {busyIdentify ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Cpu className="w-3.5 h-3.5" />}
            Identify Chip (esptool)
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-1.5">
            <div className="font-semibold text-slate-800">1. Detected Chip (esptool)</div>
            {chipInfo ? (
              <dl className="space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Family:</dt>
                  <dd className="font-mono font-medium">{chipInfo.chip_family ?? 'Unknown'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Target:</dt>
                  <dd className="font-mono font-medium">{chipInfo.chip_target ?? 'Unknown'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Model:</dt>
                  <dd className="font-mono text-right">{chipInfo.chip_model ?? 'N/A'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Revision:</dt>
                  <dd className="font-mono">{chipInfo.revision ?? 'N/A'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">MAC:</dt>
                  <dd className="font-mono">{chipInfo.mac_address ?? 'N/A'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Flash ID / Size:</dt>
                  <dd className="font-mono">
                    {chipInfo.flash_id ?? 'N/A'} / {chipInfo.flash_size ?? 'N/A'}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="text-[11px] text-slate-500">Not yet queried. Click Identify Chip after connecting.</p>
            )}
          </div>

          <div className="p-3 bg-amber-50/60 border border-amber-200 rounded-md space-y-1.5">
            <div className="font-semibold text-amber-900">2. Inferred Dev Board (Unconfirmed)</div>
            <p className="text-[11px] text-amber-800">
              {chipInfo?.inferred_dev_board ?? 'Not confirmed from silicon ID.'}
            </p>
            <p className="text-[11px] text-amber-700">
              {chipInfo?.dev_board_note ??
                'Exact dev-board pinout (NodeMCU, Wemos D1 Mini, ESP32-DevKitC, S3 clone) cannot be guaranteed from chip ID or USB bridge alone. Verify PCB silkscreen.'}
            </p>
          </div>

          <div className="p-3 bg-white border border-slate-200 rounded-md space-y-2">
            <div className="font-semibold text-slate-800">3. User-Selected Board Profile</div>
            <select
              value={selectedBoardId}
              onChange={(e) => setSelectedBoardId(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
            >
              {MCU_COMPATIBILITY_REGISTRY.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name} ({entry.buildTarget.chipTarget})
                </option>
              ))}
            </select>
            {selectedBoard && (
              <div className="text-[11px] text-slate-600 space-y-1">
                <div>
                  Build target: <span className="font-mono font-medium">{selectedBoard.buildTarget.chipTarget}</span>
                </div>
                <div>Flash spec: {selectedBoard.flashCapacity}</div>
                <div className="text-slate-500 pt-1 border-t border-slate-100">
                  <strong>Bootloader hint:</strong> {selectedBoard.boot.downloadModeHint}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Firmware Flashing & Verification Panel */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">
          Safe Firmware Flashing & Verification (.bin only)
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <div className="md:col-span-2">
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Compiled Firmware File (.bin only — .zip bundles rejected)
            </label>
            <input
              type="file"
              accept=".bin"
              onChange={(e) => void handleFirmwareFileChange(e)}
              className="w-full text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:bg-sky-50 file:text-sky-800 hover:file:bg-sky-100 border border-slate-300 rounded-md p-1"
            />
            {fileError && <p className="text-[11px] text-red-700 mt-1">{fileError}</p>}
            {firmwareFile && (
              <div className="text-[11px] text-slate-600 mt-1 font-mono break-all">
                {firmwareFile.name} ({firmwareFile.size.toLocaleString()} B) · SHA-256: {firmwareFile.sha256}
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Explicit Flash Offset (hex, e.g. 0x0 or 0x10000)
            </label>
            <input
              type="text"
              value={flashOffset}
              onChange={(e) => setFlashOffset(e.target.value)}
              placeholder="e.g. 0x0 or 0x10000"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Flash Baud Rate</label>
            <select
              value={flashBaud}
              onChange={(e) => setFlashBaud(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono"
            >
              {ALLOWED_BAUD_RATES.map((rate) => (
                <option key={rate} value={rate}>
                  {rate}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">
            Expected SHA-256 Checksum (optional — recommended when provided by build output)
          </label>
          <input
            type="text"
            value={expectedSha256}
            onChange={(e) => setExpectedSha256(e.target.value)}
            placeholder="64-character hex SHA-256 digest"
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono"
          />
        </div>

        <div className="space-y-2 text-xs pt-2 border-t border-slate-100">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={userConfirmed}
              onChange={(e) => setUserConfirmed(e.target.checked)}
            />
            <span className="text-slate-800">
              I confirm the selected COM port, explicit flash offset, and compiled .bin match the connected physical board.
            </span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer text-amber-800">
            <input
              type="checkbox"
              checked={eraseFlash}
              onChange={(e) => {
                setEraseFlash(e.target.checked);
                if (!e.target.checked) setConfirmEraseFlash(false);
              }}
            />
            <span>
              Request full flash erase (disabled by default; also blocked unless enabled in <span className="font-mono">agent_config.json</span>)
            </span>
          </label>
          {eraseFlash && (
            <label className="flex items-center gap-2 pl-6 cursor-pointer text-red-700 font-medium">
              <input
                type="checkbox"
                checked={confirmEraseFlash}
                onChange={(e) => setConfirmEraseFlash(e.target.checked)}
              />
              <span>I understand full erase wipes Wi-Fi credentials, NVS, and stored firmware.</span>
            </label>
          )}
        </div>

        {validationResult && !validationResult.valid && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-md space-y-1 text-[11px] text-red-800">
            <div className="font-semibold">Pre-flash validation blocked:</div>
            <ul className="list-disc pl-4 space-y-0.5">
              {validationResult.errors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {commandPreview && (
          <div className="p-2.5 bg-slate-900 text-slate-100 rounded-md text-[11px] font-mono overflow-x-auto">
            {commandPreview}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleStartFlash()}
            disabled={!validationResult?.valid || busyFlash || mode !== 'agent'}
            className="px-4 py-2 text-xs font-medium bg-sky-700 text-white rounded-md hover:bg-sky-800 disabled:opacity-50 cursor-pointer"
          >
            {busyFlash ? 'Flashing...' : 'Flash Firmware'}
          </button>
          {busyFlash && (
            <button
              type="button"
              onClick={() => void handleCancelFlash()}
              className="px-3 py-2 text-xs font-medium bg-red-600 text-white rounded-md hover:bg-red-700 cursor-pointer"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleVerifyFlash()}
            disabled={busyVerify || busyFlash || !firmwareFile || !selectedPort || mode !== 'agent'}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            {busyVerify ? 'Verifying...' : 'Verify Flash'}
          </button>
        </div>

        {(busyFlash || flashProgress > 0) && (
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-slate-600">
              <span>Progress</span>
              <span className="font-mono">{flashProgress}%</span>
            </div>
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-sky-600 transition-all"
                style={{ width: `${flashProgress}%` }}
              />
            </div>
          </div>
        )}

        {flashLogs.length > 0 && (
          <pre className="p-3 bg-slate-950 text-slate-100 rounded-md text-[11px] font-mono max-h-56 overflow-y-auto whitespace-pre-wrap">
            {flashLogs.join('\n')}
          </pre>
        )}
      </div>

      {/* Non-blocking Serial Monitor */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Terminal className="w-4 h-4 text-sky-700" />
            Serial Monitor (Non-blocking)
          </h3>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={serialBaud}
              onChange={(e) => setSerialBaud(Number(e.target.value))}
              className="px-2 py-1.5 border border-slate-300 rounded-md font-mono text-xs"
            >
              {ALLOWED_BAUD_RATES.map((rate) => (
                <option key={rate} value={rate}>
                  {rate}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void handleSerialToggle()}
              disabled={mode !== 'agent'}
              className={`px-3 py-1.5 font-medium rounded-md text-white cursor-pointer disabled:opacity-50 ${
                serialConnected ? 'bg-red-600 hover:bg-red-700' : 'bg-sky-700 hover:bg-sky-800'
              }`}
            >
              {serialConnected ? 'Disconnect' : 'Connect'}
            </button>
            <button
              type="button"
              onClick={() => setSerialPaused((p) => !p)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
            >
              {serialPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {serialPaused ? 'Resume' : 'Pause'}
            </button>
            <button
              type="button"
              onClick={() => setSerialLines([])}
              className="px-2.5 py-1.5 border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
            <button
              type="button"
              onClick={handleSaveSerialLogs}
              disabled={serialLines.length === 0}
              className="px-2.5 py-1.5 border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 disabled:opacity-50 flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Save Log
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showTimestamps}
              onChange={(e) => setShowTimestamps(e.target.checked)}
            />
            Timestamps
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => setAutoScroll(e.target.checked)}
            />
            Auto-scroll
          </label>
          <span className="font-mono text-slate-500">
            Port: {selectedPort || 'None'} · Lines: {serialLines.length}
          </span>
        </div>

        {serialError && (
          <div className="p-2.5 bg-red-50 border border-red-200 rounded-md flex items-center justify-between gap-2 text-xs text-red-800">
            <span>{serialError}</span>
            <button
              type="button"
              onClick={() => void handleSerialToggle()}
              className="px-2 py-1 bg-red-700 text-white rounded text-[11px] cursor-pointer"
            >
              Reconnect
            </button>
          </div>
        )}

        <div className="p-3 bg-slate-950 text-emerald-300 rounded-md font-mono text-[11px] h-64 overflow-y-auto space-y-0.5">
          {serialLines.length === 0 ? (
            <div className="text-slate-500">Serial monitor idle. Connect to a COM port to stream live output.</div>
          ) : (
            serialLines.map((line) => (
              <div key={line.seq} className="whitespace-pre-wrap break-all">
                {showTimestamps && <span className="text-slate-500 mr-2">[{line.ts.slice(11, 23)}]</span>}
                {line.text}
              </div>
            ))
          )}
          <div ref={monitorEndRef} />
        </div>

        <form onSubmit={(e) => void handleSerialSend(e)} className="flex gap-2">
          <input
            type="text"
            value={serialTx}
            onChange={(e) => setSerialTx(e.target.value)}
            disabled={!serialConnected}
            placeholder="Send command to serial port..."
            className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md font-mono disabled:bg-slate-50"
          />
          <button
            type="submit"
            disabled={!serialConnected || !serialTx}
            className="px-3 py-2 text-xs font-medium bg-sky-700 text-white rounded-md hover:bg-sky-800 disabled:opacity-50 flex items-center gap-1 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
