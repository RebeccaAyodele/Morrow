import { useCallback, useEffect, useMemo, useState } from "react";
import { morrowApi } from "../api/morrow";
import type {
  AiConfigView,
  AppSettings,
  Category,
  CreateCategoryInput,
  Goal,
  UpdateCategoryInput,
} from "../types";

export interface CategoryProgress {
  completed: number;
  total: number;
}

export interface UseMorrowBoardResult {
  settings: AppSettings | null;
  aiView: AiConfigView | null;
  activeYear: number;
  categories: Category[];
  archivedCategories: Category[];
  allYearGoals: Goal[];
  yearlyGoalsByCategory: Record<string, Goal[]>;
  progressByCategory: Record<string, CategoryProgress>;
  loading: boolean;
  error: string | null;
  changeYear: (nextYear: number) => Promise<void>;
  saveSettings: (nextSettings: AppSettings) => Promise<void>;
  setAiView: (next: AiConfigView) => void;
  addCategory: (
    input: Omit<CreateCategoryInput, "year">,
  ) => Promise<Category | null>;
  editCategory: (input: UpdateCategoryInput) => Promise<Category | null>;
  moveCategory: (id: string, direction: "left" | "right") => Promise<void>;
  archiveCategory: (id: string, archived: boolean) => Promise<void>;
  removeCategory: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
  reloadAll: () => Promise<void>;
}

export function useMorrowBoard(): UseMorrowBoardResult {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [aiView, setAiView] = useState<AiConfigView | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [archivedCategories, setArchivedCategories] = useState<Category[]>([]);
  const [allYearGoals, setAllYearGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const activeYear = settings?.activeYear ?? new Date().getFullYear();

  const loadYearData = useCallback(async (year: number) => {
    const [allCats, yearGoals] = await Promise.all([
      morrowApi.listCategories(year, true),
      morrowApi.listGoals({ targetYear: year }),
    ]);

    const visible: Category[] = [];
    const archived: Category[] = [];
    for (const cat of allCats) {
      if (cat.archivedAt) archived.push(cat);
      else visible.push(cat);
    }

    setCategories(visible);
    setArchivedCategories(archived);
    setAllYearGoals(yearGoals);
  }, []);

  const init = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [loadedSettings, loadedAi] = await Promise.all([
        morrowApi.getSettings(),
        morrowApi.getAiConfig(),
      ]);
      setSettings(loadedSettings);
      setAiView(loadedAi);
      await loadYearData(loadedSettings.activeYear);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [loadYearData]);

  useEffect(() => {
    void init();
  }, [init]);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      await loadYearData(activeYear);
    } catch (err) {
      setError(String(err));
    }
  }, [activeYear, loadYearData]);

  const saveSettings = useCallback(
    async (nextSettings: AppSettings) => {
      const yearChanged = settings?.activeYear !== nextSettings.activeYear;
      setSettings(nextSettings);
      setError(null);
      try {
        await morrowApi.updateSettings(nextSettings);
        if (yearChanged) {
          await loadYearData(nextSettings.activeYear);
        }
      } catch (err) {
        setError(String(err));
      }
    },
    [settings?.activeYear, loadYearData],
  );

  const changeYear = useCallback(
    async (nextYear: number) => {
      if (!settings) return;
      const clamped = Math.max(2000, Math.min(2100, nextYear));
      await saveSettings({ ...settings, activeYear: clamped });
    },
    [settings, saveSettings],
  );

  const addCategory = useCallback(
    async (input: Omit<CreateCategoryInput, "year">) => {
      setError(null);
      try {
        const created = await morrowApi.createCategory({
          ...input,
          year: activeYear,
        });
        setCategories((prev) => [...prev, created]);
        return created;
      } catch (err) {
        setError(String(err));
        return null;
      }
    },
    [activeYear],
  );

  const editCategory = useCallback(async (input: UpdateCategoryInput) => {
    setError(null);
    try {
      const updated = await morrowApi.updateCategory(input);
      setCategories((prev) =>
        prev.map((c) => (c.id === updated.id ? updated : c)),
      );
      setArchivedCategories((prev) =>
        prev.map((c) => (c.id === updated.id ? updated : c)),
      );
      return updated;
    } catch (err) {
      setError(String(err));
      return null;
    }
  }, []);

  const moveCategory = useCallback(
    async (id: string, direction: "left" | "right") => {
      const idx = categories.findIndex((c) => c.id === id);
      if (idx === -1) return;
      const targetIdx = direction === "left" ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= categories.length) return;

      const reordered = [...categories];
      const [moved] = reordered.splice(idx, 1);
      reordered.splice(targetIdx, 0, moved);

      setCategories(reordered);
      setError(null);
      try {
        await morrowApi.reorderCategories(reordered.map((c) => c.id));
      } catch (err) {
        setError(String(err));
        await loadYearData(activeYear);
      }
    },
    [categories, activeYear, loadYearData],
  );

  const archiveCategory = useCallback(
    async (id: string, archived: boolean) => {
      setError(null);
      try {
        await morrowApi.updateCategory({ id, archived });
        await loadYearData(activeYear);
      } catch (err) {
        setError(String(err));
      }
    },
    [activeYear, loadYearData],
  );

  const removeCategory = useCallback(async (id: string) => {
    setError(null);
    try {
      await morrowApi.deleteCategory(id);
      setCategories((prev) => prev.filter((c) => c.id !== id));
      setArchivedCategories((prev) => prev.filter((c) => c.id !== id));
      setAllYearGoals((prev) =>
        prev
          .filter(
            (g) =>
              !(
                g.categoryId === id &&
                (g.level === "yearly" || g.level === "monthly")
              ),
          )
          .map((g) => (g.categoryId === id ? { ...g, categoryId: null } : g)),
      );
    } catch (err) {
      setError(String(err));
    }
  }, []);

  const yearlyGoalsByCategory = useMemo(() => {
    const grouped: Record<string, Goal[]> = {};
    for (const g of allYearGoals) {
      if (g.level !== "yearly" || !g.categoryId) continue;
      if (!grouped[g.categoryId]) grouped[g.categoryId] = [];
      grouped[g.categoryId].push(g);
    }
    return grouped;
  }, [allYearGoals]);

  const progressByCategory = useMemo(() => {
    const map: Record<string, CategoryProgress> = {};
    for (const g of allYearGoals) {
      if (g.status === "abandoned" || !g.categoryId) continue;
      if (!map[g.categoryId]) {
        map[g.categoryId] = { completed: 0, total: 0 };
      }
      map[g.categoryId].total += 1;
      if (g.status === "completed") {
        map[g.categoryId].completed += 1;
      }
    }
    return map;
  }, [allYearGoals]);

  return {
    settings,
    aiView,
    activeYear,
    categories,
    archivedCategories,
    allYearGoals,
    yearlyGoalsByCategory,
    progressByCategory,
    loading,
    error,
    changeYear,
    saveSettings,
    setAiView,
    addCategory,
    editCategory,
    moveCategory,
    archiveCategory,
    removeCategory,
    refresh,
    reloadAll: init,
  };
}
