import React, { useState } from 'react';
import { Mic } from 'lucide-react';
import { parseVoiceCommand, VoiceIntentResult } from '../lib/voiceParser';
import { dispatchCloudCommand } from '../lib/deviceAdapter';
import { useAuth } from '../contexts/AuthContext';
import { UniversalDevice } from '../types/iot';

const SAMPLE_PROMPTS = [
  'Bedroom light on করো.',
  'সব লাইট বন্ধ করো.',
  'Fan speed 3 করো.',
  'Ex Dimooo, তুমি কেমন আছো?',
];

export function VoiceAssistantView({
  devices,
  onCommandSent,
}: {
  devices: UniversalDevice[];
  onCommandSent: () => Promise<void>;
}) {
  const { user } = useAuth();
  const [input, setInput] = useState(SAMPLE_PROMPTS[0]);
  const [result, setResult] = useState<VoiceIntentResult | null>(null);
  const [dispatching, setDispatching] = useState(false);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseVoiceCommand(input, devices);
    setResult(parsed);
    if (parsed.validated && parsed.targetDevice && user && parsed.intent !== 'robot_chat') {
      setDispatching(true);
      try {
        await dispatchCloudCommand({
          ownerId: user.uid,
          deviceId: parsed.targetDevice.device_id,
          channelIndex: parsed.channelIndex ?? 0,
          action: parsed.intent,
          value: parsed.value,
          source: 'voice',
        });
        await onCommandSent();
      } finally {
        setDispatching(false);
      }
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Bilingual Voice Command Engine</h2>
        <p className="text-sm text-slate-500">
          Voice Input → Speech Recognition → Intent Engine → Device Selection → Capability Validation → Device Adapter.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap gap-2">
          {SAMPLE_PROMPTS.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => setInput(sample)}
              className="px-3 py-1.5 text-xs bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md cursor-pointer"
            >
              {sample}
            </button>
          ))}
        </div>

        <form onSubmit={handleAnalyze} className="flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Speak or type Bengali / English command..."
            className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
          <button
            type="submit"
            disabled={dispatching}
            className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-sky-700 rounded-md hover:bg-sky-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Mic className="w-4 h-4" />
            <span>{dispatching ? 'Dispatching...' : 'Parse & Validate'}</span>
          </button>
        </form>

        {result && (
          <div className="border border-slate-200 rounded-lg p-4 bg-slate-50 text-xs space-y-1.5">
            <p className="font-semibold text-slate-900">{result.responseText}</p>
            <p className="font-mono text-slate-600">
              Language: {result.language} · Intent: {result.intent} · Capability validated: {result.validated ? 'Yes' : 'No'}
              {result.targetDevice ? ` · Target: ${result.targetDevice.name} (${result.targetDevice.device_id})` : ''}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export function RobotManagerView({ devices }: { devices: UniversalDevice[] }) {
  const [expression, setExpression] = useState<'calm' | 'happy' | 'focused' | 'sleep'>('calm');
  const robot = devices.find((d) => d.device_type === 'ai_desk_robot');

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Ex Dimooo AI Desk Robot</h2>
        <p className="text-sm text-slate-500">Companion hardware module powered by ESP32-S3 with OLED display, touch dial, and voice hooks.</p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <img
            src="/src/assets/images/ex_dimooo_robot_1798253445756.jpg"
            alt="Ex Dimooo AI Desk Robot"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover min-h-[280px]"
          />
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-3">
            <h3 className="text-base font-semibold text-slate-900">OLED Expression Preview</h3>
            <div className="bg-slate-950 text-sky-200 rounded-lg h-28 flex items-center justify-center font-mono text-2xl tracking-widest">
              {expression === 'calm' && '( •  • )'}
              {expression === 'happy' && '( ^  ^ )'}
              {expression === 'focused' && '( -  - )'}
              {expression === 'sleep' && '( z  z )'}
            </div>
            <div className="grid grid-cols-4 gap-2">
              {(['calm', 'happy', 'focused', 'sleep'] as const).map((mood) => (
                <button
                  key={mood}
                  type="button"
                  onClick={() => setExpression(mood)}
                  className={`py-2 text-xs font-medium capitalize rounded-md border cursor-pointer ${
                    expression === mood ? 'bg-sky-700 text-white border-sky-700' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {mood}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 text-xs text-slate-600 space-y-1">
            <p className="font-medium text-slate-900">
              Pairing status: {robot ? `Paired (${robot.device_id})` : 'Not paired yet (pair model SES-RB01)'}
            </p>
            <p>Supported capabilities: OLED Display · Expressions · Touch Interaction · Voice Wake Word · OTA</p>
          </div>
        </div>
      </div>
    </div>
  );
}
