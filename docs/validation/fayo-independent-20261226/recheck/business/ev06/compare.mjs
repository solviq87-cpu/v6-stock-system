// Offline. Reuse only the two historical mark arrays. Neither array is the original THS file.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const [root,source,mode]=process.argv.slice(2);
const dir=path.resolve(source,'V6_BO/public/nova');
const {extractEV06,dispatchP1a}=await import(path.join(dir,'muse-p1a-closeout.mjs'));
const {dispatchIntegrated}=await import(path.join(dir,'muse-integration-hub.mjs'));
const hash=b=>createHash('sha256').update(b).digest('hex');
const file=fs.readFileSync(path.resolve(root,'docs/validation/fayo-1149-chart-marks.json'));
const {views,day,snapshot}=JSON.parse(file);
assert.deepEqual(views.map(v=>v.width),[1440,390]);
assert.deepEqual(views[0].cases,views[1].cases);
const amps=i=>views[i].cases.flatMap(c=>c.checked.map(t=>t.amp));
const all=i=>views[i].cases.flatMap(c=>c.checked.flatMap(t=>[t.low,t.high,t.amp]));
const a=amps(0),b=amps(1),y=all(0),z=all(1);
assert.equal(a.length,82);assert.equal(y.length,246);
assert.ok(['base','patch'].includes(mode));
const report={archiveHash:hash(file),day,snapshot,mode,entry:['extractEV06','dispatchP1a','dispatchIntegrated'],checks:[]};
function compare(name,chartValues,rawValues,expected,initial,state='conflict',extra={}){
 const opts={day},q={conclusionDay:day,chartValues,rawValues,...extra};
 const orig=structuredClone(q);
 const check=x=>({state:x.state,compared:x.compared,mismatches:x.mismatches,missing:x.missing,conflicts:x.conflicts});
 const results=[extractEV06(q,opts),dispatchP1a('EV06',q,opts),dispatchIntegrated('EV06',q,opts)].map(check);
 assert.deepEqual(q,orig);
 if (name==='rejected') {
  report.refusalStates=results.map(x=>x.state);
  assert.deepEqual(report.refusalStates,['error','error','rejected']);
  assert.ok(results.every(x=>x.compared==null&&x.mismatches==null));
 } else {assert.deepEqual(results[0],results[1]);assert.deepEqual(results[1],results[2]);}
 const r=results[0];
 assert.equal(r.state,state,name);
 if(expected!==undefined){
  assert.equal(r.compared,Math.min(chartValues.length,rawValues.length),name);
  assert.equal(r.mismatches,mode==='base'?initial:expected,name);
  if(r.mismatches)assert.ok(r.conflicts.includes('图表与原始逐值不一致'+r.mismatches+'处'));
 }
 report.checks.push({name,chartLength:chartValues?.length,rawLength:rawValues?.length,expected,...r});
}
compare('amps',a,b,0,0,'ready');
compare('all',y,z,0,0,'ready');
compare('missing-tail',a,b.slice(0,-1),1,2);
compare('mirror-tail',a.slice(0,-1),b,1,1);
compare('missing-last-mark',y,z.slice(0,-3),3,6);
compare('mirror-mark',y.slice(0,-3),z,3,3);
compare('one-value',a,b.with(0,b[1]),1,1);
compare('one-value-and-tail',a,b.with(0,b[1]).slice(0,-1),2,3);
compare('one-value-and-tail-reverse',a.slice(0,-1),b.with(0,b[1]),2,2);
compare('no-raw',a,[],82,164);
compare('no-chart',[],b,82,82);
compare('both-empty',[],[],0,0,'missing');
compare('missing-raw',a,undefined,undefined,undefined,'missing');
compare('invalid',a,b.with(0,null),1,1);
compare('wrong-day',a,b,0,0,'conflict',{conclusionDay:'2026-12-18'});
compare('rejected',a,b,undefined,undefined,'error',{ok:false});
report.wrongCounts=report.checks.filter(x=>x.expected!==undefined && x.mismatches!==x.expected).length;
assert.equal(report.wrongCounts,mode==='base'?4:0);
console.log(JSON.stringify(report,null,2));
