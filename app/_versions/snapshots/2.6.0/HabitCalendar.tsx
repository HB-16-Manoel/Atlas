"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import type { Habit } from "@/app/components/Planning";
import { habitWindow } from "@/app/_versions/snapshots/2.6.0/habitWindow";
import css from "@/app/_versions/snapshots/2.6.0/progress.module.css";

const media="(max-width: 760px)";
function subscribe(update:()=>void) {
  const query=window.matchMedia(media);
  query.addEventListener("change",update);
  return ()=>query.removeEventListener("change",update);
}

export default function HabitCalendar({habits,today}:{habits:Habit[];today:string}) {
  const [id,select]=useState("");
  const habit=habits.find(h=>h.cloudId===id) ?? habits[0];
  if(!habit) return null;
  return <section aria-label="Habit history" className={css.calendar}>
    <Grid key={habit.cloudId} habit={habit} today={today} picker={habits.length>1 ?
      <select aria-label="Linked habit" value={habit.cloudId} onChange={e=>select(e.target.value)}>
        {habits.map(h=><option key={h.cloudId} value={h.cloudId}>{h.name}</option>)}
      </select> : <strong>{habit.name}</strong>}/>
  </section>;
}

function Grid({habit,today,picker}:{habit:Habit;today:string;picker:ReactNode}) {
  const narrow=useSyncExternalStore(subscribe,()=>matchMedia(media).matches,()=>false);
  const [offset,move]=useState(0);
  const [selected,show]=useState<number|null>(null);
  const [tab,focus]=useState<number|null>(null);
  const {cells,length,back,older,streak,best}=habitWindow(habit.createdAt,today,habit.completedDates,offset,narrow?10:26,habit);
  const day=selected===null ? undefined : cells[selected];
  function browse(next:number) {move(next);focus(null);show(null)}
  const label=(date:string)=>new Date(date+"T12:00:00").toLocaleDateString("en-US",{month:"short"});
  const shortDate=(date:string)=>new Date(date+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
  return <div className={css.history}>
    <h3 className={css.eyebrow}>Habit history</h3>
    <div className={css.gridHead}>
      <div className={css.historyIdentity}>{picker}
        <small>{shortDate(cells[0].date)} – {shortDate(cells.at(-1)!.date)}</small>
      </div>
      <span>Current habit streak <b>{streak} {streak===1?"day":"days"}</b> · Best habit streak <b>{best} {best===1?"day":"days"}</b></span>
      {(older||back>0) && <div>
        <span className="mr-2 text-xs">{cells[0].date.slice(0,4)}{cells[0].date.slice(0,4)!==cells.at(-1)?.date.slice(0,4) && " – "+cells.at(-1)?.date.slice(0,4)}</span>
        <button disabled={!older} aria-label="Earlier weeks" onClick={()=>browse(back+length)}>‹</button>
        <button disabled={!back} onClick={()=>browse(0)}>Latest</button>
        <button disabled={!back} aria-label="Later weeks" onClick={()=>browse(Math.max(0,back-length))}>›</button>
      </div>}
    </div>
    <div className={css.matrix} style={{gridTemplateColumns:"30px repeat("+length+",minmax(0, "+(length<=12?30:26)+"px))"}}>
      {["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map((name,i)=>
        <small key={name} style={{gridColumn:1,gridRow:i+2}}>{name}</small>)}
      {cells.map(({date},i)=>i%7===0 && (i===0 || (i>=14 && date.slice(0,7)!==cells[i-7].date.slice(0,7))) ?
        <small key={date} style={{gridColumn:i/7+2,gridRow:1}}>{label(i===0 && date<habit.createdAt ? habit.createdAt : date)}</small>:null)}
      <div className={css.squares} onMouseLeave={()=>show(null)} onBlur={()=>show(null)}>
        {cells.map(({date,state},i)=><button key={date} aria-label={date+" · "+state} data-state={state==="Skipped" || state==="Paused" ? "Exempt" : state}
          style={{gridColumn:2+Math.floor(i/7),gridRow:i%7+2}} tabIndex={i===Math.min(tab??cells.length-1,cells.length-1)?0:-1}
          onMouseEnter={()=>show(i)} onClick={()=>show(i)} onFocus={()=>{focus(i);show(i)}}
          onKeyDown={e=>{
            if(e.key==="Escape")show(null);
            const delta:Record<string,number>={ArrowUp:-1,ArrowDown:1,ArrowLeft:-7,ArrowRight:7,Home:-i,End:cells.length-1-i};
            if(e.key in delta) {
              e.preventDefault();
              const target=e.currentTarget.parentElement?.children[i+delta[e.key]];
              if(target instanceof HTMLButtonElement)target.focus();
            }
          }}/>)}
      </div>
      {day && <output className={css.tooltip}>{day.date} · {day.state}</output>}
    </div>
    <div className={css.historyLegend}>
      {["Checked","Not checked","Exempt","Not scheduled","Before start"].map(state=>
        <span key={state}><i data-state={state} aria-hidden="true"/>{state}</span>)}
    </div>
  </div>;
}
