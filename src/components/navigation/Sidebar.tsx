import { useEffect, useState } from "react";
import {
  ArchiveRestore,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  LayoutGrid,
  Plus,
  Settings,
  Sun,
  X,
} from "lucide-react";
import type { Category } from "../../types";
import { resolveTapeColor } from "../board/paperStyles";

export type SidebarActiveView =
  | "board"
  | "week"
  | "today"
  | "wrapped"
  | "settings"
  | "category";

interface SidebarProps {
  open: boolean;
  activeYear: number;
  activeView: SidebarActiveView;
  displayName?: string;
  categories: Category[];
  archivedCategories: Category[];
  selectedCategoryId: string | null;
  onClose: () => void;
  onGoBoard: () => void;
  onGoWeek: () => void;
  onGoToday: () => void;
  onGoWrapped: () => void;
  onGoSettings: () => void;
  onSelectCategory: (category: Category) => void;
  onAddCategory: () => void;
  onRestoreCategory: (id: string) => void;
}

export function Sidebar({
  open,
  activeYear,
  activeView,
  displayName,
  categories,
  archivedCategories,
  selectedCategoryId,
  onClose,
  onGoBoard,
  onGoWeek,
  onGoToday,
  onGoWrapped,
  onGoSettings,
  onSelectCategory,
  onAddCategory,
  onRestoreCategory,
}: SidebarProps) {
  const [showArchived, setShowArchived] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  return (
    <>
      {/* Gentle backdrop when sidebar is expanded */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`fixed inset-0 z-30 bg-ink/15 backdrop-blur-[1px] transition-opacity duration-200 ${
          open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
      />

      {/* Collapsible left journal drawer */}
      <aside
        aria-label="Journal Navigation"
        className={`paper-sidebar fixed top-0 left-0 z-40 flex h-full w-72 max-w-[82vw] flex-col transition-transform duration-250 ease-out ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between border-b border-paper-edge/80 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2.5">
              <span className="font-cursive text-3xl font-bold text-ink">
                Morrow
              </span>
              <span className="rounded-full bg-paper-warm border border-paper-edge px-2.5 py-0.5 text-sm text-ink-muted">
                {activeYear}
              </span>
            </div>
            {displayName && (
              <p className="truncate text-sm text-ink-muted">{displayName}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Collapse sidebar"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-paper-warm hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-5 py-4">
          {/* Calm primary views */}
          <div className="mb-5 space-y-1">
            <button
              type="button"
              onClick={() => {
                onGoBoard();
                onClose();
              }}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-lg transition-colors ${
                activeView === "board"
                  ? "bg-paper-warm font-semibold text-ink ring-1 ring-paper-edge"
                  : "text-ink/85 hover:bg-paper-warm/70 hover:text-ink"
              }`}
            >
              <LayoutGrid className="h-4 w-4 text-ink-muted" />
              <span>Pinboard</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onGoWeek();
                onClose();
              }}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-lg transition-colors ${
                activeView === "week"
                  ? "bg-paper-warm font-semibold text-ink ring-1 ring-paper-edge"
                  : "text-ink/85 hover:bg-paper-warm/70 hover:text-ink"
              }`}
            >
              <CalendarDays className="h-4 w-4 text-ink-muted" />
              <span>This Week</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onGoToday();
                onClose();
              }}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-lg transition-colors ${
                activeView === "today"
                  ? "bg-paper-warm font-semibold text-ink ring-1 ring-paper-edge"
                  : "text-ink/85 hover:bg-paper-warm/70 hover:text-ink"
              }`}
            >
              <Sun className="h-4 w-4 text-ink-muted" />
              <span>Today</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onGoWrapped();
                onClose();
              }}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-lg transition-colors ${
                activeView === "wrapped"
                  ? "bg-paper-warm font-semibold text-ink ring-1 ring-paper-edge"
                  : "text-ink/85 hover:bg-paper-warm/70 hover:text-ink"
              }`}
            >
              <BookOpen className="h-4 w-4 text-ink-muted" />
              <span>Wrapped · Progress</span>
            </button>
          </div>

          <div className="mb-3 flex items-center justify-between border-t border-paper-edge/70 pt-4">
            <h2 className="font-cursive text-3xl font-bold text-ink">
              Categories
            </h2>
            <button
              type="button"
              onClick={() => {
                onClose();
                onAddCategory();
              }}
              aria-label="New category"
              title="New category"
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-paper-edge bg-paper-warm text-ink-muted transition-colors hover:border-ink/30 hover:text-ink"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          {categories.length === 0 ? (
            <p className="pl-2 text-base text-ink-muted italic">
              No categories for {activeYear} yet.
            </p>
          ) : (
            <ul className="space-y-1 pl-1">
              {categories.map((cat, idx) => {
                const isLast = idx === categories.length - 1;
                const isSelected = selectedCategoryId === cat.id;
                const dotColor = resolveTapeColor(cat.paperStyle);

                return (
                  <li key={cat.id} className="relative flex items-center">
                    {/* Hand-drawn style tree connector echoing Excalidraw sidebar */}
                    <svg
                      aria-hidden="true"
                      width="24"
                      height="36"
                      viewBox="0 0 24 36"
                      className="shrink-0 text-ink/40"
                    >
                      <path
                        d={
                          isLast
                            ? "M 8 0 L 8 18 Q 8 22 13 22 L 22 22"
                            : "M 8 0 L 8 36 M 8 18 Q 8 22 13 22 L 22 22"
                        }
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                    </svg>

                    <button
                      type="button"
                      onClick={() => {
                        onSelectCategory(cat);
                        onClose();
                      }}
                      className={`group flex flex-1 items-center gap-2.5 rounded-xl px-3 py-1.5 text-left text-xl transition-colors ${
                        isSelected
                          ? "bg-paper-warm font-semibold text-ink ring-1 ring-paper-edge"
                          : "text-ink/85 hover:bg-paper-warm/70 hover:text-ink"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-ink/20"
                        style={{ backgroundColor: dotColor }}
                      />
                      <span className="truncate">{cat.name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <button
            type="button"
            onClick={() => {
              onClose();
              onAddCategory();
            }}
            className="mt-4 flex w-full items-center gap-2 rounded-xl border border-dashed border-paper-edge px-3.5 py-2 text-base text-ink-muted transition-colors hover:border-ink/35 hover:bg-paper-warm/70 hover:text-ink"
          >
            <Plus className="h-4 w-4" />
            <span>Add a category</span>
          </button>

          {/* Quiet archived list — only shown if there are archived categories */}
          {archivedCategories.length > 0 && (
            <div className="mt-7 border-t border-paper-edge/70 pt-4">
              <button
                type="button"
                onClick={() => setShowArchived((prev) => !prev)}
                className="flex w-full items-center gap-1.5 text-sm text-ink-muted hover:text-ink"
              >
                {showArchived ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
                <span>Archived ({archivedCategories.length})</span>
              </button>

              {showArchived && (
                <ul className="mt-2 space-y-1.5">
                  {archivedCategories.map((cat) => (
                    <li
                      key={cat.id}
                      className="flex items-center justify-between rounded-lg bg-paper-warm/60 px-3 py-1.5 text-base text-ink-muted"
                    >
                      <span className="truncate">{cat.name}</span>
                      <button
                        type="button"
                        onClick={() => onRestoreCategory(cat.id)}
                        title="Restore to board"
                        className="ml-2 flex items-center gap-1 rounded-md px-2 py-0.5 text-sm text-ink transition-colors hover:bg-paper"
                      >
                        <ArchiveRestore className="h-3.5 w-3.5" />
                        <span>Restore</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </nav>

        <div className="border-t border-paper-edge/70 px-4 py-3">
          <button
            type="button"
            onClick={() => {
              onGoSettings();
              onClose();
            }}
            className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-lg transition-colors ${
              activeView === "settings"
                ? "bg-paper-warm font-semibold text-ink ring-1 ring-paper-edge"
                : "text-ink/85 hover:bg-paper-warm/70 hover:text-ink"
            }`}
          >
            <Settings className="h-4 w-4 text-ink-muted" />
            <span>Settings &amp; Profile</span>
          </button>
        </div>
      </aside>
    </>
  );
}
