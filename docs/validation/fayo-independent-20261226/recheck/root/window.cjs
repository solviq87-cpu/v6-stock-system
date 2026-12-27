'use strict';
// Usage: from V6_BO directory, node /audit/window.cjs /private/input.json /audit/results
const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const script=path.resolve('src/core/quant-history-conditions.js'),{quantHistoryConditions:engine}=require(script);
const [, ,input,target]=process.argv;
const out=n=>path.join(target,n);
const buf=fs.readFileSync(input);
const index=JSON.parse(fs.readFileSync(out('window-index.json')));
assert.equal(index.inputSHA,sha(buf));assert.equal(index.plan,sha(fs.readFileSync(out('window-plan.md'))));
const {days,quotes,turn}=JSON.parse(buf);
const prefix=[],summary=[],conflicts=[],examples={},rounding=[],roundingCount={};
const sum=a=>a.reduce((x,y)=>x+y,0);
const invalid=r=>!r||r.includes(null)||Math.min(...r.slice(1,6),r[7])<=0||r[3]<Math.max(r[2],r[5])||r[4]>Math.min(r[2],r[5]);
const risk=name=>/^(S|\*ST|退|N|C)|退/i.test(name);
const warm=20;
for(let i=warm;i<days.length;i++){
 const day=days[i],stats={day,received:0,nameExcluded:0,gap:0,invalid:0,priceBreak:0,eligible:0,turnRejected:0,turnValid:0};
 summary.push(stats);
 for(const [code,row] of Object.entries(quotes[day])){
  stats.received++;
  if(risk(row[0])){stats.nameExcluded++;continue;}
  const d=days.slice(i-warm,i+1),q=d.map(d=>quotes[d][code]);
  if(q.some(x=>!x)){stats.gap++;continue;}
  if(q.some(invalid)){stats.invalid++;continue;}
  if(q.some((r,j)=>j>0&&r[1]!==q[j-1][5])){stats.priceBreak++;continue;}
  stats.eligible++;
  const t=turn[code]&&d.map(d=>turn[code][d]);
  const ok=t&&t.slice(-6).every((v,j)=>v&&v[0]&&v[1]&&v[2]!==null&&(j===5?v[2]>=0:v[2]>0));
  if(t)stats[ok?'turnValid':'turnRejected']++;
  const rows=q.map((r,j)=>({close:r[5]/100,high:r[3]/100,volume:r[7]/100,turnover:ok&&t[j]?t[j][2]/100:null}));
  const val=engine(rows,row[6]/100,rows.at(-1).turnover);
  const close=n=>sum(q.slice(-n).map(r=>r[5]));
  const c=row[5],pct=row[6],volume=row[7],prev=q.at(-2)[7],v5=sum(q.slice(-6,-1).map(r=>r[7]));
  const trend=2*close(5)>close(10)&&2*close(10)>close(20);
  const top=Math.max(...q.slice(0,-1).map(r=>r[3]));
  const q2=pct>0&&volume<prev&&c*1000>=199*close(5);
  const q6=trend&&c>=top&&volume*50>13*v5;
  const actual={2:val.shrink,6:val.breakout},theory={2:q2,6:q6};
  // Bounds for the 100-share reporting grid. If the comparison can flip within ±50 per day, flag it.
  for(const [id,uncertain] of [[2,pct>0&&c*1000>=199*close(5)&&Math.abs(volume-prev)<=100],[6,trend&&c>=top&&Math.abs(volume*50-13*v5)<=5750]]){
    if(uncertain){roundingCount[id]=(roundingCount[id]||0)+1;if(rounding.length<12)rounding.push({id,day,code,volume,prev,v5});}
  }
  if(ok){
   const t0=t.at(-1)[2],den=sum(t.slice(-6,-1).map(v=>v[2]));
   const ratio=Math.floor((t0*1000+den)/(den*2));
   theory[3]=pct>310&&pct<700&&ratio>=70&&ratio<=192&&t0>450&&t0<1000;
   theory[4]=ratio>140&&t0>500&&t0<=1000&&pct>300&&pct<=500;
   actual[3]=val.moderate;actual[4]=val.expansion;
  }else assert(val.moderate===null&&val.expansion===null);
  for(const id in theory){
   const hit=theory[id];
   if(actual[id]!==hit)conflicts.push({code,day,id,expected:hit,observed:actual[id],close5:close(5),close10:close(10),close20:close(20),top,volume,v5,c,pct,ratio:val.turnoverRatio,turn:ok?t.slice(-6).map(x=>x[2]):null});
   const key=id+(hit?'hit':'miss');
   if(!examples[key])examples[key]={day,code,id,hit,c,pct,prev,volume,v5,top,close5:close(5),close10:close(10),close20:close(20)};
   prefix.push([i,code,id,+hit,+actual[id]]);
  }
 }
 assert.equal(stats.received,stats.nameExcluded+stats.gap+stats.invalid+stats.priceBreak+stats.eligible);
}
const signals=sha(JSON.stringify(prefix)),outcomes={},sample={},states={};
for(const [i,code,id,hit,prod] of prefix){
 const day=days[i],r0=quotes[day][code],end=days[i+5],key=id+'-'+hit;
 const s=states[key]??={signals:0,observed:0,unmatured:0,excluded:0,up5:0,down5:0};
 s.signals++;
 if(!end){s.unmatured++;continue;}
 const future=days.slice(i,i+6).map(d=>quotes[d][code]);
 if(future.some((v,j)=>invalid(v)||j>0&&v[1]!==future[j-1][5])){s.excluded++;continue;}
 const c=future[5][5],r=(c/r0[5]-1)*100;
 const stat=outcomes[id]??={};
 const byDay=stat[day]??=[[],[]];byDay[hit].push(r);
 s.observed++;
 for(const [condition,k] of [[c*100>=r0[5]*105,'up5'],[c*100<=r0[5]*95,'down5']]){
  if(!condition)continue;s[k]++;
  if(!hit&&!sample[id+k])sample[id+k]={code,day,base:r0[5],end,close:c,returnPct:r,prod,firstAvailableAfterTrading:true};
 }
}
const avg=a=>a.length?sum(a)/a.length:null;
const effects={},lines=['day,rule,missN,hitN,missMeanPct,hitMeanPct'];
for(const [id,byDay] of Object.entries(outcomes)){
 const dated=Object.entries(byDay).map(([day,[a,b]])=>{
  const m=avg(a),h=avg(b);
  lines.push([day,id,a.length,b.length,m,h].join(','));
  return {day,m,h};
 });
 effects[id]={};
 for(const [label,sub] of Object.entries({all:dated,last20:dated.filter(x=>x.day>=days.at(-20))})){
  const paired=sub.filter(x=>x.h!==null&&x.m!==null);
  effects[id][label]={pairedDays:paired.length,hitPct:avg(paired.map(x=>x.h)),missPct:avg(paired.map(x=>x.m)),diffPP:avg(paired.map(x=>x.h-x.m))};
 }
}
for(const s of Object.values(states))assert.equal(s.signals,s.observed+s.unmatured+s.excluded);
const result={sha:cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),runtime:process.version,engine:sha(fs.readFileSync(script)),signals,first:days[warm],last:days.at(-1),inputs:days.length,summary:Object.fromEntries(Object.keys(summary[0]).slice(1).map(k=>[k,sum(summary.map(r=>r[k]))])),checks:prefix.length,states,effects,examples,sample,conflicts,roundingCount,rounding};
fs.writeFileSync(out('window.json'),JSON.stringify(result,null,1));
fs.writeFileSync(out('window-days.csv'),[Object.keys(summary[0]).join(','),...summary.map(v=>Object.values(v).join(','))].join('\n')+'\n');
fs.writeFileSync(out('window-effects.csv'),lines.join('\n')+'\n');
console.log(result.summary,prefix.length,conflicts.length,roundingCount);
