"use client";

import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useAuth } from "@/app/components/AuthProvider";
import { useQuickNotes } from "@/app/hooks/useQuickNotes";
import css from "@/app/_versions/snapshots/2.5.14/quickNotes.module.css";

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
  const {notes,loading,saving,error,change,togglePin,flush,retry} = useQuickNotes(userId);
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
  const [confirm, confirmDelete] = useState<{id:string; home:boolean}|null>(null);
  const byId = new Map(notes.map(note=>[note.id,note]));
  const orderedIds = selected ? [...new Set([...editingOrder, ...byId.keys()])] : [...byId.keys()];

  function finishEditing() {
    void flush();
    select(null);
  }

  function transformFromCard() {
    const source = card.current?.getBoundingClientRect();
    const target = panel.current?.getBoundingClientRect();
    if (!source || !target || !target.width || !target.height) return "none";
    const dx = source.left + source.width/2 - target.left - target.width/2;
    const dy = source.top + source.height/2 - target.top - target.height/2;
    return `translate(${dx}px,${dy}px) scale(${source.width/target.width},${source.height/target.height})`;
  }

  function focusNote(id: string) {
    setEditingOrder(byId.has(id) ? orderedIds : [id,...orderedIds]);
    select(id);
    confirmDelete(null);
    requestAnimationFrame(()=>editor.current?.focus());
  }

  function open(id: string | null) {
    const modal = dialog.current;
    if (!modal || modal.open) return;
    previous.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    flushSync(()=>{
      setEditingOrder(id && !byId.has(id) ? [id,...byId.keys()] : [...byId.keys()]);
      select(id);
      confirmDelete(null);
    });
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

  function remove(id: string) {
    change(id,null);
    void flush();
    confirmDelete(null);
  }

  function renderNote(id:string, home:boolean) {
    const note = byId.get(id);
    if (!note && id!==selected) return null;
    const label = preview(note?.body??"");
    return <div key={id} className={css.listRow} data-editing={!home && id===selected}>
      {confirm?.id===id && confirm.home===home ? <>
        <span className={css.confirmLabel}>Delete this note?</span>
        <div className={css.actions}>
          <button type="button" className={css.icon} aria-label="Cancel deletion" title="Cancel"
            onClick={()=>confirmDelete(null)}><NoteIcon kind="close"/></button>
          <button type="button" className={css.trash} aria-label="Confirm delete note" title="Confirm delete"
            onClick={()=>remove(id)}><NoteIcon kind="trash"/></button>
        </div>
      </> : <>
        {!home && id===selected ?
          <textarea ref={editor} aria-label="Note text" placeholder="Write a note…" maxLength={4000}
            value={note?.body??""} onChange={event=>change(id,event.target.value)} onBlur={finishEditing}/>
          : <button type="button" className={css.noteRow} onMouseDown={event=>event.preventDefault()}
            aria-haspopup={home ? "dialog" : undefined} onClick={()=>home ? open(id) : focusNote(id)}>{label}</button>}
        {note && <div className={css.rowTools}>
          <button type="button" className={css.rowAction} data-pinned={Boolean(note.pinned_at)}
            aria-label={`${note.pinned_at ? "Unpin" : "Pin"} note: ${label}`} aria-pressed={Boolean(note.pinned_at)}
            title={note.pinned_at ? "Unpin note" : "Pin note"}
            onMouseDown={event=>event.preventDefault()} onClick={()=>{finishEditing();togglePin(id)}}>
            <NoteIcon kind="pin"/>
          </button>
          <button type="button" className={`${css.rowAction} ${css.deleteAction}`} aria-label={`Delete note: ${label}`}
            title="Delete note" onMouseDown={event=>event.preventDefault()}
            onClick={()=>{finishEditing();confirmDelete({id,home})}}>
            <NoteIcon kind="trash"/>
          </button>
        </div>}
      </>}
    </div>;
  }


  const status = error ? <span role="alert">{error} <button type="button" className={css.textButton} onClick={()=>void retry()}>Retry</button></span>
    : <span role="status">{saving ? "Saving…" : ""}</span>;

  return <section ref={card} className={`${cardLayout} ${css.homeCard}`} aria-label="Quick Notes">
    <div className={css.cardHead}>
      <h2 className={css.eyebrow}>Quick Notes</h2>
      {notes.length > 0 && <button type="button" className={css.icon} aria-label="New quick note"
        onClick={()=>open(crypto.randomUUID())}><NoteIcon kind="add"/></button>}
    </div>
    {notes.length ? <>
      <div className={css.previews}>
        {notes.slice(0,2).map(note=>renderNote(note.id,true))}
      </div>
      <button type="button" className={css.viewAll} aria-haspopup="dialog" onClick={()=>open(null)}>
        View all notes <NoteIcon kind="chevron"/>
      </button>
    </> : <div className={css.emptyBody}>
      {loading || error ? (
        <p className={css.emptyStatus}>{loading ? "Loading notes…" : "Notes are unavailable."}</p>
      ) : (
        <button type="button" className={css.emptyAction} aria-haspopup="dialog" onClick={()=>open(crypto.randomUUID())}>
          <NoteIcon kind="add"/>
          <span>Add a note</span>
        </button>
      )}
    </div>}
    {error && <div className={css.cardStatus}>{status}</div>}
    <dialog ref={dialog} className={css.dialog} aria-labelledby={titleId}
      onCancel={event=>{event.preventDefault();void close()}}
      onClick={event=>{if(event.target===event.currentTarget)void close()}}>
      <div ref={panel} className={css.panel}>
        <header className={css.panelHead}>
          <h2 id={titleId}>Quick Notes</h2>
          <div className={css.actions}>
            <button type="button" className={css.icon} aria-label="Add note" onClick={()=>focusNote(crypto.randomUUID())}><NoteIcon kind="add"/></button>
            <button type="button" className={css.icon} aria-label="Close quick notes" onClick={()=>void close()}><NoteIcon kind="close"/></button>
          </div>
        </header>
        {error && <div className={css.panelStatus}>{status}</div>}
        <div className={css.noteList} aria-label="Saved notes">
          {orderedIds.map(id=>renderNote(id,false))}
          {!notes.length && !selected && <p>Nothing saved yet.</p>}
        </div>
        {!error && <span className="sr-only" role="status">{saving ? "Saving…" : ""}</span>}
      </div>
    </dialog>
  </section>;
}

function NoteIcon({kind}:{kind:"add"|"close"|"chevron"|"trash"|"pin"}) {
  const paths = {
    add: "M8 3.5v9m-4.5-4.5h9",
    close: "m4.5 4.5 7 7m0-7-7 7",
    chevron: "m6.5 4 4 4-4 4",
    pin: "m6 11-3 3m5-3-3-3 2-1 2-3 1-1 4 4-1 1-3 2-1 2z",
    trash: "M3 4.5h10M6.3 4.5V3h3.4v1.5m-5.3 0 .6 8a.7.7 0 0 0 .7.7h4.6a.7.7 0 0 0 .7-.7l.6-8M7 7v3.8M9 7v3.8",
  };
  return <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none">
    <path d={paths[kind]} stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}
