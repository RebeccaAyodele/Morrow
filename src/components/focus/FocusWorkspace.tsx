import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CalendarDays,
  ChevronRight,
  Pencil,
  Plus,
} from "lucide-react";
import { useCategoryGoals } from "../../hooks/useCategoryGoals";
import type { AiConfig, Category, Goal } from "../../types";
import { MONTH_NAMES, MONTH_SHORT } from "../../utils/calendar";
import { MasonryColumns } from "../board/MasonryColumns";
import { PinboardCanvas } from "../board/PinboardCanvas";
import { resolveTapeColor } from "../board/paperStyles";
import { PaperBlankLine, PaperGoalLine } from "../goals/PaperGoalLine";

interface FocusWorkspaceProps {
  category: Category;
  activeYear: number;
  aiConfig: AiConfig | null;
  onBackToBoard: () => void;
  onEditCategory: (category: Category) => void;
  onOpenMonthWeeks: (month: number) => void;
  onGoalsChanged: () => void;
}

function countProgress(list: Goal[]) {
  const active = list.filter((g) => g.status !== "abandoned");
  const done = active.filter((g) => g.status === "completed").length;
  return { done, total: active.length };
}

/**
 * Category -> Monthly Pinboard:
 * Clicking a Category card on the Yearly Board zooms smoothly into its Monthly Pinboard
 * (Month paper cards for that category). Clicking any Month card opens the unified Week Board
 * where weekly goals and daily tasks across your whole life live together in one place.
 */
export function FocusWorkspace({
  category,
  activeYear,
  aiConfig,
  onBackToBoard,
  onEditCategory,
  onOpenMonthWeeks,
  onGoalsChanged,
}: FocusWorkspaceProps) {
  const {
    goals,
    loading,
    error,
    addGoal,
    editGoal,
    setGoalStatus,
    rescheduleGoal,
    removeGoal,
  } = useCategoryGoals(category.id, activeYear, onGoalsChanged);

  const [pinnedMonths, setPinnedMonths] = useState<number[]>([]);
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [boardMenuPos, setBoardMenuPos] = useState<{
    x: number;
    y: number;
  } | null>(null);

  const boardMenuRef = useRef<HTMLDivElement>(null);
  const tapeColor = resolveTapeColor(category.paperStyle);
  const aiEnabled = Boolean(aiConfig && aiConfig.mode !== "off");

  const now = new Date();

  useEffect(() => {
    setPinnedMonths([]);
    setMonthPickerOpen(false);
    setBoardMenuPos(null);
  }, [category.id, activeYear]);

  useEffect(() => {
    if (!boardMenuPos) return;
    const onDown = (e: MouseEvent) => {
      if (
        boardMenuRef.current &&
        boardMenuRef.current.contains(e.target as Node)
      ) {
        return;
      }
      setBoardMenuPos(null);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [boardMenuPos]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        (e.target as HTMLElement).blur();
        return;
      }
      if (boardMenuPos) {
        setBoardMenuPos(null);
        return;
      }
      if (monthPickerOpen) {
        setMonthPickerOpen(false);
        return;
      }
      onBackToBoard();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [monthPickerOpen, boardMenuPos, onBackToBoard]);

  const yearlyGoals = useMemo(
    () => goals.filter((g) => g.level === "yearly"),
    [goals],
  );

  // Months that have monthly objectives in this category, plus any pinned during this session.
  // If empty, automatically show the current month so the user can write immediately.
  const visibleMonths = useMemo(() => {
    const set = new Set<number>(pinnedMonths);
    for (const g of goals) {
      if (
        g.level === "monthly" &&
        g.targetMonth &&
        g.targetMonth >= 1 &&
        g.targetMonth <= 12
      ) {
        set.add(g.targetMonth);
      }
    }
    if (set.size === 0) {
      set.add(activeYear === now.getFullYear() ? now.getMonth() + 1 : 1);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [goals, pinnedMonths, activeYear]);

  const pinMonthCard = (month: number) => {
    setPinnedMonths((prev) => (prev.includes(month) ? prev : [...prev, month]));
    setMonthPickerOpen(false);
    setBoardMenuPos(null);
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      {/* Minimal floating top navigation */}
      <header className="z-20 flex shrink-0 flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
        <button
          type="button"
          onClick={onBackToBoard}
          className="paper-card flex items-center gap-2 rounded-xl px-4 py-2 text-lg text-ink transition-transform hover:-translate-y-0.5"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Board</span>
        </button>

        {/* Clickable path pill */}
        <nav
          aria-label="Pinboard path"
          className="paper-card flex flex-wrap items-center gap-1.5 rounded-full px-4 py-1.5 text-base text-ink-muted"
        >
          <button
            type="button"
            onClick={onBackToBoard}
            className="rounded px-1 hover:bg-paper-warm hover:text-ink"
          >
            {activeYear}
          </button>
          <span>›</span>
          <span className="px-1 font-semibold text-ink">{category.name}</span>
          <span>›</span>
          <span className="px-1 text-ink-muted">Months</span>
        </nav>

        {/* Right contextual controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMonthPickerOpen((prev) => !prev)}
            className="paper-card flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-lg text-ink transition-transform hover:-translate-y-0.5"
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">Add month</span>
          </button>
          <button
            type="button"
            onClick={() => onEditCategory(category)}
            title="Edit category"
            className="paper-card flex h-10 w-10 items-center justify-center rounded-xl text-ink-muted hover:text-ink"
          >
            <Pencil className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Zoomable & Pannable Pinboard Area */}
      <PinboardCanvas
        resetKey={`months-${category.id}-${activeYear}`}
        onContextMenu={(e) => {
          e.preventDefault();
          setBoardMenuPos({ x: e.clientX, y: e.clientY });
        }}
      >
        <div className="animate-board-zoom-in flex w-full flex-col items-center">
          {/* Quiet context heading */}
          <div className="mb-8 flex w-full max-w-6xl flex-wrap items-end justify-between gap-3 px-4">
            <div>
              <h1 className="font-cursive inline-block rounded-2xl bg-paper/85 px-4 py-1 text-4xl font-bold text-ink shadow-2xs backdrop-blur-[1px] sm:text-5xl">
                {category.name} · Months
              </h1>
              <p className="mt-2 inline-block rounded-xl bg-paper/75 px-3 py-0.5 text-sm text-ink-muted backdrop-blur-[1px]">
                Plan monthly steps for {category.name}. Click any month to open
                your unified Week &amp; Day planner.
              </p>
            </div>
          </div>

          {error && (
            <div className="paper-card mb-6 rounded-xl border-red-300 bg-red-50/90 px-4 py-3 text-base text-red-800">
              {error}
            </div>
          )}

          {/* Inline Month Picker drawer */}
          {monthPickerOpen && (
            <div
              data-no-pan="true"
              className="paper-card animate-paper-in mb-8 w-full max-w-2xl rounded-2xl p-5"
            >
              <p className="mb-3 text-base text-ink-muted">
                Pin another month card onto {category.name}&apos;s board:
              </p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {MONTH_SHORT.map((shortLabel, idx) => {
                  const m = idx + 1;
                  const alreadyPinned = visibleMonths.includes(m);
                  return (
                    <button
                      key={shortLabel}
                      type="button"
                      onClick={() => pinMonthCard(m)}
                      className={`rounded-xl border px-3 py-2 text-lg transition-colors ${
                        alreadyPinned
                          ? "border-ink/30 bg-paper-warm font-semibold text-ink"
                          : "border-paper-edge bg-white/75 text-ink hover:border-ink/40 hover:bg-white"
                      }`}
                    >
                      {shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {loading ? (
            <div className="flex flex-1 items-center justify-center">
              <div className="paper-card rounded-2xl px-8 py-6 text-xl text-ink-muted">
                Opening board…
              </div>
            </div>
          ) : (
            <MasonryColumns
              items={visibleMonths}
              columns={3}
              ariaLabel={`${category.name} monthly board`}
              getKey={(month) => month}
              renderItem={(month) => {
                const mGoals = goals.filter(
                  (g) => g.level === "monthly" && g.targetMonth === month,
                );
                const { done, total } = countProgress(mGoals);

                return (
                  <article
                    data-no-pan="true"
                    className="paper-card paper-card-interactive relative flex min-h-[320px] w-[380px] flex-col rounded-t-2xl rounded-b-lg px-7 pt-8 pb-6"
                  >
                    <div
                      aria-hidden="true"
                      style={
                        { "--tape-color": tapeColor } as React.CSSProperties
                      }
                      className="paper-tape pointer-events-none absolute -top-3.5 left-1/2 h-7 w-28 -translate-x-1/2 rounded-[3px]"
                    />

                    {/* Clickable header -> jumps into unified Week Board for this month */}
                    <button
                      type="button"
                      onClick={() => onOpenMonthWeeks(month)}
                      title={`Open unified weekly planner for ${MONTH_NAMES[month - 1]}`}
                      className="group/head mb-3 flex items-baseline justify-between gap-2 border-b border-paper-edge/70 pb-2 text-left"
                    >
                      <h2 className="font-cursive text-3xl font-bold text-ink">
                        {MONTH_NAMES[month - 1]}
                      </h2>
                      <span className="flex items-center gap-1 text-sm text-ink-muted transition-colors group-hover/head:text-ink">
                        <CalendarDays className="h-3.5 w-3.5" />
                        <span>
                          {total > 0 ? `${done}/${total}` : "Plan weeks"}
                        </span>
                        <ChevronRight className="h-4 w-4 transition-transform group-hover/head:translate-x-0.5" />
                      </span>
                    </button>

                    {/* Direct-on-paper monthly objectives */}
                    <div className="paper-ruled-lines flex flex-1 flex-col gap-0.5">
                      {mGoals.map((g) => (
                        <PaperGoalLine
                          key={g.id}
                          goal={g}
                          activeYear={activeYear}
                          onToggleStatus={async (id, status) => {
                            await setGoalStatus(id, status);
                          }}
                          onEdit={async (id, title, notes) => {
                            await editGoal({ id, title, notes });
                          }}
                          onReschedule={async (input) => {
                            await rescheduleGoal(input);
                          }}
                          onDelete={removeGoal}
                        />
                      ))}

                      <PaperBlankLine
                        placeholder="Write a monthly step…"
                        onAdd={async (title) => {
                          await addGoal({
                            level: "monthly",
                            title,
                            targetYear: activeYear,
                            targetMonth: month,
                          });
                        }}
                        autocomplete={{
                          enabled: aiEnabled,
                          categoryName: category.name,
                          categoryDescription: category.description,
                          targetLevel: "monthly",
                          parentContext: yearlyGoals.map((g) => g.title),
                          existingItems: mGoals.map((g) => g.title),
                          periodLabel: `${MONTH_NAMES[month - 1]} ${activeYear}`,
                        }}
                      />
                    </div>
                  </article>
                );
              }}
            />
          )}
        </div>
      </PinboardCanvas>

      {/* Right-click context menu on empty board space */}
      {boardMenuPos && (
        <div
          ref={boardMenuRef}
          style={{
            left: Math.min(boardMenuPos.x, window.innerWidth - 220),
            top: Math.min(boardMenuPos.y, window.innerHeight - 160),
          }}
          className="paper-card fixed z-50 w-48 rounded-xl p-1.5 text-base shadow-xl"
        >
          <button
            type="button"
            onClick={() => {
              setBoardMenuPos(null);
              setMonthPickerOpen(true);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-ink hover:bg-paper-warm"
          >
            <Plus className="h-4 w-4 text-ink-muted" />
            <span>Pin another month</span>
          </button>
        </div>
      )}
    </div>
  );
}
