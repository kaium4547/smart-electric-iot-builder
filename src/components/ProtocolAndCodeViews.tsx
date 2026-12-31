import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, FileCode2, Play, ShieldAlert } from 'lucide-react';
import { useStudio } from '../contexts/StudioContext';
import {
  PROTOCOL_COMMANDS,
  ProtocolCommand,
  buildAckEnvelope,
  buildCommandEnvelope,
  getModularTransportsOverview,
  validateCommandEnvelope,
  validateDeviceDescriptor,
} from '../lib/deviceProtocol';
import { triggerFileDownload } from '../lib/studioStorage';

export function ProtocolInspectorView() {
  const { activeProject, getActivePairingSecret, appendBuildLog } = useStudio();
  const [command, setCommand] = useState<ProtocolCommand>('SET_STATE');
  const [payloadText, setPayloadText] = useState('{\n  "channel_index": 1,\n  "state": true\n}');
  const [usePairingToken, setUsePairingToken] = useState(false);
  const [validationResult, setValidationResult] = useState<string | null>(null);
  const [validationOk, setValidationOk] = useState<boolean | null>(null);

  const descriptorCheck = useMemo(
    () => validateDeviceDescriptor(activeProject.descriptor),
    [activeProject.descriptor],
  );
  const transports = useMemo(() => getModularTransportsOverview(), []);
  const activeSecret = getActivePairingSecret(activeProject.identity.device_uuid);

  const applySamplePayload = (cmd: ProtocolCommand) => {
    setCommand(cmd);
    const samples: Record<ProtocolCommand, string> = {
      GET_DEVICE_INFO: '{}',
      GET_STATUS: '{}',
      GET_CAPABILITIES: '{}',
      SET_STATE: '{\n  "channel_index": 1,\n  "state": true\n}',
      SET_SPEED: '{\n  "channel_index": 1,\n  "level": 60\n}',
      SET_MODE: '{\n  "mode": "manual"\n}',
      GET_SENSOR_DATA: '{}',
      UPDATE_CONFIG: '{\n  "power_restore_policy": "always_off",\n  "button_debounce_ms": 50\n}',
      OTA_UPDATE: JSON.stringify(
        {
          firmware_version: '1.0.1',
          target_mcu_family: activeProject.descriptor.mcu_family,
          sha256: '0'.repeat(64),
          size_bytes: 512000,
          source: 'local_usb',
          artifact_ref: 'firmware-v1.0.1.bin',
          user_confirmed: true,
        },
        null,
        2,
      ),
    };
    setPayloadText(samples[cmd]);
    setUsePairingToken(cmd === 'UPDATE_CONFIG' || cmd === 'OTA_UPDATE');
    setValidationResult(null);
    setValidationOk(null);
  };

  const handleValidate = () => {
    let parsedPayload: Record<string, unknown> = {};
    try {
      parsedPayload = JSON.parse(payloadText || '{}') as Record<string, unknown>;
    } catch (err) {
      setValidationOk(false);
      setValidationResult(
        JSON.stringify(
          {
            error_code: 'INVALID_JSON',
            error_message: err instanceof Error ? err.message : 'Invalid JSON payload.',
          },
          null,
          2,
        ),
      );
      return;
    }

    const envelope = buildCommandEnvelope({
      deviceId: activeProject.descriptor.device_id,
      command,
      payload: parsedPayload,
      pairingToken: usePairingToken ? activeSecret?.token : undefined,
    });
    const checked = validateCommandEnvelope(envelope, activeProject.descriptor);
    const ack = buildAckEnvelope(envelope, {
      ok: checked.valid,
      error_code: checked.error_code,
      error_message: checked.errors.join(' | ') || undefined,
      payload: checked.valid ? { note: 'Validated locally (no physical device command transmitted).' } : {},
    });

    setValidationOk(checked.valid);
    setValidationResult(JSON.stringify({ request: envelope, simulated_ack: ack }, null, 2));
    appendBuildLog(
      `Protocol validator: ${command} -> ${checked.valid ? 'VALID' : `REJECTED (${checked.error_code})`}.`,
      checked.valid ? 'info' : 'warn',
    );
  };

  return (
    <div className="space-y-6">
      <section className="pb-4 border-b border-slate-200 dark:border-slate-800">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Universal Device Protocol v{activeProject.identity.protocol_version}
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Versioned Device Descriptor & strict command validator shared across all SMART ELECTRIC products
        </p>
      </section>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Active Device Descriptor</h3>
            <span className={`text-xs font-mono ${descriptorCheck.valid ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
              {descriptorCheck.valid ? 'Schema valid' : 'Schema invalid'}
            </span>
          </div>
          <pre className="p-3.5 rounded-md bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-80 leading-relaxed">
            {JSON.stringify(activeProject.descriptor, null, 2)}
          </pre>
        </div>

        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Command Envelope Validator</h3>
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-500 dark:text-slate-400 mb-1">Command</label>
              <select
                value={command}
                onChange={(e) => applySamplePayload(e.target.value as ProtocolCommand)}
                className="w-full px-3 py-2 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {PROTOCOL_COMMANDS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 pt-5 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={usePairingToken}
                onChange={(e) => setUsePairingToken(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Attach session OTP token</span>
            </label>
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Payload JSON</label>
            <textarea
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
              rows={5}
              className="w-full px-3 py-2 font-mono text-xs rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <button
            type="button"
            onClick={handleValidate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded bg-sky-700 text-white hover:bg-sky-800 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Validate Command Envelope</span>
          </button>

          {validationResult && (
            <div className="space-y-2">
              <div className={`inline-flex items-center gap-1.5 text-xs font-medium ${validationOk ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                {validationOk ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
                <span>{validationOk ? 'Envelope passed safety & schema checks' : 'Envelope rejected'}</span>
              </div>
              <pre className="p-3 rounded-md bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-56 leading-relaxed">
                {validationResult}
              </pre>
            </div>
          )}
        </div>
      </div>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Modular Transport Adapters</h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {transports.map((t) => (
            <div
              key={t.kind}
              className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5 text-xs"
            >
              <div className="font-semibold text-slate-900 dark:text-slate-100">{t.name}</div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {t.configured ? 'Ready' : 'Optional · Not configured'}
                {' · '}
                {t.requiresInternet ? 'Internet' : 'Offline'}
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed pt-1">{t.statusNote}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export function CodeEditorView() {
  const { activeProject, appendBuildLog } = useStudio();
  const id = activeProject.identity;
  const desc = activeProject.descriptor;

  const files = useMemo(() => {
    const channelDefines = desc.channels
      .map(
        (ch) =>
          `  { ${ch.index}, "${ch.name}", "${ch.kind}", ${ch.gpio ?? -1}, ${ch.safe_boot_state === 'off' ? 'false' : 'true'} },`,
      )
      .join('\n');

    return [
      {
        name: 'device_identity.h',
        language: 'cpp',
        content: `#pragma once
// Generated by Smart Electric Studio (Offline IDE)
// Public product identifiers only — NEVER hardcode private pairing secrets here.

#define SE_BRAND_ID           "${id.brand_id}"
#define SE_BRAND_NAME         "${id.brand_name}"
#define SE_MODEL_NUMBER       "${id.model_number}"
#define SE_PRODUCT_ID         "${id.product_id}"
#define SE_SERIAL_NUMBER      "${id.serial_number}"
#define SE_DEVICE_UUID        "${id.device_uuid}"
#define SE_HARDWARE_REV       "${id.hardware_revision}"
#define SE_FIRMWARE_VERSION   "${id.firmware_version}"
#define SE_PROTOCOL_VERSION   "${id.protocol_version}"
#define SE_MCU_FAMILY         "${desc.mcu_family}"
#define SE_SAFE_BOOT_OFF      ${activeProject.safe_boot_policy === 'always_off' ? 'true' : 'false'}
`,
      },
      {
        name: 'main.cpp',
        language: 'cpp',
        content: `#include <Arduino.h>
#include "device_identity.h"

struct ChannelDef {
  uint8_t index;
  const char* name;
  const char* kind;
  int8_t gpio;
  bool restoreLast;
};

static const ChannelDef CHANNELS[] = {
${channelDefines}
};

void setup() {
  Serial.begin(115200);
  delay(200);
  // Enforce safe OFF boot state on every configured output channel
  for (const auto& ch : CHANNELS) {
    if (ch.gpio >= 0 && strcmp(ch.kind, "sensor") != 0) {
      pinMode(ch.gpio, OUTPUT);
      digitalWrite(ch.gpio, LOW); // Adjust polarity to match relay driver hardware
    }
  }
  Serial.printf("SMART ELECTRIC %s (%s) FW v%s Proto v%s\\n",
                SE_MODEL_NUMBER, SE_SERIAL_NUMBER, SE_FIRMWARE_VERSION, SE_PROTOCOL_VERSION);
}

void loop() {
  // Handle local serial protocol commands & physical button polling here.
  delay(20);
}
`,
      },
      {
        name: 'platformio.ini',
        language: 'ini',
        content: `; Generated by Smart Electric Studio
[env:${desc.mcu_family}_${id.model_number.toLowerCase().replace(/[^a-z0-9]/g, '')}]
platform = ${desc.mcu_family === 'esp8266' ? 'espressif8266' : 'espressif32'}
board = ${desc.mcu_family === 'esp32c3' ? 'esp32-c3-devkitm-1' : 'esp32-s3-devkitc-1'}
framework = arduino
monitor_speed = 115200
build_flags =
  -DSE_PROTO_MAJOR=1
`,
      },
      {
        name: 'device_descriptor.json',
        language: 'json',
        content: JSON.stringify(desc, null, 2),
      },
    ];
  }, [activeProject, id, desc]);

  const [activeIdx, setActiveIdx] = useState(0);
  const [editedContents, setEditedContents] = useState<Record<string, string>>({});

  const currentFile = files[activeIdx] ?? files[0];
  const currentContent = editedContents[currentFile.name] ?? currentFile.content;
  const lineCount = currentContent.split('\n').length;

  const handleDownloadCurrent = () => {
    triggerFileDownload(currentFile.name, currentContent, 'text/plain;charset=utf-8');
    appendBuildLog(`Downloaded ${currentFile.name} from IDE editor.`);
  };

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Code Editor · {id.model_number}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Lightweight offline editor tailored for 4 GB RAM laptops · {id.serial_number}
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadCurrent}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-sky-700 text-white hover:bg-sky-800 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download {currentFile.name}</span>
        </button>
      </section>

      <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden bg-slate-950 text-slate-100">
        <div className="flex items-center gap-1 px-2 py-1.5 bg-slate-900 border-b border-slate-800 overflow-x-auto">
          {files.map((f, idx) => (
            <button
              key={f.name}
              type="button"
              onClick={() => setActiveIdx(idx)}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-mono rounded whitespace-nowrap shrink-0 cursor-pointer ${
                idx === activeIdx
                  ? 'bg-slate-800 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>{f.name}</span>
            </button>
          ))}
        </div>

        <div className="flex min-h-[380px] max-h-[540px] overflow-auto font-mono text-xs leading-6">
          <div
            aria-hidden="true"
            className="select-none py-3 px-3 text-right text-slate-600 bg-slate-950 border-r border-slate-800/80 tabular-nums shrink-0"
          >
            {Array.from({ length: lineCount }, (_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>
          <textarea
            value={currentContent}
            onChange={(e) =>
              setEditedContents((prev) => ({
                ...prev,
                [currentFile.name]: e.target.value,
              }))
            }
            spellCheck={false}
            className="flex-1 min-w-0 p-3 bg-slate-950 text-slate-100 focus:outline-none resize-none leading-6 font-mono text-xs"
          />
        </div>
      </div>
    </div>
  );
}
