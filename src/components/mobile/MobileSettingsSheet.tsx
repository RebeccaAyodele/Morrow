import { useEffect, useRef, useState } from "react";
import {
  Bell,
  ChevronDown,
  Download,
  Feather,
  Palette,
  RefreshCw,
  Smartphone,
  Upload,
  Wifi,
} from "lucide-react";
import { morrowApi } from "../../api/morrow";
import type {
  AiConfigView,
  AppSettings,
  BackgroundTemplate,
  FontMode,
} from "../../types";
import { AiSettingsCard } from "../settings/AiSettingsCard";
import { LocalSyncCard } from "../settings/LocalSyncCard";
import { RemindersSettingsCard } from "../settings/RemindersSettingsCard";
import { UpdatesSettingsCard } from "../settings/UpdatesSettingsCard";

interface MobileSettingsSheetProps {
  open: boolean;
  settings: AppSettings;
  aiView: AiConfigView | null;
  onClose: () => void;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onUpdateAiView: (next: AiConfigView) => void;
  onOpenWallpaper: () => void;
  onReplayTour: () => void;
  onReloadAll: () => Promise<void>;
}

const MOBILE_TEMPLATES: { id: BackgroundTemplate; label: string }[] = [
  { id: "gingham", label: "Gingham" },
  { id: "floral", label: "Floral" },
  { id: "grid", label: "Grid" },
  { id: "slate", label: "Dark Slate" },
  { id: "wood", label: "Warm Wood" },
  { id: "dots", label: "Dot Grid" },
  { id: "lined", label: "Lined" },
  { id: "linen", label: "Linen" },
];

const MOBILE_SWATCHES = [
  "#a5d8ff",
  "#b7e4c7",
  "#ffd6ba",
  "#d8c7ff",
  "#fff0b3",
  "#ffccd5",
  "#3b556e",
  "#2f5d50",
  "#2b3036",
  "#6b4f3a",
];

type SheetSection =
  | "sync"
  | "design"
  | "reminders"
  | "ai"
  | "updates"
  | "backup";

export function MobileSettingsSheet({
  open,
  settings,
  aiView,
  onClose,
  onSaveSettings,
  onUpdateAiView,
  onOpenWallpaper,
  onReplayTour,
  onReloadAll,
}: MobileSettingsSheetProps) {
  const [openSection, setOpenSection] = useState<SheetSection | null>("sync");
  const [nameDraft, setNameDraft] = useState(settings.displayName);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setNameDraft(settings.displayName);
  }, [settings.displayName]);

  if (!open) return null;

  const commitName = () => {
    const trimmed = nameDraft.trim();
    if (trimmed === settings.displayName) return;
    void onSaveSettings({ ...settings, displayName: trimmed });
  };

  const activeTemplate = settings.backgroundTemplate || "gingham";
  const currentColor = settings.templateColors[activeTemplate] ?? "#a5d8ff";

  const toggleSection = (id: SheetSection) => {
    setOpenSection((prev) => (prev === id ? null : id));
  };

  const handleExport = async () => {
    setBackupMsg(null);
    try {
      const json = await morrowApi.exportJournalBackup();
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `morrow-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBackupMsg("Backup downloaded.");
    } catch (err) {
      setBackupMsg(String(err));
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await morrowApi.importJournalBackup(String(reader.result ?? ""));
        await onReloadAll();
        setBackupMsg("Backup restored cleanly.");
      } catch (err) {
        setBackupMsg(String(err));
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const renderSection = (
    id: SheetSection,
    title: string,
    subtitle: string,
    icon: React.ReactNode,
    body: React.ReactNode,
  ) => {
    const expanded = openSection === id;
    return (
      <div className="rounded-2xl border border-paper-edge bg-white/80">
        <button
          type="button"
          onClick={() => toggleSection(id)}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="text-ink-muted">{icon}</span>
            <div className="min-w-0">
              <div className="text-base font-semibold text-ink">{title}</div>
              <div className="truncate text-xs text-ink-muted">{subtitle}</div>
            </div>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-ink-muted transition-transform ${
              expanded ? "rotate-180" : ""
            }`}
          />
        </button>
        {expanded && (
          <div className="border-t border-paper-edge/60 px-4 py-3">{body}</div>
        )}
      </div>
    );
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end bg-ink/35 backdrop-blur-[1px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="font-clean max-h-[84vh] w-full overflow-y-auto rounded-t-[26px] border-t border-paper-edge bg-paper px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-paper-edge" />

        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="font-cursive text-3xl font-bold text-ink">
            Settings &amp; Sync
          </h2>
          <span className="text-xs text-ink-muted">
            Year {settings.activeYear}
          </span>
        </div>

        <div className="space-y-2.5">
          {renderSection(
            "sync",
            "Local Wi-Fi Sync",
            "Encrypted phone & laptop sync on your Wi-Fi",
            <Wifi className="h-4 w-4" />,
            <LocalSyncCard onSynced={onReloadAll} />,
          )}

          {renderSection(
            "design",
            "Appearance & Theme",
            `${activeTemplate} · ${settings.fontMode}`,
            <Palette className="h-4 w-4" />,
            <div className="space-y-4">
              <div>
                <p className="mb-2 text-xs font-semibold text-ink-muted">
                  Background template
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {MOBILE_TEMPLATES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        void onSaveSettings({
                          ...settings,
                          backgroundTemplate: t.id,
                        })
                      }
                      className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                        activeTemplate === t.id
                          ? "border-ink bg-ink text-paper"
                          : "border-paper-edge bg-paper text-ink"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold text-ink-muted">
                  Palette tint
                </p>
                <div className="flex flex-wrap gap-2">
                  {MOBILE_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Color ${hex}`}
                      onClick={() =>
                        void onSaveSettings({
                          ...settings,
                          templateColors: {
                            ...settings.templateColors,
                            [activeTemplate]: hex,
                          },
                        })
                      }
                      style={{ backgroundColor: hex }}
                      className={`h-7 w-7 rounded-full border-2 ${
                        currentColor.toLowerCase() === hex
                          ? "border-ink scale-110"
                          : "border-white shadow-xs"
                      }`}
                    />
                  ))}
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-paper-edge bg-white/85 px-2.5 py-0.5 text-xs text-ink-muted">
                    <input
                      type="color"
                      value={currentColor}
                      onChange={(e) =>
                        void onSaveSettings({
                          ...settings,
                          templateColors: {
                            ...settings.templateColors,
                            [activeTemplate]: e.target.value,
                          },
                        })
                      }
                      className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
                    />
                    <span>Custom</span>
                  </label>
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold text-ink-muted">
                  Font feel
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(["handwriting", "readable"] as FontMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() =>
                        void onSaveSettings({ ...settings, fontMode: mode })
                      }
                      className={`rounded-xl border px-3 py-2 text-sm capitalize ${
                        settings.fontMode === mode
                          ? "border-ink bg-paper-warm font-semibold text-ink"
                          : "border-paper-edge bg-white text-ink-muted"
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-paper-edge/60 pt-3">
                <button
                  type="button"
                  onClick={onOpenWallpaper}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-paper-edge bg-paper-warm px-3.5 py-2 text-sm font-semibold text-ink hover:bg-white"
                >
                  <Smartphone className="h-4 w-4 text-ink-muted" />
                  <span>Phone Lock-Screen Wallpaper</span>
                </button>
              </div>
            </div>,
          )}

          {renderSection(
            "reminders",
            "Gentle Reminders",
            "100% local daily & weekly nudges",
            <Bell className="h-4 w-4" />,
            <RemindersSettingsCard appSettings={settings} />,
          )}

          {renderSection(
            "ai",
            "Goal Recommendations",
            aiView?.config.mode === "off"
              ? "Off (100% offline)"
              : aiView?.config.mode ?? "Off",
            <Feather className="h-4 w-4" />,
            <AiSettingsCard aiView={aiView} onUpdated={onUpdateAiView} />,
          )}

          {renderSection(
            "updates",
            "App Updates",
            "Check GitHub Releases for newer APK",
            <RefreshCw className="h-4 w-4" />,
            <UpdatesSettingsCard />,
          )}

          {renderSection(
            "backup",
            "Profile, Backup & Year",
            settings.displayName
              ? `${settings.displayName} · JSON backup · Year`
              : "Journal name · Export or restore JSON",
            <Download className="h-4 w-4" />,
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="mobile-journal-name"
                  className="block text-xs font-semibold text-ink-muted"
                >
                  Your name or journal title
                </label>
                <input
                  id="mobile-journal-name"
                  type="text"
                  maxLength={40}
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onBlur={commitName}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      commitName();
                      (e.target as HTMLInputElement).blur();
                    }
                  }}
                  placeholder="e.g. Rebecca's Journal"
                  className="mt-1 w-full rounded-xl border border-paper-edge bg-white px-3 py-1.5 text-sm text-ink placeholder:text-ink-faint focus:border-ink/40 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-paper-edge/60 pt-2.5">
                <span className="text-sm text-ink">Active year</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void onSaveSettings({
                        ...settings,
                        activeYear: settings.activeYear - 1,
                      })
                    }
                    className="rounded-lg border border-paper-edge bg-paper px-2.5 py-1 text-sm text-ink"
                  >
                    ‹
                  </button>
                  <span className="font-semibold text-ink">
                    {settings.activeYear}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void onSaveSettings({
                        ...settings,
                        activeYear: settings.activeYear + 1,
                      })
                    }
                    className="rounded-lg border border-paper-edge bg-paper px-2.5 py-1 text-sm text-ink"
                  >
                    ›
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleExport()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-paper-edge bg-paper-warm px-3 py-1.5 text-sm text-ink"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-paper-edge bg-white px-3 py-1.5 text-sm text-ink"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Restore JSON</span>
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </div>

              {backupMsg && (
                <p className="text-xs text-ink-muted">{backupMsg}</p>
              )}
            </div>,
          )}
        </div>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={onReplayTour}
            className="rounded-xl border border-paper-edge bg-paper-warm px-4 py-2.5 text-sm font-semibold text-ink"
          >
            Replay tour
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl bg-ink py-2.5 text-base font-semibold text-paper"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
