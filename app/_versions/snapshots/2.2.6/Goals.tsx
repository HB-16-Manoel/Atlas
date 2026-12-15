"use client";

import { useRef, useState } from "react";
import type { Day } from "@/app/_versions/snapshots/2.2.6/progressHistory";
import css from "@/app/_versions/snapshots/2.2.6/progress.module.css";
import type { Habit, Task } from "@/app/components/Planning";
import { useGoals } from "@/app/hooks/useGoals";
import { goalProgress } from "@/app/lib/data/goalProgress";
import {
  addMilestone,
  removeGoal,
  saveGoal,
  setGoalLink,
  updateMilestone,
  type Goal,
  type GoalInput,
  type Milestone,
} from "@/app/lib/data/goalsRepository";
import GoalEditor, {
  goalInputClass as inputClass,
  goalButtonClass as buttonClass,
} from "@/app/_versions/snapshots/2.0.0/GoalEditor";

export default function Goals({
  tasks,
  habits,
  days, toggleTask, toggleHabit,
}: {
  tasks: Task[];
  habits: Habit[];
  days: Day[];
  toggleTask: (id:number)=>void;
  toggleHabit: (id:number,date:string)=>void;
}) {
  const { snapshot, loading, error, userId, client, refresh } = useGoals();
  const [selected, select] = useState("");
  const current = snapshot.goals.find(g=>g.id===selected) ?? snapshot.goals[0];
  const today = days[days.length-1].key;
  const [editor, setEditor] = useState<{ goal?: Goal } | null>(null);
  const [milestoneTitle, setMilestoneTitle] = useState<Record<string, string>>(
    {},
  );
  const [busy, setBusy] = useState(false);
  const mutationRef = useRef(false);
  const [actionError, setActionError] = useState<string | null>(null);

  function begin(goal?: Goal) {
    setActionError(null);
    // Keep the revision the user began editing, even if background sync refreshes the list.
    setEditor({ goal });
  }

  async function perform(action: () => Promise<unknown>) {
    if (!userId || mutationRef.current) return;
    mutationRef.current = true;
    setBusy(true);
    setActionError(null);
    try {
      await action();
      await refresh();
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : "Could not save. Please try again.",
      );
    } finally {
      mutationRef.current = false;
      setBusy(false);
    }
  }

  async function saveEditor(input: GoalInput) {
    if (!userId || !editor || mutationRef.current)
      throw new Error("Another change is saving. Please wait.");
    mutationRef.current = true;
    setBusy(true);
    try {
      const id = await saveGoal(client, userId, input, editor.goal);
      select(id);
      await refresh();
      setEditor(null);
    } finally {
      mutationRef.current = false;
      setBusy(false);
    }
  }

  const activeTasks = tasks.filter((task) => task.cloudId);
  const activeHabits = habits.filter((habit) => habit.cloudId);

  return (
    <div className="space-y-4 min-w-0">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm text-white/35 md:text-white/55">Your outcomes and next steps</p>
          <h2 className="mt-1 text-[1.75rem] font-semibold tracking-tight md:text-3xl">
            Goals
          </h2>
        </div>
        <div className="flex gap-2 md:items-center">
          {userId && (
            <button
              type="button"
              className={buttonClass}
              onClick={() => begin()}
              disabled={busy || loading}
            >
              New goal
            </button>
          )}
        </div>
      </div>
      {loading ? (
        <p role="status" className="py-6 text-sm text-white/50">
          Loading goals…
        </p>
      ) : !userId ? (
        <p className="rounded-xl border border-white/10 p-5 text-sm text-white/50">
          Sign in to create and sync goals across devices.
        </p>
      ) : (
        <>
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-400/30 p-3 text-sm text-red-200"
            >
              Could not load goals: {error}{" "}
              <button
                type="button"
                onClick={() => void refresh()}
                className="ml-2 underline"
              >
                Try again
              </button>
            </div>
          )}
          {actionError && (
            <p role="alert" className="text-sm text-red-200">
              {actionError}
            </p>
          )}
          {!snapshot.goals.length && !error && (
            <p className="rounded-xl border border-white/10 p-5 text-sm text-white/45 md:text-white/60">
              <span className="md:hidden">No goals yet. Create one to start tracking milestones or a measurable target.</span>
              <span className="hidden md:inline">No goals yet. Create one to track an outcome.</span>
            </p>
          )}
          {current && <label className={css.selector}>All goals
            <select value={current.id} onChange={e=>select(e.target.value)}>
              {snapshot.goals.map(g=><option key={g.id} value={g.id}>{g.title} · {g.status}</option>)}
            </select>
          </label>}
          {snapshot.goals.filter(g=>g.id===current?.id).map((goal) => {
            const milestones = snapshot.milestones.filter(
              (item) => item.goal_id === goal.id,
            );
            const progress = goalProgress(goal, milestones);
            const linkedTasks = snapshot.taskLinks.filter(
              (item) => item.goal_id === goal.id,
            );
            const linkedHabits = snapshot.habitLinks.filter(
              (item) => item.goal_id === goal.id,
            );
            const supporting = activeTasks.filter(t=>linkedTasks.some(l=>l.task_id===t.cloudId));
            const routines = activeHabits.filter(h=>linkedHabits.some(l=>l.habit_id===h.cloudId));
            const next = milestones.find(m=>!m.completed_at);
            return (
              <article
                key={goal.id}
                aria-label={goal.title}
                className="min-w-0 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 md:p-5"
              >
                <div className={css.pair}><div>
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h3 className="break-words text-lg font-medium">
                      {goal.title}
                    </h3>
                    <p className="mt-1 text-xs text-white/40 md:text-white/55">
                      {goal.kind === "milestone"
                        ? "Milestone-based"
                        : "Measurable"}
                      {goal.target_date
                        ? ` · Due ${goal.target_date}`
                        : ""}
                    </p>
                  </div>
                  <span className="rounded-md bg-white/[0.05] px-2 py-1 text-xs text-white/60 md:text-white/75">
                    {goal.status[0].toUpperCase() + goal.status.slice(1)}
                  </span>
                </div>
                <div className="mt-4 flex items-center justify-between gap-3 text-xs text-white/55 md:text-white/70">
                  <span>{progress.label}</span>
                  <span className="md:font-medium md:text-white/85">{progress.percent}%</span>
                </div>
                <div
                  role="progressbar"
                  aria-label={`${goal.title} progress`}
                  aria-valuenow={progress.percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"
                >
                  <div
                    className="h-full rounded-full bg-[#5B7CFF]"
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
                {goal.kind === "measurable" && (
                  <MeasurableUpdate
                    key={`${goal.id}:${goal.revision}`}
                    goal={goal}
                    busy={busy}
                    onSave={(value) =>
                      void perform(() =>
                        saveGoal(
                          client,
                          userId,
                          {
                            title: goal.title,
                            description: goal.description,
                            target_date: goal.target_date,
                            status: goal.status,
                            kind: goal.kind,
                            target_value: goal.target_value,
                            current_value: value,
                            unit: goal.unit,
                          },
                          goal,
                        ),
                      )
                    }
                  />
                )}
                {goal.kind==="milestone" && goal.status!=="completed" && <p className="mt-3 text-sm text-white/70">
                  {next ? "Next milestone · "+next.title : !milestones.length ? "No milestones yet." : "All milestones complete."}
                </p>}
                </div>
                <div className={css.support}><h4>Linked tasks and habits</h4>
                  {!supporting.length && !routines.length && <p>Link work in Details to see it here.</p>}
                  {supporting.map(t=><label key={t.cloudId}>
                    <input type="checkbox" checked={t.completed} onChange={()=>toggleTask(t.id)}/>
                    <span>{t.text}<small>Task · {t.date}</small></span>
                  </label>)}
                  {routines.map(h=><label key={h.cloudId}>
                    <input type="checkbox" disabled={h.createdAt>today} checked={h.completedDates.includes(today)} onChange={()=>toggleHabit(h.id,today)}/>
                    <span>{h.name}<small>Habit · Today</small></span>
                  </label>)}
                  <p>Goal progress comes from {goal.kind==="milestone"?"completed milestones":"the measured value"}.</p>
                </div></div>
                <details className="group mt-4 border-t border-white/[0.07] pt-3">
                  <summary className="w-fit cursor-pointer rounded-md py-2 text-sm text-white/55 hover:text-white/80 focus-visible:outline-2 focus-visible:outline-[#7892FF] md:inline-flex md:min-h-9 md:items-center md:gap-2 md:rounded-lg md:border md:border-white/[0.08] md:bg-white/[0.035] md:px-3 md:text-white/70 md:transition-colors md:hover:border-white/[0.16] md:hover:bg-white/[0.07] md:hover:text-white/95 md:group-open:border-[#7892FF]/25 md:group-open:text-white/90 md:[&::-webkit-details-marker]:hidden">
                    Details{" "}
                    <span className="ml-2 text-xs text-white/30 md:ml-1 md:text-white/60">
                      {goal.kind === "milestone"
                        ? `${milestones.length} ${milestones.length === 1 ? "milestone" : "milestones"} · `
                        : ""}
                      {linkedTasks.length + linkedHabits.length} linked{" "}
                      {linkedTasks.length + linkedHabits.length === 1 ? "activity" : "activities"}
                    </span>
                    <svg aria-hidden="true" className="ml-1 hidden text-white/45 transition-transform group-open:rotate-180 md:block" width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  </summary>
                  <div className="mt-3 space-y-5 md:mt-5 md:space-y-6">
                    <div className="flex items-start justify-between gap-4">
                      <p className="min-w-0 whitespace-pre-wrap break-words text-sm text-white/55 md:hidden">{goal.description || "No description added."}</p>
                      {goal.description && <p className="hidden min-w-0 whitespace-pre-wrap break-words text-sm text-white/65 md:block">{goal.description}</p>}
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          className={`${buttonClass} shrink-0`}
                          onClick={() => begin(goal)}
                          disabled={busy}
                        >
                          Edit goal
                        </button>
                      </div>
                    </div>
                    {goal.kind === "milestone" && (
                      <div className="space-y-2">
                        <p className="text-xs uppercase tracking-wide text-white/35 md:text-white/55">
                          Milestones
                        </p>
                        {!milestones.length && (
                          <p className="text-sm text-white/40">
                            Add the steps that will move this goal forward.
                          </p>
                        )}
                        {milestones.map((item) => (
                          <MilestoneRow
                            key={`${item.id}:${item.revision}`}
                            item={item}
                            busy={busy}
                            onChange={(changes) =>
                              void perform(() =>
                                updateMilestone(client, userId, item, changes),
                              )
                            }
                          />
                        ))}
                        <form
                          className="flex gap-2"
                          onSubmit={(event) => {
                            event.preventDefault();
                            const title = milestoneTitle[goal.id]?.trim();
                            if (!title) return;
                            void perform(async () => {
                              await addMilestone(
                                client,
                                userId,
                                goal.id,
                                title,
                                milestones.length,
                              );
                              setMilestoneTitle((values) => ({
                                ...values,
                                [goal.id]: "",
                              }));
                            });
                          }}
                        >
                          <input
                            aria-label={`New milestone for ${goal.title}`}
                            className={inputClass}
                            maxLength={160}
                            placeholder="Add a milestone"
                            value={milestoneTitle[goal.id] ?? ""}
                            onChange={(event) =>
                              setMilestoneTitle((values) => ({
                                ...values,
                                [goal.id]: event.target.value,
                              }))
                            }
                          />
                          <button
                            className={buttonClass}
                            disabled={busy || !milestoneTitle[goal.id]?.trim()}
                          >
                            Add
                          </button>
                        </form>
                      </div>
                    )}
                    <div className="border-t border-white/[0.07] pt-4">
                      <p className="text-xs uppercase tracking-wide text-white/35 md:text-white/55">
                        Linked activity
                      </p>
                      <p className="mt-1 text-xs text-white/40 md:text-white/55">
                        Tasks and habits provide context. Only{" "}
                        {goal.kind === "milestone"
                          ? "completed milestones change"
                          : "the current measurable value changes"}{" "}
                        goal progress.
                      </p>
                      <div className="mt-3 grid gap-4 md:grid-cols-2">
                        {renderLinks(
                          "task",
                          goal,
                          linkedTasks,
                          activeTasks.map((task) => ({
                            id: task.cloudId!,
                            label: task.text,
                            detail: task.completed ? "Completed" : task.date,
                          })),
                        )}
                        {renderLinks(
                          "habit",
                          goal,
                          linkedHabits,
                          activeHabits.map((habit) => ({
                            id: habit.cloudId!,
                            label: habit.name,
                            detail: `${habit.completedDates.length} check-ins`,
                          })),
                        )}
                      </div>
                    </div>
                    <div className="border-t border-white/[0.07] pt-3 md:hidden">
                      <button
                        type="button"
                        className="min-h-10 rounded-lg px-2 text-xs text-red-200/65 hover:bg-red-400/5 focus-visible:outline-2 focus-visible:outline-[#7892FF]"
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm(`Delete ${goal.title}?`))
                            void perform(() =>
                              removeGoal(client, userId, goal),
                            );
                        }}
                      >
                        Delete goal
                      </button>
                    </div>
                    <div className="hidden border-t border-white/[0.08] pt-4 md:block">
                      <button
                        type="button"
                        className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-red-300/25 px-3 text-xs text-red-200/75 transition-colors hover:border-red-300/55 hover:bg-red-400/[0.08] hover:text-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-300/70"
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm(`Delete ${goal.title}?`))
                            void perform(() => removeGoal(client, userId, goal));
                        }}
                      >
                        <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M10 4h4M6 7l1 13h10l1-13M10 11v6m4-6v6" /></svg>
                        Delete
                      </button>
                    </div>
                  </div>
                </details>
                <HabitCalendar habits={routines} days={days}/>
              </article>
            );
          })}
        </>
      )}
      {editor && userId && (
        <GoalEditor
          goal={editor.goal}
          onSave={saveEditor}
          onDismiss={() => {
            if (!mutationRef.current) setEditor(null);
          }}
        />
      )}
    </div>
  );

  function renderLinks(
    type: "task" | "habit",
    goal: Goal,
    links: {
      id: string;
      goal_id: string;
      task_id?: string;
      habit_id?: string;
    }[],
    options: { id: string; label: string; detail: string }[],
  ) {
    const key = type === "task" ? "task_id" : "habit_id";
    const linked = options.filter((option) =>
      links.some((link) => link[key] === option.id),
    );
    const available = options.filter(
      (option) => !links.some((link) => link[key] === option.id),
    );
    return (
      <div className="min-w-0">
        <p className="mb-2 text-sm text-white/65 md:text-white/75">
          {type === "task" ? "Tasks" : "Habits"}
        </p>
        {!linked.length && <p className="mb-2 hidden text-xs text-white/45 md:block">None linked</p>}
        {linked.map((option) => (
          <div
            key={option.id}
            className="flex min-w-0 items-center justify-between gap-2 py-1 text-sm"
          >
            <span
              className="min-w-0 truncate text-white/60 md:text-white/75"
              title={option.label}
            >
              {option.label}{" "}
              <span className="text-xs text-white/30 md:text-white/50">· {option.detail}</span>
            </span>
            <button
              type="button"
              className="min-h-11 shrink-0 px-2 text-xs text-white/40 hover:text-white md:text-white/55"
              aria-label={`Unlink ${option.label}`}
              disabled={busy}
              onClick={() =>
                void perform(() =>
                  setGoalLink(
                    client,
                    userId!,
                    goal.id,
                    type,
                    option.id,
                    links.find((link) => link[key] === option.id),
                  ),
                )
              }
            >
              Unlink
            </button>
          </div>
        ))}
        <div className="hidden md:block">
          <ActivityPicker
            type={type}
            goalTitle={goal.title}
            options={available}
            busy={busy}
            onPick={(id) => void perform(() => setGoalLink(client, userId!, goal.id, type, id))}
          />
        </div>
        <select
          aria-label={`Link an existing ${type} to ${goal.title}`}
          className={`${inputClass} mt-1 md:hidden`}
          value=""
          disabled={busy || !available.length}
          onChange={(event) => {
            if (event.target.value)
              void perform(() =>
                setGoalLink(client, userId!, goal.id, type, event.target.value),
              );
          }}
        >
          <option value="">
            {available.length ? `Link ${type}…` : `No ${type}s available`}
          </option>
          {available.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
    );
  }
}

function ActivityPicker({
  type,
  goalTitle,
  options,
  busy,
  onPick,
}: {
  type: "task" | "habit";
  goalTitle: string;
  options: { id: string; label: string; detail: string }[];
  busy: boolean;
  onPick: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const matches = options.filter((option) => option.label.toLowerCase().includes(query.trim().toLowerCase()));
  if (!options.length) return null;
  return (
    <details ref={detailsRef} className="relative w-fit max-w-full">
      <summary className="flex min-h-9 max-w-full cursor-pointer list-none items-center gap-1.5 rounded-lg border border-white/10 px-2.5 text-xs text-white/70 hover:bg-white/[0.05] hover:text-white focus-visible:outline-2 focus-visible:outline-[#7892FF] [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true">+</span> Link {type}
      </summary>
      <div className="absolute left-0 top-full z-20 mt-1 w-64 max-w-[min(16rem,80vw)] rounded-xl border border-white/10 bg-[#1B2033] p-2 shadow-xl">
        <input
          type="search"
          aria-label={`Search ${type}s to link to ${goalTitle}`}
          placeholder={`Find a ${type}`}
          className={`${inputClass} mb-1 w-full`}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="max-h-48 overflow-y-auto">
          {matches.map((option) => (
            <button key={option.id} type="button" disabled={busy} className="block w-full rounded-lg px-2 py-2 text-left text-sm text-white/80 hover:bg-white/[0.07] focus-visible:outline-2 focus-visible:outline-[#7892FF] disabled:opacity-50" onClick={() => { onPick(option.id); detailsRef.current?.removeAttribute("open"); setQuery(""); }}>
              <span className="block truncate">{option.label}</span>
              <span className="block truncate text-xs text-white/50">{option.detail}</span>
            </button>
          ))}
          {!matches.length && <p className="px-2 py-3 text-xs text-white/55">No matching {type}s</p>}
        </div>
      </div>
    </details>
  );
}
function MilestoneRow({
  item,
  busy,
  onChange,
}: {
  item: Milestone;
  busy: boolean;
  onChange: (change: {
    title?: string;
    completed_at?: string | null;
    deleted_at?: string;
  }) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(item.title);
  return (
    <div className="flex min-w-0 items-center gap-2">
      <input
        type="checkbox"
        className="h-5 w-5 accent-[#5B7CFF]"
        aria-label={`Complete ${item.title}`}
        checked={Boolean(item.completed_at)}
        disabled={busy}
        onChange={() =>
          onChange({
            completed_at: item.completed_at ? null : new Date().toISOString(),
          })
        }
      />
      {editing ? (
        <form
          className="flex min-w-0 flex-1 gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (title.trim()) {
              onChange({ title: title.trim() });
              setEditing(false);
            }
          }}
        >
          <input
            aria-label="Milestone title"
            autoFocus
            required
            maxLength={160}
            className={inputClass}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <button className={buttonClass} disabled={busy}>
            Save
          </button>
        </form>
      ) : (
        <span
          className={`min-w-0 flex-1 break-words text-sm ${item.completed_at ? "text-white/35 line-through" : "text-white/70"}`}
        >
          {item.title}
        </span>
      )}
      <button
        type="button"
        className="min-h-11 px-1 text-xs text-white/40 md:text-white/60 md:hover:text-white md:focus-visible:outline-2 md:focus-visible:outline-[#7892FF]"
        disabled={busy}
        onClick={() => {
          if (editing) {
            setTitle(item.title);
            setEditing(false);
          } else setEditing(true);
        }}
      >
        {editing ? "Cancel" : "Edit"}
      </button>
      <button
        type="button"
        className="min-h-11 px-1 text-xs text-white/40 md:text-red-200/65 md:hover:text-red-100 md:focus-visible:outline-2 md:focus-visible:outline-red-300/70"
        disabled={busy}
        onClick={() => {
          if (window.confirm(`Delete milestone ${item.title}?`))
            onChange({ deleted_at: new Date().toISOString() });
        }}
      >
        Delete
      </button>
    </div>
  );
}

function MeasurableUpdate({
  goal,
  busy,
  onSave,
}: {
  goal: Goal;
  busy: boolean;
  onSave: (value: number) => void;
}) {
  const [value, setValue] = useState(goal.current_value.toString());
  return (
    <details className="group mt-3">
      <summary className="w-fit cursor-pointer rounded-md py-2 text-sm text-white/60 hover:text-white focus-visible:outline-2 focus-visible:outline-[#7892FF] md:inline-flex md:min-h-9 md:items-center md:gap-2 md:rounded-lg md:border md:border-white/[0.08] md:bg-white/[0.035] md:px-3 md:text-white/75 md:transition-colors md:hover:border-white/[0.16] md:hover:bg-white/[0.07] md:hover:text-white md:group-open:border-[#7892FF]/25 md:group-open:text-white/90 md:[&::-webkit-details-marker]:hidden">
        Update value <svg aria-hidden="true" className="hidden text-white/45 transition-transform group-open:rotate-180 md:block" width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </summary>
      <form
        className="mt-2 flex flex-wrap items-end gap-2 md:mt-4 md:gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const parsed = Number(value);
          if (Number.isFinite(parsed) && parsed >= 0) onSave(parsed);
        }}
      >
        <label className="text-xs text-white/50">
          Current value
          <input
            type="number"
            min="0"
            step="0.01"
            required
            className={`${inputClass} mt-1 w-32`}
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        </label>
        <span className="pb-3 text-xs text-white/40">{goal.unit}</span>
        <button className={buttonClass} disabled={busy}>
          Update
        </button>
      </form>
    </details>
  );
}

function HabitCalendar({ habits, days }: { habits: Habit[]; days: Day[] }) {
  const [id,select]=useState("");
  const habit=habits.find(h=>h.cloudId===id) ?? habits[0];
  const [selected,setSelected]=useState(days.length-1);
  if (!habit) return <p className="mt-4 border-t border-white/10 pt-4 text-sm text-white/60">Link a habit to see its 13-week history.</p>;
  const cells=days.map(day=>{
    const state=day.key<habit.createdAt ? "Before start" : habit.completedDates.includes(day.key)
      ? "Completed" : day.score===null ? "No tracking data" : "Not checked";
    return {state, label:day.key+" · "+state};
  });
  return <section className={css.calendar}>
    <div className={css.row}><h4>Habit history · 13 weeks</h4>
      {habits.length>1 ? <select aria-label="Linked habit" value={habit.cloudId} onChange={e=>select(e.target.value)}>
        {habits.map(h=><option key={h.cloudId} value={h.cloudId}>{h.name}</option>)}
      </select> : <span>{habit.name}</span>}
    </div>
    <p>{days[0].key} – {days[days.length-1].key}</p>
    <div className={css.history}>
      <div className={css.squares}>
        {cells.map(({label,state},i)=><button type="button" key={days[i].key} aria-label={label} title={label}
          data-state={state} tabIndex={i===selected?0:-1} aria-pressed={i===selected}
          onClick={()=>setSelected(i)} onFocus={()=>setSelected(i)}
          onKeyDown={e=>{
            const delta:Record<string,number>={ArrowUp:-1,ArrowDown:1,ArrowLeft:-7,ArrowRight:7,Home:-i,End:90-i};
            if(e.key in delta){
              e.preventDefault();
              const target=e.currentTarget.parentElement?.children[i+delta[e.key]];
              if(target instanceof HTMLButtonElement)target.focus();
            }
          }}/>)}
      </div>
      <div><output>{cells[selected].label}</output>
        <p>Read down each week, oldest to newest. Use arrow keys or tap a day.</p>
        <div className={css.key}>{["Completed","Not checked","No tracking data","Before start"].map(state=><span key={state}><i data-state={state}/>{state}</span>)}</div>
        <p>Not checked means other activity was recorded that day or a check-in was undone.</p>
      </div>
    </div>
  </section>;
}
