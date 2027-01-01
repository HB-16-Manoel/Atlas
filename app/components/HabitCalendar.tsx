"use client";

import {useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode} from "react";
import {createPortal} from "react-dom";
import type {Habit} from "./Planning";
import {habitWindow} from "../lib/habitWindow";
import {amountOnDate, formatHabitProgress, habitTarget, ruleForDate} from "../lib/habitTracking";
import css from "./progress.module.css";
import history from "./habitCalendar.module.css";

const media = "(max-width: 760px)";
const legends = ["Completed", "Missed", "Exempt", "Not scheduled", "Before creation", "Future"];
const labels: Record<string,string> = {"Checked":"Completed", "Not checked":"Missed", "Before start":"Before creation"};
const dayFormat = new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeZone:"UTC"});
const monthFormat = new Intl.DateTimeFormat("en-US",{month:"short",timeZone:"UTC"});

function subscribe(update:()=>void) {
  const query=matchMedia(media);
  query.addEventListener("change",update);
  return ()=>query.removeEventListener("change",update);
}

export default function HabitCalendar({habits,today}:{habits:Habit[];today:string}) {
  const [id,select]=useState<number>();
  const [offset,move]=useState(0);
  const [legend,setLegend]=useState(false);
  const legendId=useId();
  const picker=useRef<HTMLDialogElement>(null);
  const [query,search]=useState("");
  const sorted=useMemo(()=>[...habits].sort((a,b)=>a.order-b.order),[habits]);
  const habit=sorted.find(h=>h.id===id) ?? sorted[0];
  const oldest=sorted.reduce((date,h)=>h.createdAt<date?h.createdAt:date,today);
  const filtered=sorted.filter(item=>item.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));

  return (
    <section aria-label="Habit history" className={`${css.card} ${history.card}`}>
      <div className={history.layout}>
        <header className={history.heading}>
          <h2 className={css.eyebrow}>Habit history</h2>
          {habit && <div className={history.legendAnchor}>
            <button type="button" className={history.info} aria-label="Calendar legend" aria-expanded={legend}
              aria-controls={legendId} onClick={()=>setLegend(!legend)} onKeyDown={event=>{if(event.key==="Escape")setLegend(false)}}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
                <circle cx="8" cy="8" r="6"/><path d="M8 7.5v3.5M8 5.2v.6"/>
              </svg>
            </button>
            {legend && <div className={history.legend} id={legendId}>{legends.map(label=>
              <span key={label}><i data-state={label} aria-hidden="true"/>{label}</span>)}</div>}
          </div>}
        </header>
        {habit ? <Grid key={habit.id} habit={habit} today={today} oldest={oldest} offset={offset} move={move} picker={
          <button type="button" className={css.goalPicker} aria-haspopup="dialog" aria-label={habit.name+" · Browse habits"}
            onClick={()=>{search("");picker.current?.showModal()}}>
            <span className={history.habitName}>{habit.name}</span><span className={css.pickerChevron} aria-hidden="true"/>
          </button>
        }/> : <p className={history.empty}>Add a habit in Planning to see its history here.</p>}
      </div>
      <dialog ref={picker} className={css.browser} aria-label="Habit browser"
        onClick={event=>{if(event.target===event.currentTarget)picker.current?.close()}}>
        <div>
          <header className={css.row}><h2>Your habits</h2>
            <button type="button" aria-label="Close habit browser" onClick={()=>picker.current?.close()}>×</button>
          </header>
          <input type="search" aria-label="Search habits" placeholder="Search habits" value={query} onChange={event=>search(event.target.value)}/>
          <div className={css.results}>
            {filtered.map(item=><button type="button" className={`${css.preview} ${history.pickerChoice}`} key={item.id}
              aria-pressed={habit?.id===item.id} onClick={()=>{select(item.id);picker.current?.close()}}>{item.name}</button>)}
            {!filtered.length && <p>No matching habits.</p>}
          </div>
        </div>
      </dialog>
    </section>
  );
}

function Grid({habit,today,oldest,offset,move,picker}:{
  habit:Habit;today:string;oldest:string;offset:number;move:(offset:number)=>void;picker:ReactNode;
}) {
  const narrow=useSyncExternalStore(subscribe,()=>matchMedia(media).matches,()=>false);
  const width=narrow ? 10 : 26;
  const {cells,back,older,streak,best}=useMemo(
    ()=>habitWindow(habit.createdAt,today,habit.completedDates,offset,width,habit,oldest),
    [habit,today,offset,width,oldest]);
  const [selection,show]=useState<{date:string;x:number;y:number;below:boolean} | null>(null);
  const [tabDate,focus]=useState<string>();
  const grid=useRef<HTMLDivElement>(null);
  const activeCell=cells.find(cell=>cell.date===tabDate && cell.state!=="Future") ?? cells.findLast(cell=>cell.state!=="Future");
  const selected=cells.find(cell=>cell.date===selection?.date);
  const rule=selected && ruleForDate(habit,selected.date);
  const lastDate=cells.findLast(cell=>cell.state!=="Future")?.date ?? today;
  useEffect(()=>{
    function dismiss(){show(null)}
    window.addEventListener("resize",dismiss);
    window.addEventListener("scroll",dismiss,true);
    return ()=>{
      window.removeEventListener("resize",dismiss);
      window.removeEventListener("scroll",dismiss,true);
    };
  },[]);
  function inspect(date:string, element:HTMLElement) {
    const rect=element.getBoundingClientRect();
    const below=rect.top<106;
    const half=Math.min(130,(window.innerWidth-24)/2);
    show({date,x:Math.max(half+12,Math.min(window.innerWidth-half-12,rect.left+rect.width/2)),
      y:below?rect.bottom+8:rect.top-8,below});
  }
  function browse(next:number) {show(null);focus(undefined);move(next)}
  function amountDetail(date:string) {
    const datedRule=ruleForDate(habit,date);
    return date>=habit.createdAt.slice(0,10) && habitTarget(datedRule)!==null
      ? formatHabitProgress(amountOnDate(habit,date),datedRule) : "";
  }
  return <>
    <div className={history.toolbar}>
      <div className={history.identity}>{picker}<small>{dayFormat.format(new Date(cells[0].date))} – {dayFormat.format(new Date(lastDate))}</small></div>
      <dl className={history.streaks}>
        <div><dt>Current habit streak</dt><dd>{streak} {streak===1?"day":"days"}</dd></div>
        <div><dt>Best habit streak</dt><dd>{best} {best===1?"day":"days"}</dd></div>
      </dl>
      <nav className={history.navigation} aria-label="Habit history periods">
        <button type="button" disabled={!older} aria-label="Earlier weeks" onClick={()=>browse(back+width)}>‹</button>
        <button type="button" disabled={!back} onClick={()=>browse(0)}>Latest</button>
        <button type="button" disabled={!back} aria-label="Later weeks" onClick={()=>browse(Math.max(0,back-width))}>›</button>
      </nav>
    </div>
    <div ref={grid} className={history.matrix} data-weeks={width} onPointerLeave={event=>{
      if(event.pointerType==="mouse" && !event.currentTarget.contains(document.activeElement)) show(null);
    }}>
      {["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map((day,i)=>
        <small key={day} style={{gridColumn:1,gridRow:i+2}}>{day}</small>)}
      {cells.filter((cell,i)=>i===0 || (cell.state!=="Future" && cell.date.endsWith("-01"))).map(({date},i,months)=>{
        const column=Math.floor(cells.findIndex(cell=>cell.date===date)/7)+2;
        if (i===0 && months[1] && cells.findIndex(cell=>cell.date===months[1].date)<14) return null;
        return <small className={history.month} key={date} style={{gridColumn:column,gridRow:1}}>{monthFormat.format(new Date(date))}</small>;
      })}
      {cells.map(({date,state},i)=>{
        const style={gridColumn:2+Math.floor(i/7),gridRow:i%7+2};
        if(state==="Future") return <span aria-hidden="true" data-state="Future" className={history.cell} key={date} style={style}/>;
        const label=labels[state] ?? state;
        const color=state==="Skipped" || state==="Paused" ? "Exempt" : label;
        const amount=amountDetail(date);
        return <button type="button" key={date} className={history.cell} style={style} data-date={date} data-state={color}
          aria-label={date+" · "+label+(amount ? " · "+amount : "")} tabIndex={activeCell?.date===date ? 0 : -1}
          onPointerEnter={event=>{if(event.pointerType==="mouse")inspect(date,event.currentTarget)}}
          onFocus={event=>{focus(date);inspect(date,event.currentTarget)}} onBlur={()=>show(null)}
          onClick={event=>inspect(date,event.currentTarget)} onKeyDown={event=>{
            if(event.key==="Escape"){show(null);return}
            const delta:Record<string,number>={ArrowUp:-1,ArrowDown:1,ArrowLeft:-7,ArrowRight:7,Home:-i,End:cells.findLastIndex(cell=>cell.state!=="Future")-i};
            if(!(event.key in delta))return;
            event.preventDefault();
            grid.current?.querySelector<HTMLButtonElement>(`[data-date="${cells[i+delta[event.key]]?.date}"]`)?.focus();
          }}/>;
      })}
    </div>
    {selected && selection && createPortal(
      <div role="tooltip" className={history.tooltip} data-below={selection.below}
        style={{left:selection.x,top:selection.y}}>
        <strong>{dayFormat.format(new Date(selected.date))} · {labels[selected.state] ?? selected.state}</strong>
        {rule && amountDetail(selected.date) && <span>{formatHabitProgress(amountOnDate(habit,selected.date),rule)}</span>}
      </div>,document.body)}
  </>;
}
