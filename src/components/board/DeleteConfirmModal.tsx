import { useEffect } from "react";
import type { Category } from "../../types";

interface DeleteConfirmModalProps {
  category: Category | null;
  onCancel: () => void;
  onConfirm: (id: string) => Promise<void>;
}

export function DeleteConfirmModal({
  category,
  onCancel,
  onConfirm,
}: DeleteConfirmModalProps) {
  useEffect(() => {
    if (!category) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [category, onCancel]);

  if (!category) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/25 p-4 backdrop-blur-[2px]"
      onClick={onCancel}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-cat-title"
        onClick={(e) => e.stopPropagation()}
        className="paper-card animate-paper-in w-full max-w-sm rounded-2xl px-6 py-6"
      >
        <h2
          id="delete-cat-title"
          className="font-cursive text-3xl font-bold text-ink"
        >
          Delete “{category.name}”?
        </h2>
        <p className="mt-2 text-base text-ink-muted">
          This permanently removes this category and any goals inside it. If you
          might want it later, you can archive it instead.
        </p>

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl px-4 py-1.5 text-lg text-ink-muted hover:bg-paper-warm hover:text-ink"
          >
            Keep it
          </button>
          <button
            type="button"
            onClick={async () => {
              await onConfirm(category.id);
              onCancel();
            }}
            className="rounded-xl bg-red-700 px-4 py-1.5 text-lg text-white hover:bg-red-800"
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}
