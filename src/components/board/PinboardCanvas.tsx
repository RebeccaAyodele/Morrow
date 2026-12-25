import { useCallback, useEffect, useRef, useState } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";

interface PinboardCanvasProps {
  /** Key that resets pan/zoom gently when switching board levels */
  resetKey: string;
  children: React.ReactNode;
  onContextMenu?: (e: React.MouseEvent) => void;
}

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 2.0;
const DEFAULT_ZOOM = 0.88;
const STAGE_WIDTH = 1440;

function clamp(val: number, min: number, max: number) {
  return Math.max(min, Math.min(max, val));
}

/**
 * Figma-style bounded pinboard canvas tuned for Windows WebView2 laptops & mice:
 * - Two-finger trackpad pinch, Ctrl+Scroll, Alt+Scroll, or 2-finger touch pinch zooms smoothly (25%–200%)
 * - Two-finger trackpad scroll (up/down/left/right) or click & drag pans smoothly in 2D
 * - Soft boundaries keep the board spacious without ever drifting into infinity
 */
export function PinboardCanvas({
  resetKey,
  children,
  onContextMenu,
}: PinboardCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;

  const dragStartRef = useRef<{
    clientX: number;
    clientY: number;
    panX: number;
    panY: number;
  } | null>(null);

  // Track active multi-touch pointers for raw 2-finger pinch fallback
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(
    new Map(),
  );
  const lastPinchDistRef = useRef<number | null>(null);

  const clampPan = useCallback((x: number, y: number, currentZoom: number) => {
    const limitX = 860 * currentZoom + 320;
    const limitY = 780 * currentZoom + 320;
    return {
      x: clamp(x, -limitX, limitX),
      y: clamp(y, -limitY, limitY),
    };
  }, []);

  const zoomAroundClientPoint = useCallback(
    (factor: number, clientX: number, clientY: number) => {
      const el = containerRef.current;
      if (!el) return;
      const prevZoom = zoomRef.current;
      const nextZoom = clamp(
        Number((prevZoom * factor).toFixed(3)),
        MIN_ZOOM,
        MAX_ZOOM,
      );
      if (nextZoom === prevZoom) return;

      const rect = el.getBoundingClientRect();
      const pointerX = clientX - (rect.left + rect.width / 2);
      const pointerY = clientY - rect.top;

      const ratio = nextZoom / prevZoom;
      const prevPan = panRef.current;
      const nextX = pointerX - (pointerX - prevPan.x) * ratio;
      const nextY = pointerY - (pointerY - prevPan.y) * ratio;

      setZoom(nextZoom);
      setPan(clampPan(nextX, nextY, nextZoom));
    },
    [clampPan],
  );

  // Reset gently when navigating to a new board level
  useEffect(() => {
    setZoom(DEFAULT_ZOOM);
    setPan({ x: 0, y: 0 });
  }, [resetKey]);

  // Keyboard zoom shortcuts (Ctrl/Cmd + =, -, 0)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        const next = clamp(
          Number((zoomRef.current + 0.12).toFixed(2)),
          MIN_ZOOM,
          MAX_ZOOM,
        );
        setZoom(next);
        setPan((p) => clampPan(p.x, p.y, next));
      } else if (e.key === "-") {
        e.preventDefault();
        const next = clamp(
          Number((zoomRef.current - 0.12).toFixed(2)),
          MIN_ZOOM,
          MAX_ZOOM,
        );
        setZoom(next);
        setPan((p) => clampPan(p.x, p.y, next));
      } else if (e.key === "0") {
        e.preventDefault();
        setZoom(DEFAULT_ZOOM);
        setPan({ x: 0, y: 0 });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clampPan]);

  // Capture-phase window wheel listener so Windows WebView2 never swallows trackpad pinch
  useEffect(() => {
    const handleWheel = (e: WheelEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const target = e.target as Node | null;
      if (!target || !el.contains(target)) return;

      e.preventDefault();

      // Normalize delta across pixel / line / page wheel modes
      const scale =
        e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1;
      const dy = e.deltaY * scale;
      const dx = e.deltaX * scale;

      // Trackpad two-finger pinch (ctrlKey), Ctrl+Wheel, Meta+Wheel, or Alt+Wheel -> ZOOM
      if (e.ctrlKey || e.metaKey || e.altKey) {
        const clampedDy = clamp(dy, -140, 140);
        const factor = Math.exp(-clampedDy * 0.012);
        zoomAroundClientPoint(factor, e.clientX, e.clientY);
      } else {
        // Two-finger trackpad scroll (left/right/up/down) -> smooth 2D PAN
        const prevPan = panRef.current;
        setPan(clampPan(prevPan.x - dx, prevPan.y - dy, zoomRef.current));
      }
    };

    window.addEventListener("wheel", handleWheel, {
      passive: false,
      capture: true,
    });
    return () =>
      window.removeEventListener("wheel", handleWheel, { capture: true });
  }, [clampPan, zoomAroundClientPoint]);

  // Multi-touch PointerEvent pinch fallback + mouse drag panning
  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") {
      activePointersRef.current.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
      });
      if (activePointersRef.current.size === 2) {
        const pts = Array.from(activePointersRef.current.values());
        lastPinchDistRef.current = Math.hypot(
          pts[1].x - pts[0].x,
          pts[1].y - pts[0].y,
        );
        setDragging(false);
        return;
      }
    }

    const isMiddle = e.button === 1;
    if (e.button !== 0 && !isMiddle) return;

    if (!isMiddle) {
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          "button, input, textarea, select, a, [data-no-pan='true']",
        )
      ) {
        return;
      }
    } else {
      e.preventDefault();
    }

    setDragging(true);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: panRef.current.x,
      panY: panRef.current.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === "touch" && activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
      });
      if (activePointersRef.current.size === 2) {
        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const prevDist = lastPinchDistRef.current;
        if (prevDist && prevDist > 10 && dist > 10) {
          const midX = (pts[0].x + pts[1].x) / 2;
          const midY = (pts[0].y + pts[1].y) / 2;
          zoomAroundClientPoint(dist / prevDist, midX, midY);
        }
        lastPinchDistRef.current = dist;
      }
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.delete(e.pointerId);
      if (activePointersRef.current.size < 2) {
        lastPinchDistRef.current = null;
      }
    }
  };

  useEffect(() => {
    if (!dragging) return;
    const handleMove = (e: MouseEvent) => {
      const start = dragStartRef.current;
      if (!start) return;
      const dx = e.clientX - start.clientX;
      const dy = e.clientY - start.clientY;
      setPan(clampPan(start.panX + dx, start.panY + dy, zoomRef.current));
    };
    const handleUp = () => {
      setDragging(false);
      dragStartRef.current = null;
    };
    window.addEventListener("mousemove", handleMove);
    window.addEventListener("mouseup", handleUp);
    return () => {
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleUp);
    };
  }, [dragging, clampPan]);

  const adjustZoom = (delta: number) => {
    const prev = zoomRef.current;
    const next = clamp(Number((prev + delta).toFixed(2)), MIN_ZOOM, MAX_ZOOM);
    setZoom(next);
    setPan((p) => clampPan(p.x, p.y, next));
  };

  const resetView = () => {
    setZoom(DEFAULT_ZOOM);
    setPan({ x: 0, y: 0 });
  };

  return (
    <div
      ref={containerRef}
      style={{ touchAction: "none" }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      onContextMenu={onContextMenu}
      className={`relative flex-1 overflow-hidden select-none ${
        dragging ? "cursor-grabbing" : "cursor-grab"
      }`}
    >
      {/* Mathematically dead-centered bounded pinboard stage */}
      <div
        style={{
          width: `${STAGE_WIDTH}px`,
          marginLeft: `-${STAGE_WIDTH / 2}px`,
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
          transformOrigin: "center top",
        }}
        className="absolute top-0 left-1/2 flex min-h-[1200px] flex-col items-center px-16 pt-8 pb-36 will-change-transform"
      >
        {children}
      </div>

      {/* Quiet floating zoom pill */}
      <div
        data-no-pan="true"
        className="paper-card fixed right-5 bottom-5 z-20 flex items-center gap-1 rounded-full px-2 py-1 text-sm text-ink-muted shadow-md"
      >
        <button
          type="button"
          onClick={() => adjustZoom(-0.15)}
          aria-label="Zoom out"
          title="Zoom out (Pinch, Ctrl + Scroll, or Alt + Scroll)"
          className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-paper-warm hover:text-ink"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={resetView}
          title="Reset view (Ctrl + 0)"
          className="min-w-[46px] rounded-full px-1.5 py-0.5 text-center font-medium text-ink hover:bg-paper-warm"
        >
          {Math.round(zoom * 100)}%
        </button>

        <button
          type="button"
          onClick={() => adjustZoom(0.15)}
          aria-label="Zoom in"
          title="Zoom in (Pinch, Ctrl + Scroll, or Alt + Scroll)"
          className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-paper-warm hover:text-ink"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>

        {(pan.x !== 0 || pan.y !== 0 || zoom !== DEFAULT_ZOOM) && (
          <button
            type="button"
            onClick={resetView}
            aria-label="Re-center board"
            title="Re-center board (Ctrl + 0)"
            className="ml-0.5 flex h-7 w-7 items-center justify-center rounded-full border-l border-paper-edge pl-1 hover:bg-paper-warm hover:text-ink"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
