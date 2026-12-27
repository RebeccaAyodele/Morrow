import { useEffect, useRef, useState } from "react";
import {
  CalendarClock,
  Feather,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Strikethrough,
  Tag,
  Trash2,
} from "lucide-react";
import { morrowApi } from "../../api/morrow";
import type {
  Category,
  Goal,
  GoalLevel,
  GoalStatus,
  RescheduleGoalInput,
} from "../../types";
import { resolveTapeColor } from "../board/paperStyles";
import {
  MONTH_NAMES,
  MONTH_SHORT,
  getMonthWeeks,
  parseIsoDate,
  shiftIsoDate,
  weekOfMonthFromDay,
} from "../../utils/calendar";

interface PaperGoalLineProps {
  goal: Goal;
  activeYear: number;
  categories?: Category[];
  onToggleStatus: (id: string, status: GoalStatus) => Promise<void>;
  onEdit: (id: string, title: string, notes: string) => Promise<void>;
  onChangeCategory?: (id: string, categoryId: string | null) => Promise<void>;
  onReschedule?: (input: RescheduleGoalInput) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

/**
 * Compact, tactile goal line that sits directly on a ruled pinboard paper card.
 * Click to cross off, double-click text to edit directly on the paper,
 * or right-click / hover `⋯` to tag a category, cross out, reschedule, or delete.
 */
export function PaperGoalLine({
  goal,
  activeYear,
  categories,
  onToggleStatus,
  onEdit,
  onChangeCategory,
  onReschedule,
  onDelete,
}: PaperGoalLineProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [contextPos, setContextPos] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [editing, setEditing] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const [tagging, setTagging] = useState(false);

  const taggedCategory =
    categories && goal.categoryId
      ? categories.find((c) => c.id === goal.categoryId) ?? null
      : null;
  const canTagCategory = Boolean(
    categories && categories.length > 0 && onChangeCategory,
  );

  const [draftTitle, setDraftTitle] = useState(goal.title);
  const [nextMonth, setNextMonth] = useState(goal.targetMonth ?? 1);
  const [nextWeek, setNextWeek] = useState(goal.targetWeek ?? 1);
  const [nextDate, setNextDate] = useState(
    goal.targetDate ?? `${activeYear}-01-01`,
  );

  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const isCompleted = goal.status === "completed";
  const isAbandoned = goal.status === "abandoned";
  const canReschedule =
    Boolean(onReschedule) &&
    (goal.level === "monthly" ||
      goal.level === "weekly" ||
      goal.level === "daily");

  useEffect(() => {
    if (!menuOpen && !contextPos) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      setMenuOpen(false);
      setContextPos(null);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setContextPos(null);
      }
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onEsc);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onEsc);
    };
  }, [menuOpen, contextPos]);

  useEffect(() => {
    if (editing) {
      setDraftTitle(goal.title);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [editing, goal.title]);

  const commitEdit = async () => {
    const trimmed = draftTitle.trim();
    if (trimmed && trimmed !== goal.title) {
      await onEdit(goal.id, trimmed, goal.notes ?? "");
    }
    setEditing(false);
  };

  const handleSaveReschedule = async () => {
    if (!onReschedule) return;
    if (goal.level === "monthly") {
      await onReschedule({
        id: goal.id,
        targetYear: activeYear,
        targetMonth: nextMonth,
      });
    } else if (goal.level === "weekly") {
      const weeks = getMonthWeeks(activeYear, nextMonth);
      await onReschedule({
        id: goal.id,
        targetYear: activeYear,
        targetMonth: nextMonth,
        targetWeek: Math.min(nextWeek, weeks.length),
      });
    } else if (goal.level === "daily") {
      const parsed = parseIsoDate(nextDate);
      if (!parsed) return;
      await onReschedule({
        id: goal.id,
        targetYear: parsed.year,
        targetMonth: parsed.month,
        targetWeek: weekOfMonthFromDay(parsed.day),
        targetDate: nextDate,
      });
    }
    setRescheduling(false);
  };

  const handleMoveNextDay = async () => {
    if (!onReschedule || !goal.targetDate) return;
    const next = shiftIsoDate(goal.targetDate, 1);
    const parsed = parseIsoDate(next);
    if (!parsed) return;
    await onReschedule({
      id: goal.id,
      targetYear: parsed.year,
      targetMonth: parsed.month,
      targetWeek: weekOfMonthFromDay(parsed.day),
      targetDate: next,
    });
    setRescheduling(false);
  };

  const renderMenu = () => (
    <div className="paper-card w-40 rounded-xl p-1.5 text-sm shadow-lg">
      <button
        type="button"
        onClick={() => {
          setMenuOpen(false);
          setContextPos(null);
          setEditing(true);
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-ink hover:bg-paper-warm"
      >
        <Pencil className="h-3.5 w-3.5 text-ink-muted" />
        <span>Edit</span>
      </button>

      {canTagCategory && (
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            setContextPos(null);
            setRescheduling(false);
            setTagging((prev) => !prev);
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-ink hover:bg-paper-warm"
        >
          <Tag className="h-3.5 w-3.5 text-ink-muted" />
          <span>{taggedCategory ? "Change tag" : "Tag category"}</span>
        </button>
      )}

      {canReschedule && (
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            setContextPos(null);
            setNextMonth(goal.targetMonth ?? 1);
            setNextWeek(goal.targetWeek ?? 1);
            setNextDate(goal.targetDate ?? `${activeYear}-01-01`);
            setRescheduling(true);
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-ink hover:bg-paper-warm"
        >
          <CalendarClock className="h-3.5 w-3.5 text-ink-muted" />
          <span>Reschedule</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          setMenuOpen(false);
          setContextPos(null);
          void onToggleStatus(goal.id, isAbandoned ? "active" : "abandoned");
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-ink hover:bg-paper-warm"
      >
        {isAbandoned ? (
          <>
            <RotateCcw className="h-3.5 w-3.5 text-ink-muted" />
            <span>Restore</span>
          </>
        ) : (
          <>
            <Strikethrough className="h-3.5 w-3.5 text-ink-muted" />
            <span>Cross out</span>
          </>
        )}
      </button>

      <div className="my-1 border-t border-paper-edge/70" />

      <button
        type="button"
        onClick={() => {
          setMenuOpen(false);
          setContextPos(null);
          void onDelete(goal.id);
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-red-700 hover:bg-red-50"
      >
        <Trash2 className="h-3.5 w-3.5" />
        <span>Delete</span>
      </button>
    </div>
  );

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setMenuOpen(false);
        setContextPos({ x: e.clientX, y: e.clientY });
      }}
      className="group/line relative py-0.5"
    >
      <div className="flex items-start gap-2.5">
        <button
          type="button"
          onClick={() =>
            void onToggleStatus(goal.id, isCompleted ? "active" : "completed")
          }
          aria-label={isCompleted ? "Un-cross goal" : "Cross off goal"}
          title={isCompleted ? "Click to un-cross" : "Click to cross off"}
          className="mt-2.5 flex h-2 w-2 shrink-0 items-center justify-center rounded-full bg-ink/45 transition-transform hover:scale-125 hover:bg-ink"
        />

        {editing ? (
          <input
            ref={inputRef}
            type="text"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            onBlur={() => void commitEdit()}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void commitEdit();
              } else if (e.key === "Escape") {
                e.stopPropagation();
                setEditing(false);
              }
            }}
            maxLength={180}
            className="w-full border-b border-ink/35 bg-transparent text-lg leading-[28px] text-ink focus:outline-none"
          />
        ) : (
          <span
            onClick={() =>
              void onToggleStatus(goal.id, isCompleted ? "active" : "completed")
            }
            onDoubleClick={(e) => {
              e.stopPropagation();
              setEditing(true);
            }}
            title="Click to cross off · double-click to edit · right-click for more"
            className={`min-w-0 flex-1 cursor-pointer text-lg leading-[28px] break-words transition-colors ${
              isAbandoned
                ? "goal-abandoned"
                : isCompleted
                  ? "text-ink-muted line-through decoration-ink/60 decoration-[1.75px]"
                  : "text-ink/95 hover:text-ink"
            }`}
          >
            {goal.title}
            {taggedCategory && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (canTagCategory) setTagging((prev) => !prev);
                }}
                title="Click to change or clear category tag"
                className="ml-2 inline-flex items-center gap-1 rounded-full border border-paper-edge/80 bg-paper-warm/80 px-2 py-0 align-middle text-xs leading-5 text-ink-muted transition-colors hover:border-ink/30 hover:text-ink"
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor: resolveTapeColor(taggedCategory.paperStyle),
                  }}
                />
                <span>{taggedCategory.name}</span>
              </button>
            )}
          </span>
        )}

        {!editing && (
          <div className="relative shrink-0">
            <button
              type="button"
              aria-label="Goal options"
              onClick={() => {
                setContextPos(null);
                setMenuOpen((prev) => !prev);
              }}
              className={`mt-1 flex h-5 w-5 items-center justify-center rounded text-ink-muted hover:bg-paper-warm hover:text-ink ${
                menuOpen
                  ? "bg-paper-warm text-ink opacity-100"
                  : "opacity-0 group-hover/line:opacity-100 focus:opacity-100"
              }`}
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>

            {menuOpen && (
              <div ref={menuRef} className="absolute top-6 right-0 z-30">
                {renderMenu()}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Inline optional category tag picker */}
      {tagging && canTagCategory && categories && onChangeCategory && (
        <div className="mt-1.5 ml-6 rounded-xl border border-paper-edge bg-white/95 p-2 text-xs shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                void onChangeCategory(goal.id, null);
                setTagging(false);
              }}
              className={`rounded-full px-2.5 py-0.5 transition-colors ${
                !goal.categoryId
                  ? "bg-ink text-paper"
                  : "bg-paper-warm text-ink-muted hover:text-ink"
              }`}
            >
              None
            </button>
            {categories.map((cat) => {
              const selected = goal.categoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    void onChangeCategory(goal.id, cat.id);
                    setTagging(false);
                  }}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 transition-colors ${
                    selected
                      ? "bg-ink text-paper"
                      : "bg-paper-warm text-ink hover:bg-paper-edge/60"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full"
                    style={{
                      backgroundColor: resolveTapeColor(cat.paperStyle),
                    }}
                  />
                  <span>{cat.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Inline compact reschedule drawer */}
      {rescheduling && (
        <div className="mt-1.5 ml-6 rounded-xl border border-paper-edge bg-white/95 p-2.5 text-sm shadow-sm">
          {goal.level === "monthly" && (
            <div className="flex flex-wrap gap-1">
              {MONTH_SHORT.map((lbl, idx) => {
                const m = idx + 1;
                return (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => setNextMonth(m)}
                    className={`rounded px-2 py-0.5 text-xs ${
                      nextMonth === m
                        ? "bg-ink text-paper"
                        : "bg-paper-warm text-ink hover:bg-paper-edge/60"
                    }`}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
          )}

          {goal.level === "weekly" && (
            <div className="flex flex-wrap gap-1.5">
              <select
                value={nextMonth}
                onChange={(e) => setNextMonth(Number(e.target.value))}
                className="rounded border border-paper-edge bg-paper px-2 py-1 text-xs text-ink"
              >
                {MONTH_NAMES.map((n, i) => (
                  <option key={n} value={i + 1}>
                    {n}
                  </option>
                ))}
              </select>
              <select
                value={nextWeek}
                onChange={(e) => setNextWeek(Number(e.target.value))}
                className="rounded border border-paper-edge bg-paper px-2 py-1 text-xs text-ink"
              >
                {getMonthWeeks(activeYear, nextMonth).map((w) => (
                  <option key={w.week} value={w.week}>
                    {w.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {goal.level === "daily" && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="date"
                value={nextDate}
                onChange={(e) => setNextDate(e.target.value)}
                className="rounded border border-paper-edge bg-paper px-2 py-0.5 text-xs text-ink"
              />
              {goal.targetDate && (
                <button
                  type="button"
                  onClick={() => void handleMoveNextDay()}
                  className="rounded border border-paper-edge bg-paper-warm px-2 py-0.5 text-xs text-ink"
                >
                  Next day
                </button>
              )}
            </div>
          )}

          <div className="mt-2 flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setRescheduling(false)}
              className="rounded px-2 py-0.5 text-xs text-ink-muted hover:bg-paper-warm"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleSaveReschedule()}
              className="rounded bg-ink px-2.5 py-0.5 text-xs text-paper"
            >
              Move
            </button>
          </div>
        </div>
      )}

      {contextPos && (
        <div
          ref={menuRef}
          style={{ top: contextPos.y, left: contextPos.x }}
          className="fixed z-50"
          onClick={(e) => e.stopPropagation()}
        >
          {renderMenu()}
        </div>
      )}
    </div>
  );
}

export interface PaperAutocompleteContext {
  enabled: boolean;
  categoryName: string;
  categoryDescription?: string | null;
  targetLevel: GoalLevel;
  periodLabel: string;
  parentContext: string[];
  existingItems: string[];
}

interface PaperBlankLineProps {
  placeholder: string;
  onAdd: (title: string) => Promise<void>;
  autocomplete?: PaperAutocompleteContext;
}

/**
 * Direct-on-paper writing line with optional inline grey AI recommendations.
 * - When AI is Off in Settings: pure offline paper line with zero clutter.
 * - When AI is On: clicking onto the blank paper line automatically shows the first
 *   recommendation in soft grey text. Press Tab to accept, Alt+] (or ›) to see another
 *   idea, or simply start typing your own goal and the grey text steps out of the way.
 */
export function PaperBlankLine({
  placeholder,
  onAdd,
  autocomplete,
}: PaperBlankLineProps) {
  const [value, setValue] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [recommendations, setRecommendations] = useState<string[]>([]);
  const [recIdx, setRecIdx] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const [loadingRec, setLoadingRec] = useState(false);
  const [focused, setFocused] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const requestIdRef = useRef(0);
  const fetchedSignatureRef = useRef<string | null>(null);

  const aiEnabled = Boolean(autocomplete?.enabled);
  const contextSignature = autocomplete
    ? `${autocomplete.categoryName}|${autocomplete.targetLevel}|${autocomplete.periodLabel}|${autocomplete.existingItems.length}`
    : "";

  // Show the current recommendation in soft grey ONLY when the paper line is empty
  const activeRecommendation =
    aiEnabled && !dismissed && value === "" && recommendations.length > 0
      ? (recommendations[recIdx % recommendations.length] ?? null)
      : null;

  const fetchRecommendations = async (force = false) => {
    if (!autocomplete?.enabled) return;
    if (!force && fetchedSignatureRef.current === contextSignature && recommendations.length > 0) {
      return;
    }
    const reqId = ++requestIdRef.current;
    setLoadingRec(true);
    setRecError(null);
    setDismissed(false);
    try {
      const res = await morrowApi.suggestGoals({
        categoryName: autocomplete.categoryName,
        categoryDescription: autocomplete.categoryDescription,
        targetLevel: autocomplete.targetLevel,
        periodLabel: autocomplete.periodLabel,
        parentContext: autocomplete.parentContext,
        existingItems: autocomplete.existingItems,
        draftPrefix: null,
      });
      if (requestIdRef.current !== reqId) return;
      const existingLower = new Set(
        autocomplete.existingItems.map((item) => item.trim().toLowerCase()),
      );
      const fresh = res.suggestions.filter(
        (s) => s.trim() && !existingLower.has(s.trim().toLowerCase()),
      );
      fetchedSignatureRef.current = contextSignature;
      setRecommendations(fresh);
      setRecIdx(0);
    } catch (err) {
      if (requestIdRef.current !== reqId) return;
      setRecError(String(err));
    } finally {
      if (requestIdRef.current === reqId) setLoadingRec(false);
    }
  };

  // Automatically show the first grey recommendation when focusing onto a blank paper line
  useEffect(() => {
    if (!aiEnabled || !focused || value !== "" || dismissed) return;
    if (recommendations.length > 0 && fetchedSignatureRef.current === contextSignature) {
      return;
    }

    const timer = window.setTimeout(() => {
      void fetchRecommendations(false);
    }, 280);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiEnabled, focused, value, dismissed, contextSignature]);

  const commit = async (keepFocus: boolean) => {
    const trimmed = value.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setRecError(null);
    try {
      await onAdd(trimmed);
      setValue("");
      // Drop the just-added item from queued recommendations so the next fresh idea appears cleanly
      setRecommendations((prev) =>
        prev.filter((r) => r.trim().toLowerCase() !== trimmed.toLowerCase()),
      );
      setRecIdx(0);
      if (keepFocus) {
        window.setTimeout(() => inputRef.current?.focus(), 0);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const acceptRecommendation = () => {
    if (!activeRecommendation) return;
    setValue(activeRecommendation);
    setRecommendations((prev) =>
      prev.filter((r) => r !== activeRecommendation),
    );
    setRecIdx(0);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  };

  const nextRecommendation = () => {
    if (recommendations.length <= 1) {
      void fetchRecommendations(true);
      return;
    }
    setRecIdx((prev) => (prev + 1) % recommendations.length);
  };

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        inputRef.current?.focus();
      }}
      className="group/blank relative py-0.5"
    >
      <div className="flex cursor-text items-center gap-2.5">
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 shrink-0 rounded-full bg-ink/25 transition-colors group-focus-within/blank:bg-ink/60"
        />

        {/* Blank paper line with soft grey inline recommendation */}
        <div className="relative min-w-0 flex-1">
          {activeRecommendation && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center overflow-hidden text-lg leading-[28px]"
            >
              <span className="truncate text-ink-faint/85">
                {activeRecommendation}
              </span>
            </div>
          )}

          <input
            ref={inputRef}
            type="text"
            value={value}
            disabled={submitting}
            onFocus={() => setFocused(true)}
            onChange={(e) => {
              setValue(e.target.value);
              setRecError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Tab" && activeRecommendation) {
                e.preventDefault();
                e.stopPropagation();
                acceptRecommendation();
              } else if (e.altKey && e.key === "]" && activeRecommendation) {
                e.preventDefault();
                e.stopPropagation();
                nextRecommendation();
              } else if (e.key === "Enter") {
                e.preventDefault();
                e.stopPropagation();
                void commit(true);
              } else if (e.key === "Escape") {
                e.stopPropagation();
                if (activeRecommendation) {
                  setDismissed(true);
                } else {
                  setValue("");
                  inputRef.current?.blur();
                }
              }
            }}
            onBlur={() => {
              setFocused(false);
              if (value.trim()) void commit(false);
            }}
            placeholder={
              activeRecommendation
                ? ""
                : loadingRec && focused && value === ""
                  ? "Thinking of a recommendation…"
                  : placeholder
            }
            maxLength={180}
            className="relative z-10 w-full bg-transparent text-lg leading-[28px] text-ink placeholder:text-ink-faint/75 placeholder:italic focus:outline-none"
          />
        </div>

        {/* Quiet Tab pill when a grey recommendation is shown */}
        {activeRecommendation && (
          <div className="z-20 flex shrink-0 items-center gap-1">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                acceptRecommendation();
              }}
              title="Accept recommendation (Tab)"
              className="rounded border border-paper-edge bg-paper-warm px-1.5 py-0.5 text-[11px] font-medium text-ink-muted hover:border-ink/35 hover:text-ink"
            >
              Tab
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                nextRecommendation();
              }}
              title="Next recommendation (Alt + ])"
              className="rounded px-1 py-0.5 text-[11px] text-ink-faint hover:bg-paper-warm hover:text-ink"
            >
              ›
            </button>
          </div>
        )}

        {/* Quiet quill pen button to request fresh recommendations when dismissed or empty */}
        {aiEnabled && !activeRecommendation && value === "" && (
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              inputRef.current?.focus();
              void fetchRecommendations(true);
            }}
            disabled={loadingRec}
            title="Show a recommendation (press Tab to accept)"
            aria-label="Show a recommendation"
            className={`z-20 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-faint transition-opacity hover:bg-paper-warm hover:text-ink ${
              loadingRec
                ? "animate-pulse opacity-100 text-ink"
                : focused
                  ? "opacity-75"
                  : "opacity-0 group-hover/blank:opacity-75"
            }`}
          >
            <Feather className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {recError && (
        <p className="mt-1 pl-4 text-xs text-red-700">{recError}</p>
      )}
    </div>
  );
}
