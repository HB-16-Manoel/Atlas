export type HabitRule = {
  effectiveFrom: string;
  targetMl: number | null;
  hydrationBonus?: boolean;
  repeatDays: number[];
  quickAmounts: { label: string; amountMl: number }[];
};

export type DrinkEntry = {
  id: string;
  date: string;
  amountMl: number;
  recordedAt: string;
};

export type HabitExemptions = {
  skipped: string[];
  pauses: { from: string; until: string | null }[];
};

export type TrackedHabit = {
  createdAt: string;
  completedDates: string[];
  trackingRules?: HabitRule[];
  drinks?: DrinkEntry[];
  exemptions?: HabitExemptions;
};

export function ruleForDate(habit: TrackedHabit, date: string): HabitRule {
  const rules = habit.trackingRules ?? [];
  return [...rules].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
    .find(rule => rule.effectiveFrom <= date) ?? {
      effectiveFrom: habit.createdAt,
      targetMl: null,
      repeatDays: [0, 1, 2, 3, 4, 5, 6],
      quickAmounts: [],
    };
}

// Shortcuts are input preferences. Only the target and schedule depend on the date being logged.
export function latestHabitRule(habit: TrackedHabit, date: string): HabitRule {
  let latest: HabitRule | undefined;
  for (const rule of habit.trackingRules ?? []) {
    if (!latest || rule.effectiveFrom > latest.effectiveFrom) latest = rule;
  }
  return latest ?? ruleForDate(habit, date);
}

export function habitScheduled(habit: TrackedHabit, date: string) {
  return date >= habit.createdAt.slice(0, 10)
    && ruleForDate(habit, date).repeatDays.includes(new Date(date + "T12:00:00Z").getUTCDay());
}

// Pause intervals are local calendar dates, including the first day and excluding resumption.
export function habitPause(habit: TrackedHabit, date: string) {
  return habit.exemptions?.pauses.find(pause => pause.from <= date && (pause.until === null || date < pause.until));
}

export function habitExemption(habit: TrackedHabit, date: string) {
  if (habitPause(habit, date)) return "Paused";
  if (habit.exemptions?.skipped.includes(date)) return "Skipped";
}

export function habitRequired(habit: TrackedHabit, date: string) {
  return habitScheduled(habit, date) && !habitExemption(habit, date);
}

export function changeHabitExemption(
  habit: TrackedHabit,
  today: string,
  action: { kind: "skip" | "undo" | "resume" } | { kind: "pause"; until: string | null },
): HabitExemptions {
  const existing = habit.exemptions ?? { skipped: [], pauses: [] };
  if (today < habit.createdAt.slice(0, 10)) return existing;
  if (action.kind === "skip" && habitRequired(habit, today)) {
    return { ...existing, skipped: [...existing.skipped, today] };
  }
  if (action.kind === "undo") {
    return { ...existing, skipped: existing.skipped.filter(date => date !== today) };
  }
  const pause = habitPause(habit, today);
  if (action.kind === "pause" && !pause && (action.until === null || action.until > today)) {
    return { ...existing, pauses: [...existing.pauses, { from: today, until: action.until }] };
  }
  if (action.kind === "resume" && pause) {
    return { ...existing, pauses: existing.pauses.flatMap(interval =>
      interval !== pause ? [interval] : interval.from < today ? [{ ...interval, until: today }] : []) };
  }
  return existing;
}

export function completionThreshold(targetMl: number) {
  return Math.min(targetMl, Math.max(50, Math.round(targetMl * 0.85 / 50) * 50));
}

export function amountOnDate(habit: TrackedHabit, date: string) {
  return (habit.drinks ?? []).filter(entry => entry.date === date)
    .reduce((total, entry) => total + entry.amountMl, 0);
}

export function habitCompleted(habit: TrackedHabit, date: string) {
  if (!habitRequired(habit, date)) return false;
  const { targetMl } = ruleForDate(habit, date);
  return targetMl === null ? habit.completedDates.includes(date)
    : amountOnDate(habit, date) >= completionThreshold(targetMl);
}

export function formatAmount(amountMl: number) {
  return amountMl >= 1000 ? (amountMl / 1000).toLocaleString("en-US", { maximumFractionDigits: 3 }) + " L"
    : amountMl + " mL";
}

export const defaultHabitRule = (): HabitRule => ({ effectiveFrom: "", targetMl: null, repeatDays: [0,1,2,3,4,5,6], quickAmounts: [] });
export function validHabitRule(rule: HabitRule) {
  return rule.repeatDays.length > 0 && rule.repeatDays.every(d=>Number.isInteger(d)&&d>=0&&d<=6)
    && (rule.targetMl===null || (Number.isInteger(rule.targetMl)&&rule.targetMl>=100&&rule.targetMl<=100000))
    && rule.quickAmounts.length<=8 && rule.quickAmounts.every(q=>Number.isInteger(q.amountMl)&&q.amountMl>0&&q.amountMl<=100000&&q.label.length<=40);
}
// Calendar rules take effect tomorrow; historical targets and schedules remain intact.
export function editHabitRule(habit: TrackedHabit, rule: HabitRule, today: string): HabitRule[] {
  const next = new Date(today+"T12:00:00Z"); next.setUTCDate(next.getUTCDate()+1);
  const effectiveFrom = next.toISOString().slice(0,10) > habit.createdAt.slice(0,10) ? next.toISOString().slice(0,10) : habit.createdAt.slice(0,10);
  return [...(habit.trackingRules??[]).filter(r=>r.effectiveFrom<effectiveFrom), {...rule,effectiveFrom}];
}
