import { useEffect, useState } from "react";
import { Check, Copy, RefreshCw, Square, Wifi } from "lucide-react";
import { morrowApi } from "../../api/morrow";
import type { SyncHostStatus } from "../../types";

interface LocalSyncCardProps {
  onSynced: () => Promise<void>;
}

/**
 * Encrypted Local Wi-Fi Sync (device-to-device on your home Wi-Fi, zero cloud servers).
 * Off by default. Only listens while you keep Sync open on one device, and encrypts
 * everything with your pairing code before it crosses the local network.
 */
export function LocalSyncCard({ onSynced }: LocalSyncCardProps) {
  const [tab, setTab] = useState<"host" | "connect">("host");
  const [hostStatus, setHostStatus] = useState<SyncHostStatus | null>(null);
  const [customPass, setCustomPass] = useState("");
  const [peerUrl, setPeerUrl] = useState("");
  const [peerCode, setPeerCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [copiedField, setCopiedField] = useState<"url" | "code" | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    morrowApi
      .syncGetHostStatus()
      .then((s) => {
        if (active) setHostStatus(s);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Poll host sync count quietly while hosting so incoming phone syncs immediately refresh the board
  useEffect(() => {
    if (!hostStatus?.running) return;
    let lastCount = hostStatus.syncCount;
    const timer = window.setInterval(() => {
      morrowApi
        .syncGetHostStatus()
        .then((next) => {
          setHostStatus(next);
          if (next.syncCount > lastCount) {
            lastCount = next.syncCount;
            setStatusMsg("Synced with your other device!");
            void onSynced();
          }
        })
        .catch(() => {});
    }, 2000);
    return () => window.clearInterval(timer);
  }, [hostStatus?.running, hostStatus?.syncCount, onSynced]);

  const handleStartHost = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const next = await morrowApi.syncStartHost(customPass || undefined);
      setHostStatus(next);
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleStopHost = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const next = await morrowApi.syncStopHost();
      setHostStatus(next);
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleConnectSync = async () => {
    if (!peerUrl.trim() || !peerCode.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await morrowApi.syncWithPeer(peerUrl.trim(), peerCode.trim());
      await onSynced();
      const added = res.stats.goalsAdded + res.stats.categoriesAdded;
      const updated =
        res.stats.goalsUpdated +
        res.stats.categoriesUpdated +
        res.stats.reflectionsMerged;
      setStatusMsg(
        added > 0 || updated > 0
          ? `Synced! Merged ${added} new and ${updated} updated items.`
          : "Both devices are already up to date.",
      );
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setBusy(false);
    }
  };

  const copyText = async (val: string, field: "url" | "code") => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-base text-ink-muted">
        Sync directly between your laptop and phone on the same Wi-Fi. All
        journal data is encrypted with your pairing code before leaving your
        device, with zero cloud servers.
      </p>

      {/* Mode Switch */}
      <div className="grid grid-cols-2 gap-2 rounded-xl bg-paper-warm/80 p-1">
        <button
          type="button"
          onClick={() => {
            setTab("host");
            setErrorMsg(null);
          }}
          className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
            tab === "host"
              ? "bg-white text-ink shadow-2xs"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          Share from this device
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("connect");
            setErrorMsg(null);
          }}
          className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
            tab === "connect"
              ? "bg-white text-ink shadow-2xs"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          Connect to device
        </button>
      </div>

      {tab === "host" ? (
        <div className="space-y-3 rounded-xl border border-paper-edge bg-white/75 p-4">
          {!hostStatus?.running ? (
            <>
              <div>
                <label className="block text-sm text-ink-muted">
                  Custom passphrase{" "}
                  <span className="text-ink-faint">
                    (optional — leave blank for a random pairing code)
                  </span>
                </label>
                <input
                  type="text"
                  value={customPass}
                  onChange={(e) => setCustomPass(e.target.value)}
                  placeholder="Leave blank to auto-generate…"
                  className="mt-1 w-full rounded-lg border border-paper-edge bg-paper px-3 py-1.5 text-base text-ink focus:border-ink/40 focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => void handleStartHost()}
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2 text-base text-paper transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <Wifi className="h-4 w-4" />
                <span>{busy ? "Starting…" : "Start Local Wi-Fi Sync"}</span>
              </button>
            </>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-800">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  Listening on your local Wi-Fi
                </span>
                <button
                  type="button"
                  onClick={() => void handleStopHost()}
                  disabled={busy}
                  className="inline-flex items-center gap-1 rounded-lg border border-paper-edge bg-paper-warm px-2.5 py-1 text-xs text-ink hover:bg-white"
                >
                  <Square className="h-3 w-3" />
                  <span>Stop</span>
                </button>
              </div>

              <div className="space-y-2 rounded-xl border border-paper-edge bg-paper p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block text-xs text-ink-muted">
                      Wi-Fi Address
                    </span>
                    <code className="block truncate font-mono text-sm font-semibold text-ink">
                      {hostStatus.url}
                    </code>
                  </div>
                  {hostStatus.url && (
                    <button
                      type="button"
                      onClick={() => void copyText(hostStatus.url!, "url")}
                      className="rounded-lg border border-paper-edge bg-white px-2.5 py-1 text-xs text-ink"
                    >
                      {copiedField === "url" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-700" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-paper-edge/60 pt-2">
                  <div>
                    <span className="block text-xs text-ink-muted">
                      Encryption Pairing Code
                    </span>
                    <code className="font-mono text-lg font-bold tracking-wider text-ink">
                      {hostStatus.pairingCode}
                    </code>
                  </div>
                  {hostStatus.pairingCode && (
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(hostStatus.pairingCode!, "code")
                      }
                      className="rounded-lg border border-paper-edge bg-white px-2.5 py-1 text-xs text-ink"
                    >
                      {copiedField === "code" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-700" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                </div>
              </div>

              <p className="text-xs text-ink-muted">
                Open Morrow on your other device, choose{" "}
                <strong>Connect to device</strong>, and enter the address and
                code above. Stop sharing when you finish.
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3 rounded-xl border border-paper-edge bg-white/75 p-4">
          <div>
            <label className="block text-sm text-ink-muted">
              Other device&apos;s Wi-Fi Address
            </label>
            <input
              type="text"
              value={peerUrl}
              onChange={(e) => setPeerUrl(e.target.value)}
              placeholder="http://192.168.1.42:47821"
              className="mt-1 w-full rounded-lg border border-paper-edge bg-paper px-3 py-1.5 font-mono text-sm text-ink focus:border-ink/40 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm text-ink-muted">
              Encryption Pairing Code
            </label>
            <input
              type="text"
              value={peerCode}
              onChange={(e) => setPeerCode(e.target.value)}
              placeholder="e.g. K7M4-P9XR"
              className="mt-1 w-full rounded-lg border border-paper-edge bg-paper px-3 py-1.5 font-mono text-base text-ink focus:border-ink/40 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => void handleConnectSync()}
            disabled={busy || !peerUrl.trim() || !peerCode.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2 text-base text-paper transition-opacity hover:opacity-90 disabled:opacity-45"
          >
            <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
            <span>{busy ? "Syncing…" : "Sync Now"}</span>
          </button>
        </div>
      )}

      {statusMsg && (
        <p className="flex items-center gap-1.5 text-sm text-emerald-700">
          <Check className="h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </p>
      )}
      {errorMsg && <p className="text-sm text-red-700">{errorMsg}</p>}
    </div>
  );
}
