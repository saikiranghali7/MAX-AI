"use client";

import { useChat } from "@/context/ChatContext";

export default function TypingIndicator() {
  const { loading } = useChat();
  if (!loading) return null;

  return (
    <div className="flex justify-start mb-4">
      <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#141A29]/90 px-4 py-3 text-xs text-slate-300 shadow-lg">
        <div className="flex gap-1">
          <span className="h-2 w-2 animate-bounce rounded-full bg-blue-500" />
          <span
            className="h-2 w-2 animate-bounce rounded-full bg-cyan-400"
            style={{ animationDelay: "150ms" }}
          />
          <span
            className="h-2 w-2 animate-bounce rounded-full bg-indigo-400"
            style={{ animationDelay: "300ms" }}
          />
        </div>
        <span>MAX AI is planning and executing...</span>
      </div>
    </div>
  );
}
