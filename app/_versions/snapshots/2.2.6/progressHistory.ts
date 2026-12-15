import { calculateDailyScore } from "@/app/_versions/snapshots/2.1.11/dailyScore";
import type { Task, Habit } from "@/app/components/Planning";
import type { CloudTaskHistoryEvent } from "@/app/lib/data/cloudAtlasRepository";

export const periods = { Week: "Last 7 days", Month: "Last 30 days", "3 Months": "Last 12 weeks", Year: "Last 12 months" };
export type Period = keyof typeof periods;

export function dayKey(date: Date) {
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,"0"), String(date.getDate()).padStart(2,"0")].join("-");
}

export function historyFor(today: Date, tasks: Task[], habits: Habit[], history: CloudTaskHistoryEvent[]) {
  // Corrections belong to the scheduled date, not the timestamp of the edit.
  const reversals = new Set(history.filter(event => event.type === "uncompleted")
    .map(event => event.taskDate + "/" + (event.taskCloudId || event.taskId)));
  const byDay = new Map<string, Task[]>();
  for (const task of tasks) {
    const list = byDay.get(task.date) ?? [];
    list.push(task);
    byDay.set(task.date, list);
  }
  const checks = habits.map(habit => ({ habit, dates: new Set(habit.completedDates) }));
  const days = [];
  const cursor = new Date(today.getFullYear(), today.getMonth()-11, 1, 12);
  const end = dayKey(today);
  for (; dayKey(cursor) <= end; cursor.setDate(cursor.getDate()+1)) {
    const key = dayKey(cursor);
    const scheduled = byDay.get(key) ?? [];
    const active = checks.filter(({habit}) => habit.createdAt <= key);
    const done = scheduled.filter(t => t.completed).length;
    const logged = active.filter(h => h.dates.has(key)).length;
    const tracked = done + logged > 0 ||
      scheduled.some(t => reversals.has(key+"/"+(t.cloudId || t.id))) ||
      active.some(({habit}) => !!habit.completionMeta?.[key]?.deletedAt);
    const total = scheduled.length + active.length;
    days.push({
      key, date: new Date(cursor), done, scheduled: scheduled.length, logged, active: active.length,
      score: tracked ? calculateDailyScore(done, scheduled.length, logged, active.length) : null,
      strong: tracked && total > 0 && Math.round(100*(done+logged)/total) >= 80,
    });
  }
  return days;
}

export type Day = ReturnType<typeof historyFor>[number];

export function trend(days: Day[], period: Period) {
  const groups: Day[][] = [];
  if (period === "Year") {
    for (const day of days) {
      if (groups.at(-1)?.[0].key.slice(0,7) !== day.key.slice(0,7)) groups.push([]);
      groups[groups.length-1].push(day);
    }
  } else {
    const size = period === "3 Months" ? 7 : 1;
    const recent = days.slice(period === "Week" ? -7 : period === "Month" ? -30 : -84);
    for (let i=0; i<recent.length; i+=size) groups.push(recent.slice(i,i+size));
  }
  return groups.map(group => {
    const scores = group.flatMap(d => d.score === null ? [] : [d.score]);
    const start = group[0], end = group[group.length-1];
    const label = end.date.toLocaleDateString("en-US", period==="Week" ? {weekday:"short"} :
      period==="Year" ? {month:"short"} : {month:"short",day:"numeric"});
    return { label, range: start===end ? start.key : start.key+" – "+end.key,
      tracked: scores.length, total: group.length,
      score: scores.length ? Math.round(scores.reduce((a,b)=>a+b,0)/scores.length) : null };
  });
}

export function streaks(days: Day[]) {
  let best=0, current=0;
  for (const day of days.slice(-28)) {
    current = day.strong ? current+1 : 0;
    best = Math.max(best,current);
  }
  return {current,best};
}

export function insight(days: Day[]) {
  const tracked = days.slice(-28).filter(d => d.score !== null);
  if (tracked.length < 7) return "Atlas needs more tracked days for an insight. Record activity on at least 7 days in the last 28.";
  const strong = tracked.filter(d=>d.strong).length;
  return `You reached 80% completion on ${strong} of ${tracked.length} tracked days in the last 28 days.`;
}
