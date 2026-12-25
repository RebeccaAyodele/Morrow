import { useEffect, useRef, useState } from "react";
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import type { CategoryProgress } from "../../hooks/useMorrowBoard";
import type { Category, Goal, GoalStatus } from "../../types";
import { PaperBlankLine, PaperGoalLine } from "../goals/PaperGoalLine";
import { resolveTapeColor } from "./paperStyles";

interface CategoryCardProps {
  category: Category;
  activeYear: number;
  aiEnabled: boolean;
  index: number;
  totalCount: number;
  yearlyGoals: Goal[];
  progress?: CategoryProgress;
  isSelected: boolean;
  onOpenMonths: (category: Category) => void;
  onAddYearlyGoal: (categoryId: string, title: string) => Promise<void>;
  onToggleGoalStatus: (id: string, status: GoalStatus) => Promise<void>;
  onEditGoal: (id: string, title: string, notes: string) => Promise<void>;
  onDeleteGoal: (id: string) => Promise<void>;
  onEdit: (category: Category) => void;
  onMove: (id: string, direction: "left" | "right") => void;
  onArchive: (id: string) => void;
  onRequestDelete: (category: Category) => void;
}

export function CategoryCard({
  category,
  activeYear,
  aiEnabled,
  index,
  totalCount,
  yearlyGoals,
  progress,
  isSelected,
  onOpenMonths,
  onAddYearlyGoal,
  onToggleGoalStatus,
  onEditGoal,
  onDeleteGoal,
  onEdit,
  onMove,
  onArchive,
  onRequestDelete,
}: CategoryCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [contextPos, setContextPos] = useState<{ x: number; y: number } | null>(
    null,
  );
  const menuRef = useRef<HTMLDivElement>(null);

  const tapeColor = resolveTapeColor(category.paperStyle);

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

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    setMenuOpen(false);
    setContextPos({ x: e.clientX, y: e.clientY });
  };

  const renderMenuItems = () => (
    <div className="paper-card w-44 rounded-xl p-1.5 text-base shadow-lg">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setMenuOpen(false);
          setContextPos(null);
          onOpenMonths(category);
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-ink hover:bg-paper-warm"
      >
        <ChevronRight className="h-3.5 w-3.5 text-ink-muted" />
        <span>Open months</span>
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setMenuOpen(false);
          setContextPos(null);
          onEdit(category);
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-ink hover:bg-paper-warm"
      >
        <Pencil className="h-3.5 w-3.5 text-ink-muted" />
        <span>Edit page</span>
      </button>

      {index > 0 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen(false);
            setContextPos(null);
            onMove(category.id, "left");
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-ink hover:bg-paper-warm"
        >
          <ArrowLeft className="h-3.5 w-3.5 text-ink-muted" />
          <span>Move earlier</span>
        </button>
      )}

      {index < totalCount - 1 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen(false);
            setContextPos(null);
            onMove(category.id, "right");
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-ink hover:bg-paper-warm"
        >
          <ArrowRight className="h-3.5 w-3.5 text-ink-muted" />
          <span>Move later</span>
        </button>
      )}

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setMenuOpen(false);
          setContextPos(null);
          onArchive(category.id);
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-ink hover:bg-paper-warm"
      >
        <Archive className="h-3.5 w-3.5 text-ink-muted" />
        <span>Archive</span>
      </button>

      <div className="my-1 border-t border-paper-edge/70" />

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setMenuOpen(false);
          setContextPos(null);
          onRequestDelete(category);
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-red-700 hover:bg-red-50"
      >
        <Trash2 className="h-3.5 w-3.5" />
        <span>Delete</span>
      </button>
    </div>
  );

  return (
    <>
      <article
        data-no-pan="true"
        onContextMenu={handleContextMenu}
        className={`paper-card paper-card-interactive animate-paper-in group relative flex min-h-[330px] w-[380px] flex-col rounded-t-2xl rounded-b-lg px-7 pt-8 pb-6 ${
          isSelected ? "ring-2 ring-ink/35" : ""
        }`}
      >
        {/* Straight translucent dotted washi tape strip at top center */}
        <div
          aria-hidden="true"
          style={{ "--tape-color": tapeColor } as React.CSSProperties}
          className="paper-tape pointer-events-none absolute -top-3.5 left-1/2 h-7 w-28 -translate-x-1/2 rounded-[3px]"
        />

        {/* Quiet hover menu button */}
        <div
          className="absolute top-3 right-3 z-10"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            aria-label={`Options for ${category.name}`}
            onClick={() => {
              setContextPos(null);
              setMenuOpen((prev) => !prev);
            }}
            className={`flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted transition-opacity hover:bg-paper-warm hover:text-ink ${
              menuOpen
                ? "bg-paper-warm text-ink opacity-100"
                : "opacity-0 group-hover:opacity-100 focus:opacity-100"
            }`}
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div ref={menuRef} className="absolute top-8 right-0 z-20">
              {renderMenuItems()}
            </div>
          )}
        </div>

        {/* Clickable header zooms the board into this Category's Monthly Board */}
        <button
          type="button"
          onClick={() => onOpenMonths(category)}
          title="Click to open this category's monthly board"
          className="pr-6 text-left transition-opacity hover:opacity-80"
        >
          <h3 className="font-cursive text-4xl leading-tight font-bold text-ink">
            {category.name}
          </h3>
          {category.description && (
            <p className="mt-0.5 line-clamp-2 text-sm leading-snug text-ink-muted">
              {category.description}
            </p>
          )}
        </button>

        {/* Direct-on-paper ruled Yearly Resolutions */}
        <div className="paper-ruled-lines mt-3 flex-1 pt-0.5">
          {yearlyGoals.map((goal) => (
            <PaperGoalLine
              key={goal.id}
              goal={goal}
              activeYear={activeYear}
              onToggleStatus={onToggleGoalStatus}
              onEdit={onEditGoal}
              onDelete={onDeleteGoal}
            />
          ))}

          <PaperBlankLine
            placeholder="Write a resolution…"
            onAdd={(title) => onAddYearlyGoal(category.id, title)}
            autocomplete={{
              enabled: aiEnabled,
              categoryName: category.name,
              categoryDescription: category.description,
              targetLevel: "yearly",
              periodLabel: `${activeYear}`,
              parentContext: [],
              existingItems: yearlyGoals.map((g) => g.title),
            }}
          />
        </div>

        {/* Quiet card footer: progress ribbon + zoom-in trigger */}
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-paper-edge/60 pt-2.5">
          {progress && progress.total > 0 ? (
            <div className="flex flex-1 items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-paper-warm">
                <div
                  style={{
                    width: `${Math.round((progress.completed / progress.total) * 100)}%`,
                    backgroundColor: tapeColor,
                  }}
                  className="h-full rounded-full transition-all duration-300"
                />
              </div>
              <span className="text-xs text-ink-muted">
                {progress.completed}/{progress.total}
              </span>
            </div>
          ) : (
            <span className="text-xs text-ink-faint">{activeYear}</span>
          )}

          <button
            type="button"
            onClick={() => onOpenMonths(category)}
            className="inline-flex shrink-0 items-center gap-0.5 rounded-lg px-2 py-0.5 text-sm text-ink-muted transition-colors hover:bg-paper-warm hover:text-ink"
          >
            <span>Months</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Subtle torn-paper bottom edge accent */}
        <svg
          aria-hidden="true"
          viewBox="0 0 240 10"
          preserveAspectRatio="none"
          className="pointer-events-none absolute right-2 -bottom-[7px] left-2 h-2.5 w-[calc(100%-16px)] text-[#faf6ef] drop-shadow-[0_2px_1px_rgba(170,154,130,0.35)]"
        >
          <path
            d="M0,0 L240,0 L240,4 L228,8 L214,3 L200,8 L186,4 L170,9 L155,3 L140,8 L126,4 L110,9 L95,3 L80,8 L66,4 L50,8 L36,3 L20,8 L8,4 L0,7 Z"
            fill="currentColor"
          />
        </svg>
      </article>

      {/* Right-click context menu */}
      {contextPos && (
        <div
          ref={menuRef}
          style={{ top: contextPos.y, left: contextPos.x }}
          className="fixed z-50"
          onClick={(e) => e.stopPropagation()}
        >
          {renderMenuItems()}
        </div>
      )}
    </>
  );
}
