// Read-only sparse observations. Neither extrema nor intervals below certify
// continuous intraday coverage, execution, or a current opportunity.
const time=n=>Number.isSafeInteger(n)&&n>0&&n<8e15;
const day=at=>new Date(at+28800000).toISOString().slice(0,10);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
export function observationWindows(rows,{code,until}={}){
 const groups=new Map();let unknown=0;
 if(!/^\d{6}$/.test(code||'')||!time(until)||!Array.isArray(rows))return {windows:[],unknown:1};
 for(const row of rows){
  if(row?.code!==code||!date(row.day)||!Array.isArray(row.events)){unknown++;continue;}
  for(const event of row.events){
   // No clock is optional: a later recorded or captured event cannot be moved
   // back to its source's earlier quote or claimed discovery time.
   if(!event||![event.at,event.observedAt,event.knownAt].every(time)||event.knownAt>until||
    event.at>event.knownAt||event.observedAt>event.knownAt)continue;
   const origin=event.firstDiscovery;
   if(!hash(event.rootSignalId)||!origin||origin.rootSignalId!==event.rootSignalId||origin.code!==code||origin.day!==row.day||
    !time(origin.at)||!time(origin.quoteAt)||origin.quoteAt>origin.at||origin.at-origin.quoteAt>15000||origin.at>event.knownAt||day(origin.at)!==row.day||day(origin.quoteAt)!==row.day||
    !Number.isFinite(origin.price)||origin.price<=0||typeof origin.source!=='string'||!origin.source.trim()){unknown++;continue;}
   const key=row.day+'/'+event.rootSignalId,prior=groups.get(key),fingerprint=JSON.stringify([origin.at,origin.quoteAt,origin.price,origin.source]);
   if(!prior)groups.set(key,{code,day:row.day,rootSignalId:event.rootSignalId,origin:{...origin},fingerprint,events:[],conflict:false});
   const group=groups.get(key);if(group.fingerprint!==fingerprint)group.conflict=true;
   group.events.push(event);
  }
 }
 const windows=[];
 for(const group of groups.values()){
  const events=group.events.sort((a,b)=>a.knownAt-b.knownAt||a.at-b.at),firstKnownAt=events[0].knownAt;
  const withdrawal=events.find(e=>e.status==='invalidated'||e.kind==='invalidated'||e.kind==='risk');
  const samples=new Map([[group.origin.quoteAt,{quoteAt:group.origin.quoteAt,price:group.origin.price,knownAt:firstKnownAt}]]);
  for(const event of events){
   if(withdrawal&&event.knownAt>=withdrawal.knownAt||!['observing','waiting'].includes(event.status)||
    !time(event.quoteAt)||event.quoteAt<group.origin.quoteAt||event.quoteAt>event.observedAt||event.observedAt-event.quoteAt>15000||
    day(event.quoteAt)!==group.day||!Number.isFinite(event.price)||event.price<=0)continue;
   const prior=samples.get(event.quoteAt);
   if(prior&&prior.price!==event.price)group.conflict=true;
   if(!prior)samples.set(event.quoteAt,{quoteAt:event.quoteAt,price:event.price,knownAt:event.knownAt});
  }
  const points=[...samples.values()].sort((a,b)=>a.quoteAt-b.quoteAt),last=points.at(-1);
  const changes=points.map(p=>(p.price/group.origin.price-1)*100);
  const extremaKnown=!group.conflict&&changes.every(Number.isFinite);
  windows.push({code:group.code,day:group.day,rootSignalId:group.rootSignalId,discoveredAt:group.origin.at,from:group.origin.quoteAt,
   until:last.quoteAt,firstKnownAt,lastKnownAt:events.at(-1).knownAt,samples:points.length,continuous:false,
   intervalCount:Math.max(0,points.length-1),status:group.conflict?'conflict':!extremaKnown?'unknown':withdrawal?'withdrawn':points.length<2?'sparse':'observed',
   withdrawalAt:withdrawal?.knownAt??null,maxObservedPct:extremaKnown?Math.max(...changes):null,minObservedPct:extremaKnown?Math.min(...changes):null});
 }
 return {windows:windows.sort((a,b)=>b.firstKnownAt-a.firstKnownAt||a.rootSignalId.localeCompare(b.rootSignalId)),unknown};
}
