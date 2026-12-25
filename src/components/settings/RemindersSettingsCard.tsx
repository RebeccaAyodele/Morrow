import { useEffect, useState } from "react";
import { Bell, CalendarDays, Check, Sun } from "lucide-react";
import { morrowApi } from "../../api/morrow";
import type { AppSettings, ReminderSettings } from "../../types";
import {
  renderReminderCardDataUrl,
  selectGoalsForReminder,
} from "../../utils/reminderCardCanvas";

interface RemindersSettingsCardProps {
  appSettings: AppSettings;
}

export function RemindersSettingsCard({
  appSettings,
}: RemindersSettingsCardProps) {
  const [settings, setSettings] = useState<ReminderSettings | null>(null);
  const [previewMsg, setPreviewMsg] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [sendingKind, setSendingKind] = useState<"today" | "week" | null>(null);

  useEffect(() => {
    let active = true;
    morrowApi
      .getReminderSettings()
      .then((res) => {
        if (active) setSettings(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const update = async (patch: Partial<ReminderSettings>) => {
    if (!settings) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    try {
      const saved = await morrowApi.updateReminderSettings(next);
      setSettings(saved);
    } catch (err) {
      setPreviewMsg(String(err));
    }
  };

  const handlePreview = async (kind: "today" | "week") => {
    setSendingKind(kind);
    setPreviewMsg(null);
    try {
      const now = new Date();
      const realYear = now.getFullYear();
      const yearGoals = await morrowApi.listGoals({ targetYear: realYear });
      const goals = selectGoalsForReminder(kind, yearGoals, now);
      const dataUrl = renderReminderCardDataUrl({
        mode: kind,
        settings: appSettings,
        goals,
        referenceDate: now,
      });
      setPreviewImage(dataUrl);
      await morrowApi.sendTestReminder(kind, dataUrl);
      setPreviewMsg(
        kind === "today"
          ? "Sent today's task card to Windows notifications."
          : "Sent this week's goal card to Windows notifications.",
      );
    } catch (err) {
      setPreviewMsg(String(err));
    } finally {
      setSendingKind(null);
    }
  };

  if (!settings) return null;

  return (
    <div className="space-y-4">
      <p className="text-base text-ink-muted">
        100% local Windows notifications with a snapshot card of your tasks—no
        internet or accounts required.
      </p>

      <div className="space-y-4">
        <label className="flex cursor-pointer items-center justify-between rounded-xl border border-paper-edge bg-white/70 px-4 py-2.5">
          <span className="text-lg font-semibold text-ink">
            Enable local reminders
          </span>
          <input
            type="checkbox"
            checked={settings.enabled}
            onChange={(e) => void update({ enabled: e.target.checked })}
            className="h-4 w-4 accent-ink"
          />
        </label>

        {settings.enabled && (
          <div className="space-y-3 rounded-xl border border-paper-edge/80 bg-white/60 p-4">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="morning-reminder-time"
                className="text-base text-ink"
              >
                Morning reminder time
              </label>
              <input
                id="morning-reminder-time"
                type="time"
                value={settings.morningTime}
                onChange={(e) => void update({ morningTime: e.target.value })}
                className="rounded-lg border border-paper-edge bg-paper px-2.5 py-1 text-base text-ink"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 text-base text-ink">
              <input
                type="checkbox"
                checked={settings.dailyEnabled}
                onChange={(e) =>
                  void update({ dailyEnabled: e.target.checked })
                }
                className="h-4 w-4 accent-ink"
              />
              <span>Daily morning nudge (shows a card with today&apos;s tasks)</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 text-base text-ink">
              <input
                type="checkbox"
                checked={settings.weeklyEnabled}
                onChange={(e) =>
                  void update({ weeklyEnabled: e.target.checked })
                }
                className="h-4 w-4 accent-ink"
              />
              <span>New week reminder (Monday morning card with weekly goals)</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 text-base text-ink">
              <input
                type="checkbox"
                checked={settings.monthlyEnabled}
                onChange={(e) =>
                  void update({ monthlyEnabled: e.target.checked })
                }
                className="h-4 w-4 accent-ink"
              />
              <span>New month reminder (1st of each month)</span>
            </label>
          </div>
        )}

        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handlePreview("today")}
              disabled={sendingKind !== null}
              className="inline-flex items-center gap-1.5 rounded-xl border border-paper-edge bg-paper-warm px-3.5 py-1.5 text-base text-ink transition-colors hover:border-ink/35 hover:bg-white disabled:opacity-50"
            >
              <Sun className="h-4 w-4 text-ink-muted" />
              <span>
                {sendingKind === "today"
                  ? "Sending…"
                  : "Preview today's reminder"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handlePreview("week")}
              disabled={sendingKind !== null}
              className="inline-flex items-center gap-1.5 rounded-xl border border-paper-edge bg-white/75 px-3.5 py-1.5 text-base text-ink transition-colors hover:border-ink/35 hover:bg-white disabled:opacity-50"
            >
              <CalendarDays className="h-4 w-4 text-ink-muted" />
              <span>
                {sendingKind === "week"
                  ? "Sending…"
                  : "Preview this week's reminder"}
              </span>
            </button>
          </div>

          {previewMsg && (
            <p className="flex items-center gap-1.5 text-sm text-emerald-700">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span>{previewMsg}</span>
            </p>
          )}

          {previewImage && (
            <div className="overflow-hidden rounded-xl border border-paper-edge/80 bg-white/70 p-2 shadow-sm">
              <div className="mb-1.5 flex items-center gap-1.5 px-1 text-xs text-ink-muted">
                <Bell className="h-3.5 w-3.5" />
                <span>Notification card preview</span>
              </div>
              <img
                src={previewImage}
                alt="Morrow Windows notification card preview"
                className="w-full max-w-md rounded-lg border border-paper-edge/60"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
