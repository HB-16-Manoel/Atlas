import { daysSinceMonday } from "@/app/_versions/snapshots/2.5.3/calendarWeek";
import { habitRequired, habitScheduled, habitExemption, habitCompleted } from "@/app/_versions/snapshots/2.7.1/habitTracking";
import { scoreForDate } from "@/app/_versions/snapshots/2.7.1/dailyScore";
import type { Task, Habit } from "@/app/components/Planning";

export const periods = { Week: "Last 7 days", Month: "Last 30 days", "12 weeks": "Last 12 weeks", Year: "Calendar year" };
export type Period = keyof typeof periods;

export function dayKey(date: Date) {
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,"0"), String(date.getDate()).padStart(2,"0")].join("-");
}

function shiftDays(date: Date, count: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()+count, 12);
}

export function chartRange(today: Date, period: Period, pagesBack: number) {
  if (period === "Year") {
    const year = today.getFullYear() - pagesBack;
    return {
      start: new Date(year, 0, 1, 12),
      end: pagesBack === 0 ? today : new Date(year, 11, 31, 12),
    };
  }
  if (period === "12 weeks") {
    const monday = shiftDays(today, -daysSinceMonday(today.getDay()));
    const start = shiftDays(monday, -77 - pagesBack*84);
    return {start, end: pagesBack === 0 ? today : shiftDays(start, 83)};
  }
  const size = period === "Week" ? 7 : 30;
  const end = shiftDays(today, -pagesBack*size);
  return {start: shiftDays(end, 1-size), end};
}

export function historyFor(today: Date, tasks: Task[], habits: Habit[], start = new Date(today.getFullYear(), today.getMonth()-11, 1, 12)) {
  // Corrections belong to the scheduled date, not the timestamp of the edit.
  const byDay = new Map<string, Task[]>();
  for (const task of tasks) {
    const list = byDay.get(task.date) ?? [];
    list.push(task);
    byDay.set(task.date, list);
  }
  const days = [];
  const cursor = new Date(start);
  const end = dayKey(today);
  for (; dayKey(cursor) <= end; cursor.setDate(cursor.getDate()+1)) {
    const key = dayKey(cursor);
    const scheduled = byDay.get(key) ?? [];
    const active = habits.filter(habit => habitRequired(habit,key));
    const done = scheduled.filter(t => t.completed).length;
    const logged = active.filter(habit => habitCompleted(habit,key)).length;
    const {score,hydrationBonus} = scoreForDate(key,done,scheduled.length,active);
    days.push({
      key, date: new Date(cursor), done, scheduled: scheduled.length, logged, active: active.length,
      score, hydrationBonus,
      exemptOnly: score === null && habits.some(habit => habitScheduled(habit,key) && habitExemption(habit,key)),
      strong: score !== null && score >= 80,
    });
  }
  return days;
}

export type Day = ReturnType<typeof historyFor>[number];

export function trend(days: Day[], period: Period) {
  const groups: Day[][] = [];
  if (period === "Year") {
    const year = days.at(-1)?.date.getFullYear();
    for (const day of days.filter(day => day.date.getFullYear() === year)) {
      if (groups.at(-1)?.[0].key.slice(0,7) !== day.key.slice(0,7)) groups.push([]);
      groups[groups.length-1].push(day);
    }
  } else {
    // Match the Monday start used by the weekly Completion card.
    const size = period === "12 weeks" ? 7 : 1;
    const elapsedWeekDays = daysSinceMonday(days.at(-1)?.date.getDay() ?? 1) + 1;
    const recent = days.slice(period === "Week" ? -7 : period === "Month" ? -30 : -(77 + elapsedWeekDays));
    for (let i=0; i<recent.length; i+=size) groups.push(recent.slice(i,i+size));
  }
  return groups.map(group => {
    const scores = group.flatMap(d => d.score === null ? [] : [d.score]);
    const start = group[0], end = group[group.length-1];
    const partial = period==="12 weeks" && group.length<7;
    const shortDate = (date:Date)=>date.toLocaleDateString("en-US",{month:"short",day:"numeric"});
    const label = period==="12 weeks" ? (partial ? "This wk" : shortDate(start.date)) : end.date.toLocaleDateString("en-US", period==="Week" ? {weekday:"short"} :
      period==="Year" ? {month:"short"} : {month:"short",day:"numeric"});
    const weekRange = start.date.toLocaleDateString("en-US",{month:"short",day:"numeric",...(start.date.getFullYear()!==end.date.getFullYear()?{year:"numeric" as const}:{})})+" – "+end.date.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
    return { label, range: period==="12 weeks" ? weekRange+(partial?" · Week so far":"") : start===end ? start.key : start.key+" – "+end.key,
      tracked: scores.length, total: group.length,
      score: scores.length ? Math.round(scores.reduce((a,b)=>a+b,0)/scores.length) : null };
  });
}

export function streaks(days: Day[]) {
  // Today can extend a streak now, but cannot break it until midnight.
  const closed = days.at(-1)?.strong ? days : days.slice(0, -1);
  let current = 0;
  for (let i = closed.length - 1; i >= 0; i--) {
    if (closed[i].exemptOnly) continue;
    if (!closed[i].strong) break;
    current++;
  }
  let best = 0, run = 0;
  for (const day of closed.slice(-28)) {
    if (day.exemptOnly) continue;
    run = day.strong ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { current, best };
}

export function insight(days: Day[]) {
  const planned = (week: Day[]) => week.filter(d => d.score !== null);
  const recent = planned(days.slice(-7));
  const previous = planned(days.slice(-14, -7));
  if (recent.length < 3 || recent.filter(d => d.done + d.logged > 0).length < 2) {
    const count = recent.filter(d => d.done + d.logged > 0).length;
    return {title: `Activity was recorded on ${count} of the last 7 days, too little for a comparison yet.`, body: ""};
  }
  const average = (week: Day[]) =>
    Math.round(week.reduce((sum, d) => sum + (d.score ?? 0), 0) / week.length);
  if (previous.length >= 3) {
    const now = average(recent), before = average(previous);
    if (Math.abs(now - before) >= 8) {
      return {
        title: `Your average Daily Score is ${now > before ? "up" : "down"} ${Math.abs(now - before)} points.`,
        body: `You averaged ${now} across ${recent.length} planned days, compared with ${before} across ${previous.length} planned days in the previous week.`,
      };
    }
  }
  const sum = (field: "scheduled" | "done" | "active" | "logged") =>
    recent.reduce((n, d) => n + d[field], 0);
  if (recent.filter(d => d.scheduled > 0).length >= 3 && recent.filter(d => d.active > 0).length >= 3) {
    const tasks = Math.round(100 * sum("done") / sum("scheduled"));
    const habits = Math.round(100 * sum("logged") / sum("active"));
    if (Math.abs(tasks - habits) >= 15) {
      return {
        title: tasks > habits ? "Task completion is ahead of habits." : "Habit completion is ahead of tasks.",
        body: `You completed ${sum("done")} of ${sum("scheduled")} scheduled tasks and ${sum("logged")} of ${sum("active")} planned habit check-ins in the last 7 days.`,
      };
    }
  }
  const strong = recent.filter(d => d.strong).length;
  return {
    title: `You reached 80% on ${strong} of ${recent.length} planned days.`,
    body: `Your average Daily Score was ${average(recent)} out of 100.`,
  };
}
