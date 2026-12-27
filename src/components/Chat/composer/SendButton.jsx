"use client";

import { FiSend, FiSquare } from "react-icons/fi";

export default function SendButton({ onSend, onStop, disabled = false, loading = false }) {
  if (loading && onStop) {
    return (
      <button
        type="button"
        onClick={onStop}
        className="flex h-10 w-10 items-center justify-center rounded-full bg-red-600 text-white hover:bg-red-500 transition shadow-lg shadow-red-600/25"
        title="Stop generation"
      >
        <FiSquare size={15} />
      </button>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onSend}
      className={`flex h-10 w-10 items-center justify-center rounded-full transition ${
        disabled
          ? "cursor-not-allowed bg-zinc-700/60 text-zinc-500"
          : "bg-gradient-to-r from-blue-600 to-indigo-600 text-white hover:from-blue-500 hover:to-indigo-500 shadow-lg shadow-blue-600/25"
      }`}
      title="Send message"
    >
      <FiSend size={16} />
    </button>
  );
}
