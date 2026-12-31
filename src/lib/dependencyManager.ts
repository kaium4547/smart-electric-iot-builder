import { McuBoardRegistryEntry } from '../data/mcuCompatibilityRegistry';
import { FeasibilityReport } from './hardwareFeasibilityEngine';

export interface FirmwareDependency {
  id: string;
  pioSpec: string;
  version: string;
  families: Array<'esp8266' | 'esp32'>;
  frameworks: Array<'arduino' | 'espidf'>;
  reason: string;
  installedLocally: false; // Honest status: no local PlatformIO/ESP-IDF runner inside browser sandbox
}

export interface ResolvedBuildManifest {
  targetFamily: 'esp8266' | 'esp32';
  platformioPlatform: 'espressif8266 @ 4.2.1' | 'espressif32 @ 6.9.0';
  framework: 'arduino' | 'espidf';
  chipTarget: string;
  boardId: string;
  envName: string;
  dependencies: FirmwareDependency[];
  buildFlags: string[];
  platformioIni: string;
  idfComponentNote?: string;
  installScriptSh: string;
}

const LIBRARY_CATALOG: Record<string, Omit<FirmwareDependency, 'installedLocally'>> = {
  arduino_json: {
    id: 'arduino_json',
    pioSpec: 'bblanchon/ArduinoJson @ 7.2.1',
    version: '7.2.1',
    families: ['esp8266', 'esp32'],
    frameworks: ['arduino'],
    reason: 'Device descriptor JSON, local REST API payloads, and MQTT telemetry/commands.',
  },
  pubsub_client: {
    id: 'pubsub_client',
    pioSpec: 'knolleary/PubSubClient @ 2.8.0',
    version: '2.8.0',
    families: ['esp8266', 'esp32'],
    frameworks: ['arduino'],
    reason: 'MQTT client for remote state/command sync over TLS.',
  },
  mcp23017: {
    id: 'mcp23017',
    pioSpec: 'adafruit/Adafruit MCP23017 Arduino Library @ 2.3.2',
    version: '2.3.2',
    families: ['esp8266', 'esp32'],
    frameworks: ['arduino'],
    reason: 'Low-speed 16-bit I2C GPIO expander driver (lights, switches, float sensors).',
  },
  onewire: {
    id: 'onewire',
    pioSpec: 'paulstoffregen/OneWire @ 2.3.8',
    version: '2.3.8',
    families: ['esp8266', 'esp32'],
    frameworks: ['arduino'],
    reason: '1-Wire bus support for DS18B20 temperature sensors.',
  },
  dallas_temp: {
    id: 'dallas_temp',
    pioSpec: 'milesburton/DallasTemperature @ 3.11.0',
    version: '3.11.0',
    families: ['esp8266', 'esp32'],
    frameworks: ['arduino'],
    reason: 'DS18B20 digital temperature sensor conversion.',
  },
  bme280: {
    id: 'bme280',
    pioSpec: 'adafruit/Adafruit BME280 Library @ 2.2.4',
    version: '2.2.4',
    families: ['esp8266', 'esp32'],
    frameworks: ['arduino'],
    reason: 'I2C temperature/humidity/pressure telemetry sensor.',
  },
};

export interface DependencySelectionInput {
  board: McuBoardRegistryEntry;
  report: FeasibilityReport;
  includeMqtt: boolean;
  includeLocalApi: boolean;
  includeOta: boolean;
  enabledModules: string[];
  preferredFramework?: 'arduino' | 'espidf';
}

export function resolveFirmwareDependencies(input: DependencySelectionInput): ResolvedBuildManifest {
  const { board, report, includeMqtt, includeLocalApi, enabledModules } = input;
  const targetFamily = board.buildTarget.familyTarget;

  // Never allow Arduino core if board explicitly lists ESP-IDF only (e.g., C5/H2/H4/P4)
  const arduinoSupported = board.buildTarget.availableFrameworks.some((f) => /arduino/i.test(f));
  const framework: 'arduino' | 'espidf' =
    input.preferredFramework === 'espidf' || !arduinoSupported ? 'espidf' : 'arduino';

  const platformioPlatform: 'espressif8266 @ 4.2.1' | 'espressif32 @ 6.9.0' =
    targetFamily === 'esp8266' ? 'espressif8266 @ 4.2.1' : 'espressif32 @ 6.9.0';

  const neededIds: string[] = [];
  if (framework === 'arduino') {
    if (includeLocalApi || includeMqtt || enabledModules.includes('device_descriptor')) {
      neededIds.push('arduino_json');
    }
    if (includeMqtt) neededIds.push('pubsub_client');
    if (report.resources.mcp23017ChipsNeeded > 0 || enabledModules.includes('gpio_expander')) {
      neededIds.push('mcp23017');
    }
    if (enabledModules.includes('sensor_onewire')) {
      neededIds.push('onewire', 'dallas_temp');
    }
    if (enabledModules.includes('sensor_bme280')) {
      neededIds.push('bme280');
    }
  }

  const dependencies: FirmwareDependency[] = neededIds
    .map((id) => LIBRARY_CATALOG[id])
    .filter((lib) => lib && lib.families.includes(targetFamily) && lib.frameworks.includes(framework))
    .map((lib) => ({ ...lib, installedLocally: false }));

  const buildFlags: string[] = [
    `-DSES_MCU_FAMILY_${targetFamily.toUpperCase()}=1`,
    `-DSES_CHIP_TARGET=\\"${board.buildTarget.chipTarget}\\"`,
    `-DSES_BOARD_ID=\\"${board.id}\\"`,
  ];

  if (board.id.includes('esp32-c3-supermini')) {
    buildFlags.push('-DARDUINO_USB_CDC_ON_BOOT=1', '-DARDUINO_USB_MODE=1');
  }
  if (board.id.includes('esp32-s3')) {
    buildFlags.push('-DARDUINO_USB_MODE=1');
    if (board.psram.present && board.psram.type === 'octal') {
      buildFlags.push('-DBOARD_HAS_PSRAM');
    }
  }
  if (targetFamily === 'esp8266') {
    buildFlags.push('-DPIO_FRAMEWORK_ARDUINO_LWIP2_LOW_MEMORY');
  }
  if (!board.connectivity.wifi) {
    buildFlags.push('-DSES_NO_WIFI_RADIO=1');
  }

  const extraLines: string[] = [];
  if (board.buildTarget.psramBuildFlag) {
    extraLines.push(board.buildTarget.psramBuildFlag);
    extraLines.push('board_build.psram_type = opi');
  }
  if (board.flash.typicalMb) {
    extraLines.push(`board_upload.flash_size = ${board.flash.typicalMb}MB`);
  }
  if (board.buildTarget.flashMode) {
    extraLines.push(`board_build.flash_mode = ${board.buildTarget.flashMode}`);
  }
  if (targetFamily === 'esp32' && board.flash.typicalMb && board.flash.typicalMb >= 4) {
    extraLines.push(
      board.flash.typicalMb >= 16
        ? 'board_build.partitions = default_16MB.csv'
        : 'board_build.partitions = min_spiffs.csv',
    );
  }

  const libDepsSection =
    dependencies.length > 0
      ? `lib_deps =\n${dependencies.map((d) => `  ${d.pioSpec}`).join('\n')}`
      : '; No external PlatformIO library dependencies required for this target';

  const envName = board.buildTarget.defaultEnvName;
  const platformioIni = `; Auto-generated by Smart Electric IoT Builder (Phase 3)
; Strictly isolated target family: ${targetFamily.toUpperCase()} (${board.buildTarget.platformioPlatform})
; NEVER flash an ESP32 binary onto an ESP8266 device or vice-versa.

[platformio]
default_envs = ${envName}

[env:${envName}]
platform = ${platformioPlatform}
framework = ${framework}
board = ${board.buildTarget.defaultBoardId}
monitor_speed = 115200
upload_protocol = ${board.buildTarget.uploadProtocol}
${extraLines.join('\n')}
build_flags =
${buildFlags.map((f) => `  ${f}`).join('\n')}
${libDepsSection}
`;

  const installScriptSh = `#!/usr/bin/env bash
set -euo pipefail

echo "=== Smart Electric IoT Builder — Toolchain & Dependency Setup ==="
echo "Target: ${board.name} (${targetFamily} / ${framework})"

if ! command -v pio >/dev/null 2>&1; then
  echo "PlatformIO CLI not found. Install via: python3 -m pip install --upgrade platformio"
  exit 1
fi

echo "Installing pinned platform and library dependencies for env '${envName}'..."
pio pkg install -e "${envName}"

echo "Compiling firmware (Phase 3 build — does NOT flash USB)..."
pio run -e "${envName}"

echo "Computing SHA-256 checksum of compiled binary..."
BIN_PATH=".pio/build/${envName}/firmware.bin"
if [ -f "$BIN_PATH" ]; then
  ls -lh "$BIN_PATH"
  sha256sum "$BIN_PATH" > ".pio/build/${envName}/firmware.bin.sha256"
  cat ".pio/build/${envName}/firmware.bin.sha256"
else
  echo "ERROR: Expected binary not found at $BIN_PATH"
  exit 1
fi
`;

  const idfComponentNote =
    framework === 'espidf'
      ? `Target "${board.name}" uses ESP-IDF (${board.buildTarget.chipTarget}). Run "idf.py set-target ${board.buildTarget.chipTarget} && idf.py build" in an ESP-IDF v5.x environment.`
      : undefined;

  return {
    targetFamily,
    platformioPlatform,
    framework,
    chipTarget: board.buildTarget.chipTarget,
    boardId: board.id,
    envName,
    dependencies,
    buildFlags,
    platformioIni,
    idfComponentNote,
    installScriptSh,
  };
}
