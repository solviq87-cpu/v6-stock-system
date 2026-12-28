import fs from 'node:fs';
import assert from 'node:assert/strict';
import {p2bContract} from './base/V6_BO/public/nova/muse-p2b-permission-guard.mjs';
import {permissionFor,normalizeRole} from './base/V6_BO/public/nova/muse-wiring-permissions.mjs';
const data=JSON.parse(fs.readFileSync(0,'utf8'));
const n=data.length;
assert.equal(n,120);
const rows=data.map(entry=>{
  const out=p2bContract('STATE07',entry);
  assert.equal(out.state,'partial');
  assert.equal(out.acceptance,'not-formally-accepted');
  assert.equal(out.ok,false);
  assert.deepEqual(out.computed,{role:'unknown',route:entry.route,denied:true,leaked:0,stages:3});
  for(const role of ['view','guest','unknown',undefined]){
    assert.equal(normalizeRole(role),'unknown');
    assert.equal(permissionFor(role,entry.method,entry.route).allow,false);
  }
  return out;
});
const p=data.find(q=>q.route==='/api/state'&&q.method==='GET');
const trace=p.trace;
const bad=[{role:'view'},{role:'edit'},{denied:false},{leakedFields:['sessionRole']},{injectedState:'expired'},{trace:[]},{trace:trace.slice(0,1)},{trace:[trace[0],trace[0]]},{trace:[{...trace[1],state:'isolated'},trace[2]]},{trace:[trace[0],{stage:'restart',state:'available'}]},{executed:true}];
for(const patch of bad)assert.equal(p2bContract('STATE07',{...p,...patch}).state,'rejected',JSON.stringify(patch));
console.log(JSON.stringify({originalContract:'p2bContract(STATE07)',structuralOnly:rows.length,states:'partial',acceptance:'not-formally-accepted',negativeCasesRejected:bad.length,retiredOrMissingRoleChecks:n*4}));
