"use client";

import { useEffect, useRef, useState } from "react";
import { FiMic, FiMicOff } from "react-icons/fi";
import toast from "react-hot-toast";
import { useChat } from "@/context/ChatContext";

export default function VoiceButton({
  onTranscript,
  onCommand,
  size = "md",
  className = "",
  label = "",
}) {
  const { voicePrefs, speakingMessageId, stopSpeaking } = useChat();
  const [listening, setListening] = useState(false);
  const [wakeMode, setWakeMode] = useState(false);
  const recognitionRef = useRef(null);
  const onTranscriptRef = useRef(onTranscript);
  const onCommandRef = useRef(onCommand);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
    onCommandRef.current = onCommand;
  }, [onTranscript, onCommand]);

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
        const wakeIdx = wake ? lower.indexOf(wake) : -1;

        if (wakeIdx !== -1) {
          const cmd = transcript.slice(wakeIdx + wake.length).replace(/^[,:\s]+/, "").trim();
          if (!cmd) {
            setWakeMode(true);
            continue;
          }
          setWakeMode(false);
          onCommandRef.current?.(cmd);
        } else if (voicePrefs.continuousMode || !wakeMode) {
          if (onCommandRef.current) {
            onCommandRef.current(transcript);
          } else {
            onTranscriptRef.current?.(transcript);
          }
        } else {
          onTranscriptRef.current?.(transcript);
        }
      }
    };

    recognition.onend = () => {
      setListening(false);
      setWakeMode(false);
    };

    recognition.onerror = (event) => {
      if (event.error !== "aborted" && event.error !== "no-speech") {
        toast.error(`Microphone error: ${event.error}`);
      }
      setListening(false);
      setWakeMode(false);
    };

    recognitionRef.current = recognition;
    return () => {
      recognition.abort();
      recognitionRef.current = null;
    };
  }, [voicePrefs.continuousMode, voicePrefs.wakeWord, wakeMode]);

  const toggle = () => {
    if (speakingMessageId) {
      stopSpeaking();
    }
    const rec = recognitionRef.current;
    if (!rec) {
      toast.error("Web Speech Recognition is not supported in this browser. Try Chrome or Edge.");
      return;
    }
    if (listening) {
      rec.stop();
      setListening(false);
      setWakeMode(false);
    } else {
      try {
        rec.start();
      } catch (err) {
        toast.error(err.message || "Could not access microphone.");
      }
    }
  };

  const sizeClass =
    size === "lg"
      ? "h-16 w-16 text-2xl"
      : size === "sm"
      ? "h-9 w-9 text-base"
      : "h-11 w-11 text-lg";

  return (
    <button
      type="button"
      onClick={toggle}
      className={`inline-flex items-center justify-center gap-2 rounded-full transition-all ${sizeClass} ${
        listening
          ? "bg-red-500 text-white shadow-lg shadow-red-500/40 animate-pulse"
          : "bg-gradient-to-tr from-blue-600 to-cyan-500 text-white shadow-lg shadow-blue-500/30 hover:scale-105"
      } ${className}`}
      title={listening ? "Stop listening" : "Activate voice assistant"}
    >
      {listening ? <FiMicOff /> : <FiMic />}
      {label && <span className="text-sm font-semibold">{label}</span>}
    </button>
  );
}
