"use client";

import { useEffect, useMemo, useState } from "react";
import type { Task, Habit } from "@/app/components/Planning";
import { historyFor, chartRange, trend, periods, streaks, insight, dayKey, type Day, type Period } from "@/app/_versions/snapshots/2.5.13/progressHistory";
import { daysSinceMonday } from "@/app/_versions/snapshots/2.5.3/calendarWeek";
import Goals from "@/app/_versions/snapshots/2.5.13/Goals";
import css from "@/app/_versions/snapshots/2.5.7/progress.module.css";

const rangeDate = new Intl.DateTimeFormat("en-US", {month:"short",day:"numeric",year:"numeric"});

function ScoreChart({todayKey,todayScore,todayBonus,tasks,habits}: {
  todayKey:string; todayScore:Day["score"]; todayBonus:number; tasks:Task[]; habits:Habit[];
}) {
  const [period, choose] = useState<Period>("Week");
  const [page, setPage] = useState(0);
  const [selected, select] = useState<number | null>(null);
  const oldest = useMemo(() => {
    let date = todayKey;
    for (const task of tasks) if (task.date < date) date = task.date;
    for (const habit of habits) if (habit.createdAt.slice(0,10) < date) date = habit.createdAt.slice(0,10);
    return date;
  }, [tasks, habits, todayKey]);
  const today = useMemo(()=>new Date(todayKey+"T12:00:00"),[todayKey]);
  const range = useMemo(()=>chartRange(today,period,page),[today,period,page]);
  const days = useMemo(()=>historyFor(range.end,tasks,habits,range.start),[range,tasks,habits]);
  const points = useMemo(()=>trend(days,period),[days,period]);
  const planned = days.filter(day=>day.score!==null);
  const rangeAverage = planned.length ? Math.round(planned.reduce((sum,day)=>sum+(day.score??0),0)/planned.length) : null;
  const title = rangeDate.formatRange(range.start,range.end);
  function showPage(next:number) {
    setPage(next);
    select(null);
  }
  const detail = (p: typeof points[number]) => p.range+" · "+(p.score===null?"No plan":
    period==="Week" || period==="Month" ? "Daily Score "+p.score+"/100" : `Average ${p.score}/100 · ${p.tracked} planned ${p.tracked===1?"day":"days"}`);
  return <section className={css.card} aria-label="Daily Score chart">
    <div className={css.row}>
      <div>
        <h2 className={css.eyebrow}>Overall Progress</h2>
        <div className={css.score}>
          <strong>{(page ? rangeAverage : todayScore) ?? "—"}</strong>
          <span>{page ? "Range average" : "Today’s score"}</span>
          {!page && todayBonus > 0 && <span>+{todayBonus} hydration</span>}
          {page > 0 && <button type="button" className={css.chartLatest} onClick={()=>showPage(0)}>Latest</button>}
        </div>
      </div>
      <div className={css.chartControls}>
        <div className={css.filters}>{(Object.keys(periods) as Period[]).map(name=>
          <button key={name} aria-pressed={name===period} onClick={()=>{choose(name);showPage(0);}}>{name}</button>)}</div>
        <div className={css.chartNav} role="group" aria-label="Score history navigation">
          <button type="button" aria-label="Previous range" disabled={dayKey(range.start)<=oldest} onClick={()=>showPage(page+1)}>←</button>
          <button type="button" aria-label="Next range" disabled={!page} onClick={()=>showPage(page-1)}>→</button>
          <span className="sr-only" data-score-range aria-live="polite">{title}</span>
        </div>
      </div>
    </div>
    <div className={css.plot} onMouseLeave={()=>select(null)} onBlur={()=>select(null)}>
      {[100,75,50,25,0].map(n=><div key={n} className={css.rule} style={{top:(100-n)+"%"}}><span>{n}</span></div>)}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {points.map((p,i)=>{
          const prev=points[i-1];
          if (prev?.score==null || p.score===null) return null;
          return <line key={i} x1={100*(i-.5)/points.length} x2={100*(i+.5)/points.length}
            y1={100-prev.score} y2={100-p.score} stroke="#7894ff" strokeWidth="2" vectorEffect="non-scaling-stroke"/>;
        })}
      </svg>
      {points.map((p,i)=><button type="button" className={css.point} key={p.range} aria-label={detail(p)}
        tabIndex={(selected ?? points.length-1)===i?0:-1}
        onMouseEnter={()=>select(i)} onClick={()=>select(i)} onFocus={()=>select(i)}
        onKeyDown={e=>{if(e.key==="Escape")select(null);
          if(e.key==="ArrowRight"||e.key==="ArrowLeft"){
          e.preventDefault();
          const node=e.key==="ArrowRight"?e.currentTarget.nextElementSibling:e.currentTarget.previousElementSibling;
          if(node instanceof HTMLButtonElement)node.focus();
        }}}>
        {p.score===null ? <i className={css.gap}/> : <i style={{bottom:p.score+"%"}} data-zero={p.score===0}/>}
        <span className={css.axis} data-period={period}>{p.label}</span>
      </button>)}
      {selected!==null && points[selected] && <output className={css.tooltip}
        style={{left:100*(selected+.5)/points.length+"%", transform:`translateX(-${100*(selected+.5)/points.length}%)`}}>
        {detail(points[selected])}
      </output>}
    </div>
    <div className={css.caption}><span>{period==="12 weeks"?"Week starting Monday":"Daily Score"}</span><span>{page ? (period === "Year" ? "Full calendar year" : period === "12 weeks" ? "12 full weeks" : period === "Week" ? "7 days" : "30 days") : periods[period]}</span></div>
  </section>;
}

function CompletionBar({name,done,total}:{name:string;done:number;total:number}) {
  const percent = total ? Math.round(100*done/total) : null;
  return <div className={css.metric}>
    <div className={css.row}>
      <div><h3>{name}</h3><p>{done} of {total} {name==="Tasks"?"completed":"scheduled check-ins completed"}</p></div>
      <strong>{percent===null ? "—" : percent+"%"}</strong>
    </div>
    <div className={css.track} role="progressbar" aria-label={name} aria-valuenow={percent ?? 0}
      aria-valuetext={percent===null?"None planned":percent+"%"}>
      <div style={{width:(percent ?? 0)+"%"}}/>
    </div>
  </div>;
}

export default function Progress({tasks,habits,toggleTask,toggleHabit}:{
  tasks:Task[];habits:Habit[];
  toggleTask:(id:number)=>void;toggleHabit:(id:number,date:string)=>void;
}) {
  const [key,setKey]=useState(()=>dayKey(new Date()));
  useEffect(()=>{
    const update=()=>setKey(dayKey(new Date()));
    const interval=setInterval(update,30000);
    document.addEventListener("visibilitychange",update);
    return ()=>{clearInterval(interval);document.removeEventListener("visibilitychange",update)};
  },[]);
  const days=useMemo(()=>historyFor(new Date(key+"T12:00:00"),tasks,habits),[key,tasks,habits]);
  const week=days.slice(-1-daysSinceMonday(days[days.length-1].date.getDay()));
  const sum=(field:"done"|"scheduled"|"logged"|"active")=>week.reduce((n,d)=>n+d[field],0);
  const {current,best}=streaks(days);
  const atlasInsight = insight(days);
  const duration = (n:number) => n+" "+(n===1?"day":"days");
  return <div className={css.page} data-progress-scroll>
    <h1>Progress</h1>
    <ScoreChart todayKey={key} todayScore={days.at(-1)?.score??null} todayBonus={days.at(-1)?.hydrationBonus??0} tasks={tasks} habits={habits}/>
    <div className={css.columns}>
      <Goals tasks={tasks} habits={habits} today={key} toggleTask={toggleTask} toggleHabit={toggleHabit}/>
      <section className={css.card} aria-label="Weekly completion">
        <div className={css.goalHeader}><h2 className={css.eyebrow}>Completion</h2><span className={css.week}>This week</span></div>
        <CompletionBar name="Tasks" done={sum("done")} total={sum("scheduled")}/>
        <CompletionBar name="Habits" done={sum("logged")} total={sum("active")}/>
        <dl className={css.streaks}>
          <div><dt>Current streak</dt><dd>{duration(current)}</dd></div>
          <div><dt>Best · last 28 days</dt><dd>{duration(best)}</dd></div>
        </dl>
      </section>
    </div>
    <section data-atlas-insight className={css.insight}>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#5B7CFF]/15 bg-[#5B7CFF]/10 text-[#8EA4FF]">
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
              >
                <path
                  d="M8 2.3C5.8 2.3 4.05 4.02 4.05 6.15C4.05 7.62 4.86 8.83 5.98 9.54V11.1H10.02V9.54C11.14 8.83 11.95 7.62 11.95 6.15C11.95 4.02 10.2 2.3 8 2.3Z"
                  stroke="currentColor"
                  strokeWidth="1.15"
                  strokeLinejoin="round"
                />

                <path
                  d="M6.2 13.15H9.8"
                  stroke="currentColor"
                  strokeWidth="1.15"
                  strokeLinecap="round"
                />
              </svg>
            </div>

      <div className="min-w-0 flex-1">
        <div className={css.row}><h2 className={css.eyebrow}>Atlas Insight</h2><small>Last 7 days</small></div>
        <h3>{atlasInsight.title}</h3>
        {atlasInsight.body && <p>{atlasInsight.body}</p>}
      </div>
    </section>
  </div>;
}
