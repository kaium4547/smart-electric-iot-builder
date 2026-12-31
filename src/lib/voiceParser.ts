import { UniversalDevice } from '../types/iot';

export interface VoiceIntentResult {
  rawText: string;
  language: 'bn' | 'en' | 'mixed';
  intent: 'power_on' | 'power_off' | 'set_speed' | 'set_brightness' | 'robot_chat' | 'unknown';
  targetDevice?: UniversalDevice;
  channelIndex?: number;
  value?: string;
  validated: boolean;
  responseText: string;
}

export function parseVoiceCommand(
  input: string,
  devices: UniversalDevice[],
): VoiceIntentResult {
  const text = input.trim();
  const lower = text.toLowerCase();
  const hasBengali = /[\u0980-\u09FF]/.test(text);
  const hasLatin = /[a-z]/i.test(text);
  const language: 'bn' | 'en' | 'mixed' = hasBengali && hasLatin ? 'mixed' : hasBengali ? 'bn' : 'en';

  if (lower.includes('dimooo') || lower.includes('dimoo') || text.includes('কেমন আছো')) {
    const robot = devices.find((d) => d.device_type === 'ai_desk_robot');
    return {
      rawText: text,
      language,
      intent: 'robot_chat',
      targetDevice: robot,
      validated: true,
      responseText:
        language === 'en'
          ? 'I am Ex Dimooo, running locally and ready to help with your Smart Electric Home.'
          : 'আমি Ex Dimooo! ভালো আছি। আপনার Smart Electric Home ডিভাইস কন্ট্রোল করতে প্রস্তুত।',
    };
  }

  const speedMatch = lower.match(/speed\s*(\d)/);
  if (speedMatch) {
    const speed = Number(speedMatch[1]);
    const fan = devices.find((d) => d.capabilities.includes('fan_speed'));
    if (!fan) {
      return {
        rawText: text,
        language,
        intent: 'set_speed',
        value: String(speed),
        validated: false,
        responseText: 'No device with fan_speed capability is paired yet.',
      };
    }
    return {
      rawText: text,
      language,
      intent: 'set_speed',
      targetDevice: fan,
      channelIndex: 0,
      value: String(Math.min(5, Math.max(0, speed))),
      validated: true,
      responseText: `Queued speed level ${speed} for ${fan.name}.`,
    };
  }

  const wantsOff = lower.includes('off') || text.includes('বন্ধ');
  const wantsOn = lower.includes('on') || text.includes('চালু') || text.includes('করো');
  const allLights = text.includes('সব') || lower.includes('all');

  if (wantsOff && allLights) {
    return {
      rawText: text,
      language,
      intent: 'power_off',
      targetDevice: devices.find((d) => d.capabilities.includes('relay')),
      value: 'ALL_OFF',
      validated: devices.some((d) => d.capabilities.includes('relay')),
      responseText: devices.length
        ? 'Validated ALL OFF command across paired relay devices.'
        : 'No paired relay devices found to turn off.',
    };
  }

  const matchedDevice =
    devices.find((d) => lower.includes(d.name.toLowerCase())) ||
    devices.find((d) => lower.includes('light') && d.device_type === 'smart_switch') ||
    devices.find((d) => lower.includes('fan') && d.device_type.includes('fan')) ||
    devices.find((d) => lower.includes('pump') && d.device_type === 'pump_controller');

  if (wantsOff || wantsOn) {
    const action = wantsOff ? 'power_off' : 'power_on';
    if (!matchedDevice) {
      return {
        rawText: text,
        language,
        intent: action,
        validated: false,
        responseText: 'Could not match a paired device with matching relay capability.',
      };
    }
    return {
      rawText: text,
      language,
      intent: action,
      targetDevice: matchedDevice,
      channelIndex: 0,
      value: action === 'power_on' ? '1' : '0',
      validated: matchedDevice.capabilities.includes('relay') || matchedDevice.capabilities.includes('dimmer'),
      responseText: `Validated ${action === 'power_on' ? 'ON' : 'OFF'} for ${matchedDevice.name} (Ch 1).`,
    };
  }

  return {
    rawText: text,
    language,
    intent: 'unknown',
    validated: false,
    responseText: 'Try: "Bedroom light on করো", "সব লাইট বন্ধ করো", "Fan speed 3 করো", or "Ex Dimooo, তুমি কেমন আছো?"',
  };
}
