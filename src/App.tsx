import { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Download, X } from "lucide-react";
import { morrowApi } from "./api/morrow";
import { CategoryModal } from "./components/board/CategoryModal";
import { DeleteConfirmModal } from "./components/board/DeleteConfirmModal";
import { PinboardView } from "./components/board/PinboardView";
import { WallpaperModal } from "./components/board/WallpaperModal";
import { FocusWorkspace } from "./components/focus/FocusWorkspace";
import { MobileNotebookShell } from "./components/mobile/MobileNotebookShell";
import {
  Sidebar,
  type SidebarActiveView,
} from "./components/navigation/Sidebar";
import {
  DESKTOP_TOUR_STEPS,
  MOBILE_TOUR_STEPS,
  SpotlightTour,
} from "./components/onboarding/SpotlightTour";
import { SettingsView } from "./components/settings/SettingsView";
import { TodayView } from "./components/today/TodayView";
import { WeekBoardView } from "./components/week/WeekBoardView";
import {
  WrappedView,
  type WrappedInitialPeriod,
} from "./components/wrapped/WrappedView";
import { useIsMobileViewport } from "./hooks/useIsMobileViewport";
import { useMorrowBoard } from "./hooks/useMorrowBoard";
import type { Category, GoalStatus, UpdateCheckResult } from "./types";
import {
  renderReminderCardDataUrl,
  selectGoalsForReminder,
} from "./utils/reminderCardCanvas";

type ActiveScreen =
  | { view: "board" }
  | { view: "category"; categoryId: string }
  | { view: "week"; month?: number; week?: number }
  | { view: "today"; date?: string }
  | { view: "wrapped"; initial?: WrappedInitialPeriod }
  | { view: "settings" };

function App() {
  const {
    settings,
    aiView,
    activeYear,
    categories,
    archivedCategories,
    allYearGoals,
    yearlyGoalsByCategory,
    progressByCategory,
    loading,
    error,
    changeYear,
    saveSettings,
    setAiView,
    addCategory,
    editCategory,
    moveCategory,
    archiveCategory,
    removeCategory,
    refresh,
    reloadAll,
  } = useMorrowBoard();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [wallpaperOpen, setWallpaperOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const isMobile = useIsMobileViewport();

  // Auto-open the spotlight onboarding walkthrough once for brand-new users
  useEffect(() => {
    if (loading || !settings) return;
    try {
      const done = window.localStorage.getItem("morrow_onboarding_done_v1");
      if (!done) {
        const timer = window.setTimeout(() => setTourOpen(true), 450);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // Ignore storage access errors
    }
  }, [loading, settings]);

  const finishTour = () => {
    setTourOpen(false);
    try {
      window.localStorage.setItem("morrow_onboarding_done_v1", "1");
    } catch {
      // Ignore storage access errors
    }
  };

  const replayTour = () => {
    if (!isMobile) setScreen({ view: "board" });
    window.setTimeout(() => setTourOpen(true), 120);
  };
  const [availableUpdate, setAvailableUpdate] =
    useState<UpdateCheckResult | null>(null);
  const [screen, setScreen] = useState<ActiveScreen>({ view: "board" });

  // Opt-in startup update check (ONLY runs when user explicitly turns it on)
  useEffect(() => {
    let active = true;
    morrowApi
      .getUpdateSettings()
      .then((upd) => {
        if (!active || !upd.autoCheck || !upd.githubRepo.trim()) return;
        return morrowApi.checkForUpdates().then((res) => {
          if (active && res.updateAvailable) setAvailableUpdate(res);
        });
      })
      .catch(() => {
        // Offline or unreachable — stay completely quiet
      });
    return () => {
      active = false;
    };
  }, []);

  // Quietly refresh cached today/week paper-card snapshots for automatic Windows notifications
  useEffect(() => {
    if (!settings) return;
    const timer = window.setTimeout(() => {
      const now = new Date();
      const realYear = now.getFullYear();
      morrowApi
        .listGoals({ targetYear: realYear })
        .then((yearGoals) => {
          const todayCard = renderReminderCardDataUrl({
            mode: "today",
            settings,
            goals: selectGoalsForReminder("today", yearGoals, now),
            referenceDate: now,
          });
          const weekCard = renderReminderCardDataUrl({
            mode: "week",
            settings,
            goals: selectGoalsForReminder("week", yearGoals, now),
            referenceDate: now,
          });
          void morrowApi.cacheReminderCard("today", todayCard).catch(() => {});
          void morrowApi.cacheReminderCard("week", weekCard).catch(() => {});
        })
        .catch(() => {});
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [settings, allYearGoals]);
  const [modalState, setModalState] = useState<{
    open: boolean;
    mode: "create" | "edit";
    category: Category | null;
  }>({ open: false, mode: "create", category: null });
  const [deletingCategory, setDeletingCategory] = useState<Category | null>(
    null,
  );

  const template = settings?.backgroundTemplate ?? "gingham";
  const tint = settings?.templateColors?.[template] ?? "#a5d8ff";
  const fontClass =
    settings?.fontMode === "readable" ? "font-clean" : "font-hand";

  const focusedCategory =
    screen.view === "category"
      ? (categories.find((c) => c.id === screen.categoryId) ?? null)
      : null;

  const sidebarActiveView: SidebarActiveView =
    screen.view === "category" && !focusedCategory ? "board" : screen.view;

  const handleOpenCreate = () => {
    setModalState({ open: true, mode: "create", category: null });
  };

  const handleOpenEdit = (category: Category) => {
    setModalState({ open: true, mode: "edit", category });
  };

  const handleModalSubmit = async (data: {
    name: string;
    description: string;
    paperStyle: string;
  }) => {
    if (modalState.mode === "create") {
      await addCategory({
        name: data.name,
        description: data.description || null,
        paperStyle: data.paperStyle,
      });
    } else if (modalState.category) {
      await editCategory({
        id: modalState.category.id,
        name: data.name,
        description: data.description,
        paperStyle: data.paperStyle,
      });
    }
  };

  const handleYearChange = async (nextYear: number) => {
    setScreen({ view: "board" });
    await changeYear(nextYear);
  };

  // Direct-on-card Yearly Resolution mutations right from the Pinboard
  const handleAddYearlyGoal = async (categoryId: string, title: string) => {
    await morrowApi.createGoal({
      categoryId,
      level: "yearly",
      title,
      targetYear: activeYear,
    });
    await refresh();
  };

  const handleToggleGoalStatus = async (id: string, status: GoalStatus) => {
    await morrowApi.setGoalStatus(id, status);
    await refresh();
  };

  const handleEditGoal = async (id: string, title: string, notes: string) => {
    await morrowApi.updateGoal({ id, title, notes });
    await refresh();
  };

  const handleDeleteGoal = async (id: string) => {
    await morrowApi.deleteGoal(id);
    await refresh();
  };

  return (
    <div
      className={`min-h-screen w-full bg-template-${template} ${fontClass} text-ink`}
      style={{ "--board-tint": tint } as React.CSSProperties}
    >
      {isMobile && settings ? (
        <MobileNotebookShell
          settings={settings}
          aiView={aiView}
          activeYear={activeYear}
          categories={categories}
          allYearGoals={allYearGoals}
          loading={loading}
          error={error}
          onSaveSettings={saveSettings}
          onUpdateAiView={setAiView}
          onChangeYear={(year) => void handleYearChange(year)}
          onOpenCreateCategory={handleOpenCreate}
          onEditCategory={handleOpenEdit}
          onDeleteCategory={(cat) => setDeletingCategory(cat)}
          onOpenWallpaper={() => setWallpaperOpen(true)}
          onQuickAddStarter={(starter) => void addCategory(starter)}
          onReplayTour={replayTour}
          onRefresh={refresh}
          onReloadAll={reloadAll}
        />
      ) : (
        <>
          <Sidebar
        open={sidebarOpen}
        activeYear={activeYear}
        activeView={sidebarActiveView}
        displayName={settings?.displayName}
        categories={categories}
        archivedCategories={archivedCategories}
        selectedCategoryId={focusedCategory?.id ?? null}
        onClose={() => setSidebarOpen(false)}
        onGoBoard={() => setScreen({ view: "board" })}
        onGoWeek={() => setScreen({ view: "week" })}
        onGoToday={() => setScreen({ view: "today" })}
        onGoWrapped={() => setScreen({ view: "wrapped" })}
        onGoSettings={() => setScreen({ view: "settings" })}
        onSelectCategory={(cat) =>
          setScreen({ view: "category", categoryId: cat.id })
        }
        onAddCategory={handleOpenCreate}
        onRestoreCategory={(id) => void archiveCategory(id, false)}
      />

      {screen.view === "settings" && settings ? (
        <SettingsView
          settings={settings}
          aiView={aiView}
          onSaveSettings={saveSettings}
          onUpdateAiView={setAiView}
          onRestoredBackup={reloadAll}
          onOpenWallpaper={() => setWallpaperOpen(true)}
          onReplayTour={replayTour}
          onBack={() => setScreen({ view: "board" })}
        />
      ) : screen.view === "wrapped" ? (
        <WrappedView
          activeYear={activeYear}
          categories={categories}
          allYearGoals={allYearGoals}
          initialPeriod={screen.initial}
          onBack={() => setScreen({ view: "board" })}
          onOpenCategory={(cat) =>
            setScreen({ view: "category", categoryId: cat.id })
          }
        />
      ) : screen.view === "week" ? (
        <WeekBoardView
          activeYear={activeYear}
          initialMonth={screen.month}
          initialWeek={screen.week}
          categories={categories}
          aiConfig={aiView?.config ?? null}
          onOpenSidebar={() => setSidebarOpen(true)}
          onBackToBoard={() => setScreen({ view: "board" })}
          onOpenDay={(isoDate) => setScreen({ view: "today", date: isoDate })}
          onOpenWrapped={(period) =>
            setScreen({ view: "wrapped", initial: period })
          }
          onMutated={refresh}
        />
      ) : screen.view === "today" ? (
        <TodayView
          initialDate={screen.date}
          aiConfig={aiView?.config ?? null}
          onOpenSidebar={() => setSidebarOpen(true)}
          onBack={() => setScreen({ view: "board" })}
          onOpenWeek={(month, week) =>
            setScreen({ view: "week", month, week })
          }
          onMutated={refresh}
        />
      ) : focusedCategory ? (
        <FocusWorkspace
          category={focusedCategory}
          activeYear={activeYear}
          aiConfig={aiView?.config ?? null}
          onBackToBoard={() => setScreen({ view: "board" })}
          onEditCategory={handleOpenEdit}
          onOpenMonthWeeks={(month) =>
            setScreen({ view: "week", month, week: 1 })
          }
          onGoalsChanged={() => void refresh()}
        />
      ) : (
        <PinboardView
          activeYear={activeYear}
          aiEnabled={Boolean(aiView && aiView.config.mode !== "off")}
          displayName={settings?.displayName}
          categories={categories}
          yearlyGoalsByCategory={yearlyGoalsByCategory}
          progressByCategory={progressByCategory}
          cardPositions={settings?.cardPositions ?? {}}
          selectedCategoryId={null}
          loading={loading}
          error={error}
          onOpenSidebar={() => setSidebarOpen(true)}
          onOpenSettings={() => setScreen({ view: "settings" })}
          onOpenWallpaper={() => setWallpaperOpen(true)}
          onChangeYear={(year) => void handleYearChange(year)}
          onOpenCreateModal={handleOpenCreate}
          onQuickAddStarter={(starter) => void addCategory(starter)}
          onOpenCategory={(cat) =>
            setScreen({ view: "category", categoryId: cat.id })
          }
          onAddYearlyGoal={handleAddYearlyGoal}
          onToggleGoalStatus={handleToggleGoalStatus}
          onEditGoal={handleEditGoal}
          onDeleteGoal={handleDeleteGoal}
          onEditCategory={handleOpenEdit}
          onMoveCategory={(id, dir) => void moveCategory(id, dir)}
          onArchiveCategory={(id) => void archiveCategory(id, true)}
          onRequestDeleteCategory={(cat) => setDeletingCategory(cat)}
          onUpdateCardPosition={(catId, pos) => {
            if (!settings) return;
            void saveSettings({
              ...settings,
              cardPositions: {
                ...(settings.cardPositions ?? {}),
                [catId]: pos,
              },
            });
          }}
          onResetCardPositions={(catIds) => {
            if (!settings) return;
            const nextMap = { ...(settings.cardPositions ?? {}) };
            for (const id of catIds) delete nextMap[id];
            void saveSettings({
              ...settings,
              cardPositions: nextMap,
            });
          }}
        />
      )}
        </>
      )}

      <CategoryModal
        open={modalState.open}
        mode={modalState.mode}
        initialCategory={modalState.category}
        activeYear={activeYear}
        onClose={() => setModalState((prev) => ({ ...prev, open: false }))}
        onSubmit={handleModalSubmit}
      />

      <DeleteConfirmModal
        category={deletingCategory}
        onCancel={() => setDeletingCategory(null)}
        onConfirm={async (id) => {
          if (screen.view === "category" && screen.categoryId === id) {
            setScreen({ view: "board" });
          }
          await removeCategory(id);
        }}
      />

      {settings && (
        <WallpaperModal
          open={wallpaperOpen}
          isMobile={isMobile}
          activeYear={activeYear}
          settings={settings}
          categories={categories}
          yearlyGoalsByCategory={yearlyGoalsByCategory}
          onClose={() => setWallpaperOpen(false)}
        />
      )}

      <SpotlightTour
        open={tourOpen}
        steps={isMobile ? MOBILE_TOUR_STEPS : DESKTOP_TOUR_STEPS}
        onFinish={finishTour}
      />

      {/* Quiet opt-in update toast when a newer GitHub release is found */}
      {availableUpdate && (
        <div className="paper-card animate-paper-in fixed right-5 bottom-5 z-40 flex max-w-sm items-center gap-3 rounded-2xl px-4 py-3 shadow-lg">
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold text-ink">
              Morrow v{availableUpdate.latestVersion} is available
            </p>
            <p className="text-xs text-ink-muted">
              Upgrades in place — your journal stays safe.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void openUrl(availableUpdate.downloadUrl)}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-ink px-3 py-1.5 text-sm text-paper hover:opacity-90"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Update</span>
          </button>
          <button
            type="button"
            aria-label="Dismiss update notice"
            onClick={() => setAvailableUpdate(null)}
            className="rounded-lg p-1 text-ink-muted hover:bg-paper-warm hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
