export const mondayFirstWeekdays = [1, 2, 3, 4, 5, 6, 0] as const;

export function daysSinceMonday(weekday: number) {
  return (weekday + 6) % 7;
}

export function startOfCalendarWeek(date: Date) {
  const monday = new Date(date);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - daysSinceMonday(monday.getDay()));
  return monday;
}
