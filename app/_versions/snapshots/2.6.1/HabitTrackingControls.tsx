"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import type { Habit } from "@/app/components/Planning";
import { amountOnDate, completionThreshold, editHabitRule, formatAmount, changeHabitExemption, habitExemption, habitPause, habitCompleted, habitRequired, latestHabitRule, ruleForDate, validHabitRule, type HabitRule } from "@/app/_versions/snapshots/2.6.0/habitTracking";
import { hydrationBonusFrom } from "@/app/_versions/snapshots/2.6.0/dailyScore";
import { mondayFirstWeekdays } from "@/app/_versions/snapshots/2.5.3/calendarWeek";
import css from "@/app/_versions/snapshots/2.6.1/habitTracking.module.css";

function Chevron() {
  return <svg className={css.chevron} viewBox="0 0 16 16" aria-hidden="true"><path d="m6 4 4 4-4 4"/></svg>;
}

type Update = (change: (habit: Habit) => Habit) => void;

export function HabitOptions({value,onChange,insideModal=false,actions}:{
  value:HabitRule; onChange:(rule:HabitRule)=>void; insideModal?:boolean; actions?:ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const weekdays = <div role="group" aria-label="Repeat days" className={css.repeat}><div className={css.days}>
        {mondayFirstWeekdays.map(day=><button type="button" key={day} aria-label={["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][day]}
          aria-pressed={value.repeatDays.includes(day)} onClick={()=>onChange({...value,repeatDays:value.repeatDays.includes(day)?value.repeatDays.filter(d=>d!==day):[...value.repeatDays,day].sort()})}>
          {["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][day]}</button>)}
      </div></div>;
  return <div className={css.options}>
    <div className={css.optionBar}>
      <button type="button" className={css.disclosure} aria-controls={id} aria-expanded={open} onClick={()=>setOpen(!open)}>
        <Chevron/>More options
      </button>
      {!insideModal && weekdays}
      {actions && <div className={css.formActions}>{actions}</div>}
    </div>
    <div id={id} className={css.reveal} data-open={open} aria-hidden={!open} inert={!open}>
      <div className={css.revealBody}><div className={css.fields}>
      {insideModal && <>
        <div className={css.repeatSettings}><span>Repeat days</span>{weekdays}</div>
        <p>Changes to the schedule, target, or bonus take effect tomorrow or on the habit’s start date, whichever is later.</p>
      </>}
      <button type="button" className={css.toggle} role="switch" aria-checked={value.targetMl !== null}
        onClick={() => onChange({...value, targetMl: value.targetMl === null ? 2600 : null})}>
        Hydration tracker <span className={css.switchTrack} aria-hidden="true"/>
      </button>
      {value.targetMl!==null && <>
        <label className={css.field}>Daily target (mL)<input type="number" min="100" max="100000" step="1" value={value.targetMl||""}
          onChange={e=>onChange({...value,targetMl:Number(e.target.value)})}/></label>

        <div>
          <button type="button" className={css.toggle} role="switch" aria-checked={value.hydrationBonus===true}
            onClick={()=>onChange({...value,hydrationBonus:!value.hydrationBonus})}>
            Hydration bonus <span className={css.switchTrack} aria-hidden="true"/>
          </button>
          <p>Log your full target to earn half a completion toward Daily Score.</p>
        </div>

        <fieldset><legend>Saved amounts</legend>
          {value.quickAmounts.map((quick,i)=><div className={css.quickEdit} key={i}>
            <input aria-label={"Quick amount label "+(i+1)} placeholder="Bottle" maxLength={40} value={quick.label}
              onChange={e=>onChange({...value,quickAmounts:value.quickAmounts.map((q,n)=>n===i?{...q,label:e.target.value}:q)})}/>
            <input aria-label={"Quick amount mL "+(i+1)} type="number" min="1" max="100000" value={quick.amountMl||""}
              onChange={e=>onChange({...value,quickAmounts:value.quickAmounts.map((q,n)=>n===i?{...q,amountMl:Number(e.target.value)}:q)})}/>
            <span>mL</span><button type="button" aria-label={"Remove quick amount "+(i+1)} onClick={()=>onChange({...value,quickAmounts:value.quickAmounts.filter((_,n)=>n!==i)})}>×</button>
          </div>)}
          {value.quickAmounts.length<8 && <button type="button" className={css.link} onClick={()=>onChange({...value,quickAmounts:[...value.quickAmounts,{label:"Bottle",amountMl:1200}]})}>+ Save a quick amount</button>}
        </fieldset>
      </>}
      </div></div>
    </div>
  </div>;
}

function formatPauseDate(date: string, today: string) {
  return new Date(date + "T12:00:00").toLocaleDateString(undefined, {
    month:"short",day:"numeric",year:date.slice(0,4)===today.slice(0,4) ? undefined : "numeric",
  });
}

function ExemptionIcon({kind}:{kind:"skip"|"pause"|"resume"}) {
  const paths = {skip:"m3 4 6 4-6 4V4Zm9 0v8",pause:"M6 4v8m4-8v8",resume:"m5 3 8 5-8 5V3Z"};
  return <svg className={css.exemptionIcon} viewBox="0 0 16 16" aria-hidden="true"><path d={paths[kind]}/></svg>;
}

function focusHabitOptions(id: Habit["id"]) {
  requestAnimationFrame(()=>document.getElementById("habit-options-"+id)?.focus({preventScroll:true}));
}

export function HabitSettings({habit,today,update}:{habit:Habit;today:string;update:Update}) {
  const titleId = useId();
  const pauseId = useId();
  const dialog=useRef<HTMLDialogElement>(null);
  const pauseDate=useRef<HTMLInputElement>(null);
  const [session,setSession]=useState(0);
  const [rule,setRule]=useState(()=>latestHabitRule(habit,today));
  const [name,setName]=useState(habit.name);
  const [error,setError]=useState("");
  const [pausing,setPausing]=useState(false);
  const [until,setUntil]=useState("");
  const state=habitExemption(habit,today);
  const started=habit.createdAt.slice(0,10)<=today;
  const tomorrow=new Date(today+"T12:00:00Z");
  tomorrow.setUTCDate(tomorrow.getUTCDate()+1);
  const minDate=tomorrow.toISOString().slice(0,10);
  const canPauseUntil=/^\d{4}-\d{2}-\d{2}$/.test(until) && until>=minDate;

  function apply(action: Parameters<typeof changeHabitExemption>[2]) {
    update(current=>({...current,exemptions:changeHabitExemption(current,today,action)}));
    dialog.current?.close();
    focusHabitOptions(habit.id);
  }

  return <>
    <button type="button" id={"habit-options-"+habit.id} className={css.settings} aria-label={"Options for "+habit.name} title="Habit options"
      onPointerDown={e=>e.stopPropagation()} onClick={()=>{
        setName(habit.name);
        setRule(latestHabitRule(habit,today));
        setError("");
        setPausing(false);
        setUntil("");
        setSession(value=>value+1);
        dialog.current?.showModal();
      }}>···</button>
    <dialog ref={dialog} className={css.dialog} aria-labelledby={titleId} onPointerDown={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()}>
      <form noValidate onSubmit={e=>{e.preventDefault();if(!name.trim() || !validHabitRule(rule)){setError("Choose at least one day and positive whole mL amounts. Target must be 100–100,000 mL.");return;}
        update(h=>({...h,name:name.trim(),trackingRules:editHabitRule(h,rule,today)}));dialog.current?.close();}}>
        <header><h2 id={titleId}>{habit.name}</h2><button type="button" aria-label="Close habit options" onClick={()=>dialog.current?.close()}>×</button></header>
        <label className={css.field}>Name<input aria-label="Habit name" value={name} maxLength={200} onChange={e=>setName(e.target.value)}/></label>
        <div className={css.exemptionActions}>
          <button type="button" disabled={state!=="Skipped" && !habitRequired(habit,today)}
            onClick={()=>apply({kind:state==="Skipped"?"undo":"skip"})}>
            <ExemptionIcon kind="skip"/>
            {state==="Skipped" ? "Undo skip" : "Skip today"}
          </button>
          <button type="button" disabled={!started} aria-controls={state!=="Paused" ? pauseId : undefined} aria-expanded={state!=="Paused" ? pausing : undefined} onClick={()=>{
            if(state==="Paused") apply({kind:"resume"});
            else {
              setPausing(!pausing);
              if(!pausing) requestAnimationFrame(()=>pauseDate.current?.focus());
            }
          }}>
            <ExemptionIcon kind={state==="Paused" ? "resume" : "pause"}/>
            {state==="Paused" ? "Resume habit" : "Pause habit"}
          </button>
        </div>
        <div id={pauseId} className={css.pausePanel} hidden={!pausing}>
          <div className={css.pauseDateRow}>
            <label className={css.field}>Resume on <input ref={pauseDate} aria-label="Resume on" type="date" min={minDate} max="9999-12-31" value={until}
              onChange={event=>setUntil(event.target.value)} onKeyDown={event=>{
                if(event.key!=="Enter") return;
                event.preventDefault();
                if(canPauseUntil && event.currentTarget.checkValidity()) apply({kind:"pause",until});
              }}/></label>
            <button type="button" disabled={!canPauseUntil} onClick={()=>{
              if(pauseDate.current?.checkValidity()) apply({kind:"pause",until});
            }}>Pause until date</button>
          </div>
          <button type="button" className={css.indefinitePause} onClick={()=>apply({kind:"pause",until:null})}>Pause indefinitely</button>
        </div>
        <HabitOptions key={session} value={rule} onChange={setRule} insideModal/>
        {error && <p role="alert">{error}</p>}
        <footer><button type="button" onClick={()=>dialog.current?.close()}>Cancel</button><button className={css.primary} type="submit">Save options</button></footer>
      </form>
    </dialog>
  </>;
}

export function ExemptHabitRow({habit,date,today,update,onRequestDelete}:{habit:Habit;date:string;today:string;update:Update;onRequestDelete?:()=>void}) {
  const state=habitExemption(habit,date);
  const until=habitPause(habit,date)?.until;
  const action=state==="Paused" ? "Resume" : "Undo";
  return <div className={css.exemptRow} data-exemption={state}>
    <span className={css.statusPill}><ExemptionIcon kind={state==="Paused" ? "pause" : "skip"}/>{state}</span>
    <div className={css.exemptDetails}>
      <span className={css.exemptName} title={habit.name}>{habit.name}</span>
      {until && <time dateTime={until}>{until<=today ? "Ended" : "Resumes"} {formatPauseDate(until,today)}</time>}
    </div>
    <div className={css.exemptActions}>
      {date===today && <button type="button" className={css.restoreHabit} aria-label={action+" "+habit.name}
        onClick={()=>{
          update(current=>({...current,exemptions:changeHabitExemption(current,today,{kind:state==="Paused"?"resume":"undo"})}));
          focusHabitOptions(habit.id);
        }}>{action}</button>}
      <HabitSettings habit={habit} today={today} update={update}/>
      <span className={css.exemptSpacer} aria-hidden="true"/>
      <HabitDeleteButton name={habit.name} onClick={onRequestDelete}/>
    </div>
  </div>;
}

export function HabitDeleteButton({name, onClick}: {name: string; onClick?: () => void}) {
  if (!onClick) return <span className={css.deleteSpacer}/>;
  return <button type="button" className={css.rowDelete} aria-label={`Delete ${name}`}
    onPointerDown={event => event.stopPropagation()} onClick={onClick}>
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4.25 4.25l7.5 7.5m0-7.5-7.5 7.5" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round"/>
    </svg>
  </button>;
}

export function AmountHabitRow({habit,date,today,update,onRequestDelete,alignPlanning=false}:{habit:Habit;date:string;today:string;update:Update;onRequestDelete?:()=>void;alignPlanning?:boolean}) {
  const [open,setOpen]=useState(false),[custom,setCustom]=useState(false),[amount,setAmount]=useState(""),[edit,setEdit]=useState<string|null>(null),[error,setError]=useState("");
  const [nameDraft,setNameDraft]=useState<string|null>(null);
  const renameCancelled=useRef(false);
  function finishRename() {
    const name=nameDraft?.trim();
    if (!renameCancelled.current && name && name!==habit.name) update(h=>({...h,name}));
    setNameDraft(null);
  }
  const rule=ruleForDate(habit,date),target=rule.targetMl??0,total=amountOnDate(habit,date),scheduled=habitRequired(habit,date);
  const complete=habitCompleted(habit,date),entries=(habit.drinks??[]).filter(e=>e.date===date);
  const canLog=scheduled&&date<=today;
  const quickAmounts=latestHabitRule(habit,today).quickAmounts;
  const id=useId();
  const log=(n:number, entryId?:string)=>{
    if(!canLog)return;
    if(!Number.isInteger(n)||n<=0||n>100000){setError("Enter a whole amount from 1 to 100,000 mL.");return;}
    const entry={id:crypto.randomUUID(),date,amountMl:n,recordedAt:new Date().toISOString()};
    update(h=>({...h,drinks:entryId?(h.drinks??[]).map(d=>d.id===entryId?{...d,amountMl:n}:d):[...(h.drinks??[]),entry]}));
    setError("");setEdit(null);setCustom(false);setAmount("");
  };
  return <section className={css.amountHabit} data-progress={total >= target ? "target" : complete ? "complete" : "partial"} aria-label={habit.name+" amount tracking"}>
    <div className={css.row}>
      <svg className={css.ring} viewBox="0 0 32 32" aria-hidden="true">
        <circle cx="16" cy="16" r="14"/>
        {total > 0 && <circle cx="16" cy="16" r="14" pathLength="100" strokeDasharray={`${Math.min(100,total/target*100)} 100`}/>}
      </svg>
      <div className={css.name}>
        {nameDraft === null ? <span onDoubleClick={()=>{
          if (date < today) return;
          renameCancelled.current=false;
          setNameDraft(habit.name);
        }}>{habit.name}</span> : <input autoFocus aria-label="Edit habit name" value={nameDraft}
          onChange={event=>setNameDraft(event.target.value)} onBlur={finishRename}
          onKeyDown={event=>{
            if(event.key==="Escape") { renameCancelled.current=true; event.currentTarget.blur(); }
            if(event.key==="Enter") event.currentTarget.blur();
          }}/>}
        <small>{!scheduled?"Not scheduled":date>today?"Upcoming":total>=target?"Target reached":complete?"Complete":""}</small>
      </div>
      {!open && canLog && quickAmounts.length > 0 && <div className={css.shortcuts}>
        {quickAmounts.map((quick,index)=><button type="button" key={index}
          aria-label={`Log ${formatAmount(quick.amountMl)}${quick.label.trim() ? " · "+quick.label.trim() : ""}`}
          title={`Add ${formatAmount(quick.amountMl)}`} onClick={()=>log(quick.amountMl)}>
          {quick.label.trim() || "Quick add"}
        </button>)}
      </div>}
      <span className={css.total} aria-live="polite">{target>=1000?`${Number((total/1000).toFixed(3))} / ${Number((target/1000).toFixed(3))} L`:`${total} / ${target} mL`}</span>
      <button type="button" className={css.logAction} aria-expanded={open} aria-controls={id} onClick={()=>{
        if (open) {setEdit(null);setCustom(false);setAmount("");setError("");}
        setOpen(!open);
      }}>{canLog ? "Log" : "Details"}<Chevron/></button>
      <HabitSettings habit={habit} today={today} update={update}/>
      <span className={css.statusDot} aria-hidden="true" data-complete={complete}/>
      {(alignPlanning || onRequestDelete) && <HabitDeleteButton name={habit.name} onClick={onRequestDelete}/>}
    </div>
    {open && <div id={id} className={css.logger}>
      {canLog && <p>
        Check-in at {formatAmount(completionThreshold(target))}
        {date >= hydrationBonusFrom && rule.hydrationBonus && ` · Daily Score bonus at ${formatAmount(target)}`}
      </p>}
      {canLog && <div className={css.actions}>
        {quickAmounts.map((q,i)=><button key={i} disabled={edit!==null} onClick={()=>log(q.amountMl)}>+{formatAmount(q.amountMl)}{q.label?" "+q.label:""}</button>)}
        <button onClick={()=>{setCustom(true);setEdit(null);setAmount("")}}>Custom amount</button>
      </div>}
      {!canLog && <p>{!scheduled?"No check-in scheduled.":"Logging opens on this date."}</p>}
      {custom && canLog && <form className={css.custom} onSubmit={e=>{e.preventDefault();log(Number(amount),edit??undefined)}}>
        <label>{edit?"Correct amount (mL)":"Amount (mL)"}<input autoFocus type="number" min="1" max="100000" step="1" required value={amount} onChange={e=>setAmount(e.target.value)}/></label>
        <button className={css.primary} type="submit">{edit?"Save correction":"Log amount"}</button>
        <button type="button" onClick={()=>{setCustom(false);setEdit(null);setError("")}}>Cancel</button>
      </form>}
      {error && <p role="alert">{error}</p>}
      {entries.length>0 && <ul className={css.entries}>{[...entries].reverse().map(entry=><li key={entry.id}>
        <span>{formatAmount(entry.amountMl)} <small>{new Date(entry.recordedAt).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</small></span>
        <div><button disabled={!canLog} aria-label={"Edit "+formatAmount(entry.amountMl)+" entry"} onClick={()=>{setEdit(entry.id);setAmount(String(entry.amountMl));setCustom(true)}}>Edit</button>
        <button aria-label={"Remove "+formatAmount(entry.amountMl)+" entry"} onClick={()=>{update(h=>({...h,drinks:(h.drinks??[]).filter(d=>d.id!==entry.id)}));if(edit===entry.id){setEdit(null);setCustom(false)}}}>Remove</button></div>
      </li>)}</ul>}
    </div>}
  </section>;
}
