"use client";

import {useEffect, useMemo, useState} from "react";
import HabitCalendar from "../components/HabitCalendar";
import type {Habit} from "../components/Planning";
import css from "../components/progress.module.css";
import {dayKey} from "../lib/progressHistory";

function sampleHabits(today: string): Habit[] {
  const date = (daysAgo: number) => {
    const day = new Date(today + "T12:00:00Z");
    day.setUTCDate(day.getUTCDate() - daysAgo);
    return day.toISOString().slice(0, 10);
  };
  const history = Array.from({length: 400}, (_, daysAgo) => daysAgo);
  const weekdays = [1, 2, 3, 4, 5];
  return [
    {
      id: 1, order: 0, name: "Read a book", createdAt: date(399), completedDates: [],
      trackingRules: [
        {effectiveFrom: date(399), targetMl: null, counter: {target: 10, unit: "pages"}, repeatDays: weekdays, quickAmounts: []},
        {effectiveFrom: date(110), targetMl: null, counter: {target: 15, unit: "pages"}, repeatDays: weekdays, quickAmounts: []},
      ],
      exemptions: {skipped: [date(11), date(32)], pauses: [{from: date(57), until: date(49)}]},
      drinks: history.filter(n => n % 6 !== 2 && weekdays.includes(new Date(date(n) + "T12:00:00Z").getUTCDay()))
        .map(n => ({id: String(n), date: date(n), amountMl: n % 5 === 0 ? 6 : 16, recordedAt: date(n) + "T18:00:00Z"})),
    },
    {
      id: 2, order: 1, name: "Evening walk", createdAt: date(3),
      completedDates: [date(2), date(0)],
    },
    {
      id: 3, order: 2, name: "Water", createdAt: date(81), completedDates: [],
      trackingRules: [{effectiveFrom: date(81), targetMl: 2600, repeatDays: [0, 1, 2, 3, 4, 5, 6], quickAmounts: []}],
      drinks: history.slice(0, 82).filter(n => n % 4 !== 1)
        .map(n => ({id: String(n), date: date(n), amountMl: n % 3 === 0 ? 1600 : 2400, recordedAt: date(n) + "T18:00:00Z"})),
    },
  ];
}

export default function HabitHistoryDemo() {
  const [today, setToday] = useState("");
  useEffect(() => {
    const frame = requestAnimationFrame(() => setToday(dayKey(new Date())));
    return () => cancelAnimationFrame(frame);
  }, []);
  const habits = useMemo(() => today ? sampleHabits(today) : [], [today]);

  return (
    <div className="min-h-screen bg-[#11131d] text-[#eef1fa]">
      <main className={`${css.page} mx-auto w-full max-w-6xl px-4 py-8 sm:px-8`}>
        <header>
          <p className={css.eyebrow}>Atlas · Sample data</p>
          <h1>Progress</h1>
        </header>
        {today && <HabitCalendar habits={habits} today={today}/>}
      </main>
    </div>
  );
}
