import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";

export interface TourStep {
  /** CSS selector (e.g. '[data-tour="add-category"]') or null for a centered welcome card */
  targetSelector: string | null;
  title: string;
  body: string;
  hint?: string;
}

interface SpotlightTourProps {
  open: boolean;
  steps: TourStep[];
  onFinish: () => void;
}

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const PAD = 6;
const EDGE_MARGIN = 14;

/**
 * Calm, journal-styled interactive spotlight walkthrough (coachmark tour).
 * Dims the rest of the interface with a translucent overlay while keeping the active
 * UI control brightly illuminated inside a crisp cutout, paired with a warm paper tip card
 * that always clamps safely inside both small phone screens and desktop windows.
 */
export function SpotlightTour({ open, steps, onFinish }: SpotlightTourProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [targetRect, setTargetRect] = useState<Rect | null>(null);
  const [cardHeight, setCardHeight] = useState(230);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) setStepIdx(0);
  }, [open]);

  const current = steps[stepIdx] ?? null;

  const measureAll = useCallback(() => {
    if (!open) return;

    if (cardRef.current) {
      const ch = cardRef.current.getBoundingClientRect().height;
      if (ch > 0) setCardHeight(ch);
    }

    if (!current?.targetSelector) {
      setTargetRect(null);
      return;
    }

    const el = document.querySelector<HTMLElement>(current.targetSelector);
    if (!el) {
      setTargetRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) {
      setTargetRect(null);
      return;
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const top = Math.max(4, r.top - PAD);
    const left = Math.max(4, r.left - PAD);
    const width = Math.min(vw - left - 4, r.width + PAD * 2);
    const height = Math.min(vh - top - 4, r.height + PAD * 2);
    setTargetRect({ top, left, width, height });
  }, [open, current?.targetSelector]);

  useLayoutEffect(() => {
    measureAll();
    const t1 = window.setTimeout(measureAll, 80);
    const t2 = window.setTimeout(measureAll, 240);
    window.addEventListener("resize", measureAll);
    window.addEventListener("scroll", measureAll, true);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("resize", measureAll);
      window.removeEventListener("scroll", measureAll, true);
    };
  }, [measureAll, stepIdx]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onFinish();
      } else if (e.key === "ArrowRight" || e.key === "Enter") {
        e.preventDefault();
        if (stepIdx >= steps.length - 1) onFinish();
        else setStepIdx((i) => i + 1);
      } else if (e.key === "ArrowLeft" && stepIdx > 0) {
        e.preventDefault();
        setStepIdx((i) => i - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, stepIdx, steps.length, onFinish]);

  if (!open || !current) return null;

  const isFirst = stepIdx === 0;
  const isLast = stepIdx === steps.length - 1;

  // Always keep the tooltip card 100% inside the visible viewport on every phone & desktop size
  const computeCardStyle = (): React.CSSProperties => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardW = Math.min(340, vw - EDGE_MARGIN * 2);
    const safeH = Math.min(cardHeight, vh - EDGE_MARGIN * 2);

    if (!targetRect) {
      return {
        top: `${Math.max(EDGE_MARGIN, Math.round((vh - safeH) / 2))}px`,
        left: `${Math.max(EDGE_MARGIN, Math.round((vw - cardW) / 2))}px`,
        width: `${cardW}px`,
      };
    }

    const spaceBelow = vh - (targetRect.top + targetRect.height) - EDGE_MARGIN;
    const spaceAbove = targetRect.top - EDGE_MARGIN;
    const needed = safeH + 16;

    let top: number;
    if (spaceBelow >= needed) {
      top = targetRect.top + targetRect.height + 12;
    } else if (spaceAbove >= needed) {
      top = targetRect.top - safeH - 12;
    } else {
      // Target fills most of the screen (e.g. full mobile notebook page): float cleanly centered inside viewport
      top = Math.round((vh - safeH) / 2);
    }

    // Strict final vertical & horizontal clamping so buttons can NEVER be clipped off-screen
    top = Math.max(EDGE_MARGIN, Math.min(vh - safeH - EDGE_MARGIN, top));

    const idealLeft =
      vw < 500
        ? Math.round((vw - cardW) / 2)
        : Math.round(targetRect.left + targetRect.width / 2 - cardW / 2);
    const left = Math.max(
      EDGE_MARGIN,
      Math.min(vw - cardW - EDGE_MARGIN, idealLeft),
    );

    return {
      top: `${top}px`,
      left: `${left}px`,
      width: `${cardW}px`,
    };
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Morrow quick tour"
      className="fixed inset-0 z-[100]"
    >
      {/* Dimmed backdrop with bright spotlight cutout around the highlighted target */}
      {targetRect ? (
        <>
          <div className="fixed inset-0" onClick={(e) => e.stopPropagation()} />
          <div
            aria-hidden="true"
            style={{
              top: `${targetRect.top}px`,
              left: `${targetRect.left}px`,
              width: `${targetRect.width}px`,
              height: `${targetRect.height}px`,
              boxShadow: "0 0 0 9999px rgba(26, 22, 18, 0.56)",
            }}
            className="pointer-events-none fixed rounded-2xl ring-2 ring-paper/90 transition-all duration-300 ease-out"
          />
        </>
      ) : (
        <div
          aria-hidden="true"
          className="fixed inset-0 bg-[#1a1612]/55 backdrop-blur-[1.5px] transition-opacity duration-200"
        />
      )}

      {/* Tactile off-white paper tooltip card */}
      <div
        ref={cardRef}
        style={computeCardStyle()}
        className="paper-card animate-paper-in font-clean fixed z-[101] max-h-[calc(100dvh-28px)] overflow-y-auto rounded-2xl p-4 shadow-2xl transition-all duration-300 sm:p-5"
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="rounded-full border border-paper-edge bg-paper-warm px-2.5 py-0.5 text-[11px] font-semibold text-ink-muted">
            Step {stepIdx + 1} of {steps.length}
          </span>
          <button
            type="button"
            onClick={onFinish}
            aria-label="Skip tour"
            className="flex h-7 w-7 items-center justify-center rounded-full text-ink-muted hover:bg-paper-warm hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h3 className="font-cursive text-3xl leading-tight font-bold text-ink">
          {current.title}
        </h3>

        <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
          {current.body}
        </p>

        {current.hint && (
          <p className="mt-2 rounded-xl border border-paper-edge/70 bg-paper-warm/70 px-3 py-1.5 text-xs text-ink">
            {current.hint}
          </p>
        )}

        <div className="mt-4 flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={onFinish}
            className="text-xs font-medium text-ink-muted hover:text-ink"
          >
            Skip tour
          </button>

          <div className="flex items-center gap-1.5">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-paper-edge bg-paper-warm px-3 py-1.5 text-xs font-semibold text-ink hover:bg-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (isLast) onFinish();
                else setStepIdx((i) => i + 1);
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-ink px-3.5 py-1.5 text-xs font-semibold text-paper hover:opacity-90"
            >
              <span>{isLast ? "Start journaling" : "Next"}</span>
              {!isLast && <ArrowRight className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export const DESKTOP_TOUR_STEPS: TourStep[] = [
  {
    targetSelector: null,
    title: "Welcome to Morrow",
    body: "Morrow is your calm, offline personal journal. Everything stays on your device, and you write directly on the paper just like a real notebook.",
    hint: "Let's take a 20-second look around.",
  },
  {
    targetSelector: '[data-tour="add-category"]',
    title: "1. Pin a Yearly Category",
    body: "Click here to create a Category card for a part of your life (like Health, Finance, or Career), then write your yearly resolutions straight onto the paper.",
    hint: "You can drag cards anywhere on your board, or click a card to open its 12 months.",
  },
  {
    targetSelector: '[data-tour="sidebar-toggle"]',
    title: "2. Open Your Journal Menu",
    body: "Open the sidebar anytime to jump to This Week, Today's single-sheet notepad, your Wrapped progress scrapbook, or any Category.",
  },
  {
    targetSelector: '[data-tour="year-switcher"]',
    title: "3. One Calm Year at a Time",
    body: "Switch between years anytime to review past resolutions or plan ahead. Once you add categories, you can also export your board as your Windows desktop wallpaper.",
  },
  {
    targetSelector: '[data-tour="settings-btn"]',
    title: "4. Themes, Reminders & Phone Sync",
    body: "Pick from 8 desk backgrounds, turn on local morning task notifications, or sync privately with your phone over local Wi-Fi.",
    hint: "You can replay this tour anytime from Settings.",
  },
];

export const MOBILE_TOUR_STEPS: TourStep[] = [
  {
    targetSelector: null,
    title: "Welcome to Morrow",
    body: "Your calm, offline pocket notebook. Every goal stays privately on your phone with no accounts or cloud tracking.",
    hint: "Here is how to get around in 3 quick steps.",
  },
  {
    targetSelector: '[data-tour="mobile-page"]',
    title: "1. Write & Swipe Like a Notebook",
    body: "Tap the blank line to write directly on the paper, tap any line to cross it off, and swipe left or right (or tap the curled corner) to flip pages.",
  },
  {
    targetSelector: '[data-tour="mobile-bottom-nav"]',
    title: "2. Today, Week, Year & Wrapped",
    body: "Tap Year to set your Yearly Categories and drill into Months, Week for your unified weekly goals and days, Today for today's notepad, and Wrapped for progress.",
  },
  {
    targetSelector: '[data-tour="mobile-settings-btn"]',
    title: "3. Themes & Local Wi-Fi Sync",
    body: "Change desk themes, set local reminders, or sync encrypted directly with Morrow on your laptop over home Wi-Fi.",
    hint: "You can replay this tour anytime from Settings.",
  },
];
