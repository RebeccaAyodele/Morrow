import { useEffect, useState } from "react";
import { Check, Download, Monitor, Share2, Smartphone, X } from "lucide-react";
import { morrowApi } from "../../api/morrow";
import type { AppSettings, Category, Goal } from "../../types";
import { renderResolutionsWallpaperDataUrl } from "../../utils/wallpaperCanvas";

interface WallpaperModalProps {
  open: boolean;
  isMobile?: boolean;
  activeYear: number;
  settings: AppSettings;
  categories: Category[];
  yearlyGoalsByCategory: Record<string, Goal[]>;
  onClose: () => void;
}

export function WallpaperModal({
  open,
  isMobile = false,
  activeYear,
  settings,
  categories,
  yearlyGoalsByCategory,
  onClose,
}: WallpaperModalProps) {
  const [layout, setLayout] = useState<"desktop" | "phone">(
    isMobile ? "phone" : "desktop",
  );
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setLayout(isMobile ? "phone" : "desktop");
    }
  }, [open, isMobile]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setRendering(true);
    setError(null);
    setApplied(false);
    setSavedNotice(null);

    renderResolutionsWallpaperDataUrl({
      activeYear,
      settings,
      categories,
      yearlyGoalsByCategory,
      layout,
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
  }, [open, activeYear, settings, categories, yearlyGoalsByCategory, layout]);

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

  const handleDownloadPng = async () => {
    if (!previewUrl) return;
    setError(null);
    setSavedNotice(null);
    const filename = `morrow-${layout}-wallpaper-${activeYear}.png`;

    try {
      const resp = await fetch(previewUrl);
      const blob = await resp.blob();

      if (isMobile && typeof navigator !== "undefined" && navigator.share) {
        const file = new File([blob], filename, { type: "image/png" });
        const canShareFiles =
          typeof navigator.canShare === "function"
            ? navigator.canShare({ files: [file] })
            : false;
        if (canShareFiles) {
          await navigator.share({
            files: [file],
            title: `Morrow ${activeYear} Wallpaper`,
          });
          setSavedNotice(
            "Shared! Save it to your gallery and set it as your lock screen or home screen wallpaper.",
          );
          return;
        }
      }

      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
      setSavedNotice(
        isMobile
          ? "Wallpaper image saved! Open your phone's Gallery or Downloads to set it as your wallpaper."
          : `Saved ${filename}.`,
      );
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      const a = document.createElement("a");
      a.href = previewUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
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
        className="paper-card animate-paper-in relative max-h-[90dvh] w-full max-w-3xl overflow-y-auto rounded-2xl px-6 pt-8 pb-6 sm:px-7"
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
          className="font-cursive pr-6 text-3xl font-bold text-ink sm:text-4xl"
        >
          {layout === "phone"
            ? `${activeYear} Phone Lock-Screen Wallpaper`
            : `Set ${activeYear} Resolutions as Wallpaper`}
        </h2>
        <p className="mt-1 text-base text-ink-muted">
          Keep your resolutions gently in sight, rendered offline with your
          chosen background and handwriting.
        </p>

        {/* Layout switch: Phone (9:16) or Desktop (16:9) */}
        <div className="mt-3 inline-flex gap-1 rounded-full border border-paper-edge bg-paper-warm p-0.5 text-sm">
          <button
            type="button"
            onClick={() => setLayout("phone")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 transition-colors ${
              layout === "phone"
                ? "bg-ink text-paper"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span>Phone (9:16)</span>
          </button>
          <button
            type="button"
            onClick={() => setLayout("desktop")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 transition-colors ${
              layout === "desktop"
                ? "bg-ink text-paper"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <Monitor className="h-3.5 w-3.5" />
            <span>Desktop (16:9)</span>
          </button>
        </div>

        {/* Live wallpaper preview */}
        <div className="mt-4 flex justify-center overflow-hidden rounded-xl border border-paper-edge bg-paper-warm p-2 shadow-inner">
          {rendering ? (
            <div className="flex h-56 w-full items-center justify-center text-lg text-ink-muted">
              Sketching your wallpaper…
            </div>
          ) : previewUrl ? (
            <img
              src={previewUrl}
              alt={`${activeYear} Morrow resolutions wallpaper preview`}
              className={
                layout === "phone"
                  ? "block max-h-[46dvh] w-auto rounded-lg object-contain shadow-sm"
                  : "block aspect-video w-full rounded-lg object-cover"
              }
            />
          ) : null}
        </div>

        {error && (
          <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        {savedNotice && (
          <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            <Check className="h-4 w-4 shrink-0" />
            <span>{savedNotice}</span>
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
            onClick={() => void handleDownloadPng()}
            disabled={!previewUrl}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-base disabled:opacity-45 sm:text-lg ${
              isMobile
                ? "bg-ink text-paper hover:opacity-90"
                : "border border-paper-edge bg-paper-warm text-ink hover:bg-white"
            }`}
          >
            {isMobile ? (
              <Share2 className="h-4 w-4" />
            ) : (
              <Download className="h-4 w-4 text-ink-muted" />
            )}
            <span>{isMobile ? "Save / Share Wallpaper PNG" : "Save PNG"}</span>
          </button>

          {!isMobile && layout === "desktop" && (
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
          )}
        </div>
      </div>
    </div>
  );
}
