"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { FiMic, FiPlay, FiSquare, FiVolume2 } from "react-icons/fi";
import AppLayout from "@/components/layout/AppLayout";
import VoiceButton from "@/components/Voice/VoiceButton";
import { useChat } from "@/context/ChatContext";
import { maxBackend } from "@/services/backend";

export default function VoicePage() {
  const {
    voicePrefs,
    updateVoicePrefs,
    speakText,
    stopSpeaking,
    speakingMessageId,
  } = useChat();
  const [voices, setVoices] = useState([
    { id: "en-US-AriaNeural", label: "Aria (US Female - Natural)" },
    { id: "en-US-GuyNeural", label: "Guy (US Male - Warm)" },
    { id: "en-IN-NeerjaNeural", label: "Neerja (India Female - Natural)" },
  ]);
  const [testPhrase, setTestPhrase] = useState(
    "Hello! I am MAX AI, your autonomous personal assistant. Voice synthesis and interruptible playback are active."
  );
  const [lastTranscript, setLastTranscript] = useState("");

  useEffect(() => {
    maxBackend
      .listVoices()
      .then((res) => {
        if (res.voices?.length) setVoices(res.voices);
      })
      .catch(() => {});
  }, []);

  const saveToBackend = async (next) => {
    updateVoicePrefs(next);
    try {
      await maxBackend.updatePreferences({
        voice: {
          auto_tts: next.autoTTS ?? voicePrefs.autoTTS,
          continuous_mode: next.continuousMode ?? voicePrefs.continuousMode,
          voice_name: next.voiceName ?? voicePrefs.voiceName,
          rate: next.rate ?? voicePrefs.rate,
          pitch: next.pitch ?? voicePrefs.pitch,
          vad_sensitivity: next.vadSensitivity ?? voicePrefs.vadSensitivity,
          wake_word: next.wakeWord ?? voicePrefs.wakeWord,
        },
      });
    } catch {
      // local preferences still persisted
    }
  };

  return (
    <AppLayout>
      <div className="flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-4xl space-y-6">
          <div>
            <h1 className="text-2xl font-bold">Voice Studio & Settings</h1>
            <p className="text-sm text-slate-400">
              Configure continuous voice conversations, wake word, neural Edge-TTS voice, and interruptible speech playback.
            </p>
          </div>

          {/* Interactive Mic Tester */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 flex flex-col sm:flex-row items-center gap-6">
            <VoiceButton
              size="lg"
              onCommand={(cmd) => {
                setLastTranscript(cmd);
                toast.success(`Recognized: "${cmd}"`);
              }}
              onTranscript={(t) => setLastTranscript(t)}
            />
            <div className="flex-1 space-y-2 text-center sm:text-left">
              <h2 className="text-sm font-bold flex items-center justify-center sm:justify-start gap-2">
                <FiMic className="text-blue-400" /> Live Microphone & Wake-Word Test
              </h2>
              <p className="text-xs text-slate-400">
                Click the mic orb to test speech recognition. Speaking interrupts active TTS automatically.
              </p>
              {lastTranscript && (
                <div className="rounded-xl bg-black/30 border border-white/10 px-3 py-2 text-xs text-cyan-300">
                  Captured transcript: &ldquo;{lastTranscript}&rdquo;
                </div>
              )}
            </div>
          </div>

          {/* Toggles & Sliders */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold">Auto-Speak Responses (TTS)</div>
                <div className="text-xs text-slate-400">
                  Automatically read MAX AI replies aloud.
                </div>
              </div>
              <button
                type="button"
                onClick={() => saveToBackend({ autoTTS: !voicePrefs.autoTTS })}
                className={`px-4 py-1.5 rounded-xl text-xs font-semibold ${
                  voicePrefs.autoTTS
                    ? "bg-blue-600 text-white"
                    : "bg-white/10 text-slate-300"
                }`}
              >
                {voicePrefs.autoTTS ? "Enabled" : "Disabled"}
              </button>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold">Continuous Voice Conversation</div>
                <div className="text-xs text-slate-400">
                  Keep microphone listening across multi-turn voice conversations.
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  saveToBackend({ continuousMode: !voicePrefs.continuousMode })
                }
                className={`px-4 py-1.5 rounded-xl text-xs font-semibold ${
                  voicePrefs.continuousMode
                    ? "bg-emerald-600 text-white"
                    : "bg-white/10 text-slate-300"
                }`}
              >
                {voicePrefs.continuousMode ? "Continuous" : "Push-to-Talk"}
              </button>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold">Neural Server TTS (Edge-TTS)</div>
                <div className="text-xs text-slate-400">
                  Use backend Edge-TTS neural voices instead of built-in browser speech.
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  saveToBackend({ useServerTTS: !voicePrefs.useServerTTS })
                }
                className={`px-4 py-1.5 rounded-xl text-xs font-semibold ${
                  voicePrefs.useServerTTS
                    ? "bg-indigo-600 text-white"
                    : "bg-white/10 text-slate-300"
                }`}
              >
                {voicePrefs.useServerTTS ? "Neural Server" : "Browser Local"}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/10">
              <label className="space-y-1.5 text-xs">
                <span className="font-semibold text-slate-300">Neural Voice</span>
                <select
                  value={voicePrefs.voiceName}
                  onChange={(e) => saveToBackend({ voiceName: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-[#121624] px-3 py-2 text-xs"
                >
                  {voices.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-semibold text-slate-300">Wake Word</span>
                <input
                  type="text"
                  value={voicePrefs.wakeWord}
                  onChange={(e) => saveToBackend({ wakeWord: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-xs"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-semibold text-slate-300">
                  Speech Rate: {voicePrefs.rate}x
                </span>
                <input
                  type="range"
                  min="0.7"
                  max="1.5"
                  step="0.05"
                  value={voicePrefs.rate}
                  onChange={(e) =>
                    saveToBackend({ rate: parseFloat(e.target.value) })
                  }
                  className="w-full"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-semibold text-slate-300">
                  VAD Sensitivity: {voicePrefs.vadSensitivity}
                </span>
                <input
                  type="range"
                  min="0.1"
                  max="1.0"
                  step="0.1"
                  value={voicePrefs.vadSensitivity}
                  onChange={(e) =>
                    saveToBackend({ vadSensitivity: parseFloat(e.target.value) })
                  }
                  className="w-full"
                />
              </label>
            </div>
          </div>

          {/* Speech Playback Test */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-3">
            <div className="text-sm font-bold flex items-center gap-2">
              <FiVolume2 className="text-cyan-400" /> Test Voice Playback
            </div>
            <textarea
              rows={2}
              value={testPhrase}
              onChange={(e) => setTestPhrase(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-black/25 p-3 text-xs outline-none"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => speakText(testPhrase, "voice-test")}
                className="flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 px-4 py-2 text-xs font-semibold text-white"
              >
                <FiPlay size={13} /> Speak Phrase
              </button>
              {speakingMessageId && (
                <button
                  type="button"
                  onClick={stopSpeaking}
                  className="flex items-center gap-2 rounded-xl bg-red-600 hover:bg-red-500 px-4 py-2 text-xs font-semibold text-white"
                >
                  <FiSquare size={13} /> Interrupt Playback
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
