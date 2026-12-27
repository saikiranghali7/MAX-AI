"use client";

import ComposerInput from "./ComposerInput";
import ComposerActions from "./ComposerActions";

export default function Composer({
  value,
  onChange,
  onKeyDown,
  onSend,
  onStop,
  onVoiceCommand,
  attachment,
  onAttachmentChange,
  disabled = false,
  loading = false,
}) {
  const handleVoiceResult = (transcript) => {
    if (!transcript || disabled) return;
    onChange({ target: { value: transcript } });
  };

  return (
    <div
      className={`rounded-3xl border transition shadow-xl ${
        loading ? "border-blue-500/60" : "border-white/15"
      }`}
      style={{ backgroundColor: "var(--surface-elevated)" }}
    >
      <ComposerInput
        value={value}
        onChange={onChange}
        onKeyDown={onKeyDown}
        disabled={disabled}
      />

      <ComposerActions
        onSend={onSend}
        onStop={onStop}
        onVoiceResult={handleVoiceResult}
        onVoiceCommand={onVoiceCommand}
        attachment={attachment}
        onAttachmentChange={onAttachmentChange}
        disabled={disabled}
        loading={loading}
      />
    </div>
  );
}
