import { useCallback, useEffect, useState } from "react";
import { morrowApi } from "../api/morrow";
import type {
  CreateGoalInput,
  Goal,
  GoalStatus,
  RescheduleGoalInput,
  UpdateGoalInput,
} from "../types";

export interface UseCategoryGoalsResult {
  goals: Goal[];
  loading: boolean;
  error: string | null;
  addGoal: (input: Omit<CreateGoalInput, "categoryId">) => Promise<Goal | null>;
  editGoal: (input: UpdateGoalInput) => Promise<Goal | null>;
  setGoalStatus: (id: string, status: GoalStatus) => Promise<Goal | null>;
  rescheduleGoal: (input: RescheduleGoalInput) => Promise<Goal | null>;
  removeGoal: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
}

export function useCategoryGoals(
  categoryId: string,
  activeYear: number,
  onMutated?: () => void,
): UseCategoryGoalsResult {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await morrowApi.listGoals({
        categoryId,
        targetYear: activeYear,
      });
      setGoals(list);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [categoryId, activeYear]);

  useEffect(() => {
    void load();
  }, [load]);

  const addGoal = useCallback(
    async (input: Omit<CreateGoalInput, "categoryId">) => {
      setError(null);
      try {
        const created = await morrowApi.createGoal({
          ...input,
          categoryId,
          targetYear: input.targetYear ?? activeYear,
        });
        setGoals((prev) => [...prev, created]);
        onMutated?.();
        return created;
      } catch (err) {
        setError(String(err));
        return null;
      }
    },
    [categoryId, activeYear, onMutated],
  );

  const editGoal = useCallback(
    async (input: UpdateGoalInput) => {
      setError(null);
      try {
        const updated = await morrowApi.updateGoal(input);
        setGoals((prev) =>
          prev.map((g) => (g.id === updated.id ? updated : g)),
        );
        onMutated?.();
        return updated;
      } catch (err) {
        setError(String(err));
        return null;
      }
    },
    [onMutated],
  );

  const setGoalStatus = useCallback(
    async (id: string, status: GoalStatus) => {
      setError(null);
      try {
        const updated = await morrowApi.setGoalStatus(id, status);
        setGoals((prev) =>
          prev.map((g) => (g.id === updated.id ? updated : g)),
        );
        onMutated?.();
        return updated;
      } catch (err) {
        setError(String(err));
        return null;
      }
    },
    [onMutated],
  );

  const rescheduleGoal = useCallback(
    async (input: RescheduleGoalInput) => {
      setError(null);
      try {
        const updated = await morrowApi.rescheduleGoal(input);
        setGoals((prev) => {
          // If moved to a different year, remove from current year's view cleanly
          if (updated.targetYear !== activeYear) {
            return prev.filter((g) => g.id !== updated.id);
          }
          return prev.map((g) => (g.id === updated.id ? updated : g));
        });
        onMutated?.();
        return updated;
      } catch (err) {
        setError(String(err));
        return null;
      }
    },
    [activeYear, onMutated],
  );

  const removeGoal = useCallback(
    async (id: string) => {
      setError(null);
      try {
        await morrowApi.deleteGoal(id);
        setGoals((prev) => prev.filter((g) => g.id !== id));
        onMutated?.();
      } catch (err) {
        setError(String(err));
      }
    },
    [onMutated],
  );

  return {
    goals,
    loading,
    error,
    addGoal,
    editGoal,
    setGoalStatus,
    rescheduleGoal,
    removeGoal,
    refresh: load,
  };
}
