import assert from "node:assert/strict";
import { initialTimer, recover, toggleTimer, elapsedAt } from "../app/standby/timer.ts";

const started = toggleTimer({ ...initialTimer, countdown: 1 }, 1000);
const paused = toggleTimer(started, 6000);
assert.equal(elapsedAt(paused, 16000), 5000);
const resumed = toggleTimer(paused, 16000);
assert.equal(elapsedAt(resumed, 21000), 10000);
assert.equal(recover(resumed, 3_600_000).finished, true);

const work = toggleTimer({ ...initialTimer, mode: "pomodoro", work: 1, break: 1 }, 1000);
const recovered = recover(work, 3_600_000);
assert.equal(recovered.phase, "break");
assert.equal(recovered.started, null);
assert.equal(recovered.elapsed, 0);
assert.deepEqual(recover(recovered, 9_000_000), recovered);
assert.equal(recover(toggleTimer(recovered, 9_000_000), 9_060_000).phase, "work");

const stopwatch = toggleTimer({ ...initialTimer, mode: "stopwatch" }, 1000);
assert.equal(elapsedAt(recover(stopwatch, 3_601_000), 3_601_000), 3_600_000);
console.log("PASS: countdown, stopwatch, pause/resume, and Pomodoro recovery");

const { parseMinutes, displayTime, duration, activeSession, phaseMessage } = await import("../app/standby/timer.ts");
for (const invalid of ["", "181", "0", "0:60", "1:2", "-5", "NaN", "1.001", "180:01"]) {
  assert.equal(parseMinutes(invalid), null);
}
for (const [input, seconds] of [["0.5", 30], ["0:30", 30], ["0:01", 1], ["90:05", 5405], ["180", 10800]]) {
  assert.equal(duration({ ...initialTimer, countdown: parseMinutes(input) }), seconds * 1000);
}
assert.equal(displayTime(toggleTimer(initialTimer, 0), 0), "24:59");
assert.equal(displayTime(started, 59999), "00:01");
assert.equal(displayTime(started, 60000), "00:01");
assert.equal(displayTime(started, 61000), "00:00");
assert.equal(displayTime(paused, 500000), displayTime(resumed, 16000));
assert.equal(displayTime(stopwatch, 4801000), "01:20:00");
assert.equal(activeSession(paused), true);
assert.equal(activeSession(recovered), false);
assert.match(phaseMessage(recovered), /Break ready/);
console.log("PASS: duration validation, immediate start, end boundary, hours and phase cues");
