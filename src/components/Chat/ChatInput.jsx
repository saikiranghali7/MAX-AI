"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import Composer from "./composer/Composer";
import { useChat } from "@/context/ChatContext";
import { useUI } from "@/context/UIContext";
import { askAI } from "@/services/ai";

export default function ChatInput() {
  const [text, setText] = useState("");
  const [attachment, setAttachment] = useState(null);

  const {
    messages,
    addMessage,
    setBackendChatId,
    currentChatId,
    currentConversation,
    setLoading,
    loading,
    abortControllerRef,
    stopGeneration,
    autoTTS,
    speakText,
  } = useChat();

  const {
    activeTask,
    cancelTask,
    setActiveTask,
    refreshSystemSnapshot,
    pendingApproval,
    resolveApproval,
  } = useUI();

  const sendAIMessage = useCallback(
    async (prompt) => {
      if (!prompt?.trim() || loading) return;
      const cleanPrompt = prompt.trim();
      const attached = attachment;
      setAttachment(null);

      addMessage({
        role: "user",
        content: cleanPrompt,
        attachmentName: attached?.filename || null,
      });

      const controller = new AbortController();
      abortControllerRef.current = controller;
      setLoading(true);

      try {
        const response = await askAI(cleanPrompt, messages, {
          conversationId: currentConversation?.backendId || null,
          source: "web",
          attachment: attached,
          signal: controller.signal,
        });

        if (response.conversationId && currentChatId) {
          setBackendChatId(currentChatId, response.conversationId);
        }
        if (response.task) {
          setActiveTask(response.task);
          // If a step opened a website URL (e.g. open youtube), open it in the user's browser
          for (const st of response.task.steps || []) {
            const r = st.result || st.data;
            if (
              st.verified &&
              (st.tool_name === "open_app" || st.tool_name === "browser_open") &&
              r?.url &&
              String(r.url).startsWith("http")
            ) {
              const targetUrl = r.url;
              const win = window.open(targetUrl, "_blank", "noopener,noreferrer");
              if (!win || win.closed) {
                toast(
                  (t) => (
                    <div className="flex items-center gap-3">
                      <span>Pop-up blocked for {targetUrl}</span>
                      <a
                        href={targetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => toast.dismiss(t.id)}
                        className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-bold text-white"
                      >
                        Open ↗
                      </a>
                    </div>
                  ),
                  { duration: 8000 }
                );
              }
            }
          }
        }

        addMessage({
          role: "assistant",
          content: response.content,
          ragActive: response.ragActive,
          task: response.task,
          backendConversationId: response.conversationId,
        });

        if (autoTTS) {
          speakText(response.content);
        }
        refreshSystemSnapshot();
      } catch (error) {
        if (error.name === "AbortError") {
          addMessage({
            role: "assistant",
            content: "⏹️ Generation stopped.",
          });
        } else {
          toast.error(error.message || "Request failed");
          addMessage({
            role: "assistant",
            content: `❌ **Error:** ${
              error.message || "Could not complete your request."
            }`,
          });
        }
      } finally {
        abortControllerRef.current = null;
        setLoading(false);
      }
    },
    [
      loading,
      attachment,
      addMessage,
      abortControllerRef,
      setLoading,
      messages,
      currentConversation,
      currentChatId,
      setBackendChatId,
      setActiveTask,
      autoTTS,
      speakText,
      refreshSystemSnapshot,
    ]
  );

  const sendRef = useRef(sendAIMessage);
  useEffect(() => {
    sendRef.current = sendAIMessage;
  }, [sendAIMessage]);

  useEffect(() => {
    const handleSuggestion = (event) => {
      const prompt = event.detail?.prompt;
      if (!prompt) return;
      sendRef.current(prompt);
    };
    window.addEventListener("max-ai-suggestion", handleSuggestion);
    return () =>
      window.removeEventListener("max-ai-suggestion", handleSuggestion);
  }, []);

  const handleSend = () => {
    if (loading || !text.trim()) return;
    const prompt = text.trim();
    setText("");
    sendAIMessage(prompt);
  };

  const handleStop = () => {
    stopGeneration();
    if (
      activeTask?.id &&
      ["planning", "running", "awaiting_approval"].includes(activeTask.status)
    ) {
      cancelTask(activeTask.id);
    }
  };

  return (
    <div className="px-4 sm:px-6 pb-4 pt-2">
      {pendingApproval && (
        <div className="mb-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs">
            <div className="font-bold text-amber-300">
              🛡️ Confirm {pendingApproval.risk_level}-Risk Action
            </div>
            <div className="text-slate-200 mt-0.5">
              {pendingApproval.title} (<code>{pendingApproval.tool_name}</code>)
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => resolveApproval(pendingApproval.task_id, true)}
              className="rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              Approve & Continue
            </button>
            <button
              type="button"
              onClick={() => resolveApproval(pendingApproval.task_id, false)}
              className="rounded-xl bg-zinc-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-zinc-600"
            >
              Reject
            </button>
          </div>
        </div>
      )}

      <div className="mx-auto max-w-4xl">
        <Composer
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          onSend={handleSend}
          onStop={handleStop}
          onVoiceCommand={(cmd) => sendAIMessage(cmd)}
          attachment={attachment}
          onAttachmentChange={setAttachment}
          disabled={loading}
          loading={loading}
        />
      </div>
    </div>
  );
}
