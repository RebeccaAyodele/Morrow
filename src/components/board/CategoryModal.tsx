import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { Category } from "../../types";
import { TAPE_PRESETS } from "./paperStyles";

interface CategoryModalProps {
  open: boolean;
  mode: "create" | "edit";
  initialCategory?: Category | null;
  activeYear: number;
  onClose: () => void;
  onSubmit: (data: {
    name: string;
    description: string;
    paperStyle: string;
  }) => Promise<void>;
}

export function CategoryModal({
  open,
  mode,
  initialCategory,
  activeYear,
  onClose,
  onSubmit,
}: CategoryModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [paperStyle, setPaperStyle] = useState("sky");
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    if (mode === "edit" && initialCategory) {
      setName(initialCategory.name);
      setDescription(initialCategory.description ?? "");
      setPaperStyle(initialCategory.paperStyle ?? "sky");
    } else {
      setName("");
      setDescription("");
      setPaperStyle("sky");
    }
    setSaving(false);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [open, mode, initialCategory]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const selectedTape =
    TAPE_PRESETS.find((t) => t.id === paperStyle)?.color ?? TAPE_PRESETS[0].color;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        description: description.trim(),
        paperStyle,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/25 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="category-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="paper-card animate-paper-in relative w-full max-w-md rounded-2xl px-7 pt-8 pb-6"
      >
        {/* Live preview tape strip */}
        <div
          aria-hidden="true"
          style={{ "--tape-color": selectedTape } as React.CSSProperties}
          className="paper-tape pointer-events-none absolute -top-3 left-1/2 h-6 w-24 -translate-x-1/2 rounded-[3px]"
        />

        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-3.5 right-3.5 flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-paper-warm hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>

        <h2
          id="category-modal-title"
          className="font-cursive text-4xl font-bold text-ink"
        >
          {mode === "create" ? `New ${activeYear} Page` : "Edit Category Page"}
        </h2>
        <p className="mt-0.5 text-base text-ink-muted">
          Give this life area a simple name—like Finance, Intellectual, or Career.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="category-name"
              className="block text-base text-ink-muted"
            >
              Category name
            </label>
            <input
              ref={inputRef}
              id="category-name"
              type="text"
              required
              maxLength={48}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Intellectual"
              className="mt-1 w-full rounded-xl border border-paper-edge bg-white/80 px-3.5 py-2.5 text-xl text-ink placeholder:text-ink-faint focus:border-ink/40 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="category-description"
              className="block text-base text-ink-muted"
            >
              Short note <span className="text-ink-faint">(optional)</span>
            </label>
            <textarea
              id="category-description"
              rows={2}
              maxLength={140}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What does this area mean to you this year?"
              className="mt-1 w-full resize-none rounded-xl border border-paper-edge bg-white/80 px-3.5 py-2 text-lg text-ink placeholder:text-ink-faint focus:border-ink/40 focus:outline-none"
            />
          </div>

          <div>
            <span className="block text-base text-ink-muted">Tape color</span>
            <div className="mt-2 flex items-center gap-2.5">
              {TAPE_PRESETS.map((preset) => {
                const active = paperStyle === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.label}
                    aria-label={`Tape color ${preset.label}`}
                    onClick={() => setPaperStyle(preset.id)}
                    style={{ backgroundColor: preset.color }}
                    className={`h-8 w-8 rounded-full border transition-transform ${
                      active
                        ? "scale-110 border-ink ring-2 ring-ink/25"
                        : "border-ink/20 hover:scale-105"
                    }`}
                  />
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-lg text-ink-muted hover:bg-paper-warm hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim() || saving}
              className="rounded-xl border border-ink/20 bg-ink px-5 py-2 text-lg text-paper transition-opacity hover:opacity-90 disabled:opacity-45"
            >
              {saving
                ? "Saving…"
                : mode === "create"
                  ? "Pin to board"
                  : "Save changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
