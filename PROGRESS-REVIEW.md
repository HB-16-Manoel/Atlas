# Progress in Atlas 2.3.0

The chart shows the same equal-weight Daily Score as Home. A scheduled task and an active habit each count once on that date. A day with a plan but no completions scores zero. A date with no plan has no score and leaves a gap. Compared with 2.2.6, averages can fall because they include previously omitted planned zeroes. This is a display calculation. No history is backfilled. Changes to tasks, habits or past check-ins can change the reconstructed scores.

Week and Month show 7 and 30 days. Three Months averages each of 12 rolling seven-day groups. Year averages each of 12 calendar months including this month to date. Both averages include only planned days. Hover, focus or tap to read a point. Arrow keys move between points and Escape dismisses details.

Completion counts opportunities from Sunday through today. A streak counts consecutive dates with a rounded Daily Score of at least 80. Today extends a streak immediately when it qualifies. Otherwise the streak stands through yesterday until local midnight. A finished day with a lower score or no plan interrupts the run. Current uses available chart history (up to 12 calendar months). Best counts up to 28 days ending on the same qualifying or closed date.

Insight looks at seven days including today. It needs at least three planned days and two days with completions for a summary. It compares averages only with at least three planned days in the previous week, and compares tasks with habits only with at least three days of each.

Goal progress follows completed milestones or the measured value. Linked task and habit checkboxes use normal Atlas writes. A habit cell shows Before start until its start date, then Checked or Not checked. An unchecked day gives no reason for the missing check-in.

Run node scripts/test-progress-history.mjs for calculations. Run npm run test:desktop-progress for isolated browser checks using mock auth and cloud tables.
