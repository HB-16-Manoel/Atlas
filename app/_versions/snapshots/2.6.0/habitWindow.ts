import { daysSinceMonday } from "@/app/_versions/snapshots/2.5.3/calendarWeek";
import { habitScheduled, habitRequired, habitExemption, habitCompleted, type TrackedHabit } from "@/app/_versions/snapshots/2.6.0/habitTracking";
const dayMs=86400000;
const ordinal=(key:string)=>Date.parse(key+"T00:00:00Z")/dayMs;
const keyOf=(n:number)=>new Date(n*dayMs).toISOString().slice(0,10);

// UTC here represents calendar dates, so a daylight-saving transition never drops a cell.
export function habitWindow(start:string, today:string, completions:string[], offset:number, width:number, habit?:TrackedHabit) {
  const first=ordinal(start), last=ordinal(today);
  const checked=new Set(completions);
  const eligible=(date:string)=>habit?habitRequired(habit,date):true;
  const done=(date:string)=>habit?habitCompleted(habit,date):checked.has(date);
  const monday=(n:number)=>n-daysSinceMonday(new Date(n*dayMs).getUTCDay());
  const firstWeek=monday(Math.min(first,last)), lastWeek=monday(last);
  const total=1+(lastWeek-firstWeek)/7;
  const length=Math.min(width,total);
  const back=Math.max(0, Math.min(total-length,offset));
  const from=lastWeek-(back+length-1)*7;
  const cells=Array.from({length:Math.min(length*7,last-from+1)},(_,i)=>{
    const date=keyOf(from+i);
    return {date,state:from+i<first?"Before start":habit && !habitScheduled(habit,date)?"Not scheduled":(habit && habitExemption(habit,date)) || (done(date)?"Checked":"Not checked")};
  });
  let streak=0;
  for(let n=done(today)?last:last-1;n>=first;n--) {
    const date=keyOf(n);
    if(!eligible(date))continue;
    if(!done(date))break;
    streak++;
  }
  let best=0,run=0;
  for(let n=first;n<=last;n++) {
    const date=keyOf(n);
    if(!eligible(date))continue;
    run=done(date)?run+1:0;
    best=Math.max(best,run);
  }
  return {cells,streak,best,length,back,older:back+length<total};
}
