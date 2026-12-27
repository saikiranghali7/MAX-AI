"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { getBackendUrl, maxBackend } from "@/services/backend";

const ChatContext = createContext(null);

const STORAGE_KEY = "max-ai-conversations";
const CURRENT_CHAT_KEY = "max-ai-current-chat";
const VOICE_PREFS_KEY = "max-ai-voice-prefs";

const DEFAULT_VOICE_PREFS = {
  autoTTS: true,
  continuousMode: false,
  useServerTTS: false,
  voiceName: "en-US-AriaNeural",
  rate: 1.05,
  pitch: 1.0,
  vadSensitivity: 0.6,
  wakeWord: "max",
};

function createChat() {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    title: "New Chat",
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

const emptySubscribe = () => () => {};

export function ChatProvider({ children }) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [conversations, setConversations] = useState(() => {
    if (typeof window === "undefined") return [createChat()];
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore corrupt storage
    }
    return [createChat()];
  });

  const [currentChatId, setCurrentChatId] = useState(() => {
    if (typeof window === "undefined") return null;
    try {
      const savedCurrent = localStorage.getItem(CURRENT_CHAT_KEY);
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const exists = parsed.some((c) => c.id === savedCurrent);
          return exists ? savedCurrent : parsed[0].id;
        }
      }
    } catch {
      // ignore
    }
    return null;
  });

  const [loading, setLoading] = useState(false);
  const [voicePrefs, setVoicePrefs] = useState(() => {
    if (typeof window === "undefined") return DEFAULT_VOICE_PREFS;
    try {
      const raw = localStorage.getItem(VOICE_PREFS_KEY);
      if (raw) return { ...DEFAULT_VOICE_PREFS, ...JSON.parse(raw) };
    } catch {
      // ignore
    }
    return DEFAULT_VOICE_PREFS;
  });

  const [speakingMessageId, setSpeakingMessageId] = useState(null);
  const audioRef = useRef(null);
  const abortControllerRef = useRef(null);

  const activeChatId = currentChatId || conversations[0]?.id || null;

  useEffect(() => {
    if (!isClient) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
    } catch {
      // ignore quota error
    }
  }, [conversations, isClient]);

  useEffect(() => {
    if (!isClient || !activeChatId) return;
    try {
      localStorage.setItem(CURRENT_CHAT_KEY, activeChatId);
    } catch {
      // ignore
    }
  }, [activeChatId, isClient]);

  useEffect(() => {
    if (!isClient) return;
    try {
      localStorage.setItem(VOICE_PREFS_KEY, JSON.stringify(voicePrefs));
    } catch {
      // ignore
    }
  }, [voicePrefs, isClient]);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setSpeakingMessageId(null);
  }, []);

  const updateVoicePrefs = useCallback((patch) => {
    setVoicePrefs((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleAutoTTS = useCallback(() => {
    setVoicePrefs((prev) => {
      if (prev.autoTTS) stopSpeaking();
      return { ...prev, autoTTS: !prev.autoTTS };
    });
  }, [stopSpeaking]);

  const speakText = useCallback(
    async (text, messageId = null) => {
      if (typeof window === "undefined" || !text) return;
      stopSpeaking();

      const cleanText = text
        .replace(/```[\s\S]*?```/g, " code block ")
        .replace(/[*_#`>]/g, "")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .trim();

      if (!cleanText) return;

      const activeId = messageId || "active";

      if (voicePrefs.useServerTTS) {
        try {
          setSpeakingMessageId(activeId);
          const res = await maxBackend.synthesizeSpeech(
            cleanText.slice(0, 2000),
            voicePrefs.voiceName,
            voicePrefs.rate
          );
          if (res.success && res.url) {
            const audio = new Audio(`${getBackendUrl()}${res.url}`);
            audioRef.current = audio;
            audio.onended = () => setSpeakingMessageId(null);
            audio.onerror = () => setSpeakingMessageId(null);
            await audio.play();
            return;
          }
        } catch {
          // fallback to browser speechSynthesis
        }
      }

      if (!("speechSynthesis" in window)) {
        setSpeakingMessageId(null);
        return;
      }

      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.rate = Number(voicePrefs.rate) || 1.05;
      utterance.pitch = Number(voicePrefs.pitch) || 1.0;
      utterance.volume = 1.0;

      utterance.onstart = () => setSpeakingMessageId(activeId);
      utterance.onend = () => setSpeakingMessageId(null);
      utterance.onerror = () => setSpeakingMessageId(null);
      window.speechSynthesis.speak(utterance);
    },
    [stopSpeaking, voicePrefs]
  );

  const currentConversation =
    conversations.find((chat) => chat.id === activeChatId) || conversations[0] || null;

  const messages = currentConversation?.messages || [];

  const addMessage = useCallback(
    (message, targetChatId = null) => {
      const chatIdToUpdate = targetChatId || activeChatId;
      setConversations((previous) =>
        previous.map((chat) => {
          if (chat.id !== chatIdToUpdate) return chat;
          let title = chat.title;
          if (title === "New Chat" && message.role === "user") {
            const cleanTitle = message.content.replace(/\s+/g, " ").trim();
            title =
              cleanTitle.length > 42
                ? cleanTitle.slice(0, 42) + "..."
                : cleanTitle || "New Chat";
          }
          return {
            ...chat,
            title,
            backendId: message.backendConversationId || chat.backendId,
            messages: [...chat.messages, { ...message, timestamp: Date.now() }],
            updatedAt: Date.now(),
          };
        })
      );
    },
    [activeChatId]
  );

  const setBackendChatId = useCallback((localChatId, backendId) => {
    if (!backendId) return;
    setConversations((prev) =>
      prev.map((c) => (c.id === localChatId ? { ...c, backendId } : c))
    );
  }, []);

  const updateMessage = useCallback(
    (messageIndex, newContent) => {
      setConversations((previous) =>
        previous.map((chat) => {
          if (chat.id !== activeChatId) return chat;
          const updatedMessages = [...chat.messages];
          if (messageIndex < 0 || messageIndex >= updatedMessages.length) {
            return chat;
          }
          updatedMessages[messageIndex] = {
            ...updatedMessages[messageIndex],
            content: newContent,
          };
          return { ...chat, messages: updatedMessages, updatedAt: Date.now() };
        })
      );
    },
    [activeChatId]
  );

  const newChat = useCallback(() => {
    const chat = createChat();
    setConversations((previous) => [chat, ...previous]);
    setCurrentChatId(chat.id);
    setLoading(false);
    return chat.id;
  }, []);

  const switchChat = useCallback(
    (chatId) => {
      const exists = conversations.some((chat) => chat.id === chatId);
      if (!exists) return;
      setCurrentChatId(chatId);
      setLoading(false);
    },
    [conversations]
  );

  const renameChat = useCallback((chatId, title) => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    setConversations((previous) =>
      previous.map((chat) =>
        chat.id === chatId
          ? { ...chat, title: cleanTitle, updatedAt: Date.now() }
          : chat
      )
    );
  }, []);

  const deleteChat = useCallback(
    (chatId) => {
      setConversations((previous) => {
        if (previous.length <= 1) {
          const fresh = createChat();
          setCurrentChatId(fresh.id);
          return [fresh];
        }
        const remaining = previous.filter((chat) => chat.id !== chatId);
        if (chatId === activeChatId) {
          setCurrentChatId(remaining[0]?.id || null);
        }
        return remaining;
      });
      setLoading(false);
    },
    [activeChatId]
  );

  const clearCurrentChat = useCallback(() => {
    setConversations((previous) =>
      previous.map((chat) =>
        chat.id === activeChatId
          ? { ...chat, title: "New Chat", messages: [], backendId: null, updatedAt: Date.now() }
          : chat
      )
    );
  }, [activeChatId]);

  const stopGeneration = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setLoading(false);
  }, []);

  if (!isClient) {
    return null;
  }

  return (
    <ChatContext.Provider
      value={{
        conversations,
        currentConversation,
        currentChatId: activeChatId,
        messages,
        addMessage,
        updateMessage,
        setBackendChatId,
        newChat,
        switchChat,
        renameChat,
        deleteChat,
        clearCurrentChat,
        loading,
        setLoading,
        abortControllerRef,
        stopGeneration,
        autoTTS: voicePrefs.autoTTS,
        voicePrefs,
        updateVoicePrefs,
        toggleAutoTTS,
        speakingMessageId,
        speakText,
        stopSpeaking,
      }}
    >
      {children}
    </ChatContext.Provider>
  );
}

export function useChat() {
  const context = useContext(ChatContext);
  if (!context) {
    throw new Error("useChat must be used inside ChatProvider");
  }
  return context;
}
