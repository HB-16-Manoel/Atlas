import assert from "node:assert/strict";
import {historyFor, chartRange, dayKey, trend, periods, streaks, insight} from "../app/lib/progressHistory.ts";
const today = new Date(2026,11,15,12);
const key = offset => dayKey(new Date(2026,11,15-offset,12));
const task = {id:1,date:key(0),completed:false};
const habit = {createdAt:"2025-01-01",completedDates:[]};
const empty = historyFor(today,[],[]);
const zero = historyFor(today,[],[habit]);
const full = historyFor(today,[],[{...habit,completedDates:empty.map(d=>d.key)}]);
const sparse = historyFor(today,[task],[{createdAt:key(2),completedDates:[key(2)]}]);
assert.deepEqual(sparse.slice(-4).map(d=>d.score),[null,100,0,0]);
assert.equal(historyFor(today,[task],[]).at(-1).score,0);
assert.equal(historyFor(today,[{...task,completed:true}],[habit]).at(-1).score,50);
assert.equal(historyFor(today,[task],Array(6).fill({...habit,completedDates:[key(0)]})).at(-1).score,86);
assert.equal(historyFor(today,[],[{...habit,completionMeta:{[key(1)]:{deletedAt:key(0)}}}]).at(-2).score,0);
for(const period of Object.keys(periods)){
  assert(trend(empty,period).every(v=>v.score===null));
  assert(trend(full,period).every(v=>v.score===100));
  assert(trend(zero,period).every(v=>v.score===0));
  assert(trend(sparse,period).some(v=>v.score===null));
}
assert.equal(trend(sparse,"Year").at(-1).score,33);
assert.equal(trend(sparse,"12 weeks").at(-1).score,0);
assert.deepEqual(streaks(full.slice(-30)),{current:30,best:28});
const morning = [...full.slice(-3),zero.at(-1)];
assert.deepEqual(streaks(morning),{current:3,best:3});
assert.deepEqual(streaks([...morning,zero.at(-1)]),{current:0,best:3});
assert.deepEqual(streaks([...morning,full.at(-1)]),{current:1,best:3});
assert.deepEqual(streaks([...full.slice(-3),empty.at(-1),zero.at(-1)]),{current:0,best:3});
assert.equal(insight(sparse).body,"");
assert.equal(insight(zero).body,"");
assert.match(insight(full).title,/7 of 7/);
assert.match(insight([...zero.slice(-7),...full.slice(-7)]).title,/up 100/);
const mixed=historyFor(today,Array.from({length:7},(_,i)=>({...task,date:key(i),completed:true})),[{...habit,createdAt:key(6)}]);
assert.match(insight(mixed).title,/Task completion/);
console.log("PASS: empty, zero, partial, full, corrections, all periods, streak rollover and Insight");

import {habitWindow} from "../app/lib/habitWindow.ts";
const checks=Array.from({length:200},(_,i)=>key(i));
const recent=habitWindow(key(199),key(0),checks,0,10);
assert.equal(recent.streak,200);
assert.equal(recent.length,10);
const first=habitWindow(key(199),key(0),checks,999,10);
assert.equal(first.streak,200);
assert.equal(first.cells.find(c=>c.state==="Checked").date,key(199));
assert.equal(habitWindow(key(199),key(0),checks.slice(1),0,26).streak,199);
assert.equal(habitWindow(key(199),key(0),checks.slice(2),0,26).streak,0);
assert.equal(habitWindow(key(0),key(0),[],0,26).cells[0].state,"Before start");
assert.match(insight(sparse).title,/1 of the last 7/);
console.log("PASS: complete habit history, before start, individual streak, sparse activity count");
const yearTurn=historyFor(new Date(2027,0,1,12),[],[]);
const weeks=trend(yearTurn,"12 weeks");
assert.equal(weeks.length,12);
assert.equal(weeks.at(-1).total,5);
assert.match(weeks.at(-1).range,/Dec 28, 2026.*Jan 1, 2027.*Week so far/);
assert.equal(weeks.at(-2).total,7);
assert.equal(trend(yearTurn,"Week").length,7);
assert.equal(trend(yearTurn,"Month").length,30);
assert.equal(trend(yearTurn,"Year").at(-1).total,1);
const leap=historyFor(new Date(2024,1,29,12),[],[]);
assert.equal(trend(leap,"Year").at(-1).total,29);
const broken=habitWindow("2026-12-29","2027-01-05",["2026-12-29","2026-12-30","2026-12-31","2027-01-01","2027-01-04"],0,10);
assert.equal(broken.best,4);
assert.equal(broken.streak,1);
console.log("PASS: year turn, leap month, partial week and historical best habit streak");

const sunday = trend(historyFor(new Date(2027,0,3,12),[],[]),"12 weeks").at(-1);
assert.equal(sunday.total,7);
assert.doesNotMatch(sunday.range,/Week so far/);
const monday = trend(historyFor(new Date(2027,0,4,12),[],[]),"12 weeks").at(-1);
assert.equal(monday.total,1);
assert.match(monday.range,/Week so far/);

const christmasEve = new Date(2026,11,24,12);
function rangeKeys(date,period,back) {
  const {start,end}=chartRange(date,period,back);
  return [dayKey(start),dayKey(end)];
}
assert.deepEqual(rangeKeys(christmasEve,"Week",0),["2026-12-18","2026-12-24"]);
assert.deepEqual(rangeKeys(christmasEve,"Week",1),["2026-12-11","2026-12-17"]);
assert.deepEqual(rangeKeys(christmasEve,"Month",1),["2026-10-26","2026-11-24"]);
assert.deepEqual(rangeKeys(christmasEve,"12 weeks",0),["2026-10-05","2026-12-24"]);
assert.deepEqual(rangeKeys(christmasEve,"12 weeks",1),["2026-07-13","2026-10-04"]);
assert.deepEqual(rangeKeys(new Date(2025,0,1,12),"Year",1),["2024-01-01","2024-12-31"]);
const historicalYear=chartRange(new Date(2025,0,1,12),"Year",1);
const oldPoint=trend(historyFor(historicalYear.end,[{date:"2024-02-29",completed:true}],[],historicalYear.start),"Year")[1];
assert.equal(oldPoint.total,29);
assert.equal(oldPoint.score,100);
assert.equal(trend(yearTurn,"Year").length,1);
for (const date of [new Date(2026,2,30,12),new Date(2026,9,26,12),new Date(2027,0,3,12)]) {
  for (const period of Object.keys(periods)) {
    const current=chartRange(date,period,0);
    const previous=chartRange(date,period,1);
    previous.end.setDate(previous.end.getDate()+1);
    assert.equal(dayKey(previous.end),dayKey(current.start),period+" pages must be adjacent");
  }
}
console.log("PASS: contiguous ranges, Monday weeks, calendar years, leap-day scores and daylight-saving boundaries");
