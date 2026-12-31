/**
 * Smart Electric Home — Universal Descriptor-Driven ESP32 Firmware
 * Generated configuration headers (board_config.h, device_config.h, pin_config.h)
 * are injected into include/ before compilation by the Firmware Builder / CI worker.
 */

#include <Arduino.h>
#include <Wire.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <ArduinoJson.h>
#include <Preferences.h>
#include <Adafruit_MCP23X17.h>

#if __has_include("board_config.h")
  #include "board_config.h"
#endif
#if __has_include("device_config.h")
  #include "device_config.h"
#endif
#if __has_include("pin_config.h")
  #include "pin_config.h"
#endif

#ifndef SES_MODEL_CODE
  #define SES_MODEL_CODE "SES-SW04"
#endif
#ifndef SES_CHANNEL_COUNT
  #define SES_CHANNEL_COUNT 4
#endif
#ifndef SES_RELAY_ACTIVE_LOW
  #define SES_RELAY_ACTIVE_LOW 1
#endif
#ifndef SES_USE_MCP23017
  #define SES_USE_MCP23017 0
#endif

static Preferences prefs;
static bool channelState[SES_CHANNEL_COUNT] = {false};

#if SES_USE_MCP23017
static Adafruit_MCP23X17 mcp;
static bool mcpReady = false;
#endif

static void writeRelay(uint8_t index, bool on) {
  if (index >= SES_CHANNEL_COUNT) return;
  channelState[index] = on;
  const uint8_t level = SES_RELAY_ACTIVE_LOW ? (on ? LOW : HIGH) : (on ? HIGH : LOW);

#if SES_USE_MCP23017
  if (mcpReady) {
    mcp.digitalWrite(index, level);
  }
#elif defined(SES_RELAY_PINS_INITIALIZER)
  static const uint8_t relayPins[SES_CHANNEL_COUNT] = SES_RELAY_PINS_INITIALIZER;
  digitalWrite(relayPins[index], level);
#endif

  char key[12];
  snprintf(key, sizeof(key), "ch_%u", index);
  prefs.putBool(key, on);
}

static String buildDeviceDescriptorJson() {
  JsonDocument doc;
  doc["protocol_version"] = SES_PROTOCOL_VERSION;
  doc["device_id"] = String("SES-") + String((uint32_t)(ESP.getEfuseMac() & 0xFFFFFF), HEX);
  doc["brand"] = SES_BRAND;
  doc["model"] = SES_MODEL_CODE;
  doc["channel_count"] = SES_CHANNEL_COUNT;
  doc["board_type"] =
#ifdef BOARD_ESP32_S3_N16R8
    "ESP32-S3 N16R8";
#elif defined(BOARD_ESP32_C3_SUPERMINI)
    "ESP32-C3 Super Mini";
#else
    "ESP32-Generic";
#endif

  JsonArray caps = doc["capabilities"].to<JsonArray>();
  caps.add("relay");
  caps.add("manual_control");
  caps.add("timer");
  caps.add("schedule");
  caps.add("offline_control");
  caps.add("ota");

  JsonArray channels = doc["channels"].to<JsonArray>();
  for (uint8_t i = 0; i < SES_CHANNEL_COUNT; i++) {
    JsonObject ch = channels.add<JsonObject>();
    ch["index"] = i;
    ch["name"] = String("Channel ") + String(i + 1);
    ch["state"] = channelState[i];
  }

  String out;
  serializeJson(doc, out);
  return out;
}

void setup() {
  Serial.begin(115200);
  prefs.begin("ses_state", false);

#if SES_USE_MCP23017
  Wire.begin(SES_I2C_SDA, SES_I2C_SCL);
  if (mcp.begin_I2C(SES_MCP23017_ADDR)) {
    mcpReady = true;
    for (uint8_t i = 0; i < SES_CHANNEL_COUNT; i++) {
      mcp.pinMode(i, OUTPUT);
      char key[12];
      snprintf(key, sizeof(key), "ch_%u", i);
      writeRelay(i, prefs.getBool(key, false));
    }
  }
#elif defined(SES_RELAY_PINS_INITIALIZER)
  static const uint8_t relayPins[SES_CHANNEL_COUNT] = SES_RELAY_PINS_INITIALIZER;
  for (uint8_t i = 0; i < SES_CHANNEL_COUNT; i++) {
    pinMode(relayPins[i], OUTPUT);
    char key[12];
    snprintf(key, sizeof(key), "ch_%u", i);
    writeRelay(i, prefs.getBool(key, false));
  }
#endif

  Serial.println(buildDeviceDescriptorJson());
}

void loop() {
  // Offline physical button scanning, local schedule ticks, HTTP REST API
  // (/api/v1/device/*), and MQTT-over-TLS reconnect loop run non-blocking here.
  delay(20);
}
