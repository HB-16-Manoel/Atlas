"use client";

import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useAuth } from "@/app/components/AuthProvider";
import { useQuickNotes } from "@/app/hooks/useQuickNotes";
import css from "@/app/_versions/snapshots/2.5.10/quickNotes.module.css";

const cardLayout = "order-2 h-full min-w-0 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 xl:col-span-5 xl:col-start-1 xl:row-start-2 xl:p-5";
const preview = (body:string) => body.trim().replace(/\s+/g," ") || "Untitled note";

export default function QuickNotes() {
  const {user,loading} = useAuth();
  if (user) return <AccountNotes key={user.id} userId={user.id}/>;
  return <section className={cardLayout} aria-label="Quick Notes">
    <h2 className={css.eyebrow}>Quick Notes</h2>
    <p className={css.empty}>{loading ? "Loading notes…" : "Sign in to save notes."}</p>
  </section>;
}

function AccountNotes({userId}:{userId:string}) {
  const {notes,loading,saving,error,change,flush,retry} = useQuickNotes(userId);
  const card = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const previous = useRef<HTMLElement | null>(null);
  const animation = useRef<Animation | null>(null);
  const dismissing = useRef(false);
  const titleId = useId();
  const [selected, select] = useState<string|null>(null);
  const [editingOrder, setEditingOrder] = useState<string[]>([]);
  const [confirm, confirmDelete] = useState(false);
  const current = notes.find(note=>note.id===selected);

  function transformFromCard() {
    const source = card.current?.getBoundingClientRect();
    const target = panel.current?.getBoundingClientRect();
    if (!source || !target || !target.width || !target.height) return "none";
    const dx = source.left + source.width/2 - target.left - target.width/2;
    const dy = source.top + source.height/2 - target.top - target.height/2;
    return `translate(${dx}px,${dy}px) scale(${source.width/target.width},${source.height/target.height})`;
  }

  function selectNote(id: string | null) {
    const ids = notes.map(note => note.id);
    setEditingOrder(id && !ids.includes(id) ? [id, ...ids] : ids);
    select(id);
    confirmDelete(false);
  }

  function focusNote(id: string) {
    selectNote(id);
    requestAnimationFrame(()=>editor.current?.focus());
  }

  function open(id: string | null) {
    const modal = dialog.current;
    if (!modal || modal.open) return;
    previous.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    flushSync(()=>selectNote(id));
    modal.showModal();
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduced) {
      animation.current = panel.current?.animate([
        {transform:transformFromCard(),opacity:0.65},
        {transform:"none",opacity:1},
      ],{duration:240,easing:"cubic-bezier(.2,.8,.2,1)"}) ?? null;
    }
    requestAnimationFrame(()=>{
      if (!modal.open || dismissing.current) return;
      modal.dataset.expanded = "true";
      if(id) editor.current?.focus();
    });
  }

  async function close() {
    const modal = dialog.current;
    if (!modal?.open || dismissing.current) return;
    dismissing.current = true;
    void flush();
    animation.current?.cancel();
    delete modal.dataset.expanded;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      animation.current = panel.current?.animate([
        {transform:"none",opacity:1},
        {transform:transformFromCard(),opacity:0.65},
      ],{duration:200,easing:"cubic-bezier(.4,0,.7,.2)"}) ?? null;
      await animation.current?.finished.catch(()=>undefined);
    }
    modal.close();
    dismissing.current = false;
    previous.current?.focus({preventScroll:true});
  }

  function remove() {
    if (!current) return;
    change(current.id,null);
    void flush();
    confirmDelete(false);
    selectNote(null);
  }

  const status = error ? <span role="alert">{error} <button type="button" className={css.textButton} onClick={()=>void retry()}>Retry</button></span>
    : <span role="status">{saving ? "Saving…" : ""}</span>;

  return <section ref={card} className={cardLayout} aria-label="Quick Notes">
    <div className={css.cardHead}>
      <button type="button" className={css.eyebrow} aria-haspopup="dialog" disabled={loading} onClick={()=>open(null)}>Quick Notes</button>
      <button type="button" className={css.icon} aria-label="New quick note" disabled={loading} onClick={()=>open(crypto.randomUUID())}>+</button>
    </div>
    {notes.length ? <>
      <div className={css.previews}>
        {notes.slice(0,2).map(note=><button type="button" key={note.id} aria-haspopup="dialog" onClick={()=>open(note.id)}>{preview(note.body)}</button>)}
      </div>
      <button type="button" className={css.viewAll} aria-haspopup="dialog" onClick={()=>open(null)}>
        View all notes <span aria-hidden="true">›</span>
      </button>
    </> : <div className={css.empty}>
      <span>{loading ? "Loading notes…" : error ? "Notes are unavailable." : "Nothing saved yet."}</span>
      {!loading && !error && <button type="button" className={css.textButton} onClick={()=>open(crypto.randomUUID())}>New note</button>}
    </div>}
    {error && <div className={css.cardStatus}>{status}</div>}
    <dialog ref={dialog} className={css.dialog} aria-labelledby={titleId}
      onCancel={event=>{event.preventDefault();void close()}}
      onClick={event=>{if(event.target===event.currentTarget)void close()}}>
      <div ref={panel} className={css.panel}>
        <header className={css.panelHead}>
          <div><h2 id={titleId}>Quick Notes</h2><p>{notes.length} {notes.length===1?"note":"notes"}</p></div>
          <div className={css.actions}>
            <button type="button" className={css.icon} aria-label="Add note" onClick={()=>focusNote(crypto.randomUUID())}>+</button>
            <button type="button" className={css.icon} aria-label="Close quick notes" onClick={()=>void close()}>×</button>
          </div>
        </header>
        <div className={css.noteList} aria-label="Saved notes">
          {(selected ? [...new Set([...editingOrder, ...notes.map(note=>note.id)])] : notes.map(note=>note.id)).map(id=>{
            const note = notes.find(item=>item.id===id);
            if (id===selected) {
              return <div key={id} className={css.editRow}>
                <textarea ref={editor} aria-label="Note text" placeholder="Write a note…" maxLength={4000}
                  value={note?.body??""} onChange={event=>change(id,event.target.value)} onBlur={()=>void flush()}/>
                <button type="button" className={css.textButton} onClick={()=>{
                  void flush();
                  selectNote(null);
                }}>Done</button>
              </div>;
            }
            return note && <button type="button" key={id} className={css.noteRow} onClick={()=>focusNote(id)}>
              {preview(note.body)}
            </button>;
          })}
          {!notes.length && !selected && <p>Nothing saved yet.</p>}
        </div>
        {(error || saving || current) && <footer className={css.footer}>
          <div>{status}</div>
          {current && (confirm ? <div className={css.actions}><span>Delete this note?</span>
            <button type="button" className={css.textButton} onClick={()=>confirmDelete(false)}>Cancel</button>
            <button type="button" className={css.danger} onClick={remove}>Delete</button>
          </div> : <button type="button" className={css.textButton} onClick={()=>confirmDelete(true)}>Delete note</button>)}
        </footer>}
      </div>
    </dialog>
  </section>;
}
