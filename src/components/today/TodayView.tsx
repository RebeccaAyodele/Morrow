import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Menu,
  Sun,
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
  formatIsoDateFriendly,
  parseIsoDate,
  shiftIsoDate,
  toIsoDate,
  weekOfMonthFromDay,
} from "../../utils/calendar";
import { resolveTapeColor } from "../board/paperStyles";
import { PaperBlankLine, PaperGoalLine } from "../goals/PaperGoalLine";

interface TodayViewProps {
  initialDate?: string;
  aiConfig: AiConfig | null;
  onOpenSidebar: () => void;
  onBack: () => void;
  onOpenWeek: (month: number, week: number) => void;
  onMutated: () => Promise<void>;
}

/**
 * Unified Daily Notepad:
 * All of your tasks for a day live together on ONE calm, tactile paper sheet—
 * never scattered across separate category cards. Write directly on the paper,
 * press Tab for optional autocomplete, click to cross off with pen strikethrough,
 * or right-click any line to optionally tag it with a category.
 */
export function TodayView({
  initialDate,
  aiConfig,
  onOpenSidebar,
  onBack,
  onOpenWeek,
  onMutated,
}: TodayViewProps) {
  const now = new Date();
  const realTodayIso = toIsoDate(
    now.getFullYear(),
    now.getMonth() + 1,
    now.getDate(),
  );

  const [selectedDate, setSelectedDate] = useState<string>(
    initialDate ?? realTodayIso,
  );
  const [dayCategories, setDayCategories] = useState<Category[]>([]);
  const [dayGoals, setDayGoals] = useState<Goal[]>([]);
  const [weekGoals, setWeekGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialDate) {
      setSelectedDate(initialDate);
    }
  }, [initialDate]);

  const parsed = useMemo(
    () =>
      parseIsoDate(selectedDate) ?? {
        year: now.getFullYear(),
        month: now.getMonth() + 1,
        day: now.getDate(),
      },
    [selectedDate],
  );
  const weekNum = weekOfMonthFromDay(parsed.day);
  const isRealToday = selectedDate === realTodayIso;
  const aiEnabled = Boolean(aiConfig && aiConfig.mode !== "off");

  const loadDay = useCallback(async () => {
    setError(null);
    try {
      const [cats, daily, weekly] = await Promise.all([
        morrowApi.listCategories(parsed.year, false),
        morrowApi.listGoals({ level: "daily", targetDate: selectedDate }),
        morrowApi.listGoals({
          level: "weekly",
          targetYear: parsed.year,
          targetMonth: parsed.month,
          targetWeek: weekNum,
        }),
      ]);
      setDayCategories(cats);
      setDayGoals(daily);
      setWeekGoals(weekly.filter((g) => g.status !== "abandoned"));
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [parsed.year, parsed.month, weekNum, selectedDate]);

  useEffect(() => {
    setLoading(true);
    void loadDay();
  }, [loadDay]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        (e.target as HTMLElement).blur();
        return;
      }
      onBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onBack]);

  const activeDayGoals = useMemo(
    () => dayGoals.filter((g) => g.status !== "abandoned"),
    [dayGoals],
  );
  const completedCount = activeDayGoals.filter(
    (g) => g.status === "completed",
  ).length;
  const remainingCount = activeDayGoals.length - completedCount;

  const handleAddDaily = async (title: string) => {
    const created = await morrowApi.createGoal({
      categoryId: null,
      level: "daily",
      title,
      targetYear: parsed.year,
      targetMonth: parsed.month,
      targetWeek: weekNum,
      targetDate: selectedDate,
    });
    setDayGoals((prev) => [...prev, created]);
    await onMutated();
  };

  const handleToggleStatus = async (id: string, status: GoalStatus) => {
    const updated = await morrowApi.setGoalStatus(id, status);
    setDayGoals((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    await onMutated();
  };

  const handleEdit = async (id: string, title: string, notes: string) => {
    const updated = await morrowApi.updateGoal({ id, title, notes });
    setDayGoals((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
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
    setDayGoals((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    await onMutated();
  };

  const handleReschedule = async (input: RescheduleGoalInput) => {
    await morrowApi.rescheduleGoal(input);
    await loadDay();
    await onMutated();
  };

  const handleDelete = async (id: string) => {
    await morrowApi.deleteGoal(id);
    setDayGoals((prev) => prev.filter((g) => g.id !== id));
    await onMutated();
  };

  return (
    <div className="flex min-h-screen flex-col px-4 py-4 sm:px-8">
      {/* Calm floating header */}
      <header className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 py-1">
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
            onClick={onBack}
            className="paper-card flex items-center gap-2 rounded-xl px-3.5 py-2 text-lg text-ink transition-transform hover:-translate-x-0.5"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Board</span>
          </button>
        </div>

        {/* Day stepper pill */}
        <div className="paper-card flex items-center gap-1 rounded-full px-2 py-1 text-base text-ink">
          <button
            type="button"
            onClick={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
            aria-label="Previous day"
            className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:bg-paper-warm hover:text-ink"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <span className="px-2 text-base font-semibold text-ink">
            {isRealToday
              ? "Today"
              : `${MONTH_NAMES[parsed.month - 1]?.slice(0, 3)} ${parsed.day}`}
          </span>

          <button
            type="button"
            onClick={() => setSelectedDate((d) => shiftIsoDate(d, 1))}
            aria-label="Next day"
            className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:bg-paper-warm hover:text-ink"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          {!isRealToday && (
            <button
              type="button"
              onClick={() => setSelectedDate(realTodayIso)}
              className="ml-1 rounded-full bg-paper-warm px-2.5 py-0.5 text-xs text-ink-muted hover:text-ink"
            >
              Today
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => onOpenWeek(parsed.month, weekNum)}
          className="paper-card flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-base text-ink transition-transform hover:-translate-y-0.5"
        >
          <CalendarDays className="h-4 w-4 text-ink-muted" />
          <span>Week {weekNum}</span>
        </button>
      </header>

      {/* Main single-sheet Daily Notepad */}
      <main className="mx-auto mt-6 flex w-full max-w-2xl flex-1 flex-col pb-16">
        {error && (
          <div className="paper-card mb-6 rounded-xl border-red-300 bg-red-50/90 px-4 py-3 text-base text-red-800">
            {error}
          </div>
        )}

        <article className="paper-card animate-paper-in relative flex min-h-[460px] flex-col rounded-t-2xl rounded-b-lg px-7 pt-10 pb-8 sm:px-10">
          <div
            aria-hidden="true"
            style={{ "--tape-color": "#b7e4c7" } as React.CSSProperties}
            className="paper-tape pointer-events-none absolute -top-3.5 left-1/2 h-7 w-28 -translate-x-1/2 rounded-[3px]"
          />

          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2 border-b border-paper-edge/80 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <Sun className="h-5 w-5 text-amber-500" />
                <h1 className="font-cursive text-4xl font-bold text-ink sm:text-5xl">
                  {isRealToday ? "Today" : formatIsoDateFriendly(selectedDate)}
                </h1>
              </div>
              {isRealToday && (
                <p className="mt-0.5 text-base text-ink-muted">
                  {formatIsoDateFriendly(selectedDate)}
                </p>
              )}
            </div>

            {activeDayGoals.length > 0 && (
              <span className="rounded-full bg-paper-warm px-3 py-1 text-sm text-ink-muted">
                {remainingCount === 0
                  ? `All ${completedCount} done`
                  : `${completedCount} of ${activeDayGoals.length} done`}
              </span>
            )}
          </div>

          {loading ? (
            <p className="py-10 text-center text-lg text-ink-muted">
              Opening today&apos;s page…
            </p>
          ) : (
            <div className="paper-ruled-lines flex flex-1 flex-col gap-1">
              {dayGoals.map((goal) => (
                <PaperGoalLine
                  key={goal.id}
                  goal={goal}
                  activeYear={parsed.year}
                  categories={dayCategories}
                  onToggleStatus={handleToggleStatus}
                  onEdit={handleEdit}
                  onChangeCategory={handleChangeCategory}
                  onReschedule={handleReschedule}
                  onDelete={handleDelete}
                />
              ))}

              <PaperBlankLine
                placeholder={
                  dayGoals.length === 0
                    ? "Write your first task for today…"
                    : "Write another task…"
                }
                onAdd={handleAddDaily}
                autocomplete={{
                  enabled: aiEnabled,
                  categoryName: "Daily Plan",
                  targetLevel: "daily",
                  parentContext: weekGoals.map((g) => g.title),
                  existingItems: dayGoals.map((g) => g.title),
                  periodLabel: formatIsoDateFriendly(selectedDate),
                }}
              />
            </div>
          )}

          {/* Gentle anchor to this week's goals (optional quiet footer note) */}
          {weekGoals.length > 0 && (
            <div className="mt-8 border-t border-paper-edge/70 pt-4">
              <div className="mb-2 flex items-center justify-between text-xs uppercase tracking-wider text-ink-muted">
                <span>Week {weekNum} focus</span>
                <button
                  type="button"
                  onClick={() => onOpenWeek(parsed.month, weekNum)}
                  className="normal-case tracking-normal text-ink-muted underline decoration-paper-edge underline-offset-2 hover:text-ink"
                >
                  Open full week
                </button>
              </div>
              <ul className="flex flex-wrap gap-1.5">
                {weekGoals.map((wg) => {
                  const cat = dayCategories.find((c) => c.id === wg.categoryId);
                  return (
                    <li
                      key={wg.id}
                      className={`inline-flex items-center gap-1.5 rounded-full border border-paper-edge/80 bg-paper-warm/70 px-2.5 py-0.5 text-sm ${
                        wg.status === "completed"
                          ? "text-ink-muted line-through"
                          : "text-ink/90"
                      }`}
                    >
                      {cat && (
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full"
                          style={{
                            backgroundColor: resolveTapeColor(cat.paperStyle),
                          }}
                        />
                      )}
                      <span>{wg.title}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </article>
      </main>
    </div>
  );
}
