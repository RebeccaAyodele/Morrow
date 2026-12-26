export type GoalLevel = "yearly" | "monthly" | "weekly" | "daily";

export type GoalStatus = "active" | "completed" | "rescheduled" | "abandoned";

export type BackgroundTemplate =
  | "gingham"
  | "floral"
  | "grid"
  | "slate"
  | "wood"
  | "dots"
  | "lined"
  | "linen";

export type FontMode = "handwriting" | "readable";

export interface Category {
  id: string;
  year: number;
  name: string;
  description: string | null;
  sortOrder: number;
  paperStyle: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCategoryInput {
  year: number;
  name: string;
  description?: string | null;
  paperStyle?: string | null;
}

export interface UpdateCategoryInput {
  id: string;
  name?: string;
  description?: string;
  paperStyle?: string;
  archived?: boolean;
}

export interface Goal {
  id: string;
  categoryId: string | null;
  parentId: string | null;
  level: GoalLevel;
  title: string;
  notes: string | null;
  status: GoalStatus;
  targetYear: number | null;
  targetMonth: number | null;
  targetWeek: number | null;
  targetDate: string | null;
  sortOrder: number;
  completedAt: string | null;
  abandonedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GoalFilter {
  categoryId?: string;
  parentId?: string;
  level?: GoalLevel;
  targetYear?: number;
  targetMonth?: number;
  targetWeek?: number;
  targetDate?: string;
}

export interface CreateGoalInput {
  categoryId?: string | null;
  parentId?: string | null;
  level: GoalLevel;
  title: string;
  notes?: string | null;
  targetYear?: number | null;
  targetMonth?: number | null;
  targetWeek?: number | null;
  targetDate?: string | null;
}

export interface UpdateGoalInput {
  id: string;
  title?: string;
  notes?: string;
  categoryId?: string;
  parentId?: string;
}

export interface RescheduleGoalInput {
  id: string;
  targetYear?: number | null;
  targetMonth?: number | null;
  targetWeek?: number | null;
  targetDate?: string | null;
}

export interface CheckIn {
  id: string;
  goalId: string;
  moodStatus: string | null;
  note: string;
  createdAt: string;
}

export interface CreateCheckInInput {
  goalId: string;
  moodStatus?: string | null;
  note: string;
}

export interface CardPosition {
  x: number;
  y: number;
}

export interface AppSettings {
  activeYear: number;
  displayName: string;
  backgroundTemplate: BackgroundTemplate | string;
  templateColors: Record<string, string>;
  fontMode: FontMode | string;
  cardPositions?: Record<string, CardPosition>;
}

export interface PeriodReflection {
  id: string;
  year: number;
  month: number;
  week: number | null;
  moodStatus: string | null;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavePeriodReflectionInput {
  year: number;
  month: number;
  week?: number | null;
  moodStatus?: string | null;
  note: string;
}

export type AiMode = "off" | "ollama" | "external";

export type ExternalAiProvider = "openai" | "gemini" | "anthropic";

export interface AiConfig {
  mode: AiMode | string;
  ollamaUrl: string;
  ollamaModel: string;
  externalProvider: ExternalAiProvider | string;
  externalModel: string;
  externalBaseUrl: string;
  externalConsentGranted: boolean;
}

export interface AiConfigView {
  config: AiConfig;
  hasApiKey: boolean;
}

export interface AiSuggestRequest {
  categoryName: string;
  categoryDescription?: string | null;
  targetLevel: GoalLevel;
  periodLabel: string;
  parentContext: string[];
  existingItems: string[];
  userHint?: string | null;
  draftPrefix?: string | null;
}

export interface AiSuggestResponse {
  suggestions: string[];
  providerLabel: string;
}

export interface ReminderSettings {
  enabled: boolean;
  morningTime: string;
  dailyEnabled: boolean;
  weeklyEnabled: boolean;
  monthlyEnabled: boolean;
  lastDailyDate: string | null;
  lastWeeklyKey: string | null;
  lastMonthlyKey: string | null;
}

export interface UpdateSettings {
  autoCheck: boolean;
  githubRepo: string;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseName: string;
  releaseNotes: string;
  releaseUrl: string;
  downloadUrl: string;
  publishedAt: string | null;
}

export interface DbStatus {
  ready: boolean;
  dbPath: string;
  schemaVersion: number;
  categoryCount: number;
  goalCount: number;
}

export interface SyncMergeStats {
  categoriesAdded: number;
  categoriesUpdated: number;
  goalsAdded: number;
  goalsUpdated: number;
  reflectionsMerged: number;
}

export interface SyncHostStatus {
  running: boolean;
  url: string | null;
  pairingCode: string | null;
  syncCount: number;
  lastSyncAt: string | null;
}

export interface SyncPeerResult {
  peerUrl: string;
  stats: SyncMergeStats;
  syncedAt: string;
}
