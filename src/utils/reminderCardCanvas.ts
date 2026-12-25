import type { AppSettings, Goal } from "../types";
import { MONTH_NAMES, toIsoDate, weekOfMonthFromDay } from "./calendar";

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return `rgba(165, 216, 255, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawMiniBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  template: string,
  tint: string,
) {
  if (template === "dots") {
    ctx.fillStyle = "#faf7f2";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = hexToRgba(tint, 0.72);
    for (let y = 16; y < height; y += 22) {
      for (let x = 16; x < width; x += 22) {
        ctx.beginPath();
        ctx.arc(x, y, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return;
  }

  if (template === "lined") {
    ctx.fillStyle = "#fcfaf5";
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = hexToRgba(tint, 0.52);
    ctx.lineWidth = 1.2;
    for (let y = 26; y < height; y += 26) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    return;
  }

  if (template === "linen") {
    ctx.fillStyle = "#faf6ef";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = hexToRgba(tint, 0.18);
    ctx.fillRect(0, 0, width, height);
    return;
  }

  if (template === "floral") {
    ctx.fillStyle = "#fdfaf6";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = hexToRgba(tint, 0.24);
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = "rgba(91, 76, 66, 0.16)";
    ctx.lineWidth = 1.2;
    for (let y = 36; y < height + 40; y += 84) {
      for (let x = 36; x < width + 40; x += 84) {
        for (const [ox, oy, r] of [
          [0, 0, 5],
          [42, 42, 4],
        ] as const) {
          const cx = x + ox;
          const cy = y + oy;
          for (let a = 0; a < 5; a++) {
            const ang = (a * Math.PI * 2) / 5;
            ctx.beginPath();
            ctx.arc(
              cx + Math.cos(ang) * (r + 2),
              cy + Math.sin(ang) * (r + 2),
              r,
              0,
              Math.PI * 2,
            );
            ctx.stroke();
          }
        }
      }
    }
    return;
  }

  if (template === "grid") {
    ctx.fillStyle = "#f5f7fa";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = hexToRgba(tint, 0.08);
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = hexToRgba(tint, 0.22);
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    return;
  }

  if (template === "slate") {
    ctx.fillStyle = "#22272e";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = hexToRgba(tint, 0.2);
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
    for (let y = 14; y < height; y += 20) {
      for (let x = 14; x < width; x += 20) {
        ctx.beginPath();
        ctx.arc(x, y, 1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return;
  }

  if (template === "wood") {
    ctx.fillStyle = "#4b382a";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = hexToRgba(tint, 0.22);
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = "rgba(255, 232, 200, 0.08)";
    ctx.lineWidth = 2;
    for (let y = 10; y < height; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    return;
  }

  // Default: gingham
  ctx.fillStyle = "#fdfbf7";
  ctx.fillRect(0, 0, width, height);
  const stripe = 26;
  ctx.fillStyle = hexToRgba(tint, 0.36);
  for (let x = 0; x < width; x += stripe * 2) {
    ctx.fillRect(x, 0, stripe, height);
  }
  for (let y = 0; y < height; y += stripe * 2) {
    ctx.fillRect(0, y, width, stripe);
  }
}

function truncateLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 4 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out.trimEnd()}…`;
}

export interface ReminderCardInput {
  mode: "today" | "week";
  settings: AppSettings;
  goals: Goal[];
  referenceDate?: Date;
}

/**
 * Renders a 728x360 Windows Toast hero picture card showing today's tasks
 * or this week's goals in Morrow's paper-notepad style (100% offline).
 */
export function renderReminderCardDataUrl({
  mode,
  settings,
  goals,
  referenceDate,
}: ReminderCardInput): string {
  const width = 728;
  const height = 360;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize reminder card canvas.");
  }

  const now = referenceDate ?? new Date();
  const template = settings.backgroundTemplate || "gingham";
  const tint = settings.templateColors[template] ?? "#a5d8ff";
  const useCleanFont = settings.fontMode === "readable";
  const headingFont = useCleanFont
    ? "700 30px 'Nunito', 'Segoe UI', sans-serif"
    : "700 36px 'Caveat', 'Segoe Script', cursive";
  const bodyFont = useCleanFont
    ? "400 20px 'Nunito', 'Segoe UI', sans-serif"
    : "400 24px 'Patrick Hand', 'Segoe UI', sans-serif";
  const metaFont = useCleanFont
    ? "600 14px 'Nunito', 'Segoe UI', sans-serif"
    : "400 18px 'Patrick Hand', 'Segoe UI', sans-serif";

  // 1. User's chosen board background
  drawMiniBackground(ctx, width, height, template, tint);

  // 2. Centered warm cotton paper card (straight, crisp edge)
  const padX = 34;
  const padY = 24;
  const cardW = width - padX * 2;
  const cardH = height - padY * 2;

  ctx.save();
  ctx.shadowColor = "rgba(44, 38, 34, 0.20)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  drawRoundedRect(ctx, padX, padY, cardW, cardH, 16);
  ctx.fillStyle = "#faf6ef";
  ctx.fill();
  ctx.restore();

  drawRoundedRect(ctx, padX, padY, cardW, cardH, 16);
  ctx.strokeStyle = "#dfd5c5";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Subtle horizontal ruled lines across the card interior
  ctx.strokeStyle = "rgba(180, 168, 152, 0.26)";
  ctx.lineWidth = 1;
  for (let y = padY + 94; y < padY + cardH - 18; y += 38) {
    ctx.beginPath();
    ctx.moveTo(padX + 26, y);
    ctx.lineTo(padX + cardW - 26, y);
    ctx.stroke();
  }

  // 3. Header (date or week label + Morrow signature)
  const monthName = MONTH_NAMES[now.getMonth()] ?? "";
  const shortMonth = monthName.slice(0, 3);
  const weekday = now.toLocaleDateString("en-US", { weekday: "short" });
  const wom = weekOfMonthFromDay(now.getDate());

  const titleText =
    mode === "today"
      ? `Today's Tasks · ${weekday}, ${shortMonth} ${now.getDate()}`
      : `This Week · ${shortMonth} Week ${wom}`;

  const activeGoals = goals.filter((g) => g.status === "active");
  const doneGoals = goals.filter((g) => g.status === "completed");
  const visibleGoals = [...activeGoals, ...doneGoals];

  ctx.fillStyle = "#2c2622";
  ctx.font = headingFont;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(titleText, padX + 28, padY + 54);

  // Subtle right-hand badge ("Morrow" + count)
  const countBadge =
    activeGoals.length > 0
      ? `${activeGoals.length} left · Morrow`
      : "Morrow";
  ctx.fillStyle = "#7d7268";
  ctx.font = metaFont;
  const badgeW = ctx.measureText(countBadge).width;
  ctx.fillText(countBadge, padX + cardW - 28 - badgeW, padY + 48);

  // Divider under header
  ctx.strokeStyle = "#e3d9c9";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX + 26, padY + 70);
  ctx.lineTo(padX + cardW - 26, padY + 70);
  ctx.stroke();

  // 4. Task/Goal lines (max 5 visible, straight ink dot + pen strikethrough for done)
  const maxVisible = 5;
  const maxTextW = cardW - 86;

  if (visibleGoals.length === 0) {
    ctx.fillStyle = "#8a7f74";
    ctx.font = bodyFont;
    const emptyText =
      mode === "today"
        ? "No daily tasks pinned for today yet — open Morrow to jot a few steps."
        : "No weekly goals pinned for this week yet — open Morrow to plan your week.";
    ctx.fillText(truncateLine(ctx, emptyText, maxTextW + 20), padX + 30, padY + 132);
  } else {
    const shown = visibleGoals.slice(0, maxVisible);
    let y = padY + 116;

    for (const goal of shown) {
      const isDone = goal.status === "completed";

      // Small ink dot (no checkmarks!)
      ctx.beginPath();
      ctx.arc(padX + 38, y - 7, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = isDone ? "#b6aba0" : "#5e534a";
      ctx.fill();

      ctx.font = bodyFont;
      ctx.fillStyle = isDone ? "#9b9085" : "#2c2622";
      const line = truncateLine(ctx, goal.title.trim(), maxTextW);
      ctx.fillText(line, padX + 54, y);

      if (isDone) {
        const lineW = ctx.measureText(line).width;
        ctx.strokeStyle = "rgba(96, 86, 78, 0.65)";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(padX + 52, y - 7);
        ctx.lineTo(padX + 56 + lineW, y - 8);
        ctx.stroke();
      }

      y += 38;
    }

    const overflow = visibleGoals.length - shown.length;
    if (overflow > 0) {
      ctx.font = metaFont;
      ctx.fillStyle = "#7d7268";
      ctx.fillText(`+ ${overflow} more in Morrow…`, padX + 54, padY + cardH - 18);
    }
  }

  return canvas.toDataURL("image/png");
}

/**
 * Convenience helper to pick today's daily tasks or this week's weekly goals
 * from a year's goal list (falling back to weekly goals on "today" if none exist yet).
 */
export function selectGoalsForReminder(
  mode: "today" | "week",
  yearGoals: Goal[],
  referenceDate?: Date,
): Goal[] {
  const now = referenceDate ?? new Date();
  const month = now.getMonth() + 1;
  const iso = toIsoDate(now.getFullYear(), month, now.getDate());
  const wom = weekOfMonthFromDay(now.getDate());

  if (mode === "week") {
    return yearGoals.filter(
      (g) =>
        g.level === "weekly" &&
        g.targetMonth === month &&
        g.targetWeek === wom &&
        g.status !== "abandoned",
    );
  }

  const todayDaily = yearGoals.filter(
    (g) =>
      g.level === "daily" &&
      g.targetDate === iso &&
      g.status !== "abandoned",
  );
  if (todayDaily.length > 0) return todayDaily;

  // Helpful fallback: if no daily tasks exist yet for today, show this week's active goals
  return yearGoals.filter(
    (g) =>
      g.level === "weekly" &&
      g.targetMonth === month &&
      g.targetWeek === wom &&
      g.status === "active",
  );
}
