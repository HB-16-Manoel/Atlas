export type HabitRule = {
  effectiveFrom: string;
  targetMl: number | null;
  counter?: { target: number; unit: string };
  hydrationBonus?: boolean;
  repeatDays: number[];
  quickAmounts: { label: string; amountMl: number }[];
};

// The persisted amountMl field also stores generic quantities; the dated rule defines the unit.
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

export function habitTarget(rule: HabitRule) {
  return rule.targetMl ?? rule.counter?.target ?? null;
}

export function validTrackedAmount(amount: number, hydration: boolean) {
  return Number.isFinite(amount) && amount >= (hydration ? 1 : 0.001) && amount <= 100000
    && (hydration ? Number.isInteger(amount) : Number(amount.toFixed(3)) === amount);
}

export function formatTrackedAmount(amount: number, rule: HabitRule) {
  if (rule.targetMl !== null) return formatAmount(amount);
  const number=amount.toLocaleString("en-US",{maximumFractionDigits:3});
  const unit=rule.counter?.unit.trim();
  return unit ? number + " " + unit : number;
}

export function formatHabitProgress(total: number, rule: HabitRule) {
  const target=habitTarget(rule) ?? 0;
  if (rule.targetMl !== null) {
    const divisor=target>=1000 ? 1000 : 1;
    return `${Number((total/divisor).toFixed(3))} / ${Number((target/divisor).toFixed(3))} ${divisor===1000 ? "L" : "mL"}`;
  }
  return `${total.toLocaleString("en-US",{maximumFractionDigits:3})} / ${formatTrackedAmount(target,rule)}`;
}

export function amountOnDate(habit: TrackedHabit, date: string) {
  return (habit.drinks ?? []).filter(entry => entry.date === date)
    .reduce((total, entry) => total + Math.round(entry.amountMl * 1000), 0) / 1000;
}

export function habitCompleted(habit: TrackedHabit, date: string) {
  if (!habitRequired(habit, date)) return false;
  const rule=ruleForDate(habit,date);
  const target=habitTarget(rule);
  return target === null ? habit.completedDates.includes(date)
    : amountOnDate(habit,date) >= (rule.targetMl === null ? target : completionThreshold(target));
}

export function formatAmount(amountMl: number) {
  return amountMl >= 1000 ? (amountMl / 1000).toLocaleString("en-US", { maximumFractionDigits: 3 }) + " L"
    : amountMl + " mL";
}

export const defaultHabitRule = (): HabitRule => ({ effectiveFrom: "", targetMl: null, repeatDays: [0,1,2,3,4,5,6], quickAmounts: [] });
export function validHabitRule(rule: HabitRule) {
  return rule.repeatDays.length > 0 && rule.repeatDays.every(d=>Number.isInteger(d)&&d>=0&&d<=6)
    && (rule.targetMl===null || (Number.isInteger(rule.targetMl)&&rule.targetMl>=100&&rule.targetMl<=100000))
    && (!rule.counter || (rule.targetMl===null && validTrackedAmount(rule.counter.target,false) && rule.counter.unit.length<=24))
    && rule.quickAmounts.length<=8 && rule.quickAmounts.every(q=>validTrackedAmount(q.amountMl,!rule.counter)&&q.label.length<=40);
}
function habitType(rule: HabitRule) {
  return rule.targetMl !== null ? "hydration" : rule.counter ? "counter" : "standard";
}

type EditableHabit = TrackedHabit & {completionMeta?: Record<string, unknown>};

export function habitRuleTiming(habit: EditableHabit, rule: HabitRule, today: string) {
  const next = new Date(today+"T12:00:00Z");
  next.setUTCDate(next.getUTCDate()+1);
  const tomorrow=next.toISOString().slice(0,10);
  const start=habit.createdAt.slice(0,10);
  const current=ruleForDate(habit,today);
  const converting=habitType(current)!==habitType(rule);
  const hasRecords=habit.completedDates.includes(today) || Boolean(habit.completionMeta?.[today])
    || (habit.drinks ?? []).some(entry=>entry.date===today);
  return {current, converting, hasRecords, effectiveFrom:start>today ? start : converting && !hasRecords ? today : tomorrow, tomorrow};
}

export function editHabitRule(habit: EditableHabit, rule: HabitRule, today: string): HabitRule[] | undefined {
  const latest=latestHabitRule(habit,today);
  const {current,effectiveFrom,tomorrow}=habitRuleTiming(habit,rule,today);
  const sameDays=(a:number[],b:number[])=>a.length===b.length && a.every(day=>b.includes(day));
  if (!(latest.effectiveFrom>today && effectiveFrom===today) && latest.targetMl===rule.targetMl && latest.counter?.target===rule.counter?.target
    && latest.counter?.unit===rule.counter?.unit && latest.hydrationBonus===rule.hydrationBonus
    && sameDays(latest.repeatDays,rule.repeatDays) && latest.quickAmounts.length===rule.quickAmounts.length
    && latest.quickAmounts.every((quick,i)=>quick.label===rule.quickAmounts[i].label && quick.amountMl===rule.quickAmounts[i].amountMl)) {
    return habit.trackingRules;
  }

  const earlier=(habit.trackingRules ?? []).filter(r=>r.effectiveFrom<effectiveFrom);
  // A conversion may start today. Repeat-day changes still start tomorrow.
  if (effectiveFrom===today && !sameDays(current.repeatDays,rule.repeatDays)) {
    return [...earlier,{...rule,effectiveFrom,repeatDays:current.repeatDays},{...rule,effectiveFrom:tomorrow}];
  }
  return [...earlier,{...rule,effectiveFrom}];
}
