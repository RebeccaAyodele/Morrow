export interface TapePreset {
  id: string;
  label: string;
  color: string;
}

export const TAPE_PRESETS: TapePreset[] = [
  { id: "sky", label: "Sky", color: "#a5d8ff" },
  { id: "sage", label: "Sage", color: "#b7e4c7" },
  { id: "peach", label: "Peach", color: "#ffd6ba" },
  { id: "lavender", label: "Lavender", color: "#d8c7ff" },
  { id: "butter", label: "Butter", color: "#fff0b3" },
  { id: "linen", label: "Linen", color: "#e6dcc8" },
  { id: "navy", label: "Slate Navy", color: "#4a6b8a" },
  { id: "pine", label: "Forest Pine", color: "#3d6e5e" },
  { id: "charcoal", label: "Charcoal", color: "#495057" },
  { id: "terracotta", label: "Terracotta", color: "#c26d53" },
];

export const STARTER_CATEGORIES = [
  {
    name: "Finance",
    description: "Saving, budgeting, and financial peace of mind",
    paperStyle: "sage",
  },
  {
    name: "Intellectual",
    description: "Books, curiosity, and new skills to learn",
    paperStyle: "sky",
  },
  {
    name: "Career",
    description: "Meaningful work, projects, and growth",
    paperStyle: "peach",
  },
  {
    name: "Health",
    description: "Movement, rest, and feeling well every day",
    paperStyle: "butter",
  },
];

export function resolveTapeColor(paperStyle: string | null | undefined): string {
  if (!paperStyle) return TAPE_PRESETS[0].color;
  const match = TAPE_PRESETS.find((t) => t.id === paperStyle);
  return match ? match.color : paperStyle;
}
