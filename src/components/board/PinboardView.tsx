import {
  ChevronLeft,
  ChevronRight,
  Feather,
  Monitor,
  PanelLeft,
  Plus,
  Settings,
} from "lucide-react";
import type { CategoryProgress } from "../../hooks/useMorrowBoard";
import type { Category, Goal, GoalStatus } from "../../types";
import { CategoryCard } from "./CategoryCard";
import { MasonryColumns } from "./MasonryColumns";
import { PinboardCanvas } from "./PinboardCanvas";
import { STARTER_CATEGORIES } from "./paperStyles";

interface PinboardViewProps {
  activeYear: number;
  aiEnabled: boolean;
  displayName?: string;
  categories: Category[];
  yearlyGoalsByCategory: Record<string, Goal[]>;
  progressByCategory: Record<string, CategoryProgress>;
  selectedCategoryId: string | null;
  loading: boolean;
  error: string | null;
  onOpenSidebar: () => void;
  onOpenSettings: () => void;
  onOpenWallpaper: () => void;
  onChangeYear: (year: number) => void;
  onOpenCreateModal: () => void;
  onQuickAddStarter: (starter: {
    name: string;
    description: string;
    paperStyle: string;
  }) => void;
  onOpenCategory: (category: Category) => void;
  onAddYearlyGoal: (categoryId: string, title: string) => Promise<void>;
  onToggleGoalStatus: (id: string, status: GoalStatus) => Promise<void>;
  onEditGoal: (id: string, title: string, notes: string) => Promise<void>;
  onDeleteGoal: (id: string) => Promise<void>;
  onEditCategory: (category: Category) => void;
  onMoveCategory: (id: string, direction: "left" | "right") => void;
  onArchiveCategory: (id: string) => void;
  onRequestDeleteCategory: (category: Category) => void;
}

export function PinboardView({
  activeYear,
  aiEnabled,
  displayName,
  categories,
  yearlyGoalsByCategory,
  progressByCategory,
  selectedCategoryId,
  loading,
  error,
  onOpenSidebar,
  onOpenSettings,
  onOpenWallpaper,
  onChangeYear,
  onOpenCreateModal,
  onQuickAddStarter,
  onOpenCategory,
  onAddYearlyGoal,
  onToggleGoalStatus,
  onEditGoal,
  onDeleteGoal,
  onEditCategory,
  onMoveCategory,
  onArchiveCategory,
  onRequestDeleteCategory,
}: PinboardViewProps) {
  return (
    <div className="animate-board-zoom-out flex h-screen flex-col overflow-hidden">
      {/* Calm, minimal top bar matching Excalidraw top-left navbar toggle */}
      <header className="z-20 flex shrink-0 items-center justify-between px-5 py-4 sm:px-8">
        <button
          type="button"
          data-tour="sidebar-toggle"
          onClick={onOpenSidebar}
          aria-label="Expand sidebar"
          title="Open Categories sidebar"
          className="paper-card flex h-10 w-10 items-center justify-center rounded-xl text-ink transition-transform hover:scale-105 active:scale-95"
        >
          <PanelLeft className="h-5 w-5" />
        </button>

        {/* Active Year Switcher — one active year at a time */}
        <div
          data-tour="year-switcher"
          className="paper-card flex items-center gap-1 rounded-full px-2 py-1"
        >
          <button
            type="button"
            onClick={() => onChangeYear(activeYear - 1)}
            aria-label="Previous year"
            className="flex h-7 w-7 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-paper-warm hover:text-ink"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="font-cursive px-2.5 text-2xl leading-none font-bold text-ink select-none">
            {activeYear}
          </span>
          <button
            type="button"
            onClick={() => onChangeYear(activeYear + 1)}
            aria-label="Next year"
            className="flex h-7 w-7 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-paper-warm hover:text-ink"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Quiet New Category, Wallpaper & Settings triggers */}
        <div className="flex items-center gap-2">
          {categories.length > 0 && (
            <button
              type="button"
              onClick={onOpenWallpaper}
              aria-label="Set resolutions as Windows wallpaper"
              title="Set resolutions as desktop wallpaper"
              className="paper-card flex h-10 w-10 items-center justify-center rounded-xl text-ink-muted transition-transform hover:scale-105 hover:text-ink active:scale-95"
            >
              <Monitor className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            data-tour="add-category"
            onClick={onOpenCreateModal}
            className="paper-card flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-lg text-ink transition-transform hover:-translate-y-0.5 active:translate-y-0"
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">New page</span>
          </button>
          <button
            type="button"
            data-tour="settings-btn"
            onClick={onOpenSettings}
            aria-label="Settings and Profile"
            title="Settings & Profile"
            className="paper-card flex h-10 w-10 items-center justify-center rounded-xl text-ink-muted transition-transform hover:scale-105 hover:text-ink active:scale-95"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Expansive, Zoomable & Pannable Bounded Pinboard */}
      <PinboardCanvas resetKey={`yearly-${activeYear}`}>
        {error && (
          <div
            data-no-pan="true"
            className="paper-card mb-8 max-w-xl rounded-xl border-red-300 bg-red-50/90 px-5 py-3 text-base text-red-800"
          >
            {error}
          </div>
        )}

        {displayName && categories.length > 0 && (
          <div className="mb-8 self-start pl-4">
            <p className="font-cursive inline-block rounded-full bg-paper/85 px-5 py-1 text-3xl font-bold text-ink shadow-xs backdrop-blur-[1px]">
              {displayName}
            </p>
          </div>
        )}

        {loading ? (
          <div className="mt-24">
            <div className="paper-card rounded-2xl px-8 py-6 text-xl text-ink-muted">
              Opening your {activeYear} board…
            </div>
          </div>
        ) : categories.length === 0 ? (
          <div className="mt-16 flex items-center justify-center">
            <div
              data-no-pan="true"
              className="paper-card animate-paper-in relative w-full max-w-lg rounded-2xl px-8 pt-10 pb-8 text-center"
            >
              <div
                aria-hidden="true"
                className="paper-tape pointer-events-none absolute -top-3 left-1/2 h-6 w-28 -translate-x-1/2 rounded-[3px]"
              />

              <h1 className="font-cursive text-5xl font-bold text-ink">
                Your {activeYear} Pinboard
              </h1>
              <p className="mt-2 text-lg text-ink-muted">
                Each paper card on this board is a life category you care about
                this year. Write your resolutions right on the cards—and click
                any card to zoom into its months.
              </p>

              <button
                type="button"
                onClick={onOpenCreateModal}
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-ink px-6 py-2.5 text-xl text-paper shadow-sm transition-transform hover:-translate-y-0.5"
              >
                <Plus className="h-5 w-5" />
                <span>Create your first category</span>
              </button>

              <div className="mt-7 border-t border-paper-edge/80 pt-5">
                <p className="mb-3 flex items-center justify-center gap-1.5 text-sm text-ink-muted">
                  <Feather className="h-3.5 w-3.5" />
                  <span>Or quick-pin a starter category:</span>
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {STARTER_CATEGORIES.map((starter) => (
                    <button
                      key={starter.name}
                      type="button"
                      onClick={() => onQuickAddStarter(starter)}
                      className="rounded-full border border-paper-edge bg-paper-warm px-3.5 py-1 text-base text-ink transition-colors hover:border-ink/40 hover:bg-white"
                    >
                      + {starter.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Clean 3-column Pinterest Masonry — tall papers grow naturally without row gaps */
          <MasonryColumns
            items={categories}
            columns={3}
            ariaLabel={`${activeYear} categories`}
            getKey={(category) => category.id}
            renderItem={(category, idx) => (
              <CategoryCard
                category={category}
                activeYear={activeYear}
                aiEnabled={aiEnabled}
                index={idx}
                totalCount={categories.length}
                yearlyGoals={yearlyGoalsByCategory[category.id] ?? []}
                progress={progressByCategory[category.id]}
                isSelected={selectedCategoryId === category.id}
                onOpenMonths={onOpenCategory}
                onAddYearlyGoal={onAddYearlyGoal}
                onToggleGoalStatus={onToggleGoalStatus}
                onEditGoal={onEditGoal}
                onDeleteGoal={onDeleteGoal}
                onEdit={onEditCategory}
                onMove={onMoveCategory}
                onArchive={onArchiveCategory}
                onRequestDelete={onRequestDeleteCategory}
              />
            )}
          />
        )}
      </PinboardCanvas>
    </div>
  );
}
