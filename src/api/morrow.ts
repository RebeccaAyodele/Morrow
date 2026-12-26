import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import type {
  AiConfig,
  AiConfigView,
  AiSuggestRequest,
  AiSuggestResponse,
  AppSettings,
  Category,
  CheckIn,
  CreateCategoryInput,
  CreateCheckInInput,
  CreateGoalInput,
  DbStatus,
  Goal,
  GoalFilter,
  GoalStatus,
  PeriodReflection,
  ReminderSettings,
  RescheduleGoalInput,
  SavePeriodReflectionInput,
  SyncHostStatus,
  SyncPeerResult,
  UpdateCategoryInput,
  UpdateCheckResult,
  UpdateGoalInput,
  UpdateSettings,
} from "../types";

export function isTauriRuntime(): boolean {
  return (
    typeof window !== "undefined" &&
    "__TAURI_INTERNALS__" in window &&
    Boolean((window as unknown as Record<string, unknown>).__TAURI_INTERNALS__)
  );
}

function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauriRuntime()) {
    return Promise.reject(
      new Error(
        "Morrow needs its desktop window (run `pnpm tauri dev` and use the Morrow window, not a web browser tab).",
      ),
    );
  }
  return tauriInvoke<T>(cmd, args);
}

export const morrowApi = {
  getDbStatus: () => invoke<DbStatus>("get_db_status"),

  // Categories
  listCategories: (year: number, includeArchived = false) =>
    invoke<Category[]>("list_categories", { year, includeArchived }),

  createCategory: (input: CreateCategoryInput) =>
    invoke<Category>("create_category", { input }),

  updateCategory: (input: UpdateCategoryInput) =>
    invoke<Category>("update_category", { input }),

  reorderCategories: (orderedIds: string[]) =>
    invoke<void>("reorder_categories", { orderedIds }),

  deleteCategory: (id: string) => invoke<void>("delete_category", { id }),

  // Goals
  listGoals: (filter?: GoalFilter) =>
    invoke<Goal[]>("list_goals", { filter: filter ?? {} }),

  createGoal: (input: CreateGoalInput) =>
    invoke<Goal>("create_goal", { input }),

  updateGoal: (input: UpdateGoalInput) =>
    invoke<Goal>("update_goal", { input }),

  setGoalStatus: (id: string, status: GoalStatus) =>
    invoke<Goal>("set_goal_status", { id, status }),

  rescheduleGoal: (input: RescheduleGoalInput) =>
    invoke<Goal>("reschedule_goal", { input }),

  deleteGoal: (id: string) => invoke<void>("delete_goal", { id }),

  // Check-ins
  listCheckIns: (goalId: string) =>
    invoke<CheckIn[]>("list_check_ins", { goalId }),

  createCheckIn: (input: CreateCheckInInput) =>
    invoke<CheckIn>("create_check_in", { input }),

  deleteCheckIn: (id: string) => invoke<void>("delete_check_in", { id }),

  // Weekly & Monthly Period Reflections
  getPeriodReflection: (year: number, month: number, week?: number | null) =>
    invoke<PeriodReflection | null>("get_period_reflection", {
      year,
      month,
      week: week ?? null,
    }),

  savePeriodReflection: (input: SavePeriodReflectionInput) =>
    invoke<PeriodReflection>("save_period_reflection", { input }),

  // Settings
  getSettings: () => invoke<AppSettings>("get_settings"),

  updateSettings: (settings: AppSettings) =>
    invoke<AppSettings>("update_settings", { settings }),

  // Optional AI Companion
  getAiConfig: () => invoke<AiConfigView>("ai_get_config"),

  saveAiConfig: (config: AiConfig) =>
    invoke<AiConfigView>("ai_save_config", { config }),

  setAiApiKey: (provider: string, apiKey: string) =>
    invoke<boolean>("ai_set_api_key", { provider, apiKey }),

  clearAiApiKey: (provider: string) =>
    invoke<boolean>("ai_clear_api_key", { provider }),

  listOllamaModels: (ollamaUrl: string) =>
    invoke<string[]>("ai_list_ollama_models", { ollamaUrl }),

  suggestGoals: (request: AiSuggestRequest) =>
    invoke<AiSuggestResponse>("ai_suggest_goals", { request }),

  // Offline Backup & Restore
  exportJournalBackup: () => invoke<string>("export_journal_backup"),

  importJournalBackup: (rawJson: string) =>
    invoke<DbStatus>("import_journal_backup", { rawJson }),

  // Desktop Wallpaper
  setDesktopWallpaper: (pngBase64: string) =>
    invoke<string>("set_desktop_wallpaper", { pngBase64 }),

  // Local Windows Notifications (Reminders)
  getReminderSettings: () =>
    invoke<ReminderSettings>("get_reminder_settings"),

  updateReminderSettings: (settings: ReminderSettings) =>
    invoke<ReminderSettings>("update_reminder_settings", { settings }),

  sendTestReminder: (kind?: "today" | "week", pngBase64?: string) =>
    invoke<void>("send_test_reminder", {
      kind: kind ?? "today",
      pngBase64: pngBase64 ?? null,
    }),

  cacheReminderCard: (kind: "today" | "week", pngBase64: string) =>
    invoke<void>("cache_reminder_card", { kind, pngBase64 }),

  // GitHub Releases App Updates
  getAppVersion: () => invoke<string>("get_app_version"),

  getUpdateSettings: () => invoke<UpdateSettings>("get_update_settings"),

  updateUpdateSettings: (settings: UpdateSettings) =>
    invoke<UpdateSettings>("update_update_settings", { settings }),

  checkForUpdates: (repoOverride?: string) =>
    invoke<UpdateCheckResult>("check_for_updates", {
      repoOverride: repoOverride ?? null,
    }),

  // Encrypted Local Wi-Fi Sync (Device-to-Device, Zero Cloud)
  syncGetHostStatus: () => invoke<SyncHostStatus>("sync_get_host_status"),

  syncStartHost: (passphrase?: string) =>
    invoke<SyncHostStatus>("sync_start_host", {
      passphrase: passphrase?.trim() ? passphrase.trim() : null,
    }),

  syncStopHost: () => invoke<SyncHostStatus>("sync_stop_host"),

  syncWithPeer: (peerUrl: string, passphrase: string) =>
    invoke<SyncPeerResult>("sync_with_peer", { peerUrl, passphrase }),
};
