"use client";

import { useEffect, useRef, useState } from "react";
import { FiMic, FiMicOff, FiPaperclip, FiX } from "react-icons/fi";
import toast from "react-hot-toast";
import SendButton from "./SendButton";
import { useChat } from "@/context/ChatContext";
import { maxBackend } from "@/services/backend";

export default function ComposerActions({
  onSend,
  onStop,
  onVoiceResult,
  onVoiceCommand,
  attachment,
  onAttachmentChange,
  disabled = false,
  loading = false,
}) {
  const { voicePrefs, speakingMessageId, stopSpeaking } = useChat();
  const [listening, setListening] = useState(false);
  const [wakeMode, setWakeMode] = useState(false);

  const recognitionRef = useRef(null);
  const fileInputRef = useRef(null);
  const callbacksRef = useRef({ onVoiceResult, onVoiceCommand });

  useEffect(() => {
    callbacksRef.current = { onVoiceResult, onVoiceCommand };
  }, [onVoiceResult, onVoiceCommand]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const recognition = new SpeechRecognition();
    recognition.continuous = Boolean(voicePrefs.continuousMode);
    recognition.interimResults = false;
    recognition.lang = "en-US";

    recognition.onstart = () => setListening(true);

    recognition.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (!event.results[i].isFinal) continue;
        const transcript = event.results[i][0].transcript.trim();
        if (!transcript) continue;

        const wake = (voicePrefs.wakeWord || "max").toLowerCase();
        const lower = transcript.toLowerCase();
        const maxIndex = wake ? lower.indexOf(wake) : -1;

        if (maxIndex === -1) {
          if (voicePrefs.continuousMode && !disabled) {
            callbacksRef.current.onVoiceCommand?.(transcript);
          } else if (wakeMode && !disabled) {
            callbacksRef.current.onVoiceResult?.(transcript);
          } else if (!disabled) {
            callbacksRef.current.onVoiceCommand?.(transcript);
          }
          continue;
        }

        const command = transcript
          .slice(maxIndex + wake.length)
          .replace(/^[,:\s]+/, "")
          .trim();

        if (!command) {
          setWakeMode(true);
          continue;
        }

        setWakeMode(false);
        if (!disabled) {
          callbacksRef.current.onVoiceCommand?.(command);
        }
      }
    };

    recognition.onend = () => {
      setListening(false);
      setWakeMode(false);
    };

    recognition.onerror = (event) => {
      if (event.error !== "aborted" && event.error !== "no-speech") {
        toast.error(`Speech recognition error: ${event.error}`);
      }
      setListening(false);
      setWakeMode(false);
    };

    recognitionRef.current = recognition;
    return () => {
      recognition.abort();
      recognitionRef.current = null;
    };
  }, [voicePrefs.continuousMode, voicePrefs.wakeWord, wakeMode, disabled]);

  const toggleVoice = () => {
    if (disabled) return;
    if (speakingMessageId) stopSpeaking();

    const recognition = recognitionRef.current;
    if (!recognition) {
      toast.error("Voice recognition is not supported in this browser.");
      return;
    }

    if (listening) {
      recognition.stop();
      setListening(false);
      setWakeMode(false);
      return;
    }

    try {
      recognition.start();
    } catch (error) {
      toast.error(error.message || "Could not start microphone.");
    }
  };

  const handleFilePick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";

    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Failed to read file"));
        reader.readAsDataURL(file);
      });

      try {
        const uploaded = await maxBackend.uploadFileBase64(file.name, base64);
        onAttachmentChange?.({
          filename: uploaded.filename,
          sizeBytes: uploaded.size_bytes,
          textPreview: uploaded.text_preview,
          storedPath: uploaded.stored_path,
        });
        toast.success(`Attached ${uploaded.filename}`);
      } catch {
        // Fallback local text read if backend offline
        const textPreview = await file.text().catch(() => "");
        onAttachmentChange?.({
          filename: file.name,
          sizeBytes: file.size,
          textPreview: textPreview.slice(0, 8000),
        });
        toast.success(`Attached ${file.name} (local preview)`);
      }
    } catch (err) {
      toast.error(err.message || "File attachment failed");
    }
  };

  return (
    <div className="flex flex-col gap-2 px-4 pb-3">
      {attachment && (
        <div className="flex items-center justify-between rounded-xl border border-blue-500/30 bg-blue-500/10 px-3 py-1.5 text-xs text-blue-300">
          <span className="truncate">
            📎 {attachment.filename} ({Math.max(1, Math.round(attachment.sizeBytes / 1024))} KB)
          </span>
          <button
            type="button"
            onClick={() => onAttachmentChange?.(null)}
            className="ml-2 p-1 rounded hover:bg-white/10"
            title="Remove attachment"
          >
            <FiX size={13} />
          </button>
        </div>
      )}

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={toggleVoice}
            className={`flex h-9 w-9 items-center justify-center rounded-full transition ${
              disabled
                ? "cursor-not-allowed text-zinc-600"
                : wakeMode
                ? "animate-pulse bg-emerald-500 text-white"
                : listening
                ? "bg-red-500 text-white animate-pulse"
                : "text-slate-400 hover:bg-white/10 hover:text-white"
            }`}
            title={listening ? "Stop voice input" : "Start voice input"}
          >
            {listening ? <FiMicOff size={17} /> : <FiMic size={17} />}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={handleFilePick}
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => fileInputRef.current?.click()}
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-400 hover:bg-white/10 hover:text-white transition disabled:opacity-40"
            title="Attach document or code file"
          >
            <FiPaperclip size={17} />
          </button>
        </div>

        <div className="flex-1 px-3 text-xs text-slate-500 truncate">
          {loading
            ? "MAX AI is planning & executing tools..."
            : wakeMode
            ? "Wake word detected — listening..."
            : listening
            ? voicePrefs.continuousMode
              ? "Continuous voice conversation active..."
              : 'Listening — speak your command or say "MAX..."'
            : "Enter to send • Shift+Enter for newline"}
        </div>

        <SendButton
          onSend={onSend}
          onStop={onStop}
          disabled={disabled}
          loading={loading}
        />
      </div>
    </div>
  );
}
