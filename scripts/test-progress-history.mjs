import assert from "node:assert/strict";
import {historyFor, dayKey, trend, periods, streaks, insight} from "../app/lib/progressHistory.ts";
const today = new Date(2026,11,15,12);
const key = offset => dayKey(new Date(2026,11,15-offset,12));
const task = {id:1,date:key(0),completed:false};
const habit = {createdAt:"2025-01-01",completedDates:[]};
const reset = {type:"uncompleted",taskId:1,taskDate:key(0)};
const days = historyFor(today,[task],[habit],[{...reset,type:"created"},{...reset,taskId:3}]);
assert.equal(days.at(-1).score,null);
const zero=historyFor(today,[task],[habit],[reset]);
assert.equal(zero.at(-1).score,0);
const undone=historyFor(today,[],[{...habit,completionMeta:{[key(1)]:{deletedAt:"2026-12-15"}}}],[]);
assert.equal(undone.at(-2).score,0);
const full=historyFor(today,[],[{...habit,completedDates:days.map(d=>d.key)}],[]);
const sparse=historyFor(today,[task],[{...habit,completedDates:[key(2)]}],[reset]);
assert.deepEqual(sparse.slice(-3).map(d=>d.score),[100,null,0]);
for(const period of Object.keys(periods)){
  assert(trend(days,period).every(v=>v.score===null));
  assert(trend(full,period).every(v=>v.score===100));
  assert.equal(trend(zero,period).at(-1).score,0);
  assert(trend(sparse,period).some(v=>v.score===null));
}
assert.equal(trend(sparse,"Year").at(-1).score,50);
assert.deepEqual(streaks(full),{current:28,best:28});
assert.deepEqual(streaks(sparse),{current:0,best:1});
assert.match(insight(sparse),/more tracked/);
assert.match(insight(full),/28 of 28/);
console.log("PASS: sparse, full, reversed, untracked, four periods, streaks, insight");
