"use client";

import { useSyncExternalStore } from "react";
import { localDateKey } from "../lib/upcomingEvents";

function subscribe(update: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  function refresh() {
    clearTimeout(timer);
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    timer = setTimeout(refresh, Math.min(60_000, Math.max(1, midnight.getTime() - Date.now())));
    update();
  }
  refresh();
  window.addEventListener("focus", refresh);
  document.addEventListener("visibilitychange", refresh);
  return () => {
    clearTimeout(timer);
    window.removeEventListener("focus", refresh);
    document.removeEventListener("visibilitychange", refresh);
  };
}

export function useLocalDay() {
  const key = useSyncExternalStore(subscribe, () => localDateKey(new Date()), () => "");
  return key ? new Date(key + "T00:00:00") : null;
}
