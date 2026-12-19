# Hydration habits — Atlas 2.5.0

Amount tracking is optional under More options in Add habit. Legacy habits remain daily check-off habits.

## Completion and history

Store whole mL. One scheduled habit contributes at most one completion. Threshold: 85% of target rounded to the nearest 50 mL, capped at target (2,600 -> 2,200 mL). Full target and over-target logs add no extra score. Empty scheduled days are incomplete. Rest days are excluded from Daily Score denominators and individual habit streaks. Today cannot break an in-progress streak.

New habits take their rule from creation date. Editing the tracking mode, target, saved quick amounts or weekdays starts a new rule tomorrow (or the habit's start date if later). Repeated edits replace that pending rule. Earlier rules and historical checks remain intact. Names update immediately. Correct past logs against the rule on their date. No past habit creation was added.

## Storage

Additive JSONB columns on habits hold dated rules and individual entries, protected by existing owner RLS and optimistic revision checks. Concurrent writes show Atlas's existing conflict state rather than silently overwrite another device's saved entries. Old clients omit these columns when saving. Existing habit_completions remain unchanged; amount completion is derived, never one check-in per drink.

Home, Planning, Progress, Journal, linked-goal activity, history and Standby share eligibility/completion helpers. Archived versions retain historical UI/calculations; use current Atlas for hydration.

## Verification

Unit checks cover standard/amount/empty/rest days, threshold, over-target, corrections/removal, past completion, equal weighting and cross-year scheduled streaks. Isolated PostgreSQL checks cover migration defaults, validation, persisted entries, cross-account RLS, ownership reassignment and anonymous access. Browser tests use an isolated API and production app, leaving user data untouched.

Physical-device interactions and simultaneous edits on two real signed-in devices require manual testing. Mobile interaction remains a separate design pass.
