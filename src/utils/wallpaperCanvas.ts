import type { AppSettings, Category, Goal } from "../types";
import { resolveTapeColor } from "../components/board/paperStyles";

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

function drawBackground(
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
    for (let y = 20; y < height; y += 30) {
      for (let x = 20; x < width; x += 30) {
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return;
  }

  if (template === "lined") {
    ctx.fillStyle = "#fcfaf5";
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = hexToRgba(tint, 0.52);
    ctx.lineWidth = 1.5;
    for (let y = 36; y < height; y += 36) {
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
    ctx.fillStyle = hexToRgba(tint, 0.16);
    ctx.fillRect(0, 0, width, height);
    return;
  }

  if (template === "floral") {
    ctx.fillStyle = "#fdfaf6";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = hexToRgba(tint, 0.22);
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = "rgba(91, 76, 66, 0.16)";
    ctx.lineWidth = 1.6;
    for (let y = 55; y < height + 60; y += 130) {
      for (let x = 55; x < width + 60; x += 130) {
        for (const [ox, oy, r] of [
          [0, 0, 7],
          [65, 65, 6],
        ] as const) {
          const cx = x + ox;
          const cy = y + oy;
          for (let a = 0; a < 5; a++) {
            const ang = (a * Math.PI * 2) / 5;
            ctx.beginPath();
            ctx.arc(cx + Math.cos(ang) * (r + 3), cy + Math.sin(ang) * (r + 3), r, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(91, 76, 66, 0.14)";
          ctx.fill();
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
    // Minor grid
    ctx.strokeStyle = hexToRgba(tint, 0.18);
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    // Major grid
    ctx.strokeStyle = hexToRgba(tint, 0.36);
    ctx.lineWidth = 1.4;
    for (let x = 0; x < width; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += 128) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    return;
  }

  if (template === "slate") {
    ctx.fillStyle = "#1d232a";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = hexToRgba(tint, 0.24);
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
    for (let y = 20; y < height; y += 30) {
      for (let x = 20; x < width; x += 30) {
        ctx.beginPath();
        ctx.arc(x, y, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return;
  }

  if (template === "wood") {
    ctx.fillStyle = "#5c4330";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = hexToRgba(tint, 0.32);
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = "rgba(25, 14, 6, 0.12)";
    ctx.lineWidth = 1.5;
    for (let y = 0; y < height; y += 10) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    return;
  }

  // Default: Gingham / Checkered cloth matching Excalidraw
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  const band = 72;
  ctx.fillStyle = hexToRgba(tint, 0.36);
  for (let x = 0; x < width; x += band * 2) {
    ctx.fillRect(x, 0, band, height);
  }
  for (let y = 0; y < height; y += band * 2) {
    ctx.fillRect(0, y, width, band);
  }
}

function truncateLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 3 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed.trimEnd()}…`;
}

export async function renderResolutionsWallpaperDataUrl(params: {
  activeYear: number;
  settings: AppSettings;
  categories: Category[];
  yearlyGoalsByCategory: Record<string, Goal[]>;
  layout?: "desktop" | "phone";
}): Promise<string> {
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const isPhone = params.layout === "phone";
  const width = isPhone ? 1080 : 1920;
  const height = isPhone ? 1920 : 1080;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not initialize wallpaper canvas.");

  const template = params.settings.backgroundTemplate || "gingham";
  const tint = params.settings.templateColors[template] ?? "#a5d8ff";
  const bodyFont =
    params.settings.fontMode === "readable"
      ? '"Nunito", sans-serif'
      : '"Patrick Hand", cursive';

  drawBackground(ctx, width, height, template, tint);

  // Subtle top title pill (shifted down on phone lock screens to clear the OS clock)
  const heading = params.settings.displayName
    ? `${params.settings.displayName} · ${params.activeYear}`
    : `Morrow · ${params.activeYear} Resolutions`;

  ctx.save();
  ctx.font = isPhone
    ? '700 42px "Caveat", cursive'
    : '700 44px "Caveat", cursive';
  const titleWidth = ctx.measureText(heading).width;
  const pillW = Math.min(width - 96, titleWidth + 72);
  const pillH = 68;
  const pillX = isPhone ? (width - pillW) / 2 : (width - pillW) / 2 + 30;
  const pillY = isPhone ? 340 : 44;

  ctx.shadowColor = "rgba(45, 35, 20, 0.12)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = "#faf6ef";
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 34);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "#d5c7b2";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#241f1a";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(
    truncateLine(ctx, heading, pillW - 44),
    pillX + pillW / 2,
    pillY + pillH / 2 + 2,
  );
  ctx.restore();

  // Up to 6 category cards
  const cards = params.categories.slice(0, 6);
  const cols = isPhone
    ? cards.length <= 3
      ? 1
      : 2
    : cards.length <= 2
      ? Math.max(cards.length, 1)
      : 3;
  const rows = Math.ceil(cards.length / cols) || 1;

  const marginLeft = isPhone ? 68 : 190;
  const marginRight = isPhone ? 68 : 110;
  const marginTop = isPhone ? 452 : 152;
  const marginBottom = isPhone ? 150 : 92;
  const gapX = isPhone ? 36 : 56;
  const gapY = isPhone ? 44 : 54;

  const availW = width - marginLeft - marginRight;
  const availH = height - marginTop - marginBottom;
  const cardW = isPhone
    ? Math.min(cols === 1 ? 820 : 460, (availW - gapX * (cols - 1)) / cols)
    : Math.min(480, (availW - gapX * (cols - 1)) / cols);
  const cardH = isPhone
    ? Math.min(rows <= 2 ? 520 : 410, (availH - gapY * (rows - 1)) / rows)
    : Math.min(395, (availH - gapY * (rows - 1)) / rows);

  const gridW = cardW * cols + gapX * (cols - 1);
  const gridH = cardH * rows + gapY * (rows - 1);
  const startX = marginLeft + (availW - gridW) / 2;
  const startY = marginTop + (availH - gridH) / 2;

  cards.forEach((cat, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = startX + col * (cardW + gapX);
    const y = startY + row * (cardH + gapY);
    const tapeHex = resolveTapeColor(cat.paperStyle);
    const allCatGoals = params.yearlyGoalsByCategory[cat.id] ?? [];
    const goals = allCatGoals.slice(0, 5);
    const overflowCount = Math.max(0, allCatGoals.length - goals.length);

    ctx.save();
    ctx.translate(x, y);

    // Paper card body with soft layered shadow
    ctx.shadowColor = "rgba(45, 35, 20, 0.14)";
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = "#faf6ef";
    drawRoundedRect(ctx, 0, 0, cardW, cardH, 22);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "#d5c7b2";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Subtle horizontal notebook lines inside the card
    ctx.strokeStyle = "rgba(182, 166, 143, 0.25)";
    ctx.lineWidth = 1.2;
    for (let ly = 112; ly < cardH - 26; ly += 42) {
      ctx.beginPath();
      ctx.moveTo(28, ly);
      ctx.lineTo(cardW - 28, ly);
      ctx.stroke();
    }

    // Translucent dotted washi tape strip at top center
    const tapeW = 136;
    const tapeH = 30;
    const tapeX = (cardW - tapeW) / 2;
    const tapeY = -15;
    ctx.fillStyle = hexToRgba(tapeHex, 0.62);
    drawRoundedRect(ctx, tapeX, tapeY, tapeW, tapeH, 5);
    ctx.fill();
    ctx.strokeStyle = "rgba(40, 35, 30, 0.14)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
    for (let dx = tapeX + 12; dx < tapeX + tapeW - 8; dx += 14) {
      ctx.beginPath();
      ctx.arc(dx, tapeY + 10, 2.2, 0, Math.PI * 2);
      ctx.arc(dx + 7, tapeY + 21, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Category title
    ctx.fillStyle = "#241f1a";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.font = '700 44px "Caveat", cursive';
    ctx.fillText(truncateLine(ctx, cat.name, cardW - 60), 30, 68);

    // Resolutions list
    ctx.font = `400 24px ${bodyFont}`;
    if (goals.length === 0) {
      ctx.fillStyle = "#a19688";
      ctx.fillText("Ready for your resolutions…", 32, 118);
    } else {
      goals.forEach((goal, gIdx) => {
        const lineY = 106 + gIdx * 42;
        const isDone = goal.status === "completed";
        const isAbandoned = goal.status === "abandoned";

        // Subtle ink dot (no checkboxes — clean strikethrough for done/crossed out)
        ctx.beginPath();
        ctx.arc(40, lineY - 7, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = isAbandoned ? "#b5aa9d" : "#6f6559";
        ctx.fill();

        const displayText = truncateLine(ctx, goal.title, cardW - 92);
        ctx.fillStyle = isAbandoned
          ? "#a19688"
          : isDone
            ? "#6f6559"
            : "#241f1a";
        ctx.fillText(displayText, 56, lineY);

        if (isAbandoned || isDone) {
          const textW = ctx.measureText(displayText).width;
          ctx.strokeStyle = isAbandoned
            ? "rgba(111, 101, 89, 0.75)"
            : "rgba(36, 31, 26, 0.65)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(56, lineY - 7);
          ctx.lineTo(56 + textW, lineY - 7);
          ctx.stroke();
        }
      });
      if (overflowCount > 0) {
        ctx.fillStyle = "#8a7f72";
        ctx.font = `400 20px ${bodyFont}`;
        ctx.fillText(`+ ${overflowCount} more…`, 56, 106 + goals.length * 42);
      }
    }

    ctx.restore();
  });

  return canvas.toDataURL("image/png");
}
