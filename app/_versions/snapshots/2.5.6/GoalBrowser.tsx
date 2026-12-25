"use client";

import { useRef, useState } from "react";
import { horizons, type Category, type GoalSnapshot } from "@/app/lib/data/goalsRepository";
import { goalProgress } from "@/app/lib/data/goalProgress";
import css from "@/app/_versions/snapshots/2.5.6/progress.module.css";

export default function GoalBrowser({snapshot, selected, choose, save}:{
  snapshot:GoalSnapshot;
  selected?:string;
  choose:(id:string)=>void;
  save:(name:string|null,previous?:Category)=>Promise<void>;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [manage,setManage]=useState(false);
  const [search,filter]=useState("");
  const [editing,edit]=useState<Category>();
  const [name,rename]=useState("");
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  function begin(category?:Category) {
    edit(category);
    rename(category?.name ?? "");
    setError("");
  }
  async function change(value:string|null, category?:Category) {
    if(saving) return;
    if(value && snapshot.categories.some(c=>c.id!==category?.id && c.name.toLowerCase()===value.trim().toLowerCase())){
      setError("That name is already in use.");
      return;
    }
    setSaving(true);
    try {
      await save(value,category);
      begin();
    } catch(cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the category.");
    } finally {
      setSaving(false);
    }
  }
  const selectedGoal = snapshot.goals.find(goal => goal.id === selected);
  const groups=[...snapshot.categories,{id:"",name:"Uncategorized"}];
  const matches=groups.map(group=>({...group,goals:snapshot.goals.filter(g=>
    (g.category_id ?? "")===group.id && (g.title+" "+group.name).toLowerCase().includes(search.trim().toLowerCase()))}))
    .filter(group=>group.goals.length);
  const trigger = <button className={selectedGoal ? css.goalPicker : css.browse} aria-haspopup="dialog"
      aria-label={selectedGoal ? selectedGoal.title + " · Browse goals" : undefined} onClick={()=>{
      filter(""); begin(); setManage(!snapshot.goals.length); dialog.current?.showModal();
    }}><span>{selectedGoal?.title ?? (snapshot.goals.length ? "Browse goals" : "Categories")}</span><span className={css.pickerChevron} aria-hidden="true"/></button>;
  return <>
    {selectedGoal ? <h3>{trigger}</h3> : trigger}
    <dialog className={css.browser} ref={dialog} aria-label="Goal browser"
      onCancel={e=>{if(saving)e.preventDefault()}} onClick={e=>{if(e.target===dialog.current&&!saving)dialog.current.close()}}>
      <div>
        <header className={css.row}>
          <h2>{manage?"Categories":"Your goals"}</h2>
          <button className={css.browse} disabled={saving} onClick={()=>{begin();setManage(!manage)}}>{manage?"Browse goals":"Manage categories"}</button>
          <button aria-label="Close goal browser" disabled={saving} onClick={()=>dialog.current?.close()}>×</button>
        </header>
        {manage ? <>
          <form onSubmit={e=>{e.preventDefault();void change(name,editing)}}>
            <input aria-label="Category name" placeholder="Category name" value={name} maxLength={60} disabled={saving} onChange={e=>rename(e.target.value)}/>
            <button disabled={saving||!name.trim()}>{editing?"Save name":"Add category"}</button>
            {editing && <button type="button" disabled={saving} onClick={()=>begin()}>Cancel</button>}
          </form>
          {error && <p role="alert">{error}</p>}
          <div className={css.results}>
            {snapshot.categories.map(c=><div key={c.id} className={css.row}>
              <strong>{c.name}</strong>
              <button disabled={saving} aria-label={"Rename "+c.name} onClick={()=>begin(c)}>Rename</button>
              <button disabled={saving} aria-label={"Remove "+c.name} onClick={()=>{
                if(window.confirm("Remove "+c.name+"? Its goals will move to Uncategorized."))void change(null,c);
              }}>Remove</button>
            </div>)}
          </div>
        </> : <>
          <input type="search" aria-label="Search goals" placeholder="Search goals or categories" value={search} onChange={e=>filter(e.target.value)}/>
          <div className={css.results}>
            {!matches.length && <p>{search?"No matching goals.":"No goals yet."}</p>}
            {matches.map(group=><section key={group.id}>
              <h3 className={css.eyebrow}>{group.name}</h3>
              {group.goals.map(g=>{
                const milestones=snapshot.milestones.filter(m=>m.goal_id===g.id);
                const progress=goalProgress(g,milestones);
                return <button key={g.id} className={css.preview} aria-pressed={selected===g.id}
                  onClick={()=>{dialog.current?.close();choose(g.id)}}>
                  <span><strong>{g.title}</strong>
                    <small>{g.status}{g.horizon && " · "+horizons[g.horizon]}</small>
                  </span>
                  <span>{progress.percent}%<span className={css.miniTrack}><i style={{width:progress.percent+"%"}}/></span></span>
                </button>
              })}
            </section>)}
          </div>
        </>}
      </div>
    </dialog>
  </>;
}
