'use strict';
// 42.b. Match on the signal date first. Never use exit feasibility, future
// prices or future membership in choosing or replacing a control.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{gzipSync}=require('node:zlib');
const {sha,evidence,loadWb122}=require('./candidate.cjs');
const {readDetail}=require('./exposure.cjs');
const {checkArchive,slips}=require('./replay.cjs');
const {boardOf}=require('../../../V6_BO/src/core/a-share-price-limit');
const mean=xs=>xs.length?xs.reduce((n,x)=>n+x,0)/xs.length:null;
function before(a,day,i) {
  assert.equal(day.date,a.tradeDates[i]);
  assert.deepEqual(day.rows.map(r=>r.symbol),a.stocks.map(s=>s.symbol));
  return day.rows.flatMap(({symbol,status,digest,excluded},j)=>{
    if(excluded)return [];
    const bars=a.stocks[j].bars.slice(i-60,i+1);
    assert.equal(sha(JSON.stringify(bars)),digest);
    const board=boardOf(symbol);
    assert.ok(board&&bars.length===61&&bars.at(-1).date===day.date);
    const activity=mean(bars.slice(-20).map(b=>b.close*b.volume));
    const momentum=bars.at(-1).close/bars.at(-21).close-1;
    assert.ok(Number.isFinite(activity)&&activity>0&&Number.isFinite(momentum));
    return [{symbol,status,board,activity,momentum}];
  });
}
function match(rows,k) {
  assert.equal(new Set(rows.map(r=>r.symbol)).size,rows.length);
  const eligible=rows.filter(r=>['+','-'].includes(r.status[k]));
  return eligible.filter(r=>r.status[k]==='+').map(hit=>{
    const same=eligible.filter(r=>r.board===hit.board);
    const mid=(r,key)=>same.reduce((n,x)=>n+(x[key]<r[key]?2:x[key]===r[key]?1:0),0)/2;
    const diff=r=>['activity','momentum'].map(key=>Math.abs(mid(hit,key)-mid(r,key)));
    const pool=same.filter(r=>r.status[k]==='-').map(r=>({symbol:r.symbol,gaps:diff(r)}));
    const distance=p=>p.gaps[0]+p.gaps[1];
    const nearest=Math.min(...pool.map(distance));
    const peers=pool.filter(p=>distance(p)===nearest).sort((a,b)=>a.symbol.localeCompare(b.symbol));
    return {symbol:hit.symbol,board:hit.board,candidates:pool.length,peers};
  });
}
function paired(plan,rows){
  const byId=new Map(rows.map(r=>[r.symbol,r]));
  assert.equal(rows.length,byId.size);
  const result=plan.map(p=>{
    const hit=byId.get(p.symbol);
    const peers=p.peers.map(c=>byId.get(c.symbol));
    if(!peers.length)return {reason:'no-peer'};
    if(!hit.netBp)return {reason:'hit-unpriced'};
    if(peers.some(r=>!r.netBp))return {reason:'peer-unpriced'};
    const control=slips.map((_,i)=>mean(peers.map(r=>r.netBp[i])));
    assert.ok(control.length===hit.netBp.length&&[...control,...hit.netBp].every(Number.isFinite));
    return {hit:hit.netBp,control,delta:hit.netBp.map((x,i)=>x-control[i])};
  });
  return result;
}
function summarize(daily,hold){
  const all=daily.flatMap(d=>d.results),ok=all.filter(p=>p.delta);
  const grouped=daily.map((d,j)=>({j,rows:d.results.filter(p=>p.delta)})).filter(d=>d.rows.length);
  const avg=(key,i,days=grouped)=>mean(days.map(d=>mean(d.rows.map(p=>p[key][i]))));
  const counts=Object.fromEntries(['no-peer','hit-unpriced','peer-unpriced'].map(k=>[k,all.filter(p=>p.reason===k).length]));
  assert.equal(Object.values(counts).reduce((n,x)=>n+x,0)+ok.length,all.length);
  const offsets=Array.from({length:hold},(_,offset)=>{
    const ds=grouped.filter(d=>d.j%hold===offset);
    return {offset,days:ds.length,deltaBp:avg('delta',0,ds)};
  });
  return {hits:all.length,paired:ok.length,excluded:counts,days:grouped.length,
    positiveHits:ok.filter(r=>r.hit[0]>0).length,
    positiveWithoutBeatingPeer:ok.filter(r=>r.hit[0]>0&&r.delta[0]<=0).length,
    cost:slips.map((bps,i)=>({bps,hitBp:avg('hit',i),controlBp:avg('control',i),deltaBp:avg('delta',i)})),offsets};
}
function run(){
  const a=loadWb122(),s=JSON.parse(fs.readFileSync(path.join(evidence,'summary.json')));
  checkArchive(a);
  assert.equal(s.archiveSha,a.sha256);
  assert.equal(s.hold,5);
  assert.deepEqual(s.slips,slips);
  const days=readDetail(s,fs.readFileSync(path.join(evidence,'daily.json.gz')));
  assert.deepEqual(days.map(d=>d.date),a.tradeDates.slice(a.splitDay));
  const features=days.map((d,i)=>before(a,d,a.splitDay+i));
  const targets=s.matrix.flatMap((r,k)=>r.scope==='declared'&&r.status==='formula-only'?[{key:r.key,k}]:[]);
  const plans=targets.map(({key,k})=>({key,plans:features.map(rows=>match(rows,k))}));
  const membershipSha=sha(JSON.stringify(plans));
  const ledger=[],summary=[];
  for(const [n,{key,plans:dailyPlans}] of plans.entries()){
    const daily=days.map((d,j)=>({date:d.date,plan:dailyPlans[j],results:paired(dailyPlans[j],d.rows)}));
    const stats=summarize(daily,s.hold);
    assert.equal(stats.hits,s.matrix[targets[n].k].pass);
    summary.push({key,...stats});ledger.push({key,daily});
  }
  const raw=JSON.stringify(ledger)+'\n';
  const report={ids:['42.b'],archive:s.archiveSha,history:s.dailySha,formation:s.formationSha,membershipSha,
    ledgerSha:sha(raw),scope:'same-session formula match only',canTrade:false,canTrain:false,pitVerified:false,
    sectorMatched:false,verifiedAmount:false,independentHoldout:false,signalDays:days.length,hold:s.hold,summary};
  return {report,raw};
}
module.exports={before,match,paired,summarize,run};
if(require.main===module){
  const {report,raw}=run();
  fs.writeFileSync(path.join(evidence,'matched.json'),JSON.stringify(report,null,2)+'\n');
  fs.writeFileSync(path.join(evidence,'matches.json.gz'),gzipSync(raw,{level:9}));
  for(const r of report.summary)console.log(r.key,r.hits,r.paired,r.days,r.positiveHits,r.positiveWithoutBeatingPeer,
    ...['hitBp','controlBp','deltaBp'].map(k=>r.cost[0][k]?.toFixed(2)),r.offsets.map(x=>x.deltaBp===null?'-':Math.round(x.deltaBp)).join('/'));
}
