import { amountOnDate, habitCompleted, habitRequired, ruleForDate, type TrackedHabit } from "@/app/_versions/snapshots/2.7.1/habitTracking";

export function calculateDailyScore(
  taskCompleted: number,
  taskTotal: number,
  habitCompleted: number,
  habitTotal: number
): number | null {
  const planned = taskTotal + habitTotal;
  if (planned === 0) return null;

  const completed = Math.min(
    planned,
    Math.min(taskTotal, Math.max(0, taskCompleted)) +
      Math.min(habitTotal, Math.max(0, habitCompleted))
  );
  return completed === planned
    ? 100
    : Math.min(99, Math.round((completed / planned) * 100));
}

// Keep historical scores intact. Set this to the actual rollout date before production.
export const hydrationBonusFrom = process.env.NEXT_PUBLIC_HYDRATION_BONUS_FROM ?? "2026-12-26";

// Only dates in the original bonus window can earn this historical adjustment.
export const hydrationBonusUntil = "2026-12-28";

export function scoreForDate(date: string, taskCompleted: number, taskTotal: number, habits: TrackedHabit[]) {
  let plannedHabits = 0;
  let completedHabits = 0;
  let fullHydration = false;
  for (const habit of habits) {
    if (!habitRequired(habit,date)) continue;
    const rule = ruleForDate(habit,date);
    if (date >= hydrationBonusFrom && rule.targetMl !== null) {
      if (date < hydrationBonusUntil && rule.hydrationBonus === true && amountOnDate(habit,date) >= rule.targetMl) fullHydration = true;
      continue;
    }
    plannedHabits++;
    if (habitCompleted(habit,date)) completedHabits++;
  }
  const base = calculateDailyScore(taskCompleted,taskTotal,completedHabits,plannedHabits);
  const planned = taskTotal + plannedHabits;
  if (!fullHydration || base === null || base === 100) return {score:base, hydrationBonus:0};
  const completed = Math.min(taskTotal, Math.max(0,taskCompleted)) + completedHabits;
  const score = Math.round(100 * (completed + 0.5) / planned);
  return {score, hydrationBonus:score-base};
}
