import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Pencil,
  Plus,
  Settings,
  Sun,
  Trash2,
} from "lucide-react";
import { morrowApi } from "../../api/morrow";
import type {
  AiConfigView,
  AppSettings,
  Category,
  Goal,
  GoalStatus,
  RescheduleGoalInput,
} from "../../types";
import {
  MONTH_NAMES,
  MONTH_SHORT,
  formatIsoDateFriendly,
  getMonthWeeks,
  getWeekDays,
  parseIsoDate,
  shiftIsoDate,
  toIsoDate,
  weekOfMonthFromDay,
} from "../../utils/calendar";
import { resolveTapeColor, STARTER_CATEGORIES } from "../board/paperStyles";
import { PaperBlankLine, PaperGoalLine } from "../goals/PaperGoalLine";
import { MobileSettingsSheet } from "./MobileSettingsSheet";

type MobileTab = "today" | "week" | "board" | "wrapped";

interface MobileNotebookShellProps {
  settings: AppSettings;
  aiView: AiConfigView | null;
  activeYear: number;
  categories: Category[];
  allYearGoals: Goal[];
  loading: boolean;
  error: string | null;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onUpdateAiView: (next: AiConfigView) => void;
  onChangeYear: (year: number) => void;
  onOpenCreateCategory: () => void;
  onEditCategory: (category: Category) => void;
  onDeleteCategory: (category: Category) => void;
  onOpenWallpaper: () => void;
  onQuickAddStarter: (starter: {
    name: string;
    description: string;
    paperStyle: string;
  }) => void;
  onReplayTour: () => void;
  onRefresh: () => Promise<void>;
  onReloadAll: () => Promise<void>;
}

const MOOD_TAGS = [
  { id: "steady", label: "Steady", color: "#b7e4c7" },
  { id: "growing", label: "Growing", color: "#a5d8ff" },
  { id: "slow", label: "Slow & kind", color: "#fff0b3" },
  { id: "reset", label: "Need a reset", color: "#ffd6ba" },
];

/**
 * Exact Pocket Notebook Mobile UI matching design-references/morrow-mobile-mockup.html:
 * - Physical stitched spine & peeking stacked paper edges
 * - 3D notebook page flip via left/right swipe, curled bottom-right corner, or Prev/Next
 * - Bottom 4-tab thumb navigation: Today | Week | Board | Wrapped
 * - Direct-on-paper writing, pen strikethrough, optional subtle category tags
 */
export function MobileNotebookShell({
  settings,
  aiView,
  activeYear,
  categories,
  allYearGoals,
  loading,
  error,
  onSaveSettings,
  onUpdateAiView,
  onChangeYear,
  onOpenCreateCategory,
  onEditCategory,
  onDeleteCategory,
  onOpenWallpaper,
  onQuickAddStarter,
  onReplayTour,
  onRefresh,
  onReloadAll,
}: MobileNotebookShellProps) {
  const now = new Date();
  const realYear = now.getFullYear();
  const realMonth = now.getMonth() + 1;
  const realWeek = weekOfMonthFromDay(now.getDate());
  const realTodayIso = toIsoDate(realYear, realMonth, now.getDate());

  const [tab, setTab] = useState<MobileTab>("board");
  const [flipDir, setFlipDir] = useState<"next" | "prev" | null>(null);
  const [flipCounter, setFlipCounter] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Today state (flips day-by-day around real today; quick index pills for Yesterday / Today / Tomorrow)
  const [selectedDate, setSelectedDate] = useState<string>(realTodayIso);
  const [todayDateGoals, setTodayDateGoals] = useState<Goal[]>([]);
  const [todayWeekGoals, setTodayWeekGoals] = useState<Goal[]>([]);

  // Week state (flips: 0 = Week Goals, 1..N = days of that week)
  const [weekMonth, setWeekMonth] = useState<number>(
    activeYear === realYear ? realMonth : 1,
  );
  const [weekNum, setWeekNum] = useState<number>(
    activeYear === realYear ? realWeek : 1,
  );
  const [weekPageIdx, setWeekPageIdx] = useState<number>(0);

  // Board state (flips through Categories; drill-in flips through Jan..Dec Months)
  const [catIdx, setCatIdx] = useState<number>(0);
  const [boardMonthView, setBoardMonthView] = useState<boolean>(false);
  const [boardMonthIdx, setBoardMonthIdx] = useState<number>(
    activeYear === realYear ? realMonth - 1 : 0,
  );

  // Wrapped state (flips through 3 scrapbook pages: 0=Summary, 1=Energy, 2=Wins)
  const [wrappedMode, setWrappedMode] = useState<"month" | "week">("month");
  const [wrappedMonth, setWrappedMonth] = useState<number>(
    activeYear === realYear ? realMonth : 1,
  );
  const [wrappedWeek, setWrappedWeek] = useState<number>(
    activeYear === realYear ? realWeek : 1,
  );
  const [wrappedPageIdx, setWrappedPageIdx] = useState<number>(0);
  const [reflectionMood, setReflectionMood] = useState<string | null>(null);
  const [reflectionNote, setReflectionNote] = useState<string>("");

  const swipeStartX = useRef<number | null>(null);
  const touchSwipeRef = useRef<{
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
  } | null>(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);

  const aiEnabled = Boolean(aiView && aiView.config.mode !== "off");

  const triggerFlip = (dir: "next" | "prev" | null) => {
    setFlipDir(dir);
    if (dir) setFlipCounter((c) => c + 1);
  };

  // Keep category index valid if categories list changes
  const safeCatIdx =
    categories.length > 0 ? Math.min(catIdx, categories.length - 1) : 0;
  const activeCategory = categories[safeCatIdx] ?? null;

  // Load real calendar date's daily & weekly tasks for Today tab (even if activeYear differs)
  const parsedSelectedDate = useMemo(
    () =>
      parseIsoDate(selectedDate) ?? {
        year: realYear,
        month: realMonth,
        day: now.getDate(),
      },
    [selectedDate, realYear, realMonth],
  );
  const selectedDateWeek = weekOfMonthFromDay(parsedSelectedDate.day);

  useEffect(() => {
    let active = true;
    Promise.all([
      morrowApi.listGoals({ level: "daily", targetDate: selectedDate }),
      morrowApi.listGoals({
        level: "weekly",
        targetYear: parsedSelectedDate.year,
        targetMonth: parsedSelectedDate.month,
        targetWeek: selectedDateWeek,
      }),
    ])
      .then(([daily, weekly]) => {
        if (!active) return;
        setTodayDateGoals(daily);
        setTodayWeekGoals(weekly.filter((g) => g.status !== "abandoned"));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [
    selectedDate,
    parsedSelectedDate.year,
    parsedSelectedDate.month,
    selectedDateWeek,
    allYearGoals,
  ]);

  // Load Wrapped reflection
  const wrappedWeeksInMonth = useMemo(
    () => getMonthWeeks(activeYear, wrappedMonth),
    [activeYear, wrappedMonth],
  );
  const safeWrappedWeek = Math.min(wrappedWeek, wrappedWeeksInMonth.length);

  useEffect(() => {
    if (tab !== "wrapped") return;
    let active = true;
    morrowApi
      .getPeriodReflection(
        activeYear,
        wrappedMonth,
        wrappedMode === "week" ? safeWrappedWeek : null,
      )
      .then((refl) => {
        if (!active) return;
        setReflectionMood(refl?.moodStatus ?? null);
        setReflectionNote(refl?.note ?? "");
      })
      .catch(() => {
        if (!active) return;
        setReflectionMood(null);
        setReflectionNote("");
      });
    return () => {
      active = false;
    };
  }, [tab, activeYear, wrappedMonth, safeWrappedWeek, wrappedMode]);

  // Week data
  const monthWeeks = useMemo(
    () => getMonthWeeks(activeYear, weekMonth),
    [activeYear, weekMonth],
  );
  const safeWeekNum = Math.min(weekNum, monthWeeks.length);
  const currentWeekInfo = monthWeeks[safeWeekNum - 1] ?? monthWeeks[0];
  const weekDays = useMemo(
    () => getWeekDays(activeYear, weekMonth, safeWeekNum),
    [activeYear, weekMonth, safeWeekNum],
  );
  const weekTotalPages = 1 + weekDays.length;
  const safeWeekPageIdx = Math.min(weekPageIdx, weekTotalPages - 1);

  const weekGoals = useMemo(
    () =>
      allYearGoals.filter(
        (g) =>
          g.level === "weekly" &&
          g.targetMonth === weekMonth &&
          g.targetWeek === safeWeekNum,
      ),
    [allYearGoals, weekMonth, safeWeekNum],
  );

  const monthlyObjectivesForWeek = useMemo(
    () =>
      allYearGoals.filter(
        (g) =>
          g.level === "monthly" &&
          g.targetMonth === weekMonth &&
          g.status !== "abandoned",
      ),
    [allYearGoals, weekMonth],
  );

  // Wrapped computations
  const wrappedPeriodGoals = useMemo(() => {
    return allYearGoals.filter((g) => {
      if (g.targetMonth !== wrappedMonth) return false;
      if (wrappedMode === "week") {
        return (
          (g.level === "weekly" || g.level === "daily") &&
          g.targetWeek === safeWrappedWeek
        );
      }
      return (
        g.level === "monthly" || g.level === "weekly" || g.level === "daily"
      );
    });
  }, [allYearGoals, wrappedMonth, safeWrappedWeek, wrappedMode]);

  const wrappedActive = wrappedPeriodGoals.filter(
    (g) => g.status !== "abandoned",
  );
  const wrappedCompleted = wrappedActive.filter(
    (g) => g.status === "completed",
  );
  const wrappedPercent =
    wrappedActive.length > 0
      ? Math.round((wrappedCompleted.length / wrappedActive.length) * 100)
      : 0;

  const wrappedBreakdown = useMemo(() => {
    const rows = categories
      .map((cat) => {
        const items = wrappedActive.filter((g) => g.categoryId === cat.id);
        const done = items.filter((g) => g.status === "completed").length;
        return {
          key: cat.id,
          name: cat.name,
          tint: resolveTapeColor(cat.paperStyle),
          done,
          total: items.length,
          pct: items.length > 0 ? Math.round((done / items.length) * 100) : 0,
        };
      })
      .filter((r) => r.total > 0);

    const untagged = wrappedActive.filter((g) => !g.categoryId);
    if (untagged.length > 0) {
      const done = untagged.filter((g) => g.status === "completed").length;
      rows.push({
        key: "__general__",
        name: "Everyday & Weekly",
        tint: "#d8c7ff",
        done,
        total: untagged.length,
        pct: Math.round((done / untagged.length) * 100),
      });
    }
    return rows;
  }, [categories, wrappedActive]);

  // Shared goal mutations
  const handleToggleStatus = async (id: string, status: GoalStatus) => {
    await morrowApi.setGoalStatus(id, status);
    await onRefresh();
  };

  const handleEditGoal = async (id: string, title: string, notes: string) => {
    await morrowApi.updateGoal({ id, title, notes });
    await onRefresh();
  };

  const handleChangeCategory = async (
    id: string,
    categoryId: string | null,
  ) => {
    await morrowApi.updateGoal({ id, categoryId: categoryId ?? "" });
    await onRefresh();
  };

  const handleRescheduleGoal = async (input: RescheduleGoalInput) => {
    await morrowApi.rescheduleGoal(input);
    await onRefresh();
  };

  const handleDeleteGoal = async (id: string) => {
    await morrowApi.deleteGoal(id);
    await onRefresh();
  };

  const persistReflection = async (
    nextMood: string | null,
    nextNote: string,
  ) => {
    setReflectionMood(nextMood);
    setReflectionNote(nextNote);
    try {
      await morrowApi.savePeriodReflection({
        year: activeYear,
        month: wrappedMonth,
        week: wrappedMode === "week" ? safeWrappedWeek : null,
        moodStatus: nextMood,
        note: nextNote,
      });
    } catch {
      // Quietly ignore transient failure
    }
  };

  // Page turning (swipe, curled corner, Prev/Next, arrow keys)
  const stepPage = (delta: -1 | 1) => {
    const dir = delta > 0 ? "next" : "prev";
    if (tab === "today") {
      setSelectedDate((d) => shiftIsoDate(d, delta));
      triggerFlip(dir);
    } else if (tab === "week") {
      const next = safeWeekPageIdx + delta;
      if (next >= 0 && next < weekTotalPages) {
        setWeekPageIdx(next);
        triggerFlip(dir);
      } else if (delta === 1 && safeWeekNum < monthWeeks.length) {
        setWeekNum(safeWeekNum + 1);
        setWeekPageIdx(0);
        triggerFlip("next");
      } else if (delta === -1 && safeWeekNum > 1) {
        setWeekNum(safeWeekNum - 1);
        setWeekPageIdx(0);
        triggerFlip("prev");
      }
    } else if (tab === "board") {
      if (boardMonthView) {
        const next = boardMonthIdx + delta;
        if (next >= 0 && next < 12) {
          setBoardMonthIdx(next);
          triggerFlip(dir);
        }
      } else if (categories.length > 0) {
        const next = safeCatIdx + delta;
        if (next >= 0 && next < categories.length) {
          setCatIdx(next);
          triggerFlip(dir);
        }
      }
    } else if (tab === "wrapped") {
      const next = wrappedPageIdx + delta;
      if (next >= 0 && next < 3) {
        setWrappedPageIdx(next);
        triggerFlip(dir);
      }
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (settingsOpen) return;
      if (e.key === "ArrowRight") stepPage(1);
      if (e.key === "ArrowLeft") stepPage(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Native Android/iOS touch swipe handling (reliable even inside scrollable ruled lists)
  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("input, textarea, select, button")) return;
    const t = e.touches[0];
    touchSwipeRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      lastX: t.clientX,
      lastY: t.clientY,
    };
  };

  const onTouchMove = (e: React.TouchEvent) => {
    const sw = touchSwipeRef.current;
    if (!sw || e.touches.length !== 1) return;
    const t = e.touches[0];
    sw.lastX = t.clientX;
    sw.lastY = t.clientY;
    const dx = sw.lastX - sw.startX;
    const dy = sw.lastY - sw.startY;
    if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.15) {
      setDragOffsetX(Math.max(-64, Math.min(64, dx * 0.45)));
    }
  };

  const finishTouchSwipe = () => {
    const sw = touchSwipeRef.current;
    touchSwipeRef.current = null;
    setDragOffsetX(0);
    if (!sw) return;
    const dx = sw.lastX - sw.startX;
    const dy = sw.lastY - sw.startY;
    if (Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy) * 1.05) {
      stepPage(dx < 0 ? 1 : -1);
    }
  };

  // Mouse drag fallback for testing mobile view on desktop
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("input, textarea, button, select")) return;
    swipeStartX.current = e.clientX;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === "touch" || swipeStartX.current === null) return;
    const dx = e.clientX - swipeStartX.current;
    if (Math.abs(dx) > 12) {
      setDragOffsetX(Math.max(-64, Math.min(64, dx * 0.45)));
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === "touch" || swipeStartX.current === null) return;
    const dx = e.clientX - swipeStartX.current;
    swipeStartX.current = null;
    setDragOffsetX(0);
    if (dx < -45) stepPage(1);
    else if (dx > 45) stepPage(-1);
  };

  const yesterdayIso = shiftIsoDate(realTodayIso, -1);
  const tomorrowIso = shiftIsoDate(realTodayIso, 1);

  const flipClass =
    flipDir === "next"
      ? "animate-page-flip-next"
      : flipDir === "prev"
        ? "animate-page-flip-prev"
        : "";

  // Top floating pill label
  const topPillLabel =
    tab === "today"
      ? "Today · Daily Notepad"
      : tab === "week"
        ? `${MONTH_NAMES[weekMonth - 1]} · Week ${safeWeekNum}`
        : tab === "board"
          ? boardMonthView && activeCategory
            ? `‹ ${activeCategory.name} · Months`
            : `${activeYear} Board · Categories`
          : wrappedMode === "month"
            ? `${MONTH_NAMES[wrappedMonth - 1]} Wrapped`
            : `${MONTH_SHORT[wrappedMonth - 1]} W${safeWrappedWeek} Wrapped`;

  // Render footer inside notebook page (Page X of Y + Prev/Next + curled corner)
  const renderPageFooter = (
    pageLabel: string,
    canPrev: boolean,
    canNext: boolean,
  ) => (
    <>
      <div className="font-clean mt-3 flex items-center justify-between border-t border-paper-edge/70 pt-2 text-[11px] text-ink-muted">
        <span>{pageLabel}</span>
        <div className="flex items-center gap-1.5 pr-4">
          <button
            type="button"
            disabled={!canPrev}
            onClick={() => stepPage(-1)}
            className="rounded-full border border-paper-edge bg-paper-warm px-2.5 py-0.5 text-[11px] text-ink disabled:opacity-35"
          >
            ‹ Prev
          </button>
          <button
            type="button"
            disabled={!canNext}
            onClick={() => stepPage(1)}
            className="rounded-full border border-paper-edge bg-paper-warm px-2.5 py-0.5 text-[11px] text-ink disabled:opacity-35"
          >
            Next ›
          </button>
        </div>
      </div>
      {canNext && (
        <button
          type="button"
          onClick={() => stepPage(1)}
          aria-label="Flip to next page"
          title="Flip to next page"
          className="mobile-page-curl cursor-pointer border-0 p-0"
        />
      )}
    </>
  );

  // Page body renderer per tab
  const renderNotebookContent = () => {
    if (loading) {
      return (
        <div className="flex flex-1 items-center justify-center text-lg text-ink-muted">
          Opening journal…
        </div>
      );
    }

    // -------------------------------------------------------------------------
    // TAB 1: TODAY (Single-sheet flip daily notepad)
    // -------------------------------------------------------------------------
    if (tab === "today") {
      const activeList = todayDateGoals.filter((g) => g.status !== "abandoned");
      const doneCount = activeList.filter((g) => g.status === "completed").length;
      const isRealToday = selectedDate === realTodayIso;
      const isYesterday = selectedDate === yesterdayIso;
      const isTomorrow = selectedDate === tomorrowIso;
      const heading = isRealToday
        ? "Today"
        : isYesterday
          ? "Yesterday"
          : isTomorrow
            ? "Tomorrow"
            : `${MONTH_SHORT[parsedSelectedDate.month - 1]} ${parsedSelectedDate.day}`;
      const tapeColor = isRealToday
        ? "#b7e4c7"
        : isYesterday
          ? "#ffd6ba"
          : "#fff0b3";

      return (
        <>
          <div
            aria-hidden="true"
            style={{ backgroundColor: tapeColor }}
            className="pointer-events-none absolute -top-0.5 left-1/2 h-4 w-20 -translate-x-1/2 rounded-b opacity-75"
          />

          <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-paper-edge/80 pb-2.5">
            <div>
              <h1 className="font-cursive text-4xl leading-none font-bold text-ink">
                {heading}
              </h1>
              <p className="mt-1 text-sm text-ink-muted">
                {formatIsoDateFriendly(selectedDate)} · Week {selectedDateWeek}
              </p>
            </div>
            <span className="font-clean shrink-0 rounded-full border border-paper-edge bg-paper-warm px-2.5 py-0.5 text-[11px] text-ink-muted">
              {doneCount}/{activeList.length} done
            </span>
          </div>

          <div className="mobile-ruled-body no-scrollbar flex-1 overflow-y-auto pr-1">
            {todayDateGoals.map((g) => (
              <PaperGoalLine
                key={g.id}
                goal={g}
                activeYear={parsedSelectedDate.year}
                categories={categories}
                onToggleStatus={handleToggleStatus}
                onEdit={handleEditGoal}
                onChangeCategory={handleChangeCategory}
                onReschedule={handleRescheduleGoal}
                onDelete={handleDeleteGoal}
              />
            ))}

            <PaperBlankLine
              placeholder="Write a task for today…"
              onAdd={async (title) => {
                await morrowApi.createGoal({
                  categoryId: null,
                  level: "daily",
                  title,
                  targetYear: parsedSelectedDate.year,
                  targetMonth: parsedSelectedDate.month,
                  targetWeek: selectedDateWeek,
                  targetDate: selectedDate,
                });
                await onRefresh();
              }}
              autocomplete={{
                enabled: aiEnabled,
                categoryName: "Daily Plan",
                targetLevel: "daily",
                parentContext: todayWeekGoals.map((g) => g.title),
                existingItems: todayDateGoals.map((g) => g.title),
                periodLabel: formatIsoDateFriendly(selectedDate),
              }}
            />
          </div>

          {todayWeekGoals.length > 0 && (
            <div className="mt-3 border-t border-dashed border-paper-edge pt-2.5">
              <div className="font-clean mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                Week {selectedDateWeek} Focus
              </div>
              <div className="flex flex-wrap gap-1.5">
                {todayWeekGoals.slice(0, 4).map((wg) => (
                  <span
                    key={wg.id}
                    className={`rounded-full border border-paper-edge bg-paper-warm px-2.5 py-0.5 text-xs ${
                      wg.status === "completed"
                        ? "text-ink-faint line-through"
                        : "text-ink"
                    }`}
                  >
                    {wg.title}
                  </span>
                ))}
              </div>
            </div>
          )}

          {renderPageFooter("Swipe to turn day", true, true)}
        </>
      );
    }

    // -------------------------------------------------------------------------
    // TAB 2: WEEK (Flip between Week Goals and each Day of the week)
    // -------------------------------------------------------------------------
    if (tab === "week") {
      if (safeWeekPageIdx === 0) {
        const activeList = weekGoals.filter((g) => g.status !== "abandoned");
        const doneCount = activeList.filter(
          (g) => g.status === "completed",
        ).length;

        return (
          <>
            <div
              aria-hidden="true"
              style={{ backgroundColor: "#d8c7ff" }}
              className="pointer-events-none absolute -top-0.5 left-1/2 h-4 w-20 -translate-x-1/2 rounded-b opacity-75"
            />

            <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-paper-edge/80 pb-2.5">
              <div>
                <h1 className="font-cursive text-4xl leading-none font-bold text-ink">
                  Week {safeWeekNum} Goals
                </h1>
                <p className="mt-1 text-sm text-ink-muted">
                  {currentWeekInfo?.rangeLabel ?? ""} · All life areas
                </p>
              </div>
              <span className="font-clean shrink-0 rounded-full border border-paper-edge bg-paper-warm px-2.5 py-0.5 text-[11px] text-ink-muted">
                {doneCount}/{activeList.length} done
              </span>
            </div>

            <div className="mobile-ruled-body no-scrollbar flex-1 overflow-y-auto pr-1">
              {weekGoals.map((g) => (
                <PaperGoalLine
                  key={g.id}
                  goal={g}
                  activeYear={activeYear}
                  categories={categories}
                  onToggleStatus={handleToggleStatus}
                  onEdit={handleEditGoal}
                  onChangeCategory={handleChangeCategory}
                  onReschedule={handleRescheduleGoal}
                  onDelete={handleDeleteGoal}
                />
              ))}

              <PaperBlankLine
                placeholder="Write a goal for this week…"
                onAdd={async (title) => {
                  await morrowApi.createGoal({
                    categoryId: null,
                    level: "weekly",
                    title,
                    targetYear: activeYear,
                    targetMonth: weekMonth,
                    targetWeek: safeWeekNum,
                  });
                  await onRefresh();
                }}
                autocomplete={{
                  enabled: aiEnabled,
                  categoryName: "Weekly Plan",
                  targetLevel: "weekly",
                  parentContext: monthlyObjectivesForWeek.map((g) => g.title),
                  existingItems: weekGoals.map((g) => g.title),
                  periodLabel: `${MONTH_NAMES[weekMonth - 1]} Week ${safeWeekNum}`,
                }}
              />
            </div>

            {renderPageFooter(
              `Page 1 of ${weekTotalPages} · Swipe days`,
              safeWeekNum > 1,
              true,
            )}
          </>
        );
      }

      const day = weekDays[safeWeekPageIdx - 1];
      const dayGoals = allYearGoals.filter(
        (g) => g.level === "daily" && g.targetDate === day?.isoDate,
      );
      const activeList = dayGoals.filter((g) => g.status !== "abandoned");
      const doneCount = activeList.filter((g) => g.status === "completed").length;
      const isToday = day?.isoDate === realTodayIso;

      return (
        <>
          <div
            aria-hidden="true"
            style={{ backgroundColor: isToday ? "#b7e4c7" : "#ffd6ba" }}
            className="pointer-events-none absolute -top-0.5 left-1/2 h-4 w-20 -translate-x-1/2 rounded-b opacity-75"
          />

          <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-paper-edge/80 pb-2.5">
            <div>
              <h1 className="font-cursive text-4xl leading-none font-bold text-ink">
                {day?.shortLabel}
                {isToday ? " · Today" : ""}
              </h1>
              <p className="mt-1 text-sm text-ink-muted">
                Week {safeWeekNum} · Unified day page
              </p>
            </div>
            <span className="font-clean shrink-0 rounded-full border border-paper-edge bg-paper-warm px-2.5 py-0.5 text-[11px] text-ink-muted">
              {doneCount}/{activeList.length} done
            </span>
          </div>

          <div className="mobile-ruled-body no-scrollbar flex-1 overflow-y-auto pr-1">
            {dayGoals.map((g) => (
              <PaperGoalLine
                key={g.id}
                goal={g}
                activeYear={activeYear}
                categories={categories}
                onToggleStatus={handleToggleStatus}
                onEdit={handleEditGoal}
                onChangeCategory={handleChangeCategory}
                onReschedule={handleRescheduleGoal}
                onDelete={handleDeleteGoal}
              />
            ))}

            {day && (
              <PaperBlankLine
                placeholder="Write a task for this day…"
                onAdd={async (title) => {
                  await morrowApi.createGoal({
                    categoryId: null,
                    level: "daily",
                    title,
                    targetYear: activeYear,
                    targetMonth: weekMonth,
                    targetWeek: safeWeekNum,
                    targetDate: day.isoDate,
                  });
                  await onRefresh();
                }}
                autocomplete={{
                  enabled: aiEnabled,
                  categoryName: "Daily Plan",
                  targetLevel: "daily",
                  parentContext: weekGoals.map((g) => g.title),
                  existingItems: dayGoals.map((g) => g.title),
                  periodLabel: day.fullLabel,
                }}
              />
            )}
          </div>

          {renderPageFooter(
            `Page ${safeWeekPageIdx + 1} of ${weekTotalPages} · Swipe days`,
            true,
            safeWeekPageIdx < weekTotalPages - 1 ||
              safeWeekNum < monthWeeks.length,
          )}
        </>
      );
    }

    // -------------------------------------------------------------------------
    // TAB 3: BOARD (Flip Yearly Categories -> Open Category Monthly Pages)
    // -------------------------------------------------------------------------
    if (tab === "board") {
      if (!activeCategory) {
        return (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-2 text-center">
            <h1 className="font-cursive text-4xl font-bold text-ink">
              Your {activeYear} Goals
            </h1>
            <p className="max-w-xs text-base text-ink-muted">
              Pick a category page to write your {activeYear} resolutions, then
              open its Months and Weeks from there.
            </p>
            <div className="mt-1 flex flex-wrap justify-center gap-1.5">
              {STARTER_CATEGORIES.map((s) => (
                <button
                  key={s.name}
                  type="button"
                  onClick={() => onQuickAddStarter(s)}
                  className="rounded-full border border-paper-edge bg-paper-warm px-3 py-1 text-sm text-ink hover:bg-white"
                >
                  + {s.name}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onOpenCreateCategory}
              className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-base text-paper"
            >
              <Plus className="h-4 w-4" />
              <span>Custom category</span>
            </button>
          </div>
        );
      }

      const tape = resolveTapeColor(activeCategory.paperStyle);
      const yearlyItems = allYearGoals.filter(
        (g) => g.categoryId === activeCategory.id && g.level === "yearly",
      );

      if (!boardMonthView) {
        const activeYearly = yearlyItems.filter(
          (g) => g.status !== "abandoned",
        );
        const doneYearly = activeYearly.filter(
          (g) => g.status === "completed",
        ).length;

        return (
          <>
            <div
              aria-hidden="true"
              style={{ backgroundColor: tape }}
              className="pointer-events-none absolute -top-0.5 left-1/2 h-4 w-20 -translate-x-1/2 rounded-b opacity-75"
            />

            <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-paper-edge/80 pb-2.5">
              <div className="min-w-0">
                <h1 className="font-cursive truncate text-4xl leading-none font-bold text-ink">
                  {activeCategory.name}
                </h1>
                <p className="mt-1 text-sm text-ink-muted">
                  {activeYear} Yearly Resolutions
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <span className="font-clean rounded-full border border-paper-edge bg-paper-warm px-2.5 py-0.5 text-[11px] text-ink-muted">
                  {doneYearly}/{activeYearly.length} done
                </span>
                <button
                  type="button"
                  onClick={() => onEditCategory(activeCategory)}
                  aria-label={`Edit ${activeCategory.name}`}
                  title="Edit category"
                  className="flex h-7 w-7 items-center justify-center rounded-full text-ink-muted hover:bg-paper-warm hover:text-ink"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteCategory(activeCategory)}
                  aria-label={`Delete ${activeCategory.name}`}
                  title="Delete category"
                  className="flex h-7 w-7 items-center justify-center rounded-full text-ink-muted hover:bg-red-50 hover:text-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="mobile-ruled-body no-scrollbar flex-1 overflow-y-auto pr-1">
              {yearlyItems.map((g) => (
                <PaperGoalLine
                  key={g.id}
                  goal={g}
                  activeYear={activeYear}
                  onToggleStatus={handleToggleStatus}
                  onEdit={handleEditGoal}
                  onDelete={handleDeleteGoal}
                />
              ))}

              <PaperBlankLine
                placeholder="Write a yearly resolution…"
                onAdd={async (title) => {
                  await morrowApi.createGoal({
                    categoryId: activeCategory.id,
                    level: "yearly",
                    title,
                    targetYear: activeYear,
                  });
                  await onRefresh();
                }}
                autocomplete={{
                  enabled: aiEnabled,
                  categoryName: activeCategory.name,
                  categoryDescription: activeCategory.description,
                  targetLevel: "yearly",
                  parentContext: [],
                  existingItems: yearlyItems.map((g) => g.title),
                  periodLabel: `${activeYear}`,
                }}
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setBoardMonthView(true);
                triggerFlip("next");
              }}
              className="mt-2.5 flex w-full items-center justify-between rounded-xl border border-paper-edge bg-paper-warm px-3.5 py-2 text-base text-ink transition-colors hover:bg-white"
            >
              <span>Open {activeCategory.name} Monthly Pages</span>
              <ChevronRight className="h-4 w-4 text-ink-muted" />
            </button>

            {renderPageFooter(
              `Page ${safeCatIdx + 1} of ${categories.length} · Flip categories`,
              safeCatIdx > 0,
              safeCatIdx < categories.length - 1,
            )}
          </>
        );
      }

      // Monthly pages inside this category (Jan..Dec)
      const monthNumber = boardMonthIdx + 1;
      const monthItems = allYearGoals.filter(
        (g) =>
          g.categoryId === activeCategory.id &&
          g.level === "monthly" &&
          g.targetMonth === monthNumber,
      );

      return (
        <>
          <div
            aria-hidden="true"
            style={{ backgroundColor: tape }}
            className="pointer-events-none absolute -top-0.5 left-1/2 h-4 w-20 -translate-x-1/2 rounded-b opacity-75"
          />

          <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-paper-edge/80 pb-2.5">
            <div>
              <h1 className="font-cursive text-4xl leading-none font-bold text-ink">
                {MONTH_NAMES[boardMonthIdx]}
              </h1>
              <p className="mt-1 text-sm text-ink-muted">
                {activeCategory.name} · Monthly Objectives
              </p>
            </div>
            <span className="font-clean shrink-0 rounded-full border border-paper-edge bg-paper-warm px-2.5 py-0.5 text-[11px] text-ink-muted">
              {monthItems.length} steps
            </span>
          </div>

          <div className="mobile-ruled-body no-scrollbar flex-1 overflow-y-auto pr-1">
            {monthItems.map((g) => (
              <PaperGoalLine
                key={g.id}
                goal={g}
                activeYear={activeYear}
                onToggleStatus={handleToggleStatus}
                onEdit={handleEditGoal}
                onReschedule={handleRescheduleGoal}
                onDelete={handleDeleteGoal}
              />
            ))}

            <PaperBlankLine
              placeholder={`Write a ${MONTH_SHORT[boardMonthIdx]} objective…`}
              onAdd={async (title) => {
                await morrowApi.createGoal({
                  categoryId: activeCategory.id,
                  level: "monthly",
                  title,
                  targetYear: activeYear,
                  targetMonth: monthNumber,
                });
                await onRefresh();
              }}
              autocomplete={{
                enabled: aiEnabled,
                categoryName: activeCategory.name,
                categoryDescription: activeCategory.description,
                targetLevel: "monthly",
                parentContext: yearlyItems.map((g) => g.title),
                existingItems: monthItems.map((g) => g.title),
                periodLabel: `${MONTH_NAMES[boardMonthIdx]} ${activeYear}`,
              }}
            />
          </div>

          <button
            type="button"
            onClick={() => {
              setWeekMonth(monthNumber);
              setWeekNum(1);
              setWeekPageIdx(0);
              setTab("week");
              triggerFlip("next");
            }}
            className="mt-2.5 flex w-full items-center justify-between rounded-xl border border-paper-edge bg-paper-warm px-3.5 py-2 text-base text-ink transition-colors hover:bg-white"
          >
            <span>Plan this month&apos;s weeks</span>
            <ChevronRight className="h-4 w-4 text-ink-muted" />
          </button>

          {renderPageFooter(
            `Page ${boardMonthIdx + 1} of 12 · Flip months`,
            boardMonthIdx > 0,
            boardMonthIdx < 11,
          )}
        </>
      );
    }

    // -------------------------------------------------------------------------
    // TAB 4: WRAPPED (3 swipeable scrapbook pages: Summary, Energy, Wins)
    // -------------------------------------------------------------------------
    const radius = 46;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference * (1 - wrappedPercent / 100);

    if (wrappedPageIdx === 0) {
      return (
        <>
          <div
            aria-hidden="true"
            style={{ backgroundColor: "#a5d8ff" }}
            className="pointer-events-none absolute -top-0.5 left-1/2 h-4 w-20 -translate-x-1/2 rounded-b opacity-75"
          />

          <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-paper-edge/80 pb-2.5">
            <div>
              <h1 className="font-cursive text-4xl leading-none font-bold text-ink">
                {wrappedMode === "month"
                  ? `${MONTH_NAMES[wrappedMonth - 1]} Wrapped`
                  : `Week ${safeWrappedWeek} Wrapped`}
              </h1>
              <p className="mt-1 text-sm text-ink-muted">
                {activeYear} Scrapbook
              </p>
            </div>
            <div className="font-clean flex gap-1 rounded-full border border-paper-edge bg-paper-warm p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setWrappedMode("week")}
                className={`rounded-full px-2 py-0.5 ${
                  wrappedMode === "week"
                    ? "bg-ink text-paper"
                    : "text-ink-muted"
                }`}
              >
                Wk
              </button>
              <button
                type="button"
                onClick={() => setWrappedMode("month")}
                className={`rounded-full px-2 py-0.5 ${
                  wrappedMode === "month"
                    ? "bg-ink text-paper"
                    : "text-ink-muted"
                }`}
              >
                Mo
              </button>
            </div>
          </div>

          <div className="no-scrollbar flex flex-1 flex-col items-center overflow-y-auto py-2">
            <svg width="128" height="128" viewBox="0 0 120 120">
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke="#efe6d8"
                strokeWidth="10"
              />
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke="#2c2622"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={offset}
                transform="rotate(-90 60 60)"
              />
              <text
                x="60"
                y="68"
                textAnchor="middle"
                className="font-cursive fill-ink text-[34px] font-bold"
              >
                {wrappedPercent}%
              </text>
            </svg>

            <p className="mt-1 text-xl text-ink">
              {wrappedCompleted.length} of {wrappedActive.length} steps
              completed
            </p>

            {/* Quick mood picker */}
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              {MOOD_TAGS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    void persistReflection(
                      reflectionMood === m.id ? null : m.id,
                      reflectionNote,
                    )
                  }
                  style={{
                    backgroundColor:
                      reflectionMood === m.id ? m.color : undefined,
                  }}
                  className={`font-clean rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                    reflectionMood === m.id
                      ? "border-ink font-semibold text-ink"
                      : "border-paper-edge bg-paper-warm text-ink-muted"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <textarea
              value={reflectionNote}
              onChange={(e) => setReflectionNote(e.target.value)}
              onBlur={() =>
                void persistReflection(reflectionMood, reflectionNote)
              }
              rows={3}
              placeholder="Jot down a gentle reflection for this period…"
              className="mt-3 w-full resize-none rounded-xl border border-paper-edge/80 bg-white/70 p-2.5 text-base text-ink placeholder:text-ink-faint focus:border-ink/40 focus:outline-none"
            />
          </div>

          {renderPageFooter("Page 1 of 3 · Swipe scrapbook", false, true)}
        </>
      );
    }

    if (wrappedPageIdx === 1) {
      return (
        <>
          <div
            aria-hidden="true"
            style={{ backgroundColor: "#b7e4c7" }}
            className="pointer-events-none absolute -top-0.5 left-1/2 h-4 w-20 -translate-x-1/2 rounded-b opacity-75"
          />

          <div className="mb-3 border-b border-paper-edge/80 pb-2.5">
            <h1 className="font-cursive text-4xl leading-none font-bold text-ink">
              Where Energy Went
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              Across categories &amp; everyday life
            </p>
          </div>

          <div className="no-scrollbar flex-1 space-y-3.5 overflow-y-auto pt-1">
            {wrappedBreakdown.length === 0 ? (
              <p className="py-6 text-base text-ink-faint italic">
                Goals you add for this period will show up here.
              </p>
            ) : (
              wrappedBreakdown.map((row) => (
                <div key={row.key}>
                  <div className="mb-1 flex items-baseline justify-between text-lg">
                    <span className="font-semibold text-ink">{row.name}</span>
                    <span className="font-clean text-xs text-ink-muted">
                      {row.done} / {row.total}
                    </span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full border border-paper-edge bg-paper-warm">
                    <div
                      style={{
                        width: `${Math.max(row.pct, row.done > 0 ? 8 : 0)}%`,
                        backgroundColor: row.tint,
                      }}
                      className="h-full rounded-full transition-all duration-300"
                    />
                  </div>
                </div>
              ))
            )}
          </div>

          {renderPageFooter("Page 2 of 3 · Swipe scrapbook", true, true)}
        </>
      );
    }

    return (
      <>
        <div
          aria-hidden="true"
          style={{ backgroundColor: "#ffd6ba" }}
          className="pointer-events-none absolute -top-0.5 left-1/2 h-4 w-20 -translate-x-1/2 rounded-b opacity-75"
        />

        <div className="mb-3 border-b border-paper-edge/80 pb-2.5">
          <h1 className="font-cursive text-4xl leading-none font-bold text-ink">
            Moments You Finished
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Little wins collected this period
          </p>
        </div>

        <div className="mobile-ruled-body no-scrollbar flex-1 overflow-y-auto pr-1">
          {wrappedCompleted.length === 0 ? (
            <p className="py-6 text-base text-ink-faint italic">
              Tasks you cross off will gather here like little keepsakes.
            </p>
          ) : (
            wrappedCompleted.map((g) => (
              <div
                key={g.id}
                className="flex min-h-[34px] items-center gap-2.5 py-0.5 text-lg text-ink-muted"
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-ink/45" />
                <span className="line-through decoration-ink/50">
                  {g.title}
                </span>
              </div>
            ))
          )}
        </div>

        {renderPageFooter("Page 3 of 3 · Swipe scrapbook", true, false)}
      </>
    );
  };

  // Horizontal index strip per tab
  const renderIndexStrip = () => {
    const pillClass = (active: boolean) =>
      `shrink-0 rounded-full border px-3 py-0.5 text-base transition-colors ${
        active
          ? "border-ink bg-ink text-paper"
          : "border-paper-edge bg-paper/90 text-ink-muted"
      }`;

    if (tab === "today") {
      const quickDays = [
        { iso: yesterdayIso, label: "Yesterday" },
        { iso: realTodayIso, label: "Today" },
        { iso: tomorrowIso, label: "Tomorrow" },
      ];
      return (
        <>
          {quickDays.map((d) => (
            <button
              key={d.iso}
              type="button"
              onClick={() => {
                if (d.iso === selectedDate) return;
                const dir = d.iso > selectedDate ? "next" : "prev";
                setSelectedDate(d.iso);
                triggerFlip(dir);
              }}
              className={pillClass(selectedDate === d.iso)}
            >
              {d.label}
            </button>
          ))}
          {!quickDays.some((d) => d.iso === selectedDate) && (
            <span className={pillClass(true)}>
              {MONTH_SHORT[parsedSelectedDate.month - 1]}{" "}
              {parsedSelectedDate.day}
            </span>
          )}
        </>
      );
    }

    if (tab === "week") {
      return (
        <>
          <button
            type="button"
            onClick={() => {
              if (safeWeekPageIdx === 0) return;
              setWeekPageIdx(0);
              triggerFlip("prev");
            }}
            className={pillClass(safeWeekPageIdx === 0)}
          >
            Goals
          </button>
          {weekDays.map((d, i) => {
            const idx = i + 1;
            return (
              <button
                key={d.isoDate}
                type="button"
                onClick={() => {
                  if (idx === safeWeekPageIdx) return;
                  const dir = idx > safeWeekPageIdx ? "next" : "prev";
                  setWeekPageIdx(idx);
                  triggerFlip(dir);
                }}
                className={pillClass(safeWeekPageIdx === idx)}
              >
                {d.weekdayShort} {d.dayOfMonth}
              </button>
            );
          })}
        </>
      );
    }

    if (tab === "board") {
      if (!boardMonthView) {
        return (
          <>
            {categories.map((cat, idx) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  if (idx === safeCatIdx) return;
                  const dir = idx > safeCatIdx ? "next" : "prev";
                  setCatIdx(idx);
                  triggerFlip(dir);
                }}
                className={pillClass(idx === safeCatIdx)}
              >
                {cat.name}
              </button>
            ))}
            <button
              type="button"
              onClick={onOpenCreateCategory}
              aria-label="New category"
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed border-paper-edge bg-paper/85 px-2.5 py-0.5 text-sm text-ink-muted"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New</span>
            </button>
          </>
        );
      }

      return (
        <>
          <button
            type="button"
            onClick={() => {
              setBoardMonthView(false);
              triggerFlip("prev");
            }}
            className={pillClass(false)}
          >
            ‹ Categories
          </button>
          {MONTH_SHORT.map((m, idx) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                if (idx === boardMonthIdx) return;
                const dir = idx > boardMonthIdx ? "next" : "prev";
                setBoardMonthIdx(idx);
                triggerFlip(dir);
              }}
              className={pillClass(idx === boardMonthIdx)}
            >
              {m}
            </button>
          ))}
        </>
      );
    }

    // Wrapped index strip
    const wrappedLabels = ["Summary", "Energy", "Wins"];
    return (
      <>
        {wrappedLabels.map((lbl, idx) => (
          <button
            key={lbl}
            type="button"
            onClick={() => {
              if (idx === wrappedPageIdx) return;
              const dir = idx > wrappedPageIdx ? "next" : "prev";
              setWrappedPageIdx(idx);
              triggerFlip(dir);
            }}
            className={pillClass(idx === wrappedPageIdx)}
          >
            {lbl}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            if (wrappedMode === "week") {
              if (safeWrappedWeek > 1) {
                setWrappedWeek(safeWrappedWeek - 1);
              } else if (wrappedMonth > 1) {
                const prevM = wrappedMonth - 1;
                setWrappedMonth(prevM);
                setWrappedWeek(getMonthWeeks(activeYear, prevM).length);
              }
            } else {
              setWrappedMonth((m) => (m > 1 ? m - 1 : 12));
            }
          }}
          className={pillClass(false)}
          title={wrappedMode === "week" ? "Previous week" : "Previous month"}
        >
          ‹ {wrappedMode === "week" ? `W${Math.max(1, safeWrappedWeek - 1)}` : MONTH_SHORT[(wrappedMonth + 10) % 12]}
        </button>
        <button
          type="button"
          onClick={() => {
            if (wrappedMode === "week") {
              if (safeWrappedWeek < wrappedWeeksInMonth.length) {
                setWrappedWeek(safeWrappedWeek + 1);
              } else if (wrappedMonth < 12) {
                setWrappedMonth(wrappedMonth + 1);
                setWrappedWeek(1);
              }
            } else {
              setWrappedMonth((m) => (m < 12 ? m + 1 : 1));
            }
          }}
          className={pillClass(false)}
          title={wrappedMode === "week" ? "Next week" : "Next month"}
        >
          {wrappedMode === "week" ? `W${Math.min(wrappedWeeksInMonth.length, safeWrappedWeek + 1)}` : MONTH_SHORT[wrappedMonth % 12]} ›
        </button>
      </>
    );
  };

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden pt-[env(safe-area-inset-top)]">
      {/* Top floating pill + Settings button */}
      <header className="z-10 flex shrink-0 items-center justify-between gap-2 px-4 pt-3 pb-1.5">
        {tab === "board" && !boardMonthView ? (
          <div className="paper-card inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-base text-ink shadow-xs">
            <button
              type="button"
              onClick={() => onChangeYear(activeYear - 1)}
              aria-label="Previous year"
              className="flex h-7 w-7 items-center justify-center rounded-full text-ink-muted hover:bg-paper-warm hover:text-ink"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="font-cursive px-1.5 text-2xl leading-none font-bold text-ink">
              {activeYear}
            </span>
            <button
              type="button"
              onClick={() => onChangeYear(activeYear + 1)}
              aria-label="Next year"
              className="flex h-7 w-7 items-center justify-center rounded-full text-ink-muted hover:bg-paper-warm hover:text-ink"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <span className="pr-2 text-xs text-ink-muted">· Yearly</span>
          </div>
        ) : tab === "week" ? (
          <div className="paper-card inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-base text-ink shadow-xs">
            <button
              type="button"
              onClick={() => {
                if (weekMonth > 1) {
                  setWeekMonth(weekMonth - 1);
                  setWeekNum(1);
                  setWeekPageIdx(0);
                  triggerFlip("prev");
                }
              }}
              disabled={weekMonth <= 1}
              aria-label="Previous month"
              className="flex h-7 w-7 items-center justify-center rounded-full text-ink-muted hover:bg-paper-warm hover:text-ink disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-1 text-base font-semibold text-ink">
              {MONTH_SHORT[weekMonth - 1]} · Week {safeWeekNum}
            </span>
            <button
              type="button"
              onClick={() => {
                if (weekMonth < 12) {
                  setWeekMonth(weekMonth + 1);
                  setWeekNum(1);
                  setWeekPageIdx(0);
                  triggerFlip("next");
                }
              }}
              disabled={weekMonth >= 12}
              aria-label="Next month"
              className="flex h-7 w-7 items-center justify-center rounded-full text-ink-muted hover:bg-paper-warm hover:text-ink disabled:opacity-30"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (tab === "board" && boardMonthView) {
                setBoardMonthView(false);
                triggerFlip("prev");
              }
            }}
            className="paper-card inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-base text-ink shadow-xs"
          >
            <span>{topPillLabel}</span>
          </button>
        )}

        <button
          type="button"
          data-tour="mobile-settings-btn"
          onClick={() => setSettingsOpen(true)}
          aria-label="Open Settings and Local Wi-Fi Sync"
          className="paper-card flex h-9 w-9 items-center justify-center rounded-full text-ink-muted shadow-xs hover:text-ink"
        >
          <Settings className="h-4 w-4" />
        </button>
      </header>

      {/* Scrollable horizontal page index strip */}
      <div className="no-scrollbar z-10 flex shrink-0 items-center gap-1.5 overflow-x-auto px-4 pb-2">
        {renderIndexStrip()}
      </div>

      {error && (
        <div className="mx-4 mb-2 rounded-xl border border-red-300 bg-red-50/90 px-3 py-2 text-xs text-red-800">
          {error}
        </div>
      )}

      {/* Physical Pocket Notebook Page Stage */}
      <main className="mobile-notebook-stage flex min-h-0 flex-1 flex-col px-4 pt-1 pb-3 pr-5">
        <div className="mobile-book-stack flex min-h-0 flex-1">
          <article
            key={`${tab}-${flipCounter}`}
            data-tour="mobile-page"
            style={
              dragOffsetX !== 0
                ? { transform: `translateX(${dragOffsetX}px)` }
                : undefined
            }
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={finishTouchSwipe}
            onTouchCancel={finishTouchSwipe}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            className={`mobile-notebook-page ${flipClass} flex min-h-0 flex-1 flex-col overflow-hidden px-5 pt-6 pb-4 pl-6`}
          >
            {renderNotebookContent()}
          </article>
        </div>
      </main>

      {/* Bottom 4-Tab Thumb Bar */}
      <nav
        aria-label="Mobile Navigation"
        data-tour="mobile-bottom-nav"
        className="font-clean z-20 grid shrink-0 grid-cols-4 gap-1 border-t border-paper-edge bg-paper/95 px-2 pt-1.5 pb-[max(0.65rem,env(safe-area-inset-bottom))]"
      >
        {(
          [
            { id: "board", label: "Year", icon: LayoutGrid },
            { id: "week", label: "Week", icon: CalendarDays },
            { id: "today", label: "Today", icon: Sun },
            { id: "wrapped", label: "Wrapped", icon: BookOpen },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                if (id === "board") setBoardMonthView(false);
                triggerFlip(null);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition-colors ${
                active
                  ? "bg-paper-warm text-ink"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <Icon className="h-[19px] w-[19px]" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Settings & Encrypted Local Wi-Fi Sync Bottom Sheet */}
      <MobileSettingsSheet
        open={settingsOpen}
        settings={settings}
        aiView={aiView}
        onClose={() => setSettingsOpen(false)}
        onSaveSettings={onSaveSettings}
        onUpdateAiView={onUpdateAiView}
        onOpenWallpaper={() => {
          setSettingsOpen(false);
          onOpenWallpaper();
        }}
        onReplayTour={() => {
          setSettingsOpen(false);
          onReplayTour();
        }}
        onReloadAll={onReloadAll}
      />
    </div>
  );
}
