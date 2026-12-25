import { useRef, useState } from "react";

interface QuickAddGoalInputProps {
  placeholder: string;
  onAdd: (title: string) => Promise<void>;
}

/**
 * Direct-on-paper writing line: no box border, no submit button.
 * Feels like placing your pen on the next blank line of a real journal.
 */
export function QuickAddGoalInput({
  placeholder,
  onAdd,
}: QuickAddGoalInputProps) {
  const [value, setValue] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const commit = async (keepFocus: boolean) => {
    const trimmed = value.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      await onAdd(trimmed);
      setValue("");
      if (keepFocus) {
        window.setTimeout(() => inputRef.current?.focus(), 0);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={() => inputRef.current?.focus()}
      className="group flex cursor-text items-center gap-3 px-2 py-2"
    >
      {/* Subtle pen dot matching notebook ink bullets */}
      <span
        aria-hidden="true"
        className="h-2 w-2 shrink-0 rounded-full bg-ink/25 transition-colors group-focus-within:bg-ink/60"
      />
      <input
        ref={inputRef}
        type="text"
        value={value}
        disabled={submitting}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void commit(true);
          } else if (e.key === "Escape") {
            setValue("");
            inputRef.current?.blur();
          }
        }}
        onBlur={() => {
          if (value.trim()) {
            void commit(false);
          }
        }}
        placeholder={placeholder}
        maxLength={180}
        className="w-full border-b border-transparent bg-transparent py-0.5 text-xl text-ink placeholder:text-ink-faint/80 placeholder:italic focus:border-paper-edge focus:outline-none"
      />
    </div>
  );
}
