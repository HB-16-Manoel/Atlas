const dayMs=86400000;
const ordinal=(key:string)=>Date.parse(key+"T00:00:00Z")/dayMs;
const keyOf=(n:number)=>new Date(n*dayMs).toISOString().slice(0,10);

// UTC here represents calendar dates, so a daylight-saving transition never drops a cell.
export function habitWindow(start:string, today:string, completions:string[], offset:number, width:number) {
  const first=ordinal(start), last=ordinal(today);
  const checked=new Set(completions);
  const monday=(n:number)=>n-(new Date(n*dayMs).getUTCDay()+6)%7;
  const firstWeek=monday(Math.min(first,last)), lastWeek=monday(last);
  const total=1+(lastWeek-firstWeek)/7;
  const length=Math.min(width,total);
  const back=Math.max(0, Math.min(total-length,offset));
  const from=lastWeek-(back+length-1)*7;
  const cells=Array.from({length:Math.min(length*7,last-from+1)},(_,i)=>{
    const date=keyOf(from+i);
    return {date,state:from+i<first?"Before start":checked.has(date)?"Checked":"Not checked"};
  });
  let streak=0;
  for(let n=checked.has(today)?last:last-1;n>=first&&checked.has(keyOf(n));n--) streak++;
  let best=0, run=0, previous=-Infinity;
  for(const n of [...checked].map(ordinal).filter(n=>n>=first && n<=last).sort((a,b)=>a-b)) {
    run=n===previous+1 ? run+1 : 1;
    best=Math.max(best,run);
    previous=n;
  }
  return {cells,streak,best,length,back,older:back+length<total};
}
