"use client";

import { useEffect, useMemo, useState } from "react";
import type { Task, Habit } from "@/app/components/Planning";
import type { CloudTaskHistoryEvent } from "@/app/lib/data/cloudAtlasRepository";
import { historyFor, trend, periods, streaks, insight, dayKey, type Day, type Period } from "@/app/_versions/snapshots/2.2.6/progressHistory";
import Goals from "@/app/_versions/snapshots/2.2.6/Goals";
import css from "@/app/_versions/snapshots/2.2.6/progress.module.css";

function ScoreChart({days}: {days: Day[]}) {
  const [period, choose] = useState<Period>("Week");
  const [selected, select] = useState<number | null>(null);
  const points = trend(days,period);
  const index = selected ?? points.length-1;
  const point = points[index];
  const detail = (p: typeof point) => p.range+" · "+(p.score===null?"No tracking data":
    p.total===1 && period!=="Year" ? "Daily Score "+p.score+"/100" : `Average ${p.score}/100 · ${p.tracked} of ${p.total} days tracked`);
  return <section className={css.card} aria-label="Daily Score chart">
    <div className={css.row}>
      <div><h2>Daily Score</h2><p>{periods[period]}</p></div>
      <div className={css.filters}>{(Object.keys(periods) as Period[]).map(name=>
        <button key={name} aria-pressed={name===period} onClick={()=>{choose(name);select(null);}}>{name}</button>)}</div>
    </div>
    <div className={css.plot}>
      {[100,75,50,25,0].map(n=><div key={n} className={css.rule} style={{top:(100-n)+"%"}}><span>{n}</span></div>)}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {points.map((p,i)=>{
          const prev=points[i-1];
          if (prev?.score==null || p.score===null) return null;
          return <line key={i} x1={100*(i-.5)/points.length} x2={100*(i+.5)/points.length}
            y1={100-prev.score} y2={100-p.score} stroke="#7894ff" strokeWidth="2" vectorEffect="non-scaling-stroke"/>;
        })}
      </svg>
      {points.map((p,i)=><button type="button" className={css.point} key={p.range} aria-label={detail(p)} title={detail(p)}
        tabIndex={index===i?0:-1} aria-pressed={index===i}
        onMouseEnter={()=>select(i)} onClick={()=>select(i)} onFocus={()=>select(i)}
        onKeyDown={e=>{if(e.key==="ArrowRight"||e.key==="ArrowLeft"){
          const node=e.key==="ArrowRight"?e.currentTarget.nextElementSibling:e.currentTarget.previousElementSibling;
          if(node instanceof HTMLButtonElement)node.focus();
        }}}>
        {p.score===null ? <i className={css.gap}/> : <i style={{bottom:p.score+"%"}} data-zero={p.score===0}/>}
        <span className={css.axis} data-period={period}>{p.label}</span>
      </button>)}
    </div>
    <div className={css.row}>
      <div className={css.reading}>
        <button aria-label="Previous point" disabled={index===0} onClick={()=>select(index-1)}>‹</button>
        <output className={css.tooltip}>{detail(point)}</output>
        <button aria-label="Next point" disabled={index===points.length-1} onClick={()=>select(index+1)}>›</button>
      </div>
      <p>○ Recorded zero &nbsp; · &nbsp; – No tracking data</p>
    </div>
    {points.length===12 && <p>Each point averages tracked days only. Empty periods leave gaps.</p>}
  </section>;
}

export default function Progress({tasks,habits,taskHistory,toggleTask,toggleHabit}:{
  tasks:Task[];habits:Habit[];taskHistory:CloudTaskHistoryEvent[];
  toggleTask:(id:number)=>void;toggleHabit:(id:number,date:string)=>void;
}) {
  const [key,setKey]=useState(()=>dayKey(new Date()));
  useEffect(()=>{
    const update=()=>setKey(dayKey(new Date()));
    const interval=setInterval(update,30000);
    document.addEventListener("visibilitychange",update);
    return ()=>{clearInterval(interval);document.removeEventListener("visibilitychange",update)};
  },[]);
  const days=useMemo(()=>historyFor(new Date(key+"T12:00:00"),tasks,habits,taskHistory),[key,tasks,habits,taskHistory]);
  const week=days.slice(-1-days[days.length-1].date.getDay());
  const sum=(field:"done"|"scheduled"|"logged"|"active")=>week.reduce((n,d)=>n+d[field],0);
  const {current,best}=streaks(days);
  return <div className={css.page} data-progress-scroll>
    <h1>Progress</h1>
    <ScoreChart days={days}/>
    <Goals tasks={tasks} habits={habits} days={days.slice(-91)} toggleTask={toggleTask} toggleHabit={toggleHabit}/>
    <section className={css.card}>
      <h2>This week so far</h2>
      <div className={css.columns}>
        <div><strong>{sum("done")} / {sum("scheduled")}</strong> tasks completed<p>Tasks scheduled from Sunday through today.</p></div>
        <div><strong>{sum("logged")} / {sum("active")}</strong> habit check-ins<p>One opportunity per active habit per day through today.</p></div>
      </div>
      <p>On track · Current streak <b>{current}</b> · Best in the last 28 days <b>{best}</b></p>
      <p>Consecutive days at 80% or higher, measured over 28 days. Gaps interrupt verification.</p>
    </section>
    <section className={css.card}><h2>Atlas Insight</h2><p>{insight(days)}</p></section>
  </div>;
}
