"use client";

import Link from "next/link";
import { useRef } from "react";
import { useParams } from "next/navigation";
import pkg from "../../package.json";
import versions from "../_versions/versions.json";
import { useAuth } from "./AuthProvider";
import css from "./versions.module.css";

const notes: Record<string, string> = {
  "2.7.2": "Standalone Habit History",
  "2.7.1": "Counter habit refinements",
  "2.7.0": "Counter habits",
  "2.6.1": "Habit exemption refinements",
  "2.6.0": "Habit skips and pauses",
  "2.5.14": "Pinned Quick Notes",
  "2.5.13": "Optional hydration score bonus",
  "2.5.12": "Quick Notes empty state",
  "2.5.11": "Quick Notes click-away editing",
  "2.5.10": "Inline Quick Notes",
  "2.5.9": "Quick Notes on Home",
  "2.5.8": "Immediate hydration shortcuts",
  "2.5.7": "Compact Progress chart controls",
  "2.5.6": "Progress history navigation",
  "2.5.5": "Progress layout and goal controls",
  "2.5.4": "Consistent habit deletion",
  "2.5.3": "Monday-first weeks and habit polish",
  "2.5.2": "Hydration shortcuts and habit controls",
  "2.5.1": "Habit dates and logging polish",
  "2.5.0": "Hydration and repeat days",
  "2.4.1": "Progress polish and habit streaks",
  "2.4.0": "Goal categories and habit history",
  "2.3.2": "V1 sample data",
  "2.3.1": "Version picker",
  "2.3.0": "Restored chart and completion bars",
  "2.2.6": "Continuous Progress",
  "2.2.5": "Classic Analytics · aligned switches",
  "2.2.4": "Settings navigation",
  "2.2.3": "Standby icons and Studio",
  "2.2.2": "Axis Standby",
  "2.2.1": "Timer and session fixes",
  "2.2.0": "Standby station",
  "2.1.14": "Standby navigation",
  "2.1.13": "First Standby",
  "2.1.12": "Past habit check-ins",
  "2.1.11": "Equal-weight Daily Score",
  "2.1.10": "60-day event window",
  "2.1.9": "Google button timing",
  "2.1.8": "Google button animation",
  "2.1.7": "Accessible login labels",
  "2.1.6": "Animated login labels",
  "2.1.5": "Floating login labels",
  "2.1.4": "Compact version badge",
  "2.1.3": "Sidebar badge styling",
  "2.1.2": "Sidebar badge",
  "2.1.1": "Version in Settings",
  "2.1.0": "Optional task carry-over",
  "2.0.0": "Early V2 · before numbered releases",
  "1.0.0": "Original Atlas · device only",
};

export function useArchiveBase() {
  const {release} = useParams();
  return release ? "/versions/" + release : "";
}

export function VersionButton({syncStatus}: {syncStatus?:string}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const {user} = useAuth();
  const {release} = useParams();
  const active = typeof release === "string" ? release : pkg.version;
  const blocked = syncStatus && !["synced","local"].includes(syncStatus);
  const close = () => dialog.current?.close();
  // A full navigation clears the previous UI and any in-memory drafts.
  const row = (v:string) => (
    <a key={v} className={css.row} aria-current={active===v ? "page" : undefined}
      href={v===pkg.version ? "/" : "/versions/"+v}
      onClick={event=>{if(active===v){event.preventDefault();close();}}}>
      <strong>{v==="2.0.0" ? "Early V2" : "v"+v}</strong>
      <span>{v===pkg.version ? "Latest" : notes[v] ?? "Saved release"}</span>
      {active===v && <span aria-hidden="true">✓</span>}
    </a>
  );
  return <>
    <button type="button" className={css.badge} aria-haspopup="dialog"
      onClick={()=>dialog.current?.showModal()}>
      Atlas {active==="2.0.0" ? "Early V2" : "v"+active}
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="m4 10 4-4 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    </button>
    <dialog ref={dialog} className={css.dialog} aria-label="Atlas versions"
      onClick={e=>{if(e.target===dialog.current)close();}}>
      <div className={css.panel}>
        <header>
          <h2>Atlas versions</h2>
          <button type="button" aria-label="Close versions" onClick={close}>×</button>
        </header>
        {!user ? <p>Sign in to open saved versions. {release && <Link href="/">Return to latest</Link>}</p> :
          blocked ? <p>Finish syncing your changes before switching versions.</p> :
          <>
            <p>V2 edits sync to your account. V1 saves separately on this device. Switching reloads this tab.</p>
            {row(pkg.version)}
            <div className={css.list}>
              {Object.keys(versions).map(row)}
            </div>
            <small>Older versions share today’s sign-in and version picker. Some look the same after login.</small>
          </>}
      </div>
    </dialog>
  </>;
}
