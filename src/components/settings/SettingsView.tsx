import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Bell,
  Check,
  ChevronDown,
  Download,
  Feather,
  Lock,
  Monitor,
  Palette,
  RefreshCw,
  Type,
  Upload,
  User,
  Wifi,
} from "lucide-react";
import { morrowApi } from "../../api/morrow";
import type {
  AiConfigView,
  AppSettings,
  BackgroundTemplate,
  FontMode,
} from "../../types";
import { AiSettingsCard } from "./AiSettingsCard";
import { LocalSyncCard } from "./LocalSyncCard";
import { RemindersSettingsCard } from "./RemindersSettingsCard";
import { UpdatesSettingsCard } from "./UpdatesSettingsCard";

interface SettingsViewProps {
  settings: AppSettings;
  aiView: AiConfigView | null;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onUpdateAiView: (next: AiConfigView) => void;
  onRestoredBackup: () => Promise<void>;
  onOpenWallpaper: () => void;
  onReplayTour: () => void;
  onBack: () => void;
}

type SettingsSectionId =
  | "design"
  | "profile"
  | "sync"
  | "reminders"
  | "ai"
  | "updates";

const TEMPLATES: {
  id: BackgroundTemplate;
  name: string;
  subtitle: string;
  previewClass: string;
}[] = [
  {
    id: "gingham",
    name: "Gingham",
    subtitle: "Checkered journal cloth",
    previewClass: "bg-template-gingham",
  },
  {
    id: "floral",
    name: "Floral Botanical",
    subtitle: "Delicate pressed flowers",
    previewClass: "bg-template-floral",
  },
  {
    id: "grid",
    name: "Blueprint Grid",
    subtitle: "Clean architectural graph",
    previewClass: "bg-template-grid",
  },
  {
    id: "slate",
    name: "Dark Slate Desk",
    subtitle: "Grounded charcoal studio mat",
    previewClass: "bg-template-slate",
  },
  {
    id: "wood",
    name: "Warm Wood",
    subtitle: "Classic walnut study desk",
    previewClass: "bg-template-wood",
  },
  {
    id: "dots",
    name: "Dot Grid",
    subtitle: "Classic bullet journal",
    previewClass: "bg-template-dots",
  },
  {
    id: "lined",
    name: "Lined",
    subtitle: "Ruled notebook paper",
    previewClass: "bg-template-lined",
  },
  {
    id: "linen",
    name: "Warm Linen",
    subtitle: "Minimal tinted paper",
    previewClass: "bg-template-linen",
  },
];

const COLOR_SWATCHES = [
  // Soft journal tones
  { label: "Sky Blue", hex: "#a5d8ff" },
  { label: "Sage Green", hex: "#b7e4c7" },
  { label: "Warm Peach", hex: "#ffd6ba" },
  { label: "Lavender", hex: "#d8c7ff" },
  { label: "Butter", hex: "#fff0b3" },
  { label: "Blush Rose", hex: "#ffccd5" },
  // Grounded / bold tones
  { label: "Slate Navy", hex: "#3b556e" },
  { label: "Forest Pine", hex: "#2f5d50" },
  { label: "Charcoal", hex: "#2b3036" },
  { label: "Espresso Wood", hex: "#6b4f3a" },
  { label: "Terracotta", hex: "#b85d43" },
  { label: "Steel Blue", hex: "#5c7c99" },
];

export function SettingsView({
  settings,
  aiView,
  onSaveSettings,
  onUpdateAiView,
  onRestoredBackup,
  onOpenWallpaper,
  onReplayTour,
  onBack,
}: SettingsViewProps) {
  const [openSection, setOpenSection] = useState<SettingsSectionId | null>(null);
  const [nameDraft, setNameDraft] = useState(settings.displayName);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [pendingRestoreJson, setPendingRestoreJson] = useState<string | null>(
    null,
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setNameDraft(settings.displayName);
  }, [settings.displayName]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") {
        (e.target as HTMLElement).blur();
        return;
      }
      onBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onBack]);

  const activeTemplate = settings.backgroundTemplate || "gingham";
  const currentColor = settings.templateColors[activeTemplate] ?? "#a5d8ff";
  const activeTemplateName =
    TEMPLATES.find((t) => t.id === activeTemplate)?.name ?? activeTemplate;

  const aiSummary =
    aiView?.config.mode === "ollama"
      ? `Local Ollama${aiView.config.ollamaModel ? ` · ${aiView.config.ollamaModel}` : ""}`
      : aiView?.config.mode === "external"
        ? `External · ${aiView.config.externalProvider}`
        : "Off";

  const toggleSection = (id: SettingsSectionId) => {
    setOpenSection((prev) => (prev === id ? null : id));
  };

  const selectTemplate = (templateId: BackgroundTemplate) => {
    void onSaveSettings({ ...settings, backgroundTemplate: templateId });
  };

  const selectTemplateColor = (hex: string) => {
    void onSaveSettings({
      ...settings,
      templateColors: {
        ...settings.templateColors,
        [activeTemplate]: hex,
      },
    });
  };

  const selectFontMode = (mode: FontMode) => {
    void onSaveSettings({ ...settings, fontMode: mode });
  };

  const commitName = () => {
    const trimmed = nameDraft.trim();
    if (trimmed === settings.displayName) return;
    void onSaveSettings({ ...settings, displayName: trimmed });
  };

  const handleExportBackup = async () => {
    setBackupMsg(null);
    try {
      const json = await morrowApi.exportJournalBackup();
      const dateStamp = new Date().toISOString().slice(0, 10);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `morrow-backup-${dateStamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBackupMsg(`Downloaded morrow-backup-${dateStamp}.json`);
    } catch (err) {
      setBackupMsg(`Could not export backup: ${String(err)}`);
    }
  };

  const handlePickBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPendingRestoreJson(reader.result);
        setBackupMsg(null);
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestoreJson) return;
    try {
      const status = await morrowApi.importJournalBackup(pendingRestoreJson);
      setPendingRestoreJson(null);
      await onRestoredBackup();
      setBackupMsg(
        `Restored ${status.categoryCount} categories and ${status.goalCount} goals.`,
      );
    } catch (err) {
      setPendingRestoreJson(null);
      setBackupMsg(String(err));
    }
  };

  const renderGroup = (params: {
    id: SettingsSectionId;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    tapeColor: string;
    children: React.ReactNode;
  }) => {
    const isOpen = openSection === params.id;
    return (
      <section className="paper-card animate-paper-in relative overflow-hidden rounded-2xl">
        <button
          type="button"
          onClick={() => toggleSection(params.id)}
          aria-expanded={isOpen}
          className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left transition-colors hover:bg-paper-warm/50"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span
              style={{ backgroundColor: params.tapeColor }}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-ink/15 text-ink"
            >
              {params.icon}
            </span>
            <div className="min-w-0">
              <h2 className="font-cursive text-3xl leading-none font-bold text-ink">
                {params.title}
              </h2>
              <p className="mt-1 truncate text-base text-ink-muted">
                {params.subtitle}
              </p>
            </div>
          </div>
          <ChevronDown
            className={`h-5 w-5 shrink-0 text-ink-muted transition-transform duration-200 ${
              isOpen ? "rotate-180 text-ink" : ""
            }`}
          />
        </button>

        {isOpen && (
          <div className="border-t border-paper-edge/80 px-6 pt-5 pb-6">
            {params.children}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="flex min-h-screen flex-col px-4 py-4 sm:px-8">
      <header className="mx-auto flex w-full max-w-2xl items-center justify-between py-1">
        <button
          type="button"
          onClick={onBack}
          className="paper-card flex items-center gap-2 rounded-xl px-3.5 py-2 text-lg text-ink transition-transform hover:-translate-x-0.5"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Board</span>
        </button>

        <div className="paper-card flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm text-ink-muted">
          <Lock className="h-3.5 w-3.5" />
          <span>Saved locally on this device</span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 pt-6 pb-16">
        <div className="mb-6">
          <h1 className="font-cursive inline-block rounded-2xl bg-paper/85 px-5 py-1 text-5xl font-bold text-ink shadow-2xs backdrop-blur-[1px]">
            Settings &amp; Profile
          </h1>
          <p className="mt-2 inline-block rounded-full bg-paper/75 px-4 py-0.5 text-base text-ink-muted">
            Click any section below to expand it.
          </p>
        </div>

        <div className="space-y-4">
          {/* 1. Design & Appearance */}
          {renderGroup({
            id: "design",
            title: "Design & Appearance",
            subtitle: `${activeTemplateName} · ${
              settings.fontMode === "readable" ? "Clean Print" : "Handwriting"
            } · Desktop Wallpaper`,
            icon: <Palette className="h-5 w-5" />,
            tapeColor: currentColor,
            children: (
              <div className="space-y-6">
                {/* Background Templates */}
                <div>
                  <p className="text-base text-ink-muted">
                    Background template (previews live behind this card)
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    {TEMPLATES.map((tpl) => {
                      const isSelected = activeTemplate === tpl.id;
                      const tplColor =
                        settings.templateColors[tpl.id] ?? "#a5d8ff";
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => selectTemplate(tpl.id)}
                          className={`overflow-hidden rounded-xl border text-left transition-all ${
                            isSelected
                              ? "border-ink/50 ring-2 ring-ink/20"
                              : "border-paper-edge hover:border-ink/35"
                          }`}
                        >
                          <div
                            className={`relative h-16 w-full ${tpl.previewClass}`}
                            style={
                              {
                                "--board-tint": tplColor,
                                backgroundAttachment: "scroll",
                                backgroundSize:
                                  tpl.id === "gingham"
                                    ? "40px 40px"
                                    : undefined,
                              } as React.CSSProperties
                            }
                          >
                            {isSelected && (
                              <span className="absolute top-2 right-2 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-paper">
                                <Check className="h-3 w-3" />
                              </span>
                            )}
                          </div>
                          <div className="bg-paper px-3 py-1.5">
                            <p className="text-lg font-semibold leading-tight text-ink">
                              {tpl.name}
                            </p>
                            <p className="text-xs text-ink-muted">
                              {tpl.subtitle}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Color for selected template */}
                <div className="border-t border-paper-edge/70 pt-5">
                  <p className="text-base text-ink-muted">
                    Color for <strong className="text-ink">{activeTemplateName}</strong>
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    {COLOR_SWATCHES.map((swatch) => {
                      const isActive =
                        currentColor.toLowerCase() === swatch.hex.toLowerCase();
                      return (
                        <button
                          key={swatch.hex}
                          type="button"
                          title={swatch.label}
                          aria-label={swatch.label}
                          onClick={() => selectTemplateColor(swatch.hex)}
                          style={{ backgroundColor: swatch.hex }}
                          className={`flex h-9 w-9 items-center justify-center rounded-full border transition-transform ${
                            isActive
                              ? "scale-110 border-ink ring-2 ring-ink/25"
                              : "border-ink/20 hover:scale-105"
                          }`}
                        >
                          {isActive && <Check className="h-4 w-4 text-ink" />}
                        </button>
                      );
                    })}

                    <label className="flex cursor-pointer items-center gap-2 rounded-full border border-paper-edge bg-white/80 px-3 py-1.5 text-sm text-ink-muted hover:border-ink/35 hover:text-ink">
                      <input
                        type="color"
                        value={currentColor}
                        onChange={(e) => selectTemplateColor(e.target.value)}
                        className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0"
                      />
                      <span>Custom</span>
                    </label>
                  </div>
                </div>

                {/* Writing Style */}
                <div className="border-t border-paper-edge/70 pt-5">
                  <div className="flex items-center gap-2 text-sm uppercase tracking-wider text-ink-muted">
                    <Type className="h-4 w-4" />
                    <span>Writing style</span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => selectFontMode("handwriting")}
                      className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                        settings.fontMode !== "readable"
                          ? "border-ink/40 bg-paper-warm ring-1 ring-ink/15"
                          : "border-paper-edge bg-white/60 hover:bg-white"
                      }`}
                    >
                      <p className="font-hand text-xl text-ink">Handwriting</p>
                      <p className="font-hand text-sm text-ink-muted">
                        Notebook feel
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => selectFontMode("readable")}
                      className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                        settings.fontMode === "readable"
                          ? "border-ink/40 bg-paper-warm ring-1 ring-ink/15"
                          : "border-paper-edge bg-white/60 hover:bg-white"
                      }`}
                    >
                      <p className="font-clean text-base font-semibold text-ink">
                        Clean Print
                      </p>
                      <p className="font-clean text-xs text-ink-muted">
                        Crisp for long lists
                      </p>
                    </button>
                  </div>
                </div>

                {/* Desktop Wallpaper */}
                <div className="border-t border-paper-edge/70 pt-5">
                  <button
                    type="button"
                    onClick={onOpenWallpaper}
                    className="inline-flex items-center gap-2 rounded-xl border border-paper-edge bg-paper-warm px-4 py-2 text-lg text-ink transition-colors hover:border-ink/35 hover:bg-white"
                  >
                    <Monitor className="h-4 w-4 text-ink-muted" />
                    <span>Preview &amp; Set Desktop Wallpaper</span>
                  </button>
                </div>
              </div>
            ),
          })}

          {/* 2. Profile & Offline Backup */}
          {renderGroup({
            id: "profile",
            title: "Profile & Backup",
            subtitle: settings.displayName
              ? `${settings.displayName} · Offline JSON backup`
              : "Journal name · Offline JSON export & restore",
            icon: <User className="h-5 w-5" />,
            tapeColor: "#ffd6ba",
            children: (
              <div className="space-y-6">
                <div>
                  <label
                    htmlFor="journal-name"
                    className="block text-sm text-ink-muted"
                  >
                    Your name or journal title
                  </label>
                  <input
                    id="journal-name"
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
                    placeholder="e.g. Maya's Journal"
                    className="mt-1 w-full border-b-2 border-paper-edge bg-transparent py-1.5 text-2xl text-ink placeholder:text-ink-faint placeholder:italic focus:border-ink/50 focus:outline-none"
                  />
                </div>

                <div className="border-t border-paper-edge/70 pt-5">
                  <p className="text-sm uppercase tracking-wider text-ink-muted">
                    Offline Backup
                  </p>
                  <p className="mt-1 text-sm text-ink-muted">
                    Save a portable copy of your journal (API keys are never
                    included).
                  </p>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleExportBackup()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-paper-edge bg-paper-warm px-3.5 py-1.5 text-base text-ink transition-colors hover:border-ink/35 hover:bg-white"
                    >
                      <Download className="h-4 w-4 text-ink-muted" />
                      <span>Export backup</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-paper-edge bg-white/70 px-3.5 py-1.5 text-base text-ink transition-colors hover:border-ink/35 hover:bg-white"
                    >
                      <Upload className="h-4 w-4 text-ink-muted" />
                      <span>Restore backup</span>
                    </button>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/json,.json"
                      onChange={handlePickBackupFile}
                      className="hidden"
                    />
                  </div>

                  {pendingRestoreJson && (
                    <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50/85 p-3 text-sm text-ink">
                      <p>
                        Replace your current journal data with this backup file?
                      </p>
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          onClick={() => void handleConfirmRestore()}
                          className="rounded-lg bg-ink px-3 py-1 text-sm text-paper"
                        >
                          Yes, restore
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingRestoreJson(null)}
                          className="rounded-lg px-3 py-1 text-sm text-ink-muted hover:bg-paper"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {backupMsg && (
                    <p className="mt-2 text-sm text-ink-muted">{backupMsg}</p>
                  )}
                </div>
              </div>
            ),
          })}

          {/* 3. Encrypted Local Wi-Fi Sync */}
          {renderGroup({
            id: "sync",
            title: "Local Wi-Fi Sync",
            subtitle: "Encrypted phone & laptop sync on your Wi-Fi · Zero cloud",
            icon: <Wifi className="h-5 w-5" />,
            tapeColor: "#a5d8ff",
            children: <LocalSyncCard onSynced={onRestoredBackup} />,
          })}

          {/* 4. Gentle Reminders */}
          {renderGroup({
            id: "reminders",
            title: "Gentle Reminders",
            subtitle: "Daily morning, new week & new month Windows notifications",
            icon: <Bell className="h-5 w-5" />,
            tapeColor: "#b7e4c7",
            children: <RemindersSettingsCard appSettings={settings} />,
          })}

          {/* 5. Goal Recommendations */}
          {renderGroup({
            id: "ai",
            title: "Goal Recommendations",
            subtitle: `${aiSummary} · Inline grey recommendations on blank lines`,
            icon: <Feather className="h-5 w-5" />,
            tapeColor: "#d8c7ff",
            children: (
              <AiSettingsCard aiView={aiView} onUpdated={onUpdateAiView} />
            ),
          })}

          {/* 6. App Updates */}
          {renderGroup({
            id: "updates",
            title: "App Updates",
            subtitle: "Check for new Morrow releases",
            icon: <RefreshCw className="h-5 w-5" />,
            tapeColor: "#fff0b3",
            children: <UpdatesSettingsCard />,
          })}

          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={onReplayTour}
              className="rounded-full border border-paper-edge bg-paper/90 px-4 py-1.5 text-sm text-ink-muted transition-colors hover:border-ink/35 hover:text-ink"
            >
              Replay quick walkthrough tour
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
