"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import type { Habit } from "@/app/components/Planning";
import { amountOnDate, completionThreshold, editHabitRule, habitRuleTiming, formatTrackedAmount, formatHabitProgress, habitTarget, validTrackedAmount, changeHabitExemption, habitExemption, habitPause, habitCompleted, habitRequired, latestHabitRule, ruleForDate, validHabitRule, type HabitRule } from "@/app/_versions/snapshots/2.7.1/habitTracking";
import { hydrationBonusFrom, hydrationBonusUntil } from "@/app/_versions/snapshots/2.7.1/dailyScore";
import { mondayFirstWeekdays } from "@/app/_versions/snapshots/2.5.3/calendarWeek";
import css from "@/app/_versions/snapshots/2.7.1/habitTracking.module.css";

function Chevron() {
  return <svg className={css.chevron} viewBox="0 0 16 16" aria-hidden="true"><path d="m6 4 4 4-4 4"/></svg>;
}

type Update = (change: (habit: Habit) => Habit) => void;

export function HabitOptions({value,onChange,insideModal=false,actions}:{
  value:HabitRule; onChange:(rule:HabitRule)=>void; insideModal?:boolean; actions?:ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const hydration=value.targetMl!==null;
  const counting=habitTarget(value)!==null;
  const step=hydration ? 1 : "any";
  const minimum=hydration ? 1 : 0.001;
  const hydrationDraft=useRef<HabitRule | null>(null);
  const counterDraft=useRef<HabitRule | null>(null);
  function setTracking(mode: "standard"|"counter"|"hydration") {
    if (hydration) hydrationDraft.current=value;
    else if (value.counter) counterDraft.current=value;
    const base={...value,counter:undefined,targetMl:null,hydrationBonus:false,quickAmounts:[]};
    const draft=mode==="hydration" ? hydrationDraft.current : mode==="counter" ? counterDraft.current : null;
    onChange(draft ? {...draft,repeatDays:base.repeatDays,effectiveFrom:base.effectiveFrom}
      : mode==="hydration" ? {...base,targetMl:2600}
      : mode==="counter" ? {...base,counter:{target:10,unit:""}} : base);
  }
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
        <p>Repeat-day and target edits apply from tomorrow or the habit’s start date, whichever is later.</p>
      </>}
      <div className={css.counterModes}>
        <button type="button" className={`${css.toggle} ${css.counterToggle}`} role="switch" aria-checked={counting}
          onClick={()=>setTracking(counting ? "standard" : "counter")}>
          Counter habit <span className={css.switchTrack} aria-hidden="true"/>
        </button>
        {counting && <button type="button" className={css.preset} aria-pressed={hydration}
          onClick={()=>setTracking(hydration ? "counter" : "hydration")}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5S5 13 5 15a7 7 0 0 0 7 7"/></svg>
          Hydration
        </button>}
      </div>
      {counting && <>
        <div className={css.counterFields}>
          <label className={css.field}>{hydration ? "Daily target (mL)" : "Daily target"}
            <input type="number" inputMode={hydration ? "numeric" : "decimal"} min={hydration ? 100 : minimum} max="100000" step={step} value={habitTarget(value)||""}
              onChange={e=>{
                const target=Number(e.target.value);
                onChange(value.counter ? {...value,counter:{...value.counter,target}} : {...value,targetMl:target});
              }}/></label>
          {value.counter && <label className={css.field}>Unit <span className={css.optional}>(optional)</span>
            <input maxLength={24} placeholder="e.g. pages" value={value.counter.unit}
              onChange={e=>onChange({...value,counter:{target:value.counter!.target,unit:e.target.value}})}/></label>}
        </div>

        <fieldset className={css.savedAmounts} aria-label="Saved amounts">
          <div className={css.savedHeading}>Saved amounts</div>
          {value.quickAmounts.length>0 && <div className={`${css.quickEdit} ${css.quickHead}`} data-unit={hydration || Boolean(value.counter?.unit.trim())} data-hydration={hydration} aria-hidden="true">
            <span>Label (optional)</span><span>Amount</span>
          </div>}
          {value.quickAmounts.map((quick,i)=><div className={css.quickEdit} data-unit={hydration || Boolean(value.counter?.unit.trim())} data-hydration={hydration} key={i}>
            <input aria-label={"Quick amount label "+(i+1)} placeholder={hydration ? "Bottle" : "e.g. Chapter"} maxLength={40} value={quick.label}
              onChange={e=>onChange({...value,quickAmounts:value.quickAmounts.map((q,n)=>n===i?{...q,label:e.target.value}:q)})}/>
            <input aria-label={(hydration ? "Quick amount mL " : "Quick amount ")+(i+1)} type="number" inputMode={hydration ? "numeric" : "decimal"} min={minimum} step={step} max="100000" value={quick.amountMl||""}
              onChange={e=>onChange({...value,quickAmounts:value.quickAmounts.map((q,n)=>n===i?{...q,amountMl:Number(e.target.value)}:q)})}/>
            {(hydration || Boolean(value.counter?.unit.trim())) && <span className={css.quickUnit} title={hydration ? "mL" : value.counter?.unit}>{hydration ? "mL" : value.counter?.unit}</span>}<button type="button" aria-label={"Remove quick amount "+(i+1)} onClick={()=>onChange({...value,quickAmounts:value.quickAmounts.filter((_,n)=>n!==i)})}>×</button>
          </div>)}
          {value.quickAmounts.length<8 && <button type="button" className={css.link} onClick={()=>onChange({...value,quickAmounts:[...value.quickAmounts,{label:hydration ? "Bottle" : "",amountMl:hydration ? 1200 : 1}]})}>+ Save a quick amount</button>}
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
  const timing=habitRuleTiming(habit,rule,today);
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
      <form noValidate onSubmit={e=>{e.preventDefault();if(!name.trim() || !validHabitRule(rule)){setError("Choose at least one day and enter valid target and quick amounts.");return;}
        update(h=>({...h,name:name.trim(),trackingRules:editHabitRule(h,rule,today)}));dialog.current?.close();focusHabitOptions(habit.id);}}>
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
          </div>
          <div className={css.pauseButtons}>
            <button type="button" disabled={!canPauseUntil} onClick={()=>{
              if(pauseDate.current?.checkValidity()) apply({kind:"pause",until});
            }}>Pause until date</button>
            <button type="button" onClick={()=>apply({kind:"pause",until:null})}>Pause indefinitely</button>
          </div>
        </div>
        <HabitOptions key={session} value={rule} onChange={setRule} insideModal/>
        {timing.converting && <p className={css.conversionNote} role="status">
          {timing.effectiveFrom===today ? "This habit type takes effect today."
            : `${timing.hasRecords ? "Today’s records will stay as they are. " : ""}This habit type starts ${formatPauseDate(timing.effectiveFrom,today)}.`}
        </p>}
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
      {date===today && <button type="button" className={css.restoreHabit} aria-label={action+" "+habit.name} title={state==="Paused" ? "Resume habit" : "Undo skip"}
        onClick={()=>{
          update(current=>({...current,exemptions:changeHabitExemption(current,today,{kind:state==="Paused"?"resume":"undo"})}));
          focusHabitOptions(habit.id);
        }}><svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          {state==="Paused"
            ? <path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"/>
            : <><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11"/></>}
        </svg></button>}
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
  const rule=ruleForDate(habit,date),target=habitTarget(rule)??0,total=amountOnDate(habit,date),scheduled=habitRequired(habit,date);
  const complete=habitCompleted(habit,date),entries=(habit.drinks??[]).filter(e=>e.date===date);
  const canLog=scheduled&&date<=today;
  const latest=latestHabitRule(habit,today);
  const hydration=rule.targetMl!==null;
  const sameUnits = hydration ? latest.targetMl !== null
    : latest.counter && rule.counter && latest.counter.unit.trim()===rule.counter.unit.trim();
  const quickAmounts=sameUnits ? latest.quickAmounts : rule.quickAmounts;
  const formatted=(value:number)=>formatTrackedAmount(value,rule);
  const step=hydration ? 1 : "any";
  const minimum=hydration ? 1 : 0.001;
  const amountLabel=hydration ? " (mL)" : rule.counter?.unit ? " ("+rule.counter.unit+")" : "";
  const id=useId();
  const log=(n:number, entryId?:string)=>{
    if(!canLog)return;
    if(!validTrackedAmount(n,hydration)){setError(hydration ? "Enter a whole amount from 1 to 100,000 mL." : "Enter an amount from 0.001 to 100,000, with up to 3 decimal places.");return;}
    const entry={id:crypto.randomUUID(),date,amountMl:n,recordedAt:new Date().toISOString()};
    update(h=>!habitRequired(h,date) ? h : ({...h,drinks:entryId?(h.drinks??[]).map(d=>d.id===entryId?{...d,amountMl:n}:d):[...(h.drinks??[]),entry]}));
    setError("");setEdit(null);setCustom(false);setAmount("");
  };
  return <section className={css.amountHabit} data-progress={total >= target ? "target" : complete ? "complete" : "partial"} aria-label={habit.name+" amount tracking"}>
    <div className={css.row}>
      <svg className={css.ring} viewBox="0 0 32 32" aria-hidden="true">
        <circle cx="16" cy="16" r="14"/>
        {total > 0 && <circle cx="16" cy="16" r="14" pathLength="100" strokeDasharray={`${Math.min(100,total/target*100)} 100`}/>}
      </svg>
      <div className={css.name}>
        {nameDraft === null ? <span title={habit.name} onDoubleClick={()=>{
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
          aria-label={`Log ${formatted(quick.amountMl)}${quick.label.trim() ? " · "+quick.label.trim() : ""}`}
          title={`Add ${formatted(quick.amountMl)}`} onClick={()=>log(quick.amountMl)}>
          {quick.label.trim() || "+"+quick.amountMl.toLocaleString("en-US",{maximumFractionDigits:3})}
        </button>)}
      </div>}
      <span className={css.total} title={formatHabitProgress(total,rule)} aria-live="polite">{formatHabitProgress(total,rule)}</span>
      <button type="button" className={css.logAction} aria-expanded={open} aria-controls={id} onClick={()=>{
        if (open) {setEdit(null);setCustom(false);setAmount("");setError("");}
        setOpen(!open);
      }}>{canLog ? "Log" : "Details"}<Chevron/></button>
      <HabitSettings habit={habit} today={today} update={update}/>
      <span className={css.statusDot} aria-hidden="true" data-complete={complete}/>
      {(alignPlanning || onRequestDelete) && <HabitDeleteButton name={habit.name} onClick={onRequestDelete}/>}
    </div>
    {open && <div id={id} className={css.logger}>
      {canLog && hydration && <p>
        Check-in at {formatted(completionThreshold(target))}
        {date >= hydrationBonusFrom && date < hydrationBonusUntil && rule.hydrationBonus && ` · Daily Score bonus at ${formatted(target)}`}
      </p>}
      {canLog && <div className={css.actions}>
        {quickAmounts.map((q,i)=><button key={i} disabled={edit!==null} onClick={()=>log(q.amountMl)}>+{formatted(q.amountMl)}{q.label?" "+q.label:""}</button>)}
        <button onClick={()=>{setCustom(true);setEdit(null);setAmount("")}}>Custom amount</button>
      </div>}
      {!canLog && <p>{!scheduled?"No check-in scheduled.":"Logging opens on this date."}</p>}
      {custom && canLog && <form className={css.custom} onSubmit={e=>{e.preventDefault();log(Number(amount),edit??undefined)}}>
        <label>{(edit?"Correct amount":"Amount")+amountLabel}<input autoFocus type="number" inputMode={hydration ? "numeric" : "decimal"} min={minimum} max="100000" step={step} required value={amount} onChange={e=>setAmount(e.target.value)}/></label>
        <button className={css.primary} type="submit">{edit?"Save correction":"Log amount"}</button>
        <button type="button" onClick={()=>{setCustom(false);setEdit(null);setError("")}}>Cancel</button>
      </form>}
      {error && <p role="alert">{error}</p>}
      {entries.length>0 && <ul className={css.entries}>{[...entries].reverse().map(entry=><li key={entry.id}>
        <span>{formatted(entry.amountMl)} <small>{new Date(entry.recordedAt).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</small></span>
        <div><button disabled={!canLog} aria-label={"Edit "+formatted(entry.amountMl)+" entry"} onClick={()=>{setEdit(entry.id);setAmount(String(entry.amountMl));setCustom(true)}}>Edit</button>
        <button disabled={!canLog} aria-label={"Remove "+formatted(entry.amountMl)+" entry"} onClick={()=>{update(h=>({...h,drinks:(h.drinks??[]).filter(d=>d.id!==entry.id)}));if(edit===entry.id){setEdit(null);setCustom(false)}}}>Remove</button></div>
      </li>)}</ul>}
    </div>}
  </section>;
}
