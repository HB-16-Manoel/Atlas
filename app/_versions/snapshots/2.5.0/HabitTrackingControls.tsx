"use client";

import { useId, useRef, useState } from "react";
import type { Habit } from "@/app/components/Planning";
import { amountOnDate, completionThreshold, editHabitRule, formatAmount, habitCompleted, habitScheduled, ruleForDate, validHabitRule, type HabitRule } from "@/app/_versions/snapshots/2.5.0/habitTracking";
import css from "@/app/_versions/snapshots/2.5.0/habitTracking.module.css";

type Update = (change: (habit: Habit) => Habit) => void;

export function HabitOptions({value,onChange,expanded=false}:{value:HabitRule;onChange:(rule:HabitRule)=>void;expanded?:boolean}) {
  const id=useId();
  return <details className={css.options} open={expanded || undefined}>
    <summary>More options</summary>
    <div className={css.fields}>
      <label className={css.toggle}><span>Track amount</span><input type="checkbox" checked={value.targetMl!==null}
        onChange={e=>onChange({...value,targetMl:e.target.checked?2600:null})}/></label>
      {value.targetMl!==null && <>
        <label className={css.field}>Daily target (mL)<input type="number" min="100" max="100000" step="50" value={value.targetMl||""}
          onChange={e=>onChange({...value,targetMl:Number(e.target.value)})}/></label>
        <p>Counts as one completion at {formatAmount(completionThreshold(value.targetMl))}. Full target is tracked separately.</p>
        <fieldset><legend>Saved quick amounts <span>Optional</span></legend>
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
      <fieldset aria-describedby={id}><legend>Repeat days</legend><div className={css.days}>
        {[1,2,3,4,5,6,0].map(day=><button type="button" key={day} aria-label={["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][day]}
          aria-pressed={value.repeatDays.includes(day)} onClick={()=>onChange({...value,repeatDays:value.repeatDays.includes(day)?value.repeatDays.filter(d=>d!==day):[...value.repeatDays,day].sort()})}>
          {["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][day]}</button>)}
      </div><p id={id}>{value.repeatDays.length===7?"Every day":value.repeatDays.length?"Other days do not affect completion or habit streaks.":"Select at least one day."}</p></fieldset>
    </div>
  </details>;
}

export function HabitSettings({habit,today,update}:{habit:Habit;today:string;update:Update}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [rule,setRule]=useState(()=>ruleForDate(habit,today));
  const [name,setName]=useState(habit.name);
  const [error,setError]=useState("");
  return <>
    <button type="button" className={css.settings} aria-label={"Options for "+habit.name} title="Habit options"
      onPointerDown={e=>e.stopPropagation()} onClick={()=>{setName(habit.name);setRule(habit.trackingRules?.at(-1)??ruleForDate(habit,today));setError("");dialog.current?.showModal()}}>···</button>
    <dialog ref={dialog} className={css.dialog} onPointerDown={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()}>
      <form onSubmit={e=>{e.preventDefault();if(!name.trim() || !validHabitRule(rule)){setError("Choose at least one day and positive whole mL amounts. Target must be 100–100,000 mL.");return;}
        update(h=>({...h,name:name.trim(),trackingRules:editHabitRule(h,rule,today)}));dialog.current?.close();}}>
        <header><h2>{habit.name}</h2><button type="button" aria-label="Close habit options" onClick={()=>dialog.current?.close()}>×</button></header>
        <p>Target and repeat-day changes apply tomorrow, or from the habit’s start date if later. Past results stay unchanged.</p>
        <label className={css.field}>Name<input aria-label="Habit name" value={name} maxLength={200} onChange={e=>setName(e.target.value)}/></label>
        <HabitOptions value={rule} onChange={setRule} expanded/>
        {error && <p role="alert">{error}</p>}
        <footer><button type="button" onClick={()=>dialog.current?.close()}>Cancel</button><button className={css.primary} type="submit">Save options</button></footer>
      </form>
    </dialog>
  </>;
}

export function AmountHabitRow({habit,date,today,update,onDelete}:{habit:Habit;date:string;today:string;update:Update;onDelete?:()=>void}) {
  const [open,setOpen]=useState(false),[custom,setCustom]=useState(false),[amount,setAmount]=useState(""),[edit,setEdit]=useState<string|null>(null),[error,setError]=useState("");
  const [confirm,setConfirm]=useState(false);
  const rule=ruleForDate(habit,date),target=rule.targetMl??0,total=amountOnDate(habit,date),scheduled=habitScheduled(habit,date);
  const complete=habitCompleted(habit,date),entries=(habit.drinks??[]).filter(e=>e.date===date);
  const canLog=scheduled&&date<=today;
  const id=useId();
  const log=(n:number)=>{
    if(!canLog)return;
    if(!Number.isInteger(n)||n<=0||n>100000){setError("Enter a whole amount from 1 to 100,000 mL.");return;}
    const entry={id:crypto.randomUUID(),date,amountMl:n,recordedAt:new Date().toISOString()};
    update(h=>({...h,drinks:edit?(h.drinks??[]).map(d=>d.id===edit?{...d,amountMl:n}:d):[...(h.drinks??[]),entry]}));
    setError("");setEdit(null);setCustom(false);setAmount("");
  };
  return <section className={css.amountHabit} aria-label={habit.name+" amount tracking"}>
    <div className={css.row}>
      <button className={css.open} aria-expanded={open} aria-controls={id} onClick={()=>setOpen(!open)}>
        <svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="13"/><circle cx="16" cy="16" r="13" pathLength="100" strokeDasharray={`${target?Math.min(100,total/target*100):0} 100`}/></svg>
        <span className={css.name}>{habit.name}<small>{!scheduled?"Not scheduled":date>today?"Upcoming":total>=target?"Target reached":complete?"Complete · target within reach":"Track amount"}</small></span>
        <span className={css.total} aria-live="polite">{target>=1000?`${Number((total/1000).toFixed(3))} / ${Number((target/1000).toFixed(3))} L`:`${total} / ${target} mL`}</span>
        <span aria-hidden="true">{open?"⌃":"⌄"}</span>
      </button>
      <HabitSettings habit={habit} today={today} update={update}/>
    </div>
    {open && <div id={id} className={css.logger}>
      <p>{date} · One completion at {formatAmount(completionThreshold(target))} · Target {formatAmount(target)}</p>
      {canLog && <div className={css.actions}>
        <button onClick={()=>{setEdit(null);log(250)}} disabled={edit!==null}>+250 mL</button>
        {rule.quickAmounts.map((q,i)=><button key={i} disabled={edit!==null} onClick={()=>log(q.amountMl)}>+{formatAmount(q.amountMl)}{q.label?" "+q.label:""}</button>)}
        <button onClick={()=>{setCustom(true);setEdit(null);setAmount("")}}>Custom amount</button>
      </div>}
      {!canLog && <p>{date>today?"Logging opens on this date.":"This is a rest day. It does not affect your score or habit streak."}</p>}
      {custom && canLog && <form className={css.custom} onSubmit={e=>{e.preventDefault();log(Number(amount))}}>
        <label>{edit?"Correct amount (mL)":"Amount (mL)"}<input autoFocus type="number" min="1" max="100000" step="1" required value={amount} onChange={e=>setAmount(e.target.value)}/></label>
        <button className={css.primary} type="submit">{edit?"Save correction":"Log amount"}</button>
        <button type="button" onClick={()=>{setCustom(false);setEdit(null);setError("")}}>Cancel</button>
      </form>}
      {error && <p role="alert">{error}</p>}
      {entries.length>0 && <ul className={css.entries}>{entries.map(entry=><li key={entry.id}>
        <span>{formatAmount(entry.amountMl)} <small>{new Date(entry.recordedAt).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</small></span>
        <div><button disabled={!canLog} aria-label={"Edit "+formatAmount(entry.amountMl)+" entry"} onClick={()=>{setEdit(entry.id);setAmount(String(entry.amountMl));setCustom(true)}}>Edit</button>
        <button aria-label={"Remove "+formatAmount(entry.amountMl)+" entry"} onClick={()=>{update(h=>({...h,drinks:(h.drinks??[]).filter(d=>d.id!==entry.id)}));if(edit===entry.id){setEdit(null);setCustom(false)}}}>Remove</button></div>
      </li>)}</ul>}
      {habit.trackingRules?.some(r=>r.effectiveFrom>today) && <p>Updated options take effect {habit.trackingRules.at(-1)?.effectiveFrom}.</p>}
      {onDelete && <div className={css.delete}>{confirm?<><span>Delete this habit and its history?</span><button onClick={()=>setConfirm(false)}>Cancel</button><button onClick={onDelete}>Delete habit</button></>:<button onClick={()=>setConfirm(true)}>Delete habit</button>}</div>}
    </div>}
  </section>;
}
