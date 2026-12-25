import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Menu,
  Target,
} from "lucide-react";
import { morrowApi } from "../../api/morrow";
import type {
  AiConfig,
  Category,
  Goal,
  GoalStatus,
  RescheduleGoalInput,
} from "../../types";
import {
  MONTH_NAMES,
  MONTH_SHORT,
  getMonthWeeks,
  getWeekDays,
  toIsoDate,
  weekOfMonthFromDay,
} from "../../utils/calendar";
import { MasonryColumns } from "../board/MasonryColumns";
import { PinboardCanvas } from "../board/PinboardCanvas";
import { resolveTapeColor } from "../board/paperStyles";
import { PaperBlankLine, PaperGoalLine } from "../goals/PaperGoalLine";

interface WeekBoardViewProps {
  activeYear: number;
  initialMonth?: number;
  initialWeek?: number;
  categories: Category[];
  aiConfig: AiConfig | null;
  onOpenSidebar: () => void;
  onBackToBoard: () => void;
  onOpenDay: (isoDate: string) => void;
  onOpenWrapped: (period: {
    mode: "month" | "week";
    month: number;
    week?: number;
  }) => void;
  onMutated: () => Promise<void>;
}

function countProgress(list: Goal[]) {
  const active = list.filter((g) => g.status !== "abandoned");
  const done = active.filter((g) => g.status === "completed").length;
  return { done, total: active.length };
}

/**
 * Unified Weekly & Daily Pinboard (not split by category!):
 * Shows one shared "Week Focus" paper card alongside the day paper cards for that week.
 * Users can write weekly goals and daily tasks directly on the paper with zero category required,
 * or optionally attach a subtle category tag to any item.
 */
export function WeekBoardView({
  activeYear,
  initialMonth,
  initialWeek,
  categories,
  aiConfig,
  onOpenSidebar,
  onBackToBoard,
  onOpenDay,
  onOpenWrapped,
  onMutated,
}: WeekBoardViewProps) {
  const now = new Date();
  const realYear = now.getFullYear();
  const realMonth = now.getMonth() + 1;
  const realWeek = weekOfMonthFromDay(now.getDate());
  const todayIso = toIsoDate(realYear, realMonth, now.getDate());

  const [month, setMonth] = useState<number>(
    initialMonth ?? (activeYear === realYear ? realMonth : 1),
  );
  const [week, setWeek] = useState<number>(
    initialWeek ?? (activeYear === realYear ? realWeek : 1),
  );
  const [goals, setGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showMonthFocus, setShowMonthFocus] = useState(false);

  const aiEnabled = Boolean(aiConfig && aiConfig.mode !== "off");

  useEffect(() => {
    if (initialMonth) setMonth(initialMonth);
    if (initialWeek) setWeek(initialWeek);
  }, [initialMonth, initialWeek]);

  const monthWeeks = useMemo(
    () => getMonthWeeks(activeYear, month),
    [activeYear, month],
  );

  // Clamp week cleanly if switching to a shorter month (e.g. February has 4 weeks)
  const safeWeek = Math.min(week, monthWeeks.length);
  const currentWeekInfo = monthWeeks[safeWeek - 1] ?? monthWeeks[0];

  const weekDays = useMemo(
    () => getWeekDays(activeYear, month, safeWeek),
    [activeYear, month, safeWeek],
  );

  const loadMonthGoals = useCallback(async () => {
    setError(null);
    try {
      const list = await morrowApi.listGoals({
        targetYear: activeYear,
        targetMonth: month,
      });
      setGoals(list);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [activeYear, month]);

  useEffect(() => {
    setLoading(true);
    void loadMonthGoals();
  }, [loadMonthGoals]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        (e.target as HTMLElement).blur();
        return;
      }
      if (showMonthFocus) {
        setShowMonthFocus(false);
        return;
      }
      onBackToBoard();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showMonthFocus, onBackToBoard]);

  const monthlyObjectives = useMemo(
    () =>
      goals.filter(
        (g) => g.level === "monthly" && g.status !== "abandoned",
      ),
    [goals],
  );

  const weeklyGoals = useMemo(
    () =>
      goals.filter(
        (g) => g.level === "weekly" && g.targetWeek === safeWeek,
      ),
    [goals, safeWeek],
  );

  const dailyByDate = useMemo(() => {
    const map: Record<string, Goal[]> = {};
    for (const g of goals) {
      if (g.level !== "daily" || !g.targetDate) continue;
      if (!map[g.targetDate]) map[g.targetDate] = [];
      map[g.targetDate].push(g);
    }
    return map;
  }, [goals]);

  const categoryMap = useMemo(() => {
    const m = new Map<string, Category>();
    for (const c of categories) m.set(c.id, c);
    return m;
  }, [categories]);

  const handlePrevWeek = () => {
    if (safeWeek > 1) {
      setWeek(safeWeek - 1);
    } else if (month > 1) {
      const prevMonth = month - 1;
      const prevWeeks = getMonthWeeks(activeYear, prevMonth);
      setMonth(prevMonth);
      setWeek(prevWeeks.length);
    }
  };

  const handleNextWeek = () => {
    if (safeWeek < monthWeeks.length) {
      setWeek(safeWeek + 1);
    } else if (month < 12) {
      setMonth(month + 1);
      setWeek(1);
    }
  };

  const handleJumpThisWeek = () => {
    setMonth(realMonth);
    setWeek(realWeek);
  };

  const handleAddWeeklyGoal = async (title: string) => {
    const created = await morrowApi.createGoal({
      categoryId: null,
      level: "weekly",
      title,
      targetYear: activeYear,
      targetMonth: month,
      targetWeek: safeWeek,
    });
    setGoals((prev) => [...prev, created]);
    await onMutated();
  };

  const handleAddDailyTask = async (isoDate: string, title: string) => {
    const created = await morrowApi.createGoal({
      categoryId: null,
      level: "daily",
      title,
      targetYear: activeYear,
      targetMonth: month,
      targetWeek: safeWeek,
      targetDate: isoDate,
    });
    setGoals((prev) => [...prev, created]);
    await onMutated();
  };

  const handleToggleStatus = async (id: string, status: GoalStatus) => {
    const updated = await morrowApi.setGoalStatus(id, status);
    setGoals((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    await onMutated();
  };

  const handleEdit = async (id: string, title: string, notes: string) => {
    const updated = await morrowApi.updateGoal({ id, title, notes });
    setGoals((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    await onMutated();
  };

  const handleChangeCategory = async (
    id: string,
    categoryId: string | null,
  ) => {
    const updated = await morrowApi.updateGoal({
      id,
      categoryId: categoryId ?? "",
    });
    setGoals((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    await onMutated();
  };

  const handleReschedule = async (input: RescheduleGoalInput) => {
    await morrowApi.rescheduleGoal(input);
    await loadMonthGoals();
    await onMutated();
  };

  const handleDelete = async (id: string) => {
    await morrowApi.deleteGoal(id);
    setGoals((prev) => prev.filter((g) => g.id !== id));
    await onMutated();
  };

  const isCurrentRealWeek =
    activeYear === realYear && month === realMonth && safeWeek === realWeek;

  // Build unified board cards: Card 0 is "Week Focus", Cards 1..N are each Day of that week
  type BoardCard =
    | { kind: "week-focus" }
    | { kind: "day"; day: (typeof weekDays)[number] };

  const cards: BoardCard[] = useMemo(
    () => [
      { kind: "week-focus" },
      ...weekDays.map((day) => ({ kind: "day" as const, day })),
    ],
    [weekDays],
  );

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      {/* Calm top bar */}
      <header className="z-20 flex shrink-0 flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenSidebar}
            aria-label="Open navigation sidebar"
            className="paper-card flex h-10 w-10 items-center justify-center rounded-xl text-ink transition-transform hover:-translate-y-0.5"
          >
            <Menu className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={onBackToBoard}
            className="paper-card flex items-center gap-2 rounded-xl px-4 py-2 text-lg text-ink transition-transform hover:-translate-y-0.5"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Board</span>
          </button>
        </div>

        {/* Month + Week switcher pill */}
        <div className="paper-card flex flex-wrap items-center gap-1 rounded-full px-2 py-1 text-base text-ink">
          <button
            type="button"
            onClick={handlePrevWeek}
            disabled={month === 1 && safeWeek === 1}
            aria-label="Previous week"
            className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:bg-paper-warm hover:text-ink disabled:opacity-30"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <select
            aria-label="Choose month"
            value={month}
            onChange={(e) => {
              setMonth(Number(e.target.value));
              setWeek(1);
            }}
            className="cursor-pointer rounded-lg bg-transparent px-1.5 py-0.5 text-lg font-semibold text-ink focus:outline-none"
          >
            {MONTH_NAMES.map((mName, idx) => (
              <option key={mName} value={idx + 1}>
                {mName}
              </option>
            ))}
          </select>

          <span className="text-ink-faint">·</span>

          <div className="flex items-center gap-0.5 px-1">
            {monthWeeks.map((wInfo) => (
              <button
                key={wInfo.week}
                type="button"
                onClick={() => setWeek(wInfo.week)}
                title={wInfo.rangeLabel}
                className={`rounded-full px-2.5 py-0.5 text-sm transition-colors ${
                  safeWeek === wInfo.week
                    ? "bg-ink font-semibold text-paper"
                    : "text-ink-muted hover:bg-paper-warm hover:text-ink"
                }`}
              >
                W{wInfo.week}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleNextWeek}
            disabled={month === 12 && safeWeek === monthWeeks.length}
            aria-label="Next week"
            className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:bg-paper-warm hover:text-ink disabled:opacity-30"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          {!isCurrentRealWeek && activeYear === realYear && (
            <button
              type="button"
              onClick={handleJumpThisWeek}
              className="ml-1 rounded-full bg-paper-warm px-2.5 py-0.5 text-xs text-ink-muted hover:text-ink"
            >
              This week
            </button>
          )}
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-2">
          {monthlyObjectives.length > 0 && (
            <button
              type="button"
              onClick={() => setShowMonthFocus((prev) => !prev)}
              className={`paper-card flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-base transition-transform hover:-translate-y-0.5 ${
                showMonthFocus ? "ring-1 ring-ink/30 text-ink" : "text-ink-muted hover:text-ink"
              }`}
            >
              <Target className="h-4 w-4" />
              <span className="hidden md:inline">
                {MONTH_SHORT[month - 1]} focus ({monthlyObjectives.length})
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              onOpenWrapped({ mode: "week", month, week: safeWeek })
            }
            className="paper-card flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-base text-ink transition-transform hover:-translate-y-0.5"
          >
            <BookOpen className="h-4 w-4 text-ink-muted" />
            <span className="hidden sm:inline">Week {safeWeek} Wrapped</span>
          </button>
        </div>
      </header>

      {/* Main Zoomable & Pannable Unified Week Pinboard */}
      <PinboardCanvas resetKey={`week-${activeYear}-${month}-${safeWeek}`}>
        <div className="animate-board-zoom-in flex w-full flex-col items-center">
          {/* Heading */}
          <div className="mb-6 flex w-full max-w-6xl flex-wrap items-end justify-between gap-3 px-4">
            <div>
              <h1 className="font-cursive inline-block rounded-2xl bg-paper/85 px-4 py-1 text-4xl font-bold text-ink shadow-2xs backdrop-blur-[1px] sm:text-5xl">
                {MONTH_NAMES[month - 1]} · Week {safeWeek}
              </h1>
              {currentWeekInfo && (
                <p className="mt-1.5 inline-block rounded-xl bg-paper/75 px-3 py-0.5 text-base text-ink-muted backdrop-blur-[1px]">
                  {currentWeekInfo.rangeLabel}, {activeYear} · All your weekly
                  goals &amp; daily tasks in one place
                </p>
              )}
            </div>
          </div>

          {/* Optional gentle reference strip of this month's objectives across categories */}
          {showMonthFocus && monthlyObjectives.length > 0 && (
            <div
              data-no-pan="true"
              className="paper-card animate-paper-in mb-7 w-full max-w-4xl rounded-2xl px-6 py-4"
            >
              <p className="mb-2 text-sm font-semibold text-ink-muted">
                {MONTH_NAMES[month - 1]} Objectives across your categories
              </p>
              <ul className="flex flex-wrap gap-2">
                {monthlyObjectives.map((obj) => {
                  const cat = obj.categoryId
                    ? categoryMap.get(obj.categoryId)
                    : undefined;
                  return (
                    <li
                      key={obj.id}
                      className={`inline-flex items-center gap-1.5 rounded-full border border-paper-edge bg-paper-warm/80 px-3 py-1 text-sm ${
                        obj.status === "completed"
                          ? "text-ink-muted line-through"
                          : "text-ink"
                      }`}
                    >
                      {cat && (
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 rounded-full"
                          style={{
                            backgroundColor: resolveTapeColor(cat.paperStyle),
                          }}
                        />
                      )}
                      <span>{obj.title}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {error && (
            <div className="paper-card mb-6 rounded-xl border-red-300 bg-red-50/90 px-4 py-3 text-base text-red-800">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex flex-1 items-center justify-center">
              <div className="paper-card rounded-2xl px-8 py-6 text-xl text-ink-muted">
                Opening week…
              </div>
            </div>
          ) : (
            <MasonryColumns
              items={cards}
              columns={3}
              ariaLabel={`${MONTH_NAMES[month - 1]} Week ${safeWeek} planner`}
              getKey={(item) =>
                item.kind === "week-focus" ? "week-focus" : item.day.isoDate
              }
              renderItem={(item) => {
                if (item.kind === "week-focus") {
                  const { done, total } = countProgress(weeklyGoals);
                  return (
                    <article
                      data-no-pan="true"
                      className="paper-card relative flex min-h-[300px] w-[380px] flex-col rounded-t-2xl rounded-b-lg px-7 pt-8 pb-6"
                    >
                      <div
                        aria-hidden="true"
                        style={
                          { "--tape-color": "#d8c7ff" } as React.CSSProperties
                        }
                        className="paper-tape pointer-events-none absolute -top-3.5 left-1/2 h-7 w-28 -translate-x-1/2 rounded-[3px]"
                      />

                      <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-paper-edge/70 pb-2">
                        <div>
                          <h2 className="font-cursive text-3xl font-bold text-ink">
                            Week {safeWeek} Goals
                          </h2>
                          <p className="text-xs text-ink-muted">
                            Big priorities for the week
                          </p>
                        </div>
                        {total > 0 && (
                          <span className="text-sm text-ink-muted">
                            {done}/{total}
                          </span>
                        )}
                      </div>

                      <div className="paper-ruled-lines flex flex-1 flex-col gap-0.5">
                        {weeklyGoals.map((g) => (
                          <PaperGoalLine
                            key={g.id}
                            goal={g}
                            activeYear={activeYear}
                            categories={categories}
                            onToggleStatus={handleToggleStatus}
                            onEdit={handleEdit}
                            onChangeCategory={handleChangeCategory}
                            onReschedule={handleReschedule}
                            onDelete={handleDelete}
                          />
                        ))}

                        <PaperBlankLine
                          placeholder="Write a goal for this week…"
                          onAdd={handleAddWeeklyGoal}
                          autocomplete={{
                            enabled: aiEnabled,
                            categoryName: "Weekly Plan",
                            targetLevel: "weekly",
                            parentContext: monthlyObjectives.map(
                              (g) => g.title,
                            ),
                            existingItems: weeklyGoals.map((g) => g.title),
                            periodLabel: `${MONTH_NAMES[month - 1]} Week ${safeWeek}`,
                          }}
                        />
                      </div>
                    </article>
                  );
                }

                // Day card
                const { day } = item;
                const dGoals = dailyByDate[day.isoDate] ?? [];
                const { done, total } = countProgress(dGoals);
                const isToday = day.isoDate === todayIso;

                return (
                  <article
                    data-no-pan="true"
                    className={`paper-card paper-card-interactive relative flex min-h-[260px] w-[380px] flex-col rounded-t-2xl rounded-b-lg px-7 pt-7 pb-6 ${
                      isToday ? "ring-2 ring-ink/30" : ""
                    }`}
                  >
                    <div
                      aria-hidden="true"
                      style={
                        {
                          "--tape-color": isToday ? "#b7e4c7" : "#ffd6ba",
                        } as React.CSSProperties
                      }
                      className="paper-tape pointer-events-none absolute -top-3.5 left-1/2 h-7 w-24 -translate-x-1/2 rounded-[3px]"
                    />

                    <button
                      type="button"
                      onClick={() => onOpenDay(day.isoDate)}
                      title={`Open ${day.fullLabel} as a full daily notepad`}
                      className="group/day mb-3 flex items-baseline justify-between gap-2 border-b border-paper-edge/70 pb-2 text-left"
                    >
                      <div className="flex items-baseline gap-2">
                        <h2 className="font-cursive text-3xl font-bold text-ink">
                          {day.shortLabel}
                        </h2>
                        {isToday && (
                          <span className="rounded-full bg-ink px-2 py-0.5 text-xs text-paper">
                            Today
                          </span>
                        )}
                      </div>
                      <span className="flex items-center gap-0.5 text-sm text-ink-muted transition-colors group-hover/day:text-ink">
                        {total > 0 && (
                          <span>
                            {done}/{total}
                          </span>
                        )}
                        <ChevronRight className="h-4 w-4 transition-transform group-hover/day:translate-x-0.5" />
                      </span>
                    </button>

                    <div className="paper-ruled-lines flex flex-1 flex-col gap-0.5">
                      {dGoals.map((g) => (
                        <PaperGoalLine
                          key={g.id}
                          goal={g}
                          activeYear={activeYear}
                          categories={categories}
                          onToggleStatus={handleToggleStatus}
                          onEdit={handleEdit}
                          onChangeCategory={handleChangeCategory}
                          onReschedule={handleReschedule}
                          onDelete={handleDelete}
                        />
                      ))}

                      <PaperBlankLine
                        placeholder="Write a task for this day…"
                        onAdd={(title) => handleAddDailyTask(day.isoDate, title)}
                        autocomplete={{
                          enabled: aiEnabled,
                          categoryName: "Daily Plan",
                          targetLevel: "daily",
                          parentContext: weeklyGoals.map((g) => g.title),
                          existingItems: dGoals.map((g) => g.title),
                          periodLabel: day.fullLabel,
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
    </div>
  );
}
