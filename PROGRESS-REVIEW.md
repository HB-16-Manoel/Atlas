# Progress preview and history rules

Open Progress after signing in. The page follows one document scroll from the Daily Score to the selected goal, habit history, weekly counts, streaks and Insight. Use Details to manage a goal. Linked activity uses the existing task and habit setters. Only milestone completion or the current measured value changes goal percentage.

## What qualifies as evidence

- A completed task on its scheduled date or an active habit completion on its check-in date counts as work. A correction can be made later.
- An explicit uncompleted task event matching both the surviving task ID and task date, or a removed check-in for a surviving active habit and date, is evidence of an interaction. A zero is reconstructed when this evidence exists and no scheduled work is currently complete. It is not a stored daily score.
- Opening Atlas, creating or scheduling an item, an unchecked task and an active habit alone supply no evidence. An absent score breaks the line. A habit square is “Not checked” only on a date with evidence and no current check-in for that habit. Before its start date it has its own state.
- None of these records proves that a person reviewed their entire day, chose to skip a habit, or worked at a particular time. Undoing an accidental check and correcting an old date are indistinguishable from some other edits. Deleted records and changes to plans can change reconstructed history. No backfill, schema changes or account data exports.
- If deliberate review matters, add an optional “Review day” action and an owner-scoped record unique by user and local date with a review timestamp. Count only explicit future reviews. Keep scores derived from activity.

## Calculations

Week and Month show 7 and 30 daily points. Three Months uses 12 rolling seven-day averages. Year uses 12 calendar months including the current partial month. Only evidenced days enter averages. Empty buckets leave gaps and partially tracked buckets report coverage. A missing day within a bucket is excluded, not drawn as an individual point.

Weekly counts include Sunday through today and include unrecorded scheduled opportunities. A streak counts consecutive dates at the existing rounded 80% threshold through today, bounded to 28 days for both current and best. A gap interrupts verification without certifying failure. Insight requires seven tracked days within 28 and reports only the observed count meeting the threshold.

## Verification

Run node scripts/test-progress-history.mjs for evidence and aggregation cases. Run npm run test:desktop-progress for the isolated browser test using mock auth and cloud tables. The integration test checks user separation, both goal types, correction and linking behavior, habit selection, keyboard controls and document scrolling. Real-device sync and production rows were not exercised.
