"use client";
import { useArchiveBase } from "@/app/components/VersionButton";
import { AmountHabitRow } from "@/app/_versions/snapshots/2.7.0/HabitTrackingControls";
import { habitTarget, habitRequired, habitCompleted as isHabitCompleted, ruleForDate } from "@/app/_versions/snapshots/2.7.0/habitTracking";


import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/app/components/AuthProvider";
import SettingsIcon from "@/app/_versions/snapshots/2.2.4/SettingsIcon";
import { useSettingsTarget } from "@/app/components/SettingsTarget";
import Settings from "@/app/_versions/snapshots/2.3.1/Settings";
import type { Task } from "@/app/components/Planning";
import { useAtlasData } from "@/app/hooks/useAtlasData";
import { scoreForDate } from "@/app/_versions/snapshots/2.7.0/dailyScore";
import { getUpcomingEvents, localDateKey } from "@/app/_versions/snapshots/2.2.2/upcomingEvents";
import { activeSession, displayTime, parseMinutes, phaseMessage, duration, elapsedAt, initialTimer, recover, toggleTimer, type Mode, type Timer } from "@/app/_versions/snapshots/2.2.2/timer";
import styles from "@/app/_versions/snapshots/2.2.5/standby.module.css";

type Section = "Dashboard" | "Focus" | "Studio" | "Settings";
const navigation = ["Dashboard", "Focus", "Studio"] as const;
const paths = {
  Dashboard: "M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 10h18M10 10v11",
  Focus: "M21 13a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 13l4-4M10 1h4M19 6l1.5-1.5",
  Studio: "M7 6l-5 6 5 6M17 6l5 6-5 6M14 4l-4 16",
  Expand: "M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5",
  Open: "M5 19 18 6M7 6h11v11",
  Play: "M7 4.5 19 12 7 19.5Z",
  Cloud: "M6 19a4.5 4.5 0 0 1-.7-9 7 7 0 0 1 13.5 1A4 4 0 0 1 18 19Z",
  Monte: "M2 19 10 5l5 9 3-5 5 10ZM7 10l3 2 3-2",
  Scribble: "M4 20l1-5L17 3l4 4L9 19ZM14 6l4 4",
  School: "M2 9l10-5 10 5-10 5ZM6 12v5q6 5 12 0v-5M22 9v7",
};
function Icon({name}: {name: keyof typeof paths}) {
  return <svg className={styles.icon} aria-hidden="true" viewBox="0 0 24 24" fill={name==="Play"?"currentColor":"none"} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;
}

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
  const progress = timer.mode === "stopwatch" ? elapsedAt(timer, now) % 60000 / 60000 : Math.min(1, elapsedAt(timer, now) / duration(timer));
  return <div className={styles.face} data-face={timer.face ?? "Digital"} style={{ "--elapsed": progress * 100 + "%" } as React.CSSProperties}>
    <div role="timer" aria-label={text} aria-live="off" className={styles.digital} data-long={text.length > 5}>
      {timer.face === "Flip" ? [...text].map((c,i) => c === ":" ? c : <span key={i}>{c}</span>) : text}
    </div>
  </div>;
}

const TimerFace = Digital;

function durationText(value: number) {
  const seconds = Math.round(value * 60);
  return Number.isInteger(value) ? String(value) : Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function pausedSnapshot(timer: Timer) {
  return timer.started === null ? timer : toggleTimer(timer, Date.now());
}

function Focus({ requested, timer, save, tasks, linked, link }: {
  requested: string;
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
  const [pending, setPending] = useState<{ mode: Mode } | { task: string } | null>(requested ? {task:requested}:null);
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
      <button aria-label="Immersive" disabled={invalid} onClick={() => { setImmersive(true); setRevealed(false); }}>Immersive <Icon name="Open"/></button>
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
      {!immersive && <section className={styles.timerSettings}><h2>Timer setup</h2>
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
            {[15, 25, 45, 60].map((countdown) =>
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
      <label className={styles.field}>Timer face
          <select value={timer.face ?? "Digital"} onChange={e => save({...timer, face:e.target.value as Timer["face"]})}>
            {["Digital","Orbit","Flip","Roadsign"].map(f => <option key={f}>{f}</option>)}
          </select>
        </label></section>}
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

type Commit = { recent?: Commit[]; sha: string; message: string; date: string; branch: string };

function Weather({ storageKey }: { storageKey: string }) {
  const [city,setCity] = useState(() => readLocal(storageKey, ""));
  const [report,setReport] = useState("");
  const picker = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!city) return;
    const controller = new AbortController();
    const options = {signal:controller.signal};
    async function refresh() {
      try {
        const places = await (await fetch("https://geocoding-api.open-meteo.com/v1/search?count=1&name="+encodeURIComponent(city), options)).json();
        const place = places.results?.[0];
        if (!place) throw Error();
        const current = (await (await fetch("https://api.open-meteo.com/v1/forecast?current=temperature_2m,weather_code&latitude="+place.latitude+"&longitude="+place.longitude,options)).json()).current;
        const code = current.weather_code;
        const sky = code===0?"Clear":code<=2?"Partly cloudy":code===3?"Cloudy":code<=48?"Fog":code>=95?"Storms":(code>=71&&code<=77)||code>=85?"Snow":"Rain";
        if (!controller.signal.aborted) setReport(Math.round(current.temperature_2m)+"°C · "+sky+" · "+place.name);
      } catch { if(!controller.signal.aborted)setReport("Weather unavailable · Change city"); }
    }
    void refresh();
    const interval=setInterval(refresh,1800000);
    return ()=>{clearInterval(interval);controller.abort();};
  },[city]);
  return <div className={styles.weather}>
    <button onClick={()=>picker.current?.showModal()}><Icon name="Cloud"/> {city ? report || "Checking weather…" : "Set weather city"}</button>
    <dialog ref={picker} className={styles.confirm}>
      <form method="dialog" onSubmit={e=>{
        const next=String(new FormData(e.currentTarget).get("city")??"").trim();
        if(next!==city){setReport("");setCity(next);writeLocal(storageKey,next);}
      }}>
        <label className={styles.field}>Weather city<input name="city" defaultValue={city} maxLength={80}/></label>
        <p className={styles.muted}>City sent to <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>. Leave blank to disable.</p>
        <div className={styles.actions}><button type="button" onClick={()=>picker.current?.close()}>Cancel</button><button>Save</button></div>
      </form>
    </dialog>
  </div>;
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
    void fetch("/standby/commit?project="+encodeURIComponent(id), { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("GitHub unavailable");
        const result = await response.json() as Commit;
        if (!controller.signal.aborted) setCommit(result);
      })
      .catch(() => { if (!controller.signal.aborted) setCommit("error"); });
    return () => controller.abort();
  }, [id]);

  return <section className={styles.studio} aria-label="Studio">
    <div className={styles.projects}>{projects.map(item=><button key={item.id} aria-pressed={id===item.id} onClick={()=>{
      if(item.id===id)return;
      setCommit(null);select(item.id);
      if(!writeLocal(storageKey+":project",item.id))onStorageError();
    }}><span aria-hidden="true">{item.id==="Atlas"?<Image src="/atlas-icon-512.png" alt="" width={24} height={24}/>:<Icon name={item.id==="Monte"?"Monte":item.id==="Scribble"?"Scribble":"School"}/>}</span>{item.name}</button>)}</div>
    <div className={styles.studioBanner}>
      <div><h2>{project.name}</h2><p className={styles.muted}>{project.description}</p>
        {id === "Atlas" && commit && commit !== "error" && <p className={styles.eyebrow}>{commit.branch}</p>}
      </div>
    </div>
    <div className={styles.studioGrid}>
      <article className={styles.panel}>
        <h2>Recent activity</h2>
        {commit === "error" ? <p role="status">Commit details unavailable. Check GitHub for access.</p>
          : !commit ? <p role="status">Loading recent commits…</p>
          : (commit.recent ?? [commit]).map(entry=><div key={entry.sha} className={styles.entry}>
            <p className={styles.commitMessage}>{entry.message.split("\n")[0]}</p>
            <a href={repo+"/commit/"+entry.sha}>{entry.sha.slice(0,7)} · {new Date(entry.date).toLocaleString()}</a>
          </div>)}
        {project.href && <div className={styles.entry}><h2>Deployment</h2><Link href="/">Open latest Atlas <Icon name="Open"/></Link></div>}
      </article>
      <div className={styles.panel}>
        <ProjectNotes key={id} noteKey={`${storageKey}:studio:${id}:notes`}
          legacyKey={id === "Atlas" ? `${storageKey}:notes` : undefined} onStorageError={onStorageError} />
        <ProjectChecklist key={"checks-"+project.repo} storageKey={storageKey+":studio:"+id+":checks"} onStorageError={onStorageError}/>
      </div>
    </div>
    <div className={styles.studioLinks}>
      <a href={repo}>GitHub <Icon name="Open"/></a>
      {project.href && <Link href={project.href}>Open project <Icon name="Open"/></Link>}
    </div>
  </section>;
}

function ProjectChecklist({ storageKey, onStorageError }: { storageKey:string; onStorageError:()=>void }) {
  const [items,setItems]=useState(()=>readLocal<{title:string;done:boolean}[]>(storageKey,[]));
  function update(next: typeof items){
    setItems(next);
    if(!writeLocal(storageKey,next))onStorageError();
  }
  return <section className={styles.entry}>
    <h2>Project tasks</h2>
    <form className={styles.field} onSubmit={e=>{
      e.preventDefault();
      const title=String(new FormData(e.currentTarget).get("title")??"").trim();
      if(title){update([...items,{title,done:false}]);e.currentTarget.reset();}
    }}><input name="title" aria-label="New project task" placeholder="Add on this device" maxLength={150}/><button>Add</button></form>
    {items.map((item,i)=><div className={styles.taskRow} key={i}>
      <label className={styles.check}><input type="checkbox" checked={item.done} onChange={()=>update(items.map((t,j)=>i===j?{...t,done:!t.done}:t))}/>{item.title}</label>
      <button aria-label={"Remove "+item.title} onClick={()=>update(items.filter((_,j)=>j!==i))}>×</button>
    </div>)}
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
  return <label>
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
  const [selected, select] = useState<Section>("Dashboard");
  const { keepSettings, setKeepSettings } = useSettingsTarget();
  const section = keepSettings ? "Settings" : selected;
  function setSection(next: Section) {
    setKeepSettings(false);
    select(next);
  }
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
  const habits = ready ? data.habits.filter((habit) => habitRequired(habit, todayKey)).sort((a, b) => a.order - b.order) : [];
  const events = ready ? getUpcomingEvents(data.events, now, new Date(now.getTime() - 15 * 60000)) : [];
  const {score,hydrationBonus} = scoreForDate(todayKey,tasks.filter(task=>task.completed).length,tasks.length,habits);

  const [requested,setRequested]=useState("");
  const expanded = useRef<HTMLDialogElement>(null);
  const [dim,setDim] = useState(()=>readLocal(key+":dim",false));
  const active = activeSession(timer) || !!phaseMessage(timer);
  const clock = now.toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  const holiday = ({"10-31":"Halloween","12-25":"Christmas Day","01-01":"New Year’s Day","12-31":"New Year’s Eve"} as Record<string,string>)[todayKey.slice(5)];
  const dayEvents = ready ? getUpcomingEvents(data.events,now,undefined,Infinity).filter(item=>item.date===todayKey):[];
  const next = dayEvents.find(item=>item.event.time && new Date(item.date+"T"+item.event.time)>=now);
  return <div className={styles.shell} data-dim={dim} data-studio={section==="Studio"}>
    <nav className={styles.rail} aria-label="Standby">
      <div className={styles.brand}>
        <Image src="/atlas-icon-512.png" alt="" width={40} height={40} />
        <div><strong>ATLAS</strong><span>Standby</span></div>
      </div>
      <div className={styles.modes}>{navigation.map((name) =>
        <button key={name} aria-current={section === name ? "page" : undefined}
          onClick={() => {setRequested("");setSection(name);}}>
          <Icon name={name}/><span>{name}</span>
        </button>)}</div>
      <button className={styles.gear} aria-label="Settings" aria-current={section === "Settings" ? "page" : undefined}
        onClick={() => {setRequested("");setSection("Settings");}}><SettingsIcon /> Settings</button>
    </nav>
    <main className={styles.main}>
      <header className={styles.header} data-section={section}><h1>{section}</h1>

        {section === "Studio" && active &&
          <div className={styles.actions}>
            <span role="status">{phaseMessage(timer)}</span><TimerFace timer={{...timer,face:"Digital"}}/>
            <button onClick={() => setSection("Focus")}>Open Focus</button>
            {<button className={styles.primary} onClick={() => saveTimer(toggleTimer(timer, Date.now()))}>
              {timer.finished ? "Start "+timer.phase : timer.started!==null?"Pause":"Resume"}
            </button>}
          </div>}
      </header>
      {storageError && <p role="alert">Device storage is unavailable. Recent timer or draft changes may be lost on reload.</p>}
      {section !== "Settings" && data.dataLoading && <p role="status">Loading Atlas account data…</p>}
      {(data.dataError || data.syncStatus === "error" || data.syncStatus === "conflict") &&
        <div role="alert" className={styles.actions}>
          <p>{data.dataError || data.syncMessage || "Atlas could not sync."}</p>
          <button onClick={data.retry}>Reload cloud data</button>
        </div>}
      {section === "Dashboard" && <>
        <div className={styles.summary}>
          <div className={styles.readout}>
            {active ? <TimerFace timer={{...timer,face:"Digital"}}/> : <time dateTime={now.toISOString()}>{clock}</time>}
            <div className={styles.actions}>
              <button className={styles.primary} onClick={()=>saveTimer(toggleTimer(timer,Date.now()))}>{active ? timer.started!==null?"Pause":timer.finished?"Start":"Resume":<><Icon name="Play"/> Start focus</>}</button>
              <button aria-label="Open Focus" onClick={()=>setSection("Focus")}>{active && "Open Focus "}<Icon name="Open"/></button>
              {active?<span>{clock}</span>:<button aria-label="Expand clock" onClick={()=>expanded.current?.showModal()}><Icon name="Expand"/></button>}
            </div>
            <dialog ref={expanded} className={styles.fullClock}><button aria-label="Close clock" onClick={()=>expanded.current?.close()}>{clock}</button></dialog>
          </div>
          <div className={styles.day}>
            <h2>{now.toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"long"})}</h2>
            <Weather storageKey={key+":weather"}/>
            {holiday && <p>{holiday}</p>}
            {ready && <p className={styles.muted}>{dayEvents.length} event{dayEvents.length===1?"":"s"} today{next && " · "+next.event.time+" "+next.event.title}</p>}
            <p className={styles.muted}>{phaseMessage(timer) || (active ? (linkedTask?.text || timer.mode) : timer.finished ? "Countdown complete":"")}</p>
          </div>
          <div className={styles.dial}>
            <svg viewBox="0 0 220 154" fill="none" strokeWidth="7" strokeLinecap="round" aria-hidden="true">
              <path d="M24 134 A89 89 0 1 1 196 134" stroke="#282e39"/>
              {!!score && <path d="M24 134 A89 89 0 1 1 196 134" pathLength="100" stroke="#668bff" strokeDasharray={score+" 100"}/>}
              {score!==null && <circle cx="24" cy="134" r="6" fill="white" stroke="#668bff" strokeWidth="3" transform={`rotate(${score*2.098} 110 111.087)`}/>}
            </svg>
            <div>Daily Score<br/><strong>{score??"—"}</strong>{score!==null && " / 100"}{hydrationBonus>0 && <small> · +{hydrationBonus} hydration</small>}</div>
            {score!==null && <progress className="sr-only" max={100} value={score} aria-label="Daily Score"/>}
          </div>
        </div>
        {ready && <div className={styles.dashboard}>
          <section className={styles.panel}>
            <div className={styles.widgetHeading}><h2>Tasks</h2>
              <span className={styles.muted}>{tasks.filter((task) => !task.completed).length} remaining</span>
            </div><div className={styles.taskList} tabIndex={tasks.length > 4 ? 0 : undefined} aria-label="Today’s task list">
            {tasks.length === 0 && <p className={styles.muted}>No tasks planned.</p>}
            {tasks.map((task) => <div className={styles.taskRow} key={task.id}><label className={styles.check}>
              <input type="checkbox" checked={task.completed} onChange={() => data.setTasks((items) =>
                items.map((item) => item.id === task.id ? { ...item, completed: !item.completed } : item))} />
              <span>{task.text}</span>
            </label>
              {!task.completed && task.cloudId && <button aria-label={"Focus on "+task.text} onClick={()=>{
                if(!activeSession(timer)||!visibleLink) saveLink(task.cloudId!);
                else if(visibleLink!==task.cloudId){setRequested(task.cloudId!);}
                setSection("Focus");
              }}><Icon name="Play"/></button>}
            </div>)}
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
              <div className={styles.widgetHeading}><h2>Habits</h2>
                <span className={styles.muted}>{habits.filter((habit) => isHabitCompleted(habit, todayKey)).length} / {habits.length} complete</span>
              </div><div className={styles.habitGrid}>
              {habits.length === 0 && <p className={styles.muted}>No active habits.</p>}
              {habits.map((habit) => habitTarget(ruleForDate(habit,todayKey))!==null ? <AmountHabitRow key={`${habit.id}:${todayKey}`} habit={habit} date={todayKey} today={todayKey}
                update={change=>data.setHabits(items=>items.map(h=>h.id===habit.id?change(h):h))}/> : <label key={habit.id} className={styles.check}>
                <input type="checkbox" checked={isHabitCompleted(habit, todayKey)}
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
      {section === "Focus" && <Focus requested={requested} timer={timer} save={saveTimer}
        tasks={ready ? data.tasks : []} linked={visibleLink} link={saveLink}
        />
      }
      {section === "Studio" && <Studio storageKey={key} onStorageError={() => setStorageError(true)} />}
      {section === "Settings" && <div className={styles.settings}>
        <Settings dataSource={data.dataSource} syncStatus={data.syncStatus}
          syncMessage={data.syncMessage} standby />
        <label className={styles.field}>Display<select value={dim?"Dim":"Standard"} onChange={e=>{const value=e.target.value==="Dim";setDim(value);writeLocal(key+":dim",value);}}><option>Standard</option><option>Dim</option></select></label>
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
