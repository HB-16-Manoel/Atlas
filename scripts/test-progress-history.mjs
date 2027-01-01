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

const {amountOnDate, changeHabitExemption, habitCompleted, habitRequired}=await import("../app/lib/habitTracking.ts");
const {scoreForDate}=await import("../app/lib/dailyScore.ts");
const sample={...habit,createdAt:key(4),completedDates:[key(4),key(3),key(0)]};
const withAction=(value,date,action)=>({...value,exemptions:changeHabitExemption(value,date,action)});
const skipped=withAction(sample,key(0),{kind:"skip"});
assert.equal(scoreForDate(key(0),0,1,[skipped]).score,0);
assert.equal(scoreForDate(key(0),0,0,[skipped]).score,null);
assert.equal(habitRequired(skipped,key(0)),false);
assert.equal(habitCompleted(withAction(skipped,key(0),{kind:"undo"}),key(0)),true);
const paused=withAction(skipped,key(2),{kind:"pause",until:key(0)});
assert.equal(habitRequired(paused,key(2)),false);
assert.equal(habitRequired(paused,key(1)),false);
assert.equal(habitRequired(paused,key(0)),false,"independent skip still applies on the resumption date");
assert.equal(habitRequired(paused,"2026-12-16"),true);
const resumed=withAction(paused,key(1),{kind:"resume"});
assert.equal(habitRequired(resumed,key(2)),false,"manual resume leaves prior days exempt");
assert.equal(habitRequired(resumed,key(1)),true);
const window=habitWindow(sample.createdAt,key(0),sample.completedDates,0,26,paused);
assert.equal(window.cells.find(cell=>cell.date===key(2)).state,"Paused");
assert.equal(window.cells.find(cell=>cell.date===key(0)).state,"Skipped");
assert.equal(window.streak,2);
assert.equal(window.best,2);
const history=historyFor(today,[],[paused],new Date(key(4)+"T12:00:00"));
assert.deepEqual(history.map(day=>day.score),[100,100,null,null,null]);
assert.deepEqual(streaks(history),{current:2,best:2});
const rested={...paused,trackingRules:[{effectiveFrom:key(4),targetMl:null,repeatDays:[4,5],quickAmounts:[]}]};
assert.equal(habitWindow(sample.createdAt,key(0),sample.completedDates,0,26,rested).cells.find(cell=>cell.date===key(2)).state,"Not scheduled");
const waterHab={...sample,trackingRules:[{effectiveFrom:key(4),targetMl:2600,hydrationBonus:true,repeatDays:[0,1,2,3,4,5,6],quickAmounts:[]}],
 drinks:[{id:"bottle",date:key(0),amountMl:2600,recordedAt:key(0)+"T12:00:00Z"}]};
const pausedWater=withAction(waterHab,key(0),{kind:"pause",until:null});
assert.equal(amountOnDate(pausedWater,key(0)),2600);
assert.deepEqual(scoreForDate(key(0),0,1,[pausedWater]),{score:0,hydrationBonus:0});
assert.equal(habitCompleted(withAction(pausedWater,key(0),{kind:"resume"}),key(0)),true);
console.log("PASS: exempt scoring, independent skips, local resumption boundaries, historical streaks, rest days and hydration");

// A same-day resume can reveal an independent skip; an off-day resumption
// releases the pause without creating an unexpected check-in.
const doubleExemption=withAction(skipped,key(0),{kind:"pause",until:null});
assert.equal(habitRequired(withAction(doubleExemption,key(0),{kind:"resume"}),key(0)),false);
assert.equal(habitCompleted(withAction(withAction(doubleExemption,key(0),{kind:"resume"}),key(0),{kind:"undo"}),key(0)),true);
const limited = {
  ...sample,
  createdAt:"2026-12-01",
  trackingRules:[{ effectiveFrom:"2026-12-01",targetMl:null,repeatDays:[4],quickAmounts:[] }],
  completedDates:["2026-12-24","2027-01-07"],
};
const holidayPause=withAction(limited,"2026-12-31",{kind:"pause",until:"2027-01-01"});
assert.equal(habitRequired(holidayPause,"2026-12-31"),false);
assert.equal(habitRequired(holidayPause,"2027-01-01"),false);
assert.equal(habitRequired(holidayPause,"2027-01-07"),true);
assert.equal(habitWindow(limited.createdAt,"2027-01-07",limited.completedDates,0,10,holidayPause).streak,2);
assert.equal(habitCompleted(holidayPause,"2026-12-24"),true);
console.log("PASS: overlapping exemptions, resumption on an off-day, year rollover and historical completion");

const pages={...sample,trackingRules:[
  {effectiveFrom:key(2),targetMl:null,counter:{target:0.3,unit:"pages"},repeatDays:[0,1,2,3,4,5,6],quickAmounts:[]},
  {effectiveFrom:key(0),targetMl:null,counter:{target:1,unit:"pages"},repeatDays:[0,1,2,3,4,5,6],quickAmounts:[]},
],drinks:[
  {id:"a",date:key(1),amountMl:0.1,recordedAt:key(1)+"T12:00:00Z"},
  {id:"b",date:key(1),amountMl:0.2,recordedAt:key(1)+"T12:01:00Z"},
  {id:"c",date:key(0),amountMl:0.5,recordedAt:key(0)+"T12:01:00Z"},
]};
assert.equal(habitCompleted(pages,key(1)),true);
assert.equal(habitCompleted(pages,key(0)),false);
assert.deepEqual(scoreForDate(key(1),0,1,[pages]),{score:50,hydrationBonus:0});
assert.deepEqual(scoreForDate(key(0),1,1,[pages]),{score:50,hydrationBonus:0});
assert.deepEqual(scoreForDate(key(0),1,1,[withAction(pages,key(0),{kind:"skip"})]),{score:100,hydrationBonus:0});
assert.equal(habitCompleted(withAction(pages,key(1),{kind:"pause",until:key(0)}),key(1)),false);
console.log("PASS: fractional counter targets, historical rules, daily quantities, scoring and exemptions");

const {editHabitRule,habitRuleTiming,ruleForDate}=await import("../app/lib/habitTracking.ts");
const cRule={...pages.trackingRules[0],counter:{target:10,unit:"pages"}};
const emptyToday={...sample,completedDates:[key(4)]};
const freshConversion={...emptyToday,trackingRules:editHabitRule(emptyToday,cRule,key(0))};
assert.equal(ruleForDate(freshConversion,key(0)).counter.target,10);
assert.equal(ruleForDate(freshConversion,key(4)).counter,undefined);
assert.equal(habitCompleted(freshConversion,key(4)),true);
assert.equal(habitRuleTiming(sample,cRule,key(0)).effectiveFrom,"2026-12-16");
assert.equal(habitRuleTiming({...emptyToday,completionMeta:{[key(0)]:{deletedAt:key(0)}}},cRule,key(0)).effectiveFrom,"2026-12-16");
const oldWaterRule={...waterHab.trackingRules[0]};
assert.equal(habitRuleTiming(waterHab,cRule,key(0)).effectiveFrom,"2026-12-16");
const scheduleChange={...cRule,repeatDays:[4]};
const combined={...emptyToday,trackingRules:editHabitRule(emptyToday,scheduleChange,key(0))};
assert.equal(ruleForDate(combined,key(0)).repeatDays.length,7);
assert.deepEqual(ruleForDate(combined,"2026-12-16").repeatDays,[4]);
assert.equal(editHabitRule(combined,scheduleChange,key(0)),combined.trackingRules);
const retiredWater={...waterHab,trackingRules:[oldWaterRule],drinks:[
  {id:"a",date:"2026-12-27",amountMl:2600,recordedAt:"2026-12-27T12:00:00Z"},
  {id:"b",date:"2026-12-28",amountMl:2600,recordedAt:"2026-12-28T12:00:00Z"},
]};
assert.deepEqual(scoreForDate("2026-12-27",0,1,[retiredWater]),{score:50,hydrationBonus:50});
assert.deepEqual(scoreForDate("2026-12-28",0,1,[retiredWater]),{score:0,hydrationBonus:0});
assert.equal(habitCompleted(retiredWater,"2026-12-28"),true);
console.log("PASS: conversion timing, dated history, prior check-offs, retained rules, and hydration bonus sunset");

const recentFixed=habitWindow("2026-12-15","2026-12-15",[],0,26,undefined,"2021-01-03");
assert.equal(recentFixed.cells.length,182);
assert.equal(recentFixed.cells.filter(cell=>cell.state==="Future").length,5);
assert.equal(recentFixed.cells.find(cell=>cell.date==="2026-12-14").state,"Before start");
assert.equal(habitWindow("2026-12-15","2026-12-15",[],0,10,undefined,"2026-12-15").cells.length,70);
const before=habitWindow("2026-12-15","2026-12-15",[],26,26,undefined,"2021-01-03");
assert.equal(before.back,26);
assert.equal(before.cells.length,182);
assert(before.cells.every(cell=>cell.state==="Before start"));
console.log("PASS: fixed history dimensions, blank future, and navigation before habit creation");
