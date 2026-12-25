import { useEffect, useRef, useState } from "react";
import {
  CalendarClock,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Strikethrough,
  Trash2,
} from "lucide-react";
import type { Goal, GoalStatus, RescheduleGoalInput } from "../../types";
import {
  MONTH_NAMES,
  MONTH_SHORT,
  getMonthWeeks,
  parseIsoDate,
  shiftIsoDate,
  weekOfMonthFromDay,
} from "../../utils/calendar";

interface GoalItemRowProps {
  goal: Goal;
  activeYear: number;
  onToggleStatus: (id: string, status: GoalStatus) => Promise<void>;
  onEdit: (id: string, title: string, notes: string) => Promise<void>;
  onReschedule: (input: RescheduleGoalInput) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function GoalItemRow({
  goal,
  activeYear,
  onToggleStatus,
  onEdit,
  onReschedule,
  onDelete,
}: GoalItemRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [contextPos, setContextPos] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [editing, setEditing] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);

  const [draftTitle, setDraftTitle] = useState(goal.title);
  const [draftNotes, setDraftNotes] = useState(goal.notes ?? "");

  // Reschedule drafts
  const [nextMonth, setNextMonth] = useState(goal.targetMonth ?? 1);
  const [nextWeek, setNextWeek] = useState(goal.targetWeek ?? 1);
  const [nextDate, setNextDate] = useState(goal.targetDate ?? `${activeYear}-01-01`);

  const menuRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);

  const isCompleted = goal.status === "completed";
  const isAbandoned = goal.status === "abandoned";
  const canReschedule =
    goal.level === "monthly" ||
    goal.level === "weekly" ||
    goal.level === "daily";

  useEffect(() => {
    if (!menuOpen && !contextPos) return;
    const closeAll = (e: MouseEvent) => {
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
    window.addEventListener("mousedown", closeAll);
    window.addEventListener("keydown", onEsc);
    return () => {
      window.removeEventListener("mousedown", closeAll);
      window.removeEventListener("keydown", onEsc);
    };
  }, [menuOpen, contextPos]);

  useEffect(() => {
    if (editing) {
      setDraftTitle(goal.title);
      setDraftNotes(goal.notes ?? "");
      window.setTimeout(() => titleInputRef.current?.focus(), 20);
    }
  }, [editing, goal.title, goal.notes]);

  const openReschedule = () => {
    setNextMonth(goal.targetMonth ?? 1);
    setNextWeek(goal.targetWeek ?? 1);
    setNextDate(goal.targetDate ?? `${activeYear}-01-01`);
    setEditing(false);
    setRescheduling(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftTitle.trim();
    if (!trimmed) return;
    await onEdit(goal.id, trimmed, draftNotes.trim());
    setEditing(false);
  };

  const handleSaveReschedule = async () => {
    if (goal.level === "monthly") {
      await onReschedule({
        id: goal.id,
        targetYear: activeYear,
        targetMonth: nextMonth,
      });
    } else if (goal.level === "weekly") {
      const weeksInMonth = getMonthWeeks(activeYear, nextMonth);
      const safeWeek = Math.min(nextWeek, weeksInMonth.length);
      await onReschedule({
        id: goal.id,
        targetYear: activeYear,
        targetMonth: nextMonth,
        targetWeek: safeWeek,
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

  const handleMoveToTomorrow = async () => {
    if (!goal.targetDate) return;
    const tomorrow = shiftIsoDate(goal.targetDate, 1);
    const parsed = parseIsoDate(tomorrow);
    if (!parsed) return;
    await onReschedule({
      id: goal.id,
      targetYear: parsed.year,
      targetMonth: parsed.month,
      targetWeek: weekOfMonthFromDay(parsed.day),
      targetDate: tomorrow,
    });
    setRescheduling(false);
  };

  const renderMenu = () => (
    <div className="paper-card w-44 rounded-xl p-1.5 text-base shadow-lg">
      <button
        type="button"
        onClick={() => {
          setMenuOpen(false);
          setContextPos(null);
          setRescheduling(false);
          setEditing(true);
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-ink hover:bg-paper-warm"
      >
        <Pencil className="h-3.5 w-3.5 text-ink-muted" />
        <span>Edit</span>
      </button>

      {canReschedule && (
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            setContextPos(null);
            openReschedule();
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-ink hover:bg-paper-warm"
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
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-ink hover:bg-paper-warm"
      >
        {isAbandoned ? (
          <>
            <RotateCcw className="h-3.5 w-3.5 text-ink-muted" />
            <span>Restore goal</span>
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
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-red-700 hover:bg-red-50"
      >
        <Trash2 className="h-3.5 w-3.5" />
        <span>Delete</span>
      </button>
    </div>
  );

  if (editing) {
    return (
      <form
        onSubmit={handleSaveEdit}
        className="rounded-xl border border-paper-edge bg-white/85 p-3 shadow-xs"
      >
        <input
          ref={titleInputRef}
          type="text"
          value={draftTitle}
          onChange={(e) => setDraftTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              setEditing(false);
            }
          }}
          maxLength={180}
          className="w-full rounded-lg border border-paper-edge bg-paper/50 px-3 py-1.5 text-xl text-ink focus:border-ink/40 focus:outline-none"
        />
        <input
          type="text"
          value={draftNotes}
          onChange={(e) => setDraftNotes(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              setEditing(false);
            }
          }}
          placeholder="Optional note…"
          maxLength={240}
          className="mt-2 w-full rounded-lg border border-paper-edge/70 bg-paper/30 px-3 py-1 text-base text-ink-muted placeholder:text-ink-faint focus:border-ink/35 focus:outline-none"
        />
        <div className="mt-2.5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="rounded-lg px-3 py-1 text-base text-ink-muted hover:bg-paper-warm"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!draftTitle.trim()}
            className="rounded-lg bg-ink px-3.5 py-1 text-base text-paper disabled:opacity-45"
          >
            Save
          </button>
        </div>
      </form>
    );
  }

  return (
    <div
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setMenuOpen(false);
        setContextPos({ x: e.clientX, y: e.clientY });
      }}
      className="group relative rounded-xl px-2 py-1.5 transition-colors hover:bg-paper-warm/60"
    >
      <div className="flex items-start gap-3">
        {/* Clean ink dot (no checkbox clutter — crossing out is enough) */}
        <button
          type="button"
          onClick={() =>
            void onToggleStatus(goal.id, isCompleted ? "active" : "completed")
          }
          aria-label={isCompleted ? "Un-cross goal" : "Cross off goal"}
          className="mt-2.5 h-2 w-2 shrink-0 rounded-full bg-ink/45 transition-transform hover:scale-125 hover:bg-ink"
        />

        {/* Goal text + optional note */}
        <div
          className="min-w-0 flex-1 cursor-pointer"
          onClick={() =>
            void onToggleStatus(goal.id, isCompleted ? "active" : "completed")
          }
          onDoubleClick={(e) => {
            e.stopPropagation();
            setEditing(true);
          }}
        >
          <p
            className={`text-xl leading-snug break-words ${
              isAbandoned
                ? "goal-abandoned"
                : isCompleted
                  ? "text-ink-muted line-through decoration-ink/60 decoration-[1.75px]"
                  : "text-ink"
            }`}
          >
            {goal.title}
          </p>
          {goal.notes && (
            <p className="mt-0.5 text-base leading-snug text-ink-muted">
              {goal.notes}
            </p>
          )}
        </div>

        {/* Quiet hover actions button */}
        <div className="relative shrink-0">
          <button
            type="button"
            aria-label="Goal options"
            onClick={() => {
              setContextPos(null);
              setMenuOpen((prev) => !prev);
            }}
            className={`flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted transition-opacity hover:bg-paper hover:text-ink ${
              menuOpen
                ? "bg-paper text-ink opacity-100"
                : "opacity-0 group-hover:opacity-100 focus:opacity-100"
            }`}
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div ref={menuRef} className="absolute top-8 right-0 z-30">
              {renderMenu()}
            </div>
          )}
        </div>
      </div>

      {/* Lightweight inline reschedule bar */}
      {rescheduling && (
        <div className="mt-2 ml-8 rounded-xl border border-paper-edge bg-white/90 p-3 text-base shadow-xs">
          <p className="mb-2 text-sm text-ink-muted">Move to another time:</p>

          {goal.level === "monthly" && (
            <div className="flex flex-wrap items-center gap-1.5">
              {MONTH_SHORT.map((label, idx) => {
                const m = idx + 1;
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setNextMonth(m)}
                    className={`rounded-lg px-2.5 py-1 text-sm transition-colors ${
                      nextMonth === m
                        ? "bg-ink text-paper"
                        : "bg-paper-warm text-ink hover:bg-paper-edge/60"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}

          {goal.level === "weekly" && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={nextMonth}
                onChange={(e) => setNextMonth(Number(e.target.value))}
                className="rounded-lg border border-paper-edge bg-paper px-2.5 py-1 text-base text-ink"
              >
                {MONTH_NAMES.map((name, idx) => (
                  <option key={name} value={idx + 1}>
                    {name}
                  </option>
                ))}
              </select>
              <select
                value={nextWeek}
                onChange={(e) => setNextWeek(Number(e.target.value))}
                className="rounded-lg border border-paper-edge bg-paper px-2.5 py-1 text-base text-ink"
              >
                {getMonthWeeks(activeYear, nextMonth).map((w) => (
                  <option key={w.week} value={w.week}>
                    {w.label} ({w.rangeLabel})
                  </option>
                ))}
              </select>
            </div>
          )}

          {goal.level === "daily" && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={nextDate}
                onChange={(e) => setNextDate(e.target.value)}
                className="rounded-lg border border-paper-edge bg-paper px-2.5 py-1 text-base text-ink"
              />
              {goal.targetDate && (
                <button
                  type="button"
                  onClick={() => void handleMoveToTomorrow()}
                  className="rounded-lg border border-paper-edge bg-paper-warm px-2.5 py-1 text-sm text-ink hover:bg-paper"
                >
                  Move to next day
                </button>
              )}
            </div>
          )}

          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRescheduling(false)}
              className="rounded-lg px-3 py-1 text-sm text-ink-muted hover:bg-paper-warm"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleSaveReschedule()}
              className="rounded-lg bg-ink px-3.5 py-1 text-sm text-paper"
            >
              Move
            </button>
          </div>
        </div>
      )}

      {/* Right-click context menu */}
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
