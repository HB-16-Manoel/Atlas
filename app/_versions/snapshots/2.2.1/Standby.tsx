"use client";
import { useArchiveBase } from "@/app/components/VersionButton";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/app/components/AuthProvider";
import Settings from "@/app/_versions/snapshots/2.1.14/Settings";
import type { Task } from "@/app/components/Planning";
import { useAtlasData } from "@/app/hooks/useAtlasData";
import { calculateDailyScore } from "@/app/_versions/snapshots/2.1.11/dailyScore";
import { getUpcomingEvents, localDateKey } from "@/app/_versions/snapshots/2.2.1/upcomingEvents";
import { activeSession, displayTime, parseMinutes, phaseMessage, duration, elapsedAt, initialTimer, recover, toggleTimer, type Mode, type Timer } from "@/app/_versions/snapshots/2.2.1/timer";
import styles from "@/app/_versions/snapshots/2.2.1/standby.module.css";

type Section = "Dashboard" | "Focus" | "Studio" | "Settings";
const navigation = [
  { name: "Dashboard", icon: "▦" },
  { name: "Focus", icon: "◷" },
  { name: "Studio", icon: "⌘" },
] as const;



function readLocal<T,>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function writeLocal(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function Digital({ timer }: { timer: Timer }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (timer.started === null) return;
    let timeout: number;
    function tick() {
      clearTimeout(timeout);
      const t = Date.now();
      setNow(t);
      if (!document.hidden) timeout = window.setTimeout(tick, 1000 - elapsedAt(timer, t) % 1000);
    }
    document.addEventListener("visibilitychange", tick);
    tick();
    return () => {
      clearTimeout(timeout);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [timer]);
  const text = displayTime(timer, now);
  return <div role="timer" aria-live="off" className={styles.digital} data-long={text.length > 5}>{text}</div>;
}

const TimerFace = Digital;

function durationText(value: number) {
  const seconds = Math.round(value * 60);
  return Number.isInteger(value) ? String(value) : Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function pausedSnapshot(timer: Timer) {
  return timer.started === null ? timer : toggleTimer(timer, Date.now());
}

function Focus({ timer, save, tasks, linked, link }: {
  timer: Timer;
  save: (timer: Timer) => void;
  tasks: Task[];
  linked: string;
  link: (id: string) => void;
}) {
  const [immersive, setImmersive] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [undo, setUndo] = useState<{ previous: Timer; task: string } | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  useEffect(() => {
    if (!copyStatus) return;
    const timeout = window.setTimeout(() => setCopyStatus(""), 2200);
    return () => clearTimeout(timeout);
  }, [copyStatus]);
  const [pending, setPending] = useState<{ mode: Mode } | { task: string } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const confirmation = useRef<HTMLDialogElement>(null);
  const hide = useRef<number>(undefined);
  const running = timer.started !== null;
  const active = activeSession(timer);
  const reset = { ...timer, started: null, elapsed: 0, phase: "work" as const, finished: false };
  const linkedTask = tasks.find((task) => task.cloudId === linked);
  const fields = timer.mode === "pomodoro" ? ["work", "break"] as const
    : timer.mode === "countdown" ? ["countdown"] as const : [];
  const invalid = fields.some((field) => drafts[field] !== undefined && parseMinutes(drafts[field]) === null);

  useEffect(() => {
    if (immersive) dialog.current?.showModal();
    return () => clearTimeout(hide.current);
  }, [immersive]);
  useEffect(() => {
    if (pending) confirmation.current?.showModal();
    else confirmation.current?.close();
  }, [pending]);
  useEffect(() => {
    if (!undo) return;
    const timeout = setTimeout(() => setUndo(null), 15000);
    return () => clearTimeout(timeout);
  }, [undo]);

  function reveal() {
    setRevealed(true);
    clearTimeout(hide.current);
    hide.current = window.setTimeout(() => {
      dialog.current?.focus({ preventScroll: true });
      setRevealed(false);
    }, 4000);
  }

  function replaceSession(next: Timer) {
    if (active || timer.finished) {
      const previous = pausedSnapshot(timer);
      setUndo({ previous, task: linked });
    }
    setDrafts({});
    setCopyStatus("");
    save(next);
  }

  function minutes(field: "countdown" | "work" | "break", label: string) {
    const value = drafts[field] ?? durationText(timer[field]);
    return <label className={styles.field}>{label}
      <input type="text" inputMode="text" value={value} disabled={active} placeholder="M:SS"
        aria-invalid={parseMinutes(value) === null} aria-describedby="duration-help"
        onChange={(event) => {
          const raw = event.target.value;
          setDrafts({ ...drafts, [field]: raw });
          const parsed = parseMinutes(raw);
          if (parsed !== null) save({ ...reset, [field]: parsed });
        }} />
    </label>;
  }

  const controls = !immersive || revealed || timer.finished;
  const content = <>
    {immersive ? controls && <div className={styles.actions}>
      <button onClick={() => setImmersive(false)}>Exit immersive</button>
    </div> : <div className={styles.actions} aria-label="Timer view">
      <button aria-pressed="true">Standard</button>
      <button disabled={invalid} onClick={() => { setImmersive(true); setRevealed(false); }}>Immersive</button>
    </div>}
    <div className={styles.focusGrid}>
      <div className={styles.panel}>
        {controls && <p className={styles.eyebrow}>
          {timer.mode === "pomodoro" ? `Pomodoro · ${timer.phase === "work" ? "Work" : "Break"}` : timer.mode}
        </p>}
        <TimerFace timer={timer} />
        {(controls || !running) && <p role="status" className={styles.muted}>
          {phaseMessage(timer) || (timer.finished ? "Countdown finished." : running ? "Running" : active ? "Ⅱ Paused" : "Ready")}
        </p>}
        {controls && linkedTask && <p className={styles.linked}>{linkedTask.text}</p>}
        {controls && <div className={styles.actions}>
          <button className={styles.primary} disabled={invalid} onClick={() => {
            setUndo(null);
            setCopyStatus("");
            save(toggleTimer(timer, Date.now()));
          }}>{running ? "Pause" : active ? "Resume" : "Start"}</button>
          <button onClick={() => replaceSession(reset)}>Reset</button>
          {timer.mode === "stopwatch" && active && <button onClick={async () => {
            try {
              await navigator.clipboard.writeText(displayTime(timer, Date.now()));
              setCopyStatus("Copied");
            } catch { setCopyStatus("Copy unavailable"); }
          }}>{copyStatus || "Copy time"}</button>}
        </div>}
        {undo && <div className={styles.actions} role="status">
          <span>{displayTime(undo.previous, 0)} reset</span>
          <button onClick={() => {
            save(undo.previous);
            link(undo.task);
            setUndo(null);
            setDrafts({});
          }}>Undo</button>
        </div>}
      </div>
      {!immersive && <details className={styles.timerSettings}><summary>Timer setup</summary>
        <div className={styles.actions} aria-label="Timer mode">
          {(["countdown", "stopwatch", "pomodoro"] as const).map((mode) =>
            <button key={mode} aria-pressed={timer.mode === mode} onClick={() => {
              if (mode === timer.mode) return;
              if (active) setPending({ mode });
              else replaceSession({ ...reset, mode });
            }}>{mode[0].toUpperCase() + mode.slice(1)}</button>)}
        </div>
        {timer.mode !== "stopwatch" && <>
          <div className={styles.actions}>
            {timer.mode === "countdown" ? minutes("countdown", "Minutes") : <>
              {minutes("work", "Work minutes")}{minutes("break", "Break minutes")}
            </>}
          </div>
          {timer.mode === "countdown" && <div className={styles.actions}>
            {[5, 15, 25, 50].map((countdown) =>
              <button key={countdown} disabled={active} onClick={() => { replaceSession({ ...reset, countdown }); }}>{countdown} min</button>)}
          </div>}
          <p id="duration-help" className={styles.muted} role={invalid ? "alert" : undefined}>
            {active ? "Reset to edit the duration." : invalid ? "Enter 0:01 to 180:00 in minutes or M:SS." : "Minutes or M:SS · 0:30 for 30 seconds"}
          </p>
        </>}
        <label className={styles.field}>Linked task
          <select value={linkedTask ? linked : ""} onChange={(event) => {
            const task = event.target.value;
            if (active && linkedTask) setPending({ task });
            else link(task);
          }}>
            <option value="">No linked task</option>
            {tasks.filter((task) => task.cloudId && (!task.completed || task.cloudId === linked)).map((task) =>
              <option key={task.cloudId} value={task.cloudId}>{task.text}</option>)}
          </select>
        </label>
      </details>}
    </div>
  </>;
  return immersive
    ? <dialog ref={dialog} className={styles.immersive} aria-label="Immersive focus timer. Tap or press Enter for controls."
        onClick={reveal} onKeyDown={(e) => {
          if (e.key === "Escape") return;
          clearTimeout(hide.current);
          if (!controls && ["Enter", " ", "Tab"].includes(e.key)) { e.preventDefault(); setRevealed(true); }
        }}
        onCancel={(event) => { event.preventDefault(); setImmersive(false); }}>{content}</dialog>
    : <section className={styles.focus} aria-label="Focus timer">{content}
        <dialog ref={confirmation} className={styles.confirm} aria-label="Change session" onCancel={() => setPending(null)}>
          {pending && <>
            <p>{"mode" in pending ? "Switching timers resets this session." : "Keep the current time with the new selection?"}</p>
            <div className={styles.actions}>
              <button onClick={() => setPending(null)}>Cancel</button>
              {"task" in pending && <button onClick={() => { link(pending.task); setPending(null); }}>Continue session</button>}
              <button onClick={() => {
                if ("mode" in pending) replaceSession({ ...reset, mode: pending.mode });
                else { replaceSession(toggleTimer(reset, Date.now())); link(pending.task); }
                setPending(null);
              }}>{"mode" in pending ? "Reset and switch" : "Start new session"}</button>
            </div>
          </>}
        </dialog>
      </section>;
}

const projects = [
  { id: "Atlas", name: "Atlas", repo: "Atlas", description: "Plan tasks, track habits, and review personal progress.", href: "/" },
  { id: "Monte", name: "Monte", repo: "Monte", description: "Development workspace for Monte." },
  { id: "Scribble", name: "Scribble", repo: "Scribble", description: "Development workspace for Scribble." },
  { id: "School-Portal", name: "School Portal", repo: "School-Portal", description: "Henrique’s school portal." },
];

type Commit = { sha: string; message: string; date: string; branch: string };

function StationClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timeout: number;
    const update = () => {
      window.clearTimeout(timeout);
      const time = new Date();
      setNow(time);
      timeout = window.setTimeout(update, 60_000 - (time.getTime() % 60_000));
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return <time className={styles.clock} dateTime={now.toISOString()}>
    <span>{now.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}</span>
    <strong>{now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</strong>
  </time>;
}

function Studio({ storageKey, onStorageError }: { storageKey: string; onStorageError: () => void }) {
  const [id, select] = useState(() => {
    const saved = readLocal<string>(storageKey + ":project", "Atlas");
    return projects.some((item) => item.id === saved) ? saved : "Atlas";
  });
  const [commit, setCommit] = useState<Commit | "error" | null>(null);
  const project = projects.find((entry) => entry.id === id) ?? projects[0];
  const repo = `https://github.com/HB-16-Manoel/${project.repo}`;

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/standby/commit", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("GitHub unavailable");
        const result = await response.json() as Commit;
        if (!controller.signal.aborted) setCommit(result);
      })
      .catch(() => { if (!controller.signal.aborted) setCommit("error"); });
    return () => controller.abort();
  }, []);

  return <section aria-label="Studio">
    <div className={styles.studioBanner}>
      <div><h2>{project.name}</h2><p className={styles.muted}>{project.description}</p>
        {id === "Atlas" && commit && commit !== "error" && <p className={styles.eyebrow}>{commit.branch}</p>}
      </div>
      <label className={styles.field}>Project
        <select value={id} onChange={(event) => {
          select(event.target.value);
          if (!writeLocal(storageKey + ":project", event.target.value)) onStorageError();
        }}>
          {projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
    </div>
    <div className={styles.studioGrid}>
      <article className={styles.panel}>
        <h2>Latest commit</h2>
        {id !== "Atlas" ? <p className={styles.muted}>Commit details are available to repository members on GitHub.</p>
          : commit === "error" ? <p role="status">GitHub is temporarily unavailable.</p>
          : !commit ? <p role="status">Loading latest commit…</p>
          : <>
            <p className={styles.commitMessage}>{commit.message.split("\n")[0]}</p>
            <p className={styles.muted}>{commit.branch} · <time dateTime={commit.date}>{new Date(commit.date).toLocaleString()}</time></p>
            <a className={styles.projectLink} href={`${repo}/commit/${commit.sha}`}>{commit.sha.slice(0, 7)} ↗</a>
          </>}
      </article>
      <ProjectNotes key={id} noteKey={`${storageKey}:studio:${id}:notes`}
        legacyKey={id === "Atlas" ? `${storageKey}:notes` : undefined} onStorageError={onStorageError} />
    </div>
    <div className={styles.studioLinks}>
      <a href={repo}>GitHub ↗</a>
      {project.href && <Link href={project.href}>Open project ↗</Link>}
    </div>
  </section>;
}

function ProjectNotes({ noteKey, legacyKey, onStorageError }: {
  noteKey: string;
  legacyKey?: string;
  onStorageError: () => void;
}) {
  const [notes, setNotes] = useState(() =>
    readLocal(noteKey, legacyKey ? readLocal(legacyKey, "") : ""));
  const editor = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const node = editor.current;
    if (!node) return;
    const position = readLocal(noteKey + ":position", { scroll: 0, start: 0, end: 0 });
    node.setSelectionRange(position.start, position.end);
    node.scrollTop = position.scroll;
    const remember = () => writeLocal(noteKey + ":position", {
      scroll: node.scrollTop, start: node.selectionStart, end: node.selectionEnd,
    });
    window.addEventListener("pagehide", remember);
    node.addEventListener("blur", remember);
    return () => {
      window.removeEventListener("pagehide", remember);
      node.removeEventListener("blur", remember);
    };
  }, [noteKey]);
  return <label className={styles.panel}>
    <strong>Development notes</strong>
    <textarea ref={editor} className={styles.notes}
      onScroll={(e) => {
        const node = e.currentTarget;
        writeLocal(noteKey + ":position", { scroll: node.scrollTop, start: node.selectionStart, end: node.selectionEnd });
      }} value={notes} maxLength={20000}
      placeholder="Ideas, bugs, and next steps"
      onChange={(event) => {
        const value = event.target.value;
        setNotes(value);
        if (!writeLocal(noteKey, value)) onStorageError();
      }} />
    <span className={styles.muted}>Saved on this device</span>
  </label>;
}

function AccountWorkspace({ accountId }: { accountId: string }) {
  const data = useAtlasData();
  const base = useArchiveBase();
  const key = `atlas-archive:${base}:${accountId}`;
  const [section, setSection] = useState<Section>("Dashboard");
  const [timer, setTimer] = useState(() => recover(readLocal(`${key}:timer`, initialTimer) ?? initialTimer, Date.now()));
  const [linked, setLinked] = useState(() => readLocal(`${key}:task`, ""));
  const [storageError, setStorageError] = useState(false);
  const [currentMinute, setCurrentMinute] = useState(() => Math.floor(Date.now() / 60000));
  const now = new Date(currentMinute * 60000);
  const todayKey = localDateKey(now);

  useEffect(() => {
    let timeout: number;
    const refresh = () => {
      clearTimeout(timeout);
      const time = Date.now();
      setCurrentMinute(Math.floor(time / 60000));
      timeout = window.setTimeout(refresh, 60000 - time % 60000);
    };
    timeout = window.setTimeout(refresh, 60000 - Date.now() % 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  useEffect(() => {
    if (timer.started === null || timer.mode === "stopwatch") return;
    let timeout: number;
    const check = () => {
      window.clearTimeout(timeout);
      const now = Date.now();
      const next = recover(timer, now);
      if (next !== timer) {
        setTimer(next);
        if (!writeLocal(`${key}:timer`, next)) setStorageError(true);
      } else {
        timeout = window.setTimeout(check, Math.max(1, duration(timer) - elapsedAt(timer, now)));
      }
    };
    timeout = window.setTimeout(check, Math.max(1, duration(timer) - elapsedAt(timer, Date.now())));
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", check);
    };
  }, [key, timer]);

  function saveLink(value: string) {
    setLinked(value);
    if (!writeLocal(`${key}:task`, value)) setStorageError(true);
  }

  function saveTimer(next: Timer) {
    if (ready && linked && !visibleLink) saveLink("");
    setTimer(next);
    if (!writeLocal(`${key}:timer`, next)) setStorageError(true);
  }

  const ready = data.dataSource === "cloud";
  const linkedTask = ready ? data.tasks.find((task) => task.cloudId === linked) : undefined;
  const visibleLink = linkedTask && (!linkedTask.completed || activeSession(timer)) ? linked : "";
  const tasks = ready ? data.tasks.filter((task) => task.date === todayKey).sort((a, b) =>
    Number(a.completed) - Number(b.completed) || a.order - b.order) : [];
  const habits = ready ? data.habits.filter((habit) => habit.createdAt <= todayKey).sort((a, b) => a.order - b.order) : [];
  const events = ready ? getUpcomingEvents(data.events, now, new Date(now.getTime() - 15 * 60000)) : [];
  const score = calculateDailyScore(tasks.filter((task) => task.completed).length, tasks.length,
    habits.filter((habit) => habit.completedDates.includes(todayKey)).length, habits.length);

  return <div className={styles.shell}>
    <nav className={styles.rail} aria-label="Standby">
      <div className={styles.brand}>
        <Image src="/atlas-icon-512.png" alt="" width={40} height={40} />
        <div><strong>ATLAS</strong><span>Standby</span></div>
      </div>
      <div className={styles.modes}>{navigation.map(({ name, icon }) =>
        <button key={name} aria-current={section === name ? "page" : undefined}
          onClick={() => setSection(name)}>
          <span className={styles.navIcon} aria-hidden="true">{icon}</span><span>{name}</span>
        </button>)}</div>
      <button className={styles.gear} aria-label="Settings" aria-current={section === "Settings" ? "page" : undefined}
        onClick={() => setSection("Settings")}>⚙</button>
    </nav>
    <main className={styles.main}>
      <header className={styles.header}><h1>{section}</h1>
        {section === "Dashboard" && <StationClock />}
        {section === "Studio" && timer.mode === "pomodoro" && (timer.finished || activeSession(timer)) &&
          <div className={styles.actions}>
            <span role="status">{phaseMessage(timer) || (timer.phase === "work" ? "Work" : "Break")}</span>
            <button onClick={() => setSection("Focus")}>Open Focus</button>
            {timer.finished && <button className={styles.primary} onClick={() => saveTimer(toggleTimer(timer, Date.now()))}>
              Start {timer.phase}
            </button>}
          </div>}
      </header>
      {storageError && <p role="alert">Device storage is unavailable. Recent timer or draft changes may be lost on reload.</p>}
      {data.dataLoading && <p role="status">Loading Atlas account data…</p>}
      {(data.dataError || data.syncStatus === "error" || data.syncStatus === "conflict") &&
        <div role="alert" className={styles.actions}>
          <p>{data.dataError || data.syncMessage || "Atlas could not sync."}</p>
          <button onClick={data.retry}>Reload cloud data</button>
        </div>}
      {section === "Dashboard" && <>
        <div className={styles.summary}>
          <div className={`${styles.panel} ${styles.overview}`}><p className={styles.eyebrow}>Today</p>
            <h2>Your day, at a glance</h2>
            <span className={styles.muted}>Daily Score </span>
            <strong className={styles.score}>{score ?? "—"}</strong><span className={styles.muted}> / 100</span>
            {score !== null && <progress className={styles.progress} max={100} value={score} aria-label="Daily Score" />}
          </div>
          <button className={styles.timerCard} onClick={() => setSection("Focus")} aria-label="Open Focus">
            <span className={styles.eyebrow}>Focus · {timer.mode === "pomodoro" ? timer.phase : timer.mode}</span>
            <TimerFace timer={timer} />
            <span className={styles.muted}>{phaseMessage(timer) || (timer.finished ? "Finished" : timer.started !== null ? "Running" : timer.elapsed ? "Paused" : "Ready")}</span>
            <span aria-hidden="true" className={styles.timerArrow}>↗</span>
          </button>
        </div>
        {ready && <div className={styles.dashboard}>
          <section className={styles.panel}>
            <div className={styles.widgetHeading}><h2>Today’s tasks</h2>
              <span className={styles.muted}>{tasks.filter((task) => !task.completed).length} remaining</span>
            </div><div className={styles.taskList} tabIndex={tasks.length > 4 ? 0 : undefined} aria-label="Today’s task list">
            {tasks.length === 0 && <p className={styles.muted}>No tasks planned.</p>}
            {tasks.map((task) => <label key={task.id} className={styles.check}>
              <input type="checkbox" checked={task.completed} onChange={() => data.setTasks((items) =>
                items.map((item) => item.id === task.id ? { ...item, completed: !item.completed } : item))} />
              <span>{task.text}</span>
            </label>)}
          </div></section>
            <section className={styles.panel}><h2>Upcoming events</h2>
              {events.length === 0 && <p className={styles.muted}>No events in the next 60 days.</p>}
              {events.map(({ date, event }) => <div key={event.id} className={styles.event}>
                <span>{event.title}</span>
                <time dateTime={event.time ? `${date}T${event.time}` : date}>
                  {event.time && new Date(`${date}T${event.time}`) <= now ? "Started" :
                    new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                  {event.time && ` · ${event.time}`}
                </time>
              </div>)}
            </section>
            <section className={`${styles.panel} ${styles.habits}`}>
              <div className={styles.widgetHeading}><h2>Today’s habits</h2>
                <span className={styles.muted}>{habits.filter((habit) => habit.completedDates.includes(todayKey)).length} / {habits.length} complete</span>
              </div><div className={styles.habitGrid}>
              {habits.length === 0 && <p className={styles.muted}>No active habits.</p>}
              {habits.map((habit) => <label key={habit.id} className={styles.check}>
                <input type="checkbox" checked={habit.completedDates.includes(todayKey)}
                  onChange={() => data.setHabits((items) => items.map((item) => item.id !== habit.id ? item : {
                    ...item,
                    completedDates: item.completedDates.includes(todayKey)
                      ? item.completedDates.filter((date) => date !== todayKey)
                      : [...item.completedDates, todayKey],
                  }))} />
                <span>{habit.name}</span>
              </label>)}
            </div></section>
        </div>}
      </>}
      {section === "Focus" && <Focus timer={timer} save={saveTimer}
        tasks={ready ? data.tasks : []} linked={visibleLink} link={saveLink}
        />
      }
      {section === "Studio" && <Studio storageKey={key} onStorageError={() => setStorageError(true)} />}
      {section === "Settings" && <div className={styles.settings}>
        <Settings dataSource={data.dataSource} syncStatus={data.syncStatus}
          syncMessage={data.syncMessage} standby />
      </div>}
    </main>
  </div>;
}

export default function StandbyPage() {
  const base = useArchiveBase();
  const { user, loading } = useAuth();
  if (loading) return <main className={styles.gate}><p role="status">Checking your Atlas account…</p></main>;
  if (!user) return <main className={styles.gate}>
    <h1>Atlas Standby</h1>
    <p>Sign in to Atlas to open your workspace.</p>
    <Link href="/auth/login">Sign in</Link>
    <Link href={base}>Exit Standby</Link>
  </main>;
  return <AccountWorkspace key={user.id} accountId={user.id} />;
}
