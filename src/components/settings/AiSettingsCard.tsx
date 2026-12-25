import { useEffect, useState } from "react";
import {
  Check,
  KeyRound,
  Laptop,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { morrowApi } from "../../api/morrow";
import type { AiConfig, AiConfigView, AiMode, ExternalAiProvider } from "../../types";

interface AiSettingsCardProps {
  aiView: AiConfigView | null;
  onUpdated: (next: AiConfigView) => void;
}

const DEFAULT_MODELS: Record<ExternalAiProvider, string> = {
  openai: "gpt-4o-mini",
  gemini: "gemini-2.5-flash",
  anthropic: "claude-3-5-haiku-latest",
};

export function AiSettingsCard({ aiView, onUpdated }: AiSettingsCardProps) {
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);
  const [checkingOllama, setCheckingOllama] = useState(false);
  const [ollamaMsg, setOllamaMsg] = useState<string | null>(null);

  const [apiKeyDraft, setApiKeyDraft] = useState("");
  const [keyStatusMsg, setKeyStatusMsg] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState(false);

  const config: AiConfig = aiView?.config ?? {
    mode: "off",
    ollamaUrl: "http://127.0.0.1:11434",
    ollamaModel: "",
    externalProvider: "openai",
    externalModel: "gpt-4o-mini",
    externalBaseUrl: "",
    externalConsentGranted: false,
  };
  const hasApiKey = aiView?.hasApiKey ?? false;

  const updateConfig = async (patch: Partial<AiConfig>) => {
    const next: AiConfig = { ...config, ...patch };
    try {
      const saved = await morrowApi.saveAiConfig(next);
      onUpdated(saved);
    } catch (err) {
      setOllamaMsg(String(err));
    }
  };

  const handleCheckOllama = async () => {
    setCheckingOllama(true);
    setOllamaMsg(null);
    try {
      const models = await morrowApi.listOllamaModels(config.ollamaUrl);
      setOllamaModels(models);
      if (models.length === 0) {
        setOllamaMsg(
          "Ollama is running, but no models are installed yet. Try running `ollama pull llama3.2`.",
        );
      } else {
        setOllamaMsg(`Found ${models.length} local model${models.length === 1 ? "" : "s"}.`);
        if (!config.ollamaModel) {
          await updateConfig({ ollamaModel: models[0] });
        }
      }
    } catch (err) {
      setOllamaModels([]);
      setOllamaMsg(String(err));
    } finally {
      setCheckingOllama(false);
    }
  };

  useEffect(() => {
    setKeyStatusMsg(null);
    setApiKeyDraft("");
  }, [config.externalProvider]);

  const handleSaveKey = async () => {
    if (!apiKeyDraft.trim() || savingKey) return;
    setSavingKey(true);
    setKeyStatusMsg(null);
    try {
      await morrowApi.setAiApiKey(config.externalProvider, apiKeyDraft.trim());
      setApiKeyDraft("");
      const refreshed = await morrowApi.getAiConfig();
      onUpdated(refreshed);
      setKeyStatusMsg("Saved securely in Windows Credential Manager.");
    } catch (err) {
      setKeyStatusMsg(String(err));
    } finally {
      setSavingKey(false);
    }
  };

  const handleClearKey = async () => {
    setKeyStatusMsg(null);
    try {
      await morrowApi.clearAiApiKey(config.externalProvider);
      const refreshed = await morrowApi.getAiConfig();
      onUpdated(refreshed);
      setKeyStatusMsg("API key removed.");
    } catch (err) {
      setKeyStatusMsg(String(err));
    }
  };

  const modes: { id: AiMode; label: string; desc: string }[] = [
    { id: "off", label: "Off", desc: "100% offline, no AI" },
    { id: "ollama", label: "Local Ollama", desc: "Private on this PC" },
    { id: "external", label: "External API", desc: "Your own API key" },
  ];

  return (
    <div className="space-y-4">
      <p className="text-base text-ink-muted">
        Completely optional. When turned on, pause while writing on any paper
        card (or click the quiet quill icon) to see inline ghost-text
        predictions—press <strong>Tab</strong> to accept, just like an editor.
      </p>

      {/* Mode Picker */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {modes.map((m) => {
          const active = config.mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => void updateConfig({ mode: m.id })}
              className={`rounded-xl border px-4 py-3 text-left transition-all ${
                active
                  ? "border-ink/45 bg-paper-warm ring-1 ring-ink/15"
                  : "border-paper-edge bg-white/60 hover:border-ink/30 hover:bg-white"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xl font-semibold text-ink">{m.label}</span>
                {active && <Check className="h-4 w-4 text-ink" />}
              </div>
              <p className="mt-0.5 text-sm text-ink-muted">{m.desc}</p>
            </button>
          );
        })}
      </div>

      {/* Local Ollama Setup */}
      {config.mode === "ollama" && (
        <div className="mt-5 space-y-4 rounded-xl border border-paper-edge bg-white/75 p-4">
          <div className="flex items-center gap-2 text-base text-emerald-800">
            <Laptop className="h-4 w-4 shrink-0" />
            <span>
              Runs locally through Ollama—your personal goals never leave your
              computer.
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm text-ink-muted">
                Local Ollama URL
              </label>
              <input
                type="text"
                value={config.ollamaUrl}
                onChange={(e) =>
                  void updateConfig({ ollamaUrl: e.target.value })
                }
                placeholder="http://127.0.0.1:11434"
                className="mt-1 w-full rounded-lg border border-paper-edge bg-paper px-3 py-1.5 text-base text-ink focus:border-ink/40 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm text-ink-muted">
                Local model name
              </label>
              <div className="mt-1 flex gap-2">
                {ollamaModels.length > 0 ? (
                  <select
                    value={config.ollamaModel}
                    onChange={(e) =>
                      void updateConfig({ ollamaModel: e.target.value })
                    }
                    className="w-full rounded-lg border border-paper-edge bg-paper px-3 py-1.5 text-base text-ink"
                  >
                    {ollamaModels.map((model) => (
                      <option key={model} value={model}>
                        {model}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={config.ollamaModel}
                    onChange={(e) =>
                      void updateConfig({ ollamaModel: e.target.value })
                    }
                    placeholder="e.g. llama3.2"
                    className="w-full rounded-lg border border-paper-edge bg-paper px-3 py-1.5 text-base text-ink focus:border-ink/40 focus:outline-none"
                  />
                )}

                <button
                  type="button"
                  onClick={() => void handleCheckOllama()}
                  disabled={checkingOllama}
                  className="flex shrink-0 items-center gap-1.5 rounded-lg border border-paper-edge bg-paper-warm px-3 py-1.5 text-sm text-ink hover:bg-white disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${checkingOllama ? "animate-spin" : ""}`}
                  />
                  <span>Find models</span>
                </button>
              </div>
            </div>
          </div>

          {ollamaMsg && (
            <p className="text-sm text-ink-muted">{ollamaMsg}</p>
          )}
        </div>
      )}

      {/* External Provider Setup with Mandatory Privacy Consent Gate */}
      {config.mode === "external" && (
        <div className="mt-5 space-y-4 rounded-xl border border-paper-edge bg-white/75 p-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm text-ink-muted">Provider</label>
              <select
                value={config.externalProvider}
                onChange={(e) => {
                  const provider = e.target.value as ExternalAiProvider;
                  void updateConfig({
                    externalProvider: provider,
                    externalModel: DEFAULT_MODELS[provider] ?? "",
                  });
                }}
                className="mt-1 w-full rounded-lg border border-paper-edge bg-paper px-3 py-1.5 text-base text-ink"
              >
                <option value="openai">OpenAI (or compatible)</option>
                <option value="gemini">Google Gemini</option>
                <option value="anthropic">Anthropic Claude</option>
              </select>
            </div>

            <div>
              <label className="block text-sm text-ink-muted">Model</label>
              <input
                type="text"
                value={config.externalModel}
                onChange={(e) =>
                  void updateConfig({ externalModel: e.target.value })
                }
                placeholder="e.g. gpt-4o-mini"
                className="mt-1 w-full rounded-lg border border-paper-edge bg-paper px-3 py-1.5 text-base text-ink focus:border-ink/40 focus:outline-none"
              />
            </div>
          </div>

          {config.externalProvider === "openai" && (
            <div>
              <label className="block text-sm text-ink-muted">
                Custom base URL{" "}
                <span className="text-ink-faint">(optional — leave blank for OpenAI)</span>
              </label>
              <input
                type="text"
                value={config.externalBaseUrl}
                onChange={(e) =>
                  void updateConfig({ externalBaseUrl: e.target.value })
                }
                placeholder="https://api.openai.com/v1"
                className="mt-1 w-full rounded-lg border border-paper-edge bg-paper px-3 py-1.5 text-base text-ink focus:border-ink/40 focus:outline-none"
              />
            </div>
          )}

          {/* Windows Credential Manager Key Input */}
          <div>
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 text-sm text-ink-muted">
                <KeyRound className="h-3.5 w-3.5" />
                <span>API Key (stored in Windows Credential Manager)</span>
              </label>
              {hasApiKey && (
                <span className="flex items-center gap-1 text-xs text-emerald-700">
                  <Check className="h-3.5 w-3.5" />
                  <span>Key saved</span>
                </span>
              )}
            </div>
            <div className="mt-1 flex gap-2">
              <input
                type="password"
                value={apiKeyDraft}
                onChange={(e) => setApiKeyDraft(e.target.value)}
                placeholder={
                  hasApiKey
                    ? "Enter a new key to replace the saved key…"
                    : "Paste your API key…"
                }
                className="w-full rounded-lg border border-paper-edge bg-paper px-3 py-1.5 text-base text-ink focus:border-ink/40 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handleSaveKey()}
                disabled={!apiKeyDraft.trim() || savingKey}
                className="shrink-0 rounded-lg bg-ink px-3.5 py-1.5 text-sm text-paper disabled:opacity-45"
              >
                {savingKey ? "Saving…" : "Save key"}
              </button>
              {hasApiKey && (
                <button
                  type="button"
                  onClick={() => void handleClearKey()}
                  title="Remove saved API key"
                  className="flex shrink-0 items-center justify-center rounded-lg border border-red-200 bg-red-50 px-2.5 text-red-700 hover:bg-red-100"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
            {keyStatusMsg && (
              <p className="mt-1 text-sm text-ink-muted">{keyStatusMsg}</p>
            )}
          </div>

          {/* Mandatory Explicit Privacy Consent */}
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-300/70 bg-amber-50/70 p-3 text-base text-ink">
            <input
              type="checkbox"
              checked={config.externalConsentGranted}
              onChange={(e) =>
                void updateConfig({
                  externalConsentGranted: e.target.checked,
                })
              }
              className="mt-1 h-4 w-4 shrink-0 accent-ink"
            />
            <span>
              <strong className="inline-flex items-center gap-1">
                <ShieldCheck className="h-4 w-4 text-amber-800" />
                Explicit privacy consent:
              </strong>{" "}
              I understand that only when I click <em>“Suggest steps”</em>,
              Morrow will send my current category name and related goal titles
              to this external provider. Morrow never sends data automatically.
            </span>
          </label>
        </div>
      )}
    </div>
  );
}
