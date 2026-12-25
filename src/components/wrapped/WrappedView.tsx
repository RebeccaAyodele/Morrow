import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Heart,
} from "lucide-react";
import { morrowApi } from "../../api/morrow";
import type { Category, Goal } from "../../types";
import {
  MONTH_NAMES,
  getMonthWeeks,
  weekOfMonthFromDay,
} from "../../utils/calendar";
import { resolveTapeColor } from "../board/paperStyles";

export interface WrappedInitialPeriod {
  mode: "month" | "week";
  month: number;
  week?: number;
}

interface WrappedViewProps {
  activeYear: number;
  categories: Category[];
  allYearGoals: Goal[];
  initialPeriod?: WrappedInitialPeriod;
  onBack: () => void;
  onOpenCategory: (category: Category) => void;
}

const MOOD_TAGS = [
  { id: "steady", label: "Steady", color: "#b7e4c7" },
  { id: "growing", label: "Growing", color: "#a5d8ff" },
  { id: "slow", label: "Slow & kind", color: "#fff0b3" },
  { id: "reset", label: "Need a reset", color: "#ffd6ba" },
];

export function WrappedView({
  activeYear,
  categories,
  allYearGoals,
  initialPeriod,
  onBack,
  onOpenCategory,
}: WrappedViewProps) {
  const now = new Date();
  const defaultMonth = initialPeriod?.month ?? now.getMonth() + 1;
  const defaultWeek =
    initialPeriod?.week ?? weekOfMonthFromDay(now.getDate());

  const [mode, setMode] = useState<"month" | "week">(
    initialPeriod?.mode ?? "month",
  );
  const [month, setMonth] = useState<number>(defaultMonth);
  const [week, setWeek] = useState<number>(defaultWeek);

  const [mood, setMood] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [savedNotice, setSavedNotice] = useState(false);

  const weeksInMonth = useMemo(
    () => getMonthWeeks(activeYear, month),
    [activeYear, month],
  );
  const safeWeek = Math.min(week, weeksInMonth.length);
  const weekMeta = weeksInMonth.find((w) => w.week === safeWeek);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") {
        (e.target as HTMLElement).blur();
        return;
      }
      onBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onBack]);

  // Load saved reflection for this week or month
  useEffect(() => {
    let active = true;
    const weekParam = mode === "week" ? safeWeek : null;
    morrowApi
      .getPeriodReflection(activeYear, month, weekParam)
      .then((refl) => {
        if (!active) return;
        setMood(refl?.moodStatus ?? null);
        setNote(refl?.note ?? "");
        setSavedNotice(false);
      })
      .catch(() => {
        if (!active) return;
        setMood(null);
        setNote("");
      });
    return () => {
      active = false;
    };
  }, [activeYear, month, safeWeek, mode]);

  const persistReflection = async (
    nextMood: string | null,
    nextNote: string,
  ) => {
    try {
      await morrowApi.savePeriodReflection({
        year: activeYear,
        month,
        week: mode === "week" ? safeWeek : null,
        moodStatus: nextMood,
        note: nextNote,
      });
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 1800);
    } catch {
      // Keep UI calm on transient failure
    }
  };

  // Filter goals belonging to this month or week
  const periodGoals = useMemo(() => {
    return allYearGoals.filter((g) => {
      if (g.targetMonth !== month) return false;
      if (mode === "week") {
        return (
          (g.level === "weekly" || g.level === "daily") &&
          g.targetWeek === safeWeek
        );
      }
      return (
        g.level === "monthly" || g.level === "weekly" || g.level === "daily"
      );
    });
  }, [allYearGoals, month, safeWeek, mode]);

  const activeGoals = periodGoals.filter((g) => g.status !== "abandoned");
  const completedGoals = activeGoals.filter((g) => g.status === "completed");
  const abandonedCount = periodGoals.filter(
    (g) => g.status === "abandoned",
  ).length;
  const percent =
    activeGoals.length > 0
      ? Math.round((completedGoals.length / activeGoals.length) * 100)
      : 0;

  const categoryBreakdown = useMemo(() => {
    const rows: {
      key: string;
      name: string;
      tint: string;
      category: Category | null;
      done: number;
      total: number;
      pct: number;
    }[] = categories
      .map((cat) => {
        const items = activeGoals.filter((g) => g.categoryId === cat.id);
        const done = items.filter((g) => g.status === "completed").length;
        return {
          key: cat.id,
          name: cat.name,
          tint: resolveTapeColor(cat.paperStyle),
          category: cat,
          done,
          total: items.length,
          pct: items.length > 0 ? Math.round((done / items.length) * 100) : 0,
        };
      })
      .filter((row) => row.total > 0);

    const untagged = activeGoals.filter((g) => !g.categoryId);
    if (untagged.length > 0) {
      const done = untagged.filter((g) => g.status === "completed").length;
      rows.push({
        key: "__general__",
        name: "Everyday & Weekly",
        tint: "#ffd6ba",
        category: null,
        done,
        total: untagged.length,
        pct: Math.round((done / untagged.length) * 100),
      });
    }

    return rows;
  }, [categories, activeGoals]);

  const stepPeriod = (delta: -1 | 1) => {
    if (mode === "month") {
      setMonth((m) => Math.max(1, Math.min(12, m + delta)));
      return;
    }
    const nextW = safeWeek + delta;
    if (nextW >= 1 && nextW <= weeksInMonth.length) {
      setWeek(nextW);
    } else if (delta === 1 && month < 12) {
      setMonth(month + 1);
      setWeek(1);
    } else if (delta === -1 && month > 1) {
      const prevWeeks = getMonthWeeks(activeYear, month - 1);
      setMonth(month - 1);
      setWeek(prevWeeks.length);
    }
  };

  const titleLabel =
    mode === "month"
      ? `${MONTH_NAMES[month - 1]} Wrapped`
      : `Week ${safeWeek} Wrapped`;

  const subtitleLabel =
    mode === "month"
      ? `${activeYear} · Monthly Journal Scrapbook`
      : `${MONTH_NAMES[month - 1]} · ${weekMeta?.rangeLabel ?? ""}, ${activeYear}`;

  // Ring geometry
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - percent / 100);

  return (
    <div className="flex min-h-screen flex-col px-4 py-4 sm:px-8">
      {/* Top navigation & calm Monthly/Weekly switcher */}
      <header className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 py-1">
        <button
          type="button"
          onClick={onBack}
          className="paper-card flex items-center gap-2 rounded-xl px-3.5 py-2 text-lg text-ink transition-transform hover:-translate-x-0.5"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{activeYear} Board</span>
        </button>

        {/* Weekly / Monthly pill switch */}
        <div className="paper-card flex items-center gap-1 rounded-full p-1">
          <button
            type="button"
            onClick={() => setMode("week")}
            className={`rounded-full px-4 py-1 text-base transition-colors ${
              mode === "week"
                ? "bg-ink text-paper"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Weekly
          </button>
          <button
            type="button"
            onClick={() => setMode("month")}
            className={`rounded-full px-4 py-1 text-base transition-colors ${
              mode === "month"
                ? "bg-ink text-paper"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Monthly
          </button>
        </div>

        {/* Period stepper */}
        <div className="paper-card flex items-center gap-1 rounded-full px-2 py-1">
          <button
            type="button"
            onClick={() => stepPeriod(-1)}
            disabled={month === 1 && (mode === "month" || safeWeek === 1)}
            aria-label="Previous period"
            className="flex h-7 w-7 items-center justify-center rounded-full text-ink-muted hover:bg-paper-warm hover:text-ink disabled:opacity-35"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="font-cursive px-2 text-2xl font-bold text-ink select-none">
            {mode === "month"
              ? MONTH_NAMES[month - 1]
              : `${MONTH_NAMES[month - 1].slice(0, 3)} · W${safeWeek}`}
          </span>
          <button
            type="button"
            onClick={() => stepPeriod(1)}
            disabled={
              month === 12 &&
              (mode === "month" || safeWeek === weeksInMonth.length)
            }
            aria-label="Next period"
            className="flex h-7 w-7 items-center justify-center rounded-full text-ink-muted hover:bg-paper-warm hover:text-ink disabled:opacity-35"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Pinterest-aesthetic Scrapbook Collage */}
      <main className="mx-auto w-full max-w-5xl flex-1 pt-6 pb-16">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
          {/* Scrapbook Card 1: Hero Wrapped Highlight */}
          <section className="paper-card animate-paper-in relative rounded-2xl px-8 pt-9 pb-8 md:col-span-6">
            <div
              aria-hidden="true"
              style={{ "--tape-color": "#fff0b3" } as React.CSSProperties}
              className="paper-tape pointer-events-none absolute -top-3 left-1/2 h-6 w-28 -translate-x-1/2 rounded-[3px]"
            />

            <p className="flex items-center gap-1.5 text-sm text-ink-muted">
              <BookOpen className="h-4 w-4" />
              <span>{subtitleLabel}</span>
            </p>
            <h1 className="font-cursive mt-1 text-5xl font-bold text-ink">
              {titleLabel}
            </h1>

            <div className="mt-6 flex items-center gap-6">
              {/* Soft hand-tinted ring */}
              <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
                <svg className="h-28 w-28 -rotate-90" viewBox="0 0 100 100">
                  <circle
                    cx="50"
                    cy="50"
                    r={radius}
                    fill="none"
                    stroke="#e7dcc9"
                    strokeWidth="9"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r={radius}
                    fill="none"
                    stroke="#74c69d"
                    strokeWidth="9"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeOffset}
                    className="transition-all duration-500 ease-out"
                  />
                </svg>
                <span className="font-cursive absolute text-3xl font-bold text-ink">
                  {percent}%
                </span>
              </div>

              <div>
                <p className="text-2xl leading-snug text-ink">
                  {activeGoals.length === 0 ? (
                    <>A quiet, open {mode}—nothing planned here yet.</>
                  ) : completedGoals.length === 0 ? (
                    <>
                      {activeGoals.length} gentle{" "}
                      {activeGoals.length === 1 ? "step" : "steps"} lined up
                      waiting for you.
                    </>
                  ) : (
                    <>
                      You completed{" "}
                      <strong className="font-cursive text-3xl">
                        {completedGoals.length}
                      </strong>{" "}
                      of {activeGoals.length}{" "}
                      {activeGoals.length === 1 ? "step" : "steps"}!
                    </>
                  )}
                </p>
                <p className="mt-1.5 text-base text-ink-muted">
                  {categoryBreakdown.length > 0
                    ? `Across ${categoryBreakdown.length} life ${
                        categoryBreakdown.length === 1 ? "category" : "categories"
                      }.`
                    : "Add monthly, weekly, or daily steps inside any category to see your story unfold."}
                </p>
                {abandonedCount > 0 && (
                  <p className="mt-1 text-sm text-ink-faint italic">
                    {abandonedCount} crossed out along the way—adjusting plans
                    is part of growing.
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* Scrapbook Card 2: Category Momentum Collage */}
          <section className="paper-card animate-paper-in relative rounded-2xl px-7 pt-9 pb-7 md:col-span-6">
            <div
              aria-hidden="true"
              style={{ "--tape-color": "#b7e4c7" } as React.CSSProperties}
              className="paper-tape pointer-events-none absolute -top-3 left-1/2 h-6 w-24 -translate-x-1/2 rounded-[3px]"
            />

            <h2 className="font-cursive text-4xl font-bold text-ink">
              Where your energy went
            </h2>
            <p className="mt-0.5 text-base text-ink-muted">
              Click any category to revisit its page.
            </p>

            {categoryBreakdown.length === 0 ? (
              <p className="mt-6 text-lg text-ink-faint italic">
                Once you plan steps for {MONTH_NAMES[month - 1]}, each category
                will show up here with its own pastel ribbon.
              </p>
            ) : (
              <div className="mt-5 space-y-4">
                {categoryBreakdown.map(({ key, name, tint, category, done, total, pct }) => (
                    <button
                      key={key}
                      type="button"
                      disabled={!category}
                      onClick={() => category && onOpenCategory(category)}
                      className="block w-full rounded-xl p-2 text-left transition-colors hover:bg-paper-warm/70 disabled:cursor-default disabled:hover:bg-transparent"
                    >
                      <div className="flex items-baseline justify-between text-lg">
                        <span className="font-semibold text-ink">{name}</span>
                        <span className="text-sm text-ink-muted">
                          {done} / {total}
                        </span>
                      </div>
                      <div className="mt-1.5 h-3 w-full overflow-hidden rounded-full bg-paper-warm border border-paper-edge/60">
                        <div
                          style={{
                            width: `${Math.max(pct, done > 0 ? 8 : 0)}%`,
                            backgroundColor: tint,
                          }}
                          className="h-full rounded-full transition-all duration-500"
                        />
                      </div>
                    </button>
                  ))}
              </div>
            )}
          </section>

          {/* Scrapbook Card 3: Little Wins Sticky Note */}
          <section className="paper-card animate-paper-in relative rounded-2xl px-7 pt-9 pb-7 md:col-span-6">
            <div
              aria-hidden="true"
              style={{ "--tape-color": "#ffd6ba" } as React.CSSProperties}
              className="paper-tape pointer-events-none absolute -top-3 left-1/2 h-6 w-24 -translate-x-1/2 rounded-[3px]"
            />

            <h2 className="font-cursive text-4xl font-bold text-ink">
              Moments you finished
            </h2>

            {completedGoals.length === 0 ? (
              <p className="mt-4 text-lg text-ink-faint italic">
                Every little task you check off will gather here like a small
                collection of wins.
              </p>
            ) : (
              <ul className="paper-ruled-lines mt-4 space-y-2 pt-1">
                {completedGoals.slice(0, 7).map((goal) => {
                  const cat = categories.find((c) => c.id === goal.categoryId);
                  return (
                    <li
                      key={goal.id}
                      className="flex items-start gap-2.5 text-lg leading-[28px] text-ink"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-ink/50"
                      />
                      <span className="flex-1 line-through decoration-ink/45">
                        {goal.title}
                      </span>
                      {cat && (
                        <span className="shrink-0 rounded-full bg-paper-warm px-2 py-0.5 text-xs text-ink-muted">
                          {cat.name}
                        </span>
                      )}
                    </li>
                  );
                })}
                {completedGoals.length > 7 && (
                  <li className="text-sm text-ink-muted italic">
                    + {completedGoals.length - 7} more finished!
                  </li>
                )}
              </ul>
            )}
          </section>

          {/* Scrapbook Card 4: Cozy Check-In Reflection */}
          <section className="paper-card animate-paper-in relative rounded-2xl px-7 pt-9 pb-7 md:col-span-6">
            <div
              aria-hidden="true"
              style={{ "--tape-color": "#d8c7ff" } as React.CSSProperties}
              className="paper-tape pointer-events-none absolute -top-3 left-1/2 h-6 w-24 -translate-x-1/2 rounded-[3px]"
            />

            <div className="flex items-baseline justify-between">
              <h2 className="font-cursive text-4xl font-bold text-ink">
                Gentle Check-In
              </h2>
              {savedNotice && (
                <span className="flex items-center gap-1 text-sm text-emerald-700">
                  <Heart className="h-3.5 w-3.5" />
                  <span>Saved</span>
                </span>
              )}
            </div>
            <p className="mt-0.5 text-base text-ink-muted">
              How did this {mode} feel?
            </p>

            {/* Soft mood chips */}
            <div className="mt-3.5 flex flex-wrap gap-2">
              {MOOD_TAGS.map((tag) => {
                const active = mood === tag.id;
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => {
                      const next = active ? null : tag.id;
                      setMood(next);
                      void persistReflection(next, note);
                    }}
                    style={{
                      backgroundColor: active ? tag.color : undefined,
                    }}
                    className={`rounded-full border px-3.5 py-1 text-base transition-all ${
                      active
                        ? "border-ink/35 font-semibold text-ink shadow-xs"
                        : "border-paper-edge bg-paper-warm/70 text-ink-muted hover:border-ink/25 hover:text-ink"
                    }`}
                  >
                    {tag.label}
                  </button>
                );
              })}
            </div>

            {/* Direct-on-paper lined reflection note */}
            <textarea
              rows={4}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onBlur={() => void persistReflection(mood, note)}
              placeholder={`Write a few honest lines about this ${mode}…`}
              className="paper-ruled-lines mt-4 w-full resize-none border-0 bg-transparent text-xl leading-[28px] text-ink placeholder:text-ink-faint/80 placeholder:italic focus:outline-none"
            />
          </section>
        </div>
      </main>
    </div>
  );
}
