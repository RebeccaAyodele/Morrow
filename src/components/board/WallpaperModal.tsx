import { useEffect, useState } from "react";
import { Check, Download, Monitor, X } from "lucide-react";
import { morrowApi } from "../../api/morrow";
import type { AppSettings, Category, Goal } from "../../types";
import { renderResolutionsWallpaperDataUrl } from "../../utils/wallpaperCanvas";

interface WallpaperModalProps {
  open: boolean;
  activeYear: number;
  settings: AppSettings;
  categories: Category[];
  yearlyGoalsByCategory: Record<string, Goal[]>;
  onClose: () => void;
}

export function WallpaperModal({
  open,
  activeYear,
  settings,
  categories,
  yearlyGoalsByCategory,
  onClose,
}: WallpaperModalProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setRendering(true);
    setError(null);
    setApplied(false);

    renderResolutionsWallpaperDataUrl({
      activeYear,
      settings,
      categories,
      yearlyGoalsByCategory,
    })
      .then((url) => {
        if (!active) return;
        setPreviewUrl(url);
      })
      .catch((err) => {
        if (!active) return;
        setError(String(err));
      })
      .finally(() => {
        if (active) setRendering(false);
      });

    return () => {
      active = false;
    };
  }, [open, activeYear, settings, categories, yearlyGoalsByCategory]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleApplyWallpaper = async () => {
    if (!previewUrl || applying) return;
    setApplying(true);
    setError(null);
    try {
      await morrowApi.setDesktopWallpaper(previewUrl);
      setApplied(true);
    } catch (err) {
      setError(String(err));
    } finally {
      setApplying(false);
    }
  };

  const handleDownloadPng = () => {
    if (!previewUrl) return;
    const a = document.createElement("a");
    a.href = previewUrl;
    a.download = `morrow-wallpaper-${activeYear}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wallpaper-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="paper-card animate-paper-in relative w-full max-w-3xl rounded-2xl px-7 pt-8 pb-6"
      >
        <div
          aria-hidden="true"
          className="paper-tape pointer-events-none absolute -top-3 left-1/2 h-6 w-28 -translate-x-1/2 rounded-[3px]"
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
          id="wallpaper-modal-title"
          className="font-cursive text-4xl font-bold text-ink"
        >
          Set {activeYear} Resolutions as Wallpaper
        </h2>
        <p className="mt-1 text-base text-ink-muted">
          Keep your resolutions gently in sight on your laptop desktop—rendered
          offline with your chosen background and handwriting.
        </p>

        {/* Live 16:9 wallpaper preview */}
        <div className="mt-4 overflow-hidden rounded-xl border border-paper-edge bg-paper-warm shadow-inner">
          {rendering ? (
            <div className="flex aspect-video items-center justify-center text-lg text-ink-muted">
              Sketching your wallpaper…
            </div>
          ) : previewUrl ? (
            <img
              src={previewUrl}
              alt={`${activeYear} Morrow resolutions wallpaper preview`}
              className="block aspect-video w-full object-cover"
            />
          ) : null}
        </div>

        {error && (
          <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        {applied && (
          <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-base text-emerald-800">
            <Check className="h-4 w-4" />
            <span>
              Applied! Minimize your windows to see your Morrow wallpaper on
              your desktop.
            </span>
          </p>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={!previewUrl}
            className="inline-flex items-center gap-1.5 rounded-xl border border-paper-edge bg-paper-warm px-4 py-2 text-lg text-ink hover:bg-white disabled:opacity-45"
          >
            <Download className="h-4 w-4 text-ink-muted" />
            <span>Save PNG</span>
          </button>

          <button
            type="button"
            onClick={() => void handleApplyWallpaper()}
            disabled={!previewUrl || applying}
            className="inline-flex items-center gap-2 rounded-xl bg-ink px-5 py-2 text-lg text-paper hover:opacity-90 disabled:opacity-45"
          >
            <Monitor className="h-4 w-4" />
            <span>
              {applying
                ? "Applying…"
                : applied
                  ? "Update Wallpaper Again"
                  : "Set as Windows Wallpaper"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
