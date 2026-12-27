"use client";

export default function ComposerInput({
  value,
  onChange,
  onKeyDown,
  disabled = false,
}) {
  return (
    <textarea
      rows={1}
      value={value}
      disabled={disabled}
      onChange={onChange}
      onKeyDown={onKeyDown}
      placeholder={
        disabled
          ? "MAX is working on your request..."
          : "Ask MAX AI anything or give a real task (e.g. 'Organize my Downloads folder', 'Open Chrome', 'Search AI news')..."
      }
      className="w-full resize-none bg-transparent px-5 pt-4 pb-2 text-base outline-none placeholder:text-slate-500 disabled:cursor-not-allowed"
      style={{ color: "var(--text)" }}
    />
  );
}
