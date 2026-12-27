import { maxBackend } from "./backend";

export async function askAI(
  message,
  history = [],
  { conversationId = null, source = "web", attachment = null, signal = undefined } = {}
) {
  try {
    const data = await maxBackend.chat({
      message,
      conversationId,
      source,
      attachmentText: attachment?.textPreview,
      attachmentName: attachment?.filename,
      signal,
    });
    return {
      role: "assistant",
      content: data.reply,
      ragActive: Boolean(data.rag_active),
      conversationId: data.conversation_id,
      task: data.task || null,
      backendUsed: true,
    };
  } catch (backendErr) {
    if (backendErr.name === "AbortError") {
      throw backendErr;
    }

    // Fallback to Next.js /api/chat ONLY for pure Q&A if Python backend is offline
    const isNetworkErr =
      backendErr.message?.includes("Failed to fetch") ||
      backendErr.message?.includes("NetworkError") ||
      backendErr.message?.includes("ECONNREFUSED");

    if (!isNetworkErr) {
      throw backendErr;
    }

    const response = await fetch("/api/chat", {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, history }),
    });
    const data = await response.json();
    if (!data.success) {
      throw new Error(
        data.error || "Python backend is offline and fallback LLM failed."
      );
    }
    return {
      role: "assistant",
      content: `${data.reply}\n\n> *Note: Running in Q&A fallback mode because the MAX Python Agent Backend (${backendErr.message}) is offline.*`,
      ragActive: Boolean(data.ragActive),
      backendUsed: false,
    };
  }
}
