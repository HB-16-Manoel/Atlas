"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "../lib/supabase/client";

type Note = { id: string; body: string; revision: number; updated_at: string };
type Draft = { id: string; body: string | null; revision: number | null; updated_at: string };
const columns = "id,body,revision,updated_at";

export function useQuickNotes(userId: string) {
  const client = useMemo(() => createClient(), []);
  const storageKey = "atlas:quick-notes:" + userId;
  const records = useRef(new Map<string, Note>());
  const drafts = useRef(new Map<string, Draft>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(false);
  const busy = useRef(false);
  const sequence = useRef(0);
  const conflict = useRef<string | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const publish = useCallback(() => {
    const visible = new Map(records.current);
    for (const draft of drafts.current.values()) {
      if (draft.body === null) visible.delete(draft.id);
      else visible.set(draft.id, { ...draft, body: draft.body, revision: draft.revision ?? 0 });
    }
    if (mounted.current) setNotes([...visible.values()].sort((a,b) =>
      b.updated_at.localeCompare(a.updated_at) || a.id.localeCompare(b.id)));
  }, []);

  const persistDrafts = useCallback(() => {
    try {
      if (drafts.current.size) localStorage.setItem(storageKey, JSON.stringify([...drafts.current.values()]));
      else localStorage.removeItem(storageKey);
    } catch { /* Cloud saving remains available if device storage is disabled. */ }
  }, [storageKey]);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    if (busy.current || conflict.current || !drafts.current.size) return;
    busy.current = true;
    ++sequence.current;
    if (mounted.current) { setSaving(true); setError(""); }
    try {
      while (drafts.current.size) {
        const draft = drafts.current.values().next().value!;
        const {id, body, revision} = draft;
        let saved: Note | null = null;
        if (body === null && revision === null) {
          // A note created and discarded before its first upload needs no database write.
        } else {
          const table = client.from("quick_notes");
          const mutation = revision === null
            ? table.insert({id, user_id:userId, body})
            : (body === null ? table.delete() : table.update({body}))
                .eq("user_id",userId).eq("id",id).eq("revision",revision);
          const result = await mutation.select(columns).maybeSingle();
          if (result.error && result.error.code !== "23505") throw result.error;
          if (!result.data) {
            const remote = await client.from("quick_notes").select(columns).eq("user_id",userId).eq("id",id).maybeSingle();
            if (remote.error) throw remote.error;
            if ((remote.data?.body ?? null) !== body) {
              conflict.current = id;
              throw new Error("This note changed on another device. Retry to keep your edit.");
            }
            saved = remote.data;
          } else if (body !== null) {
            saved = result.data;
          }
        }
        if (saved) records.current.set(id,saved);
        else records.current.delete(id);
        const newer = drafts.current.get(id);
        if (newer === draft) drafts.current.delete(id);
        else if (newer) drafts.current.set(id,{...newer,revision:saved?.revision??null});
        persistDrafts();
        publish();
      }
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : "Could not sync your changes. Retry to save.");
    } finally {
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  }, [client,persistDrafts,publish,userId]);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    const request = ++sequence.current;
    try {
      const loaded: Note[] = [];
      const size = 200;
      for (let offset=0;;offset+=size) {
        const result = await client.from("quick_notes").select(columns).eq("user_id",userId)
          .order("updated_at",{ascending:false}).order("id").range(offset,offset+size-1);
        if (result.error) throw result.error;
        loaded.push(...result.data);
        if (result.data.length<size) break;
      }
      if (!mounted.current || sequence.current!==request) return;
      records.current = new Map(loaded.map(note=>[note.id,note]));
      publish();
      if (!drafts.current.size) setError("");
    } catch {
      if (mounted.current && sequence.current===request) setError("Could not load notes. Retry to reconnect.");
    } finally {
      if (mounted.current && sequence.current===request) setLoading(false);
    }
  }, [client,publish,userId]);

  useEffect(() => {
    const requestSequence = sequence;
    let active = true;
    mounted.current = true;
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "[]") as Draft[];
      if (Array.isArray(saved)) for (const draft of saved) drafts.current.set(draft.id,draft);
    } catch { /* A missing or unreadable cache does not block cloud notes. */ }
    const resume = () => {
      if (document.visibilityState==="visible") void refresh();
      else void flush();
    };
    queueMicrotask(async () => {
      if (!active) return;
      await refresh();
      if (active) void flush();
    });
    const interval = window.setInterval(resume,10000);
    window.addEventListener("focus",resume);
    document.addEventListener("visibilitychange",resume);
    return () => {
      active = false;
      mounted.current = false;
      ++requestSequence.current;
      window.clearInterval(interval);
      window.removeEventListener("focus",resume);
      document.removeEventListener("visibilitychange",resume);
      void flush();
    };
  },[flush,refresh,storageKey]);

  function change(id:string, body:string|null) {
    const before = drafts.current.get(id);
    const record = records.current.get(id);
    if (!before && !record && !body?.trim()) return;
    drafts.current.set(id,{id,body,revision:before ? before.revision : record?.revision??null,updated_at:new Date().toISOString()});
    persistDrafts();
    publish();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(()=>void flush(),450);
  }

  async function retry() {
    if (!drafts.current.size) { await refresh(); return; }
    const id = conflict.current;
    if (id) {
      const remote = await client.from("quick_notes").select(columns).eq("user_id",userId).eq("id",id).maybeSingle();
      if (remote.error) return;
      const draft = drafts.current.get(id);
      // A retry is an explicit choice to keep the draft after a conflict.
      if (draft) drafts.current.set(id,{...draft,revision:remote.data?.revision??null});
      conflict.current = null;
      persistDrafts();
    }
    await flush();
  }

  return {notes,loading,saving,error,change,flush,retry};
}
