export type Mode = "countdown" | "stopwatch" | "pomodoro";

export type Timer = {
  face?: "Digital" | "Orbit" | "Flip" | "Roadsign";
  mode: Mode;
  phase: "work" | "break";
  countdown: number;
  work: number;
  break: number;
  elapsed: number;
  started: number | null;
  finished: boolean;
};

export const initialTimer: Timer = {
  mode: "countdown",
  phase: "work",
  countdown: 25,
  work: 25,
  break: 5,
  elapsed: 0,
  started: null,
  finished: false,
};

export function elapsedAt(timer: Timer, now: number) {
  return timer.elapsed + (timer.started === null ? 0 : Math.max(0, now - timer.started));
}

export function duration(timer: Timer) {
  return Math.round(60_000 * (timer.mode === "pomodoro" ? timer[timer.phase] : timer.countdown));
}

// Finish once, even after hours away. A break or work session starts only on request.
export function recover(timer: Timer, now: number): Timer {
  if (timer.mode === "stopwatch" || timer.started === null || elapsedAt(timer, now) < duration(timer)) {
    return timer;
  }
  if (timer.mode === "pomodoro") {
    return { ...timer, phase: timer.phase === "work" ? "break" : "work", started: null, elapsed: 0, finished: true };
  }
  return { ...timer, elapsed: duration(timer), started: null, finished: true };
}

export function toggleTimer(timer: Timer, now: number): Timer {
  const current = recover(timer, now);
  if (current !== timer) return current;
  if (current.started !== null) {
    return { ...current, elapsed: elapsedAt(current, now), started: null };
  }
  return {
    ...current,
    started: now,
    finished: false,
    elapsed: current.finished ? 0 : current.elapsed,
  };
}

export function formatTime(seconds: number) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  return (hours ? pad(hours) + ":" : "") + pad(Math.floor(seconds / 60) % 60) + ":" + pad(seconds % 60);
}

export function displayTime(timer: Timer, now: number) {
  const elapsed = elapsedAt(timer, now);
  if (timer.mode === "stopwatch") return formatTime(Math.floor(elapsed / 1000));
  const remaining = duration(timer) - elapsed;
  if (remaining <= 0) return "00:00";
  // Acknowledge Start immediately. Only a completed timer may display zero.
  const active = timer.started !== null || elapsed > 0;
  return formatTime(Math.max(1, Math.ceil(remaining / 1000) - Number(active)));
}

// Store minutes for compatibility with existing account-local timers.
export function parseMinutes(raw: string): number | null {
  const input = raw.trim();
  const parts = /^(\d{1,3}):([0-5]\d)$/.exec(input);
  const seconds = parts ? Number(parts[1]) * 60 + Number(parts[2])
    : /^(?:\d+\.?\d*|\.\d+)$/.test(input) ? Number(input) * 60 : NaN;
  const rounded = Math.round(seconds);
  return rounded >= 1 && rounded <= 10800 && Math.abs(seconds - rounded) < 1e-7 ? rounded / 60 : null;
}

export function activeSession(timer: Timer) {
  return timer.started !== null || (!timer.finished && timer.elapsed > 0);
}

export function phaseMessage(timer: Timer) {
  if (timer.mode !== "pomodoro" || !timer.finished) return "";
  return timer.phase === "break" ? "Work complete · Break ready" : "Break complete · Work ready";
}
