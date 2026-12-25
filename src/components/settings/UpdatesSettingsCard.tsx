import { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import { morrowApi } from "../../api/morrow";
import type { UpdateCheckResult, UpdateSettings } from "../../types";

export function UpdatesSettingsCard() {
  const [appVersion, setAppVersion] = useState("0.1.0");
  const [settings, setSettings] = useState<UpdateSettings | null>(null);
  const [repoDraft, setRepoDraft] = useState("");
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<UpdateCheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([morrowApi.getAppVersion(), morrowApi.getUpdateSettings()])
      .then(([ver, upd]) => {
        if (!active) return;
        setAppVersion(ver);
        setSettings(upd);
        setRepoDraft(upd.githubRepo || "RebeccaAyodele/Morrow");
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const save = async (patch: Partial<UpdateSettings>) => {
    if (!settings) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    try {
      const saved = await morrowApi.updateUpdateSettings(next);
      setSettings(saved);
    } catch (err) {
      setError(String(err));
    }
  };

  const handleCheck = async () => {
    setChecking(true);
    setError(null);
    setResult(null);
    try {
      if (settings && repoDraft.trim() !== settings.githubRepo) {
        await save({ githubRepo: repoDraft.trim() });
      }
      const res = await morrowApi.checkForUpdates(repoDraft.trim());
      setResult(res);
    } catch (err) {
      setError(String(err));
    } finally {
      setChecking(false);
    }
  };

  if (!settings) return null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-base text-ink-muted">
          Checks your public GitHub Releases only when you ask (or if you opt
          in). New Windows installers upgrade in place without losing your
          goals.
        </p>
        <span className="shrink-0 rounded-full bg-paper-warm px-2.5 py-0.5 text-xs text-ink-muted">
          v{appVersion}
        </span>
      </div>

      <div className="space-y-4">
        <div>
          <label
            htmlFor="github-release-repo"
            className="block text-sm text-ink-muted"
          >
            GitHub Releases repository{" "}
            <span className="text-ink-faint">(owner/repo)</span>
          </label>
          <input
            id="github-release-repo"
            type="text"
            value={repoDraft}
            onChange={(e) => setRepoDraft(e.target.value)}
            onBlur={() => {
              if (repoDraft.trim() !== settings.githubRepo) {
                void save({ githubRepo: repoDraft.trim() });
              }
            }}
            placeholder="RebeccaAyodele/Morrow"
            className="mt-1 w-full rounded-xl border border-paper-edge bg-white/80 px-3 py-1.5 text-base text-ink placeholder:text-ink-faint focus:border-ink/40 focus:outline-none"
          />
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-paper-edge/80 bg-white/60 px-3.5 py-2.5 text-base text-ink">
          <input
            type="checkbox"
            checked={settings.autoCheck}
            onChange={(e) => void save({ autoCheck: e.target.checked })}
            className="mt-1 h-4 w-4 shrink-0 accent-ink"
          />
          <span>
            Automatically check GitHub Releases when I open Morrow{" "}
            <span className="text-sm text-ink-muted">(optional; off by default)</span>
          </span>
        </label>

        <button
          type="button"
          onClick={() => void handleCheck()}
          disabled={checking}
          className="inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2 text-base text-paper transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${checking ? "animate-spin" : ""}`} />
          <span>{checking ? "Checking GitHub…" : "Check for updates"}</span>
        </button>

        {error && (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        {result && !result.updateAvailable && (
          <p className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-base text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              You&apos;re up to date! (v{result.currentVersion})
            </span>
          </p>
        )}

        {result && result.updateAvailable && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50/85 p-3.5 text-ink">
            <p className="text-lg font-semibold">
              New version available: v{result.latestVersion}
            </p>
            {result.releaseNotes && (
              <p className="mt-1 line-clamp-3 text-sm text-ink-muted whitespace-pre-line">
                {result.releaseNotes}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void openUrl(result.downloadUrl)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3.5 py-1.5 text-sm text-paper hover:opacity-90"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download installer</span>
              </button>
              {result.releaseUrl && (
                <button
                  type="button"
                  onClick={() => void openUrl(result.releaseUrl)}
                  className="inline-flex items-center gap-1 rounded-lg border border-paper-edge bg-white px-3 py-1.5 text-sm text-ink hover:bg-paper-warm"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Release notes</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
