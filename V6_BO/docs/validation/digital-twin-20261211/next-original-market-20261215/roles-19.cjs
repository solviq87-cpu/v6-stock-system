'use strict';
// Only the sealed-name roles. Never initialise server.js or run a collector.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {createHash}=require('node:crypto');
const {fetchReviewLimitPool}=require('../../../../src/core/public-market-context');
const {inputs,leaders,sessions,asOf}=require('./result.json');
const sha=x=>createHash('sha256').update(x).digest('hex');
const native=fs.readFileSync(path.join(__dirname,'../../../../server.js'),'utf8')
  .match(/^function classifySectorRoles\(arr\) \{[\s\S]*?^\}/m)[0];
const methodSha256=sha(native);
assert.equal(methodSha256,'45e388ed7fb66d5edb227d4f96a8d0c1c6593da86aa50adab23493a1b414e3e3');
const classify=vm.runInNewContext('('+native+')',{}, {timeout:1000});
function read(i){
  const spec=inputs[i],file=path.join(process.argv[2],spec.file);
  assert(fs.lstatSync(file).isFile());
  const raw=fs.readFileSync(file);
  assert.equal(sha(raw),spec.sha256);
  return JSON.parse(raw);
}
function freeze(watch){
  assert(watch.complete&&watch.day===sessions.at(-2)&&watch.knownAt<=asOf);
  assert.equal(new Set(watch.items.map(x=>x.code)).size,watch.items.length);
  const groups=new Map();
  for(const x of watch.items){
    assert(x.sector?.trim()&&Number.isSafeInteger(x.level)&&x.level>0&&Number.isFinite(x.amount)&&x.amount>0);
    assert(x.detailKnownAt>=Date.parse(watch.day+'T15:00:00+08:00')&&x.detailKnownAt<=asOf);
    if(!groups.has(x.sector))groups.set(x.sector,[]);
    groups.get(x.sector).push({code:x.code,amount:x.amount,limitUpCount:x.level,first:x.firstSeal,breakCount:x.breakCount});
  }
  return Array.from(groups,([sector,members])=>{
    const {map,leader}=classify(members);
    assert.equal(map.size,members.length);
    const core=members.length>=2&&leader.limitUpCount>=2;
    let earlyRole=null;
    if(core){
      const top=members.filter(x=>x.limitUpCount===leader.limitUpCount).sort((a,b)=>a.first.localeCompare(b.first));
      assert(top.length===1||top[0].first!==top[1].first);
      earlyRole=map.get(top[0].code);
    }
    return {sector,core,earlyRole,members:members.map(x=>({...x,role:map.get(x.code)}))};
  });
}
async function compare(){
  const watch=read(0).state.closeWatch;
  const fixed=freeze(watch);
  const core=fixed.filter(x=>x.core);
  assert.deepEqual(core.map(g=>g.sector).sort(),leaders.priorLeaderGroups.map(g=>g.industry).sort());
  const meta=read(2);
  assert.equal(meta.sha256,inputs[3].sha256);
  assert(meta.receivedAt<=asOf&&meta.receivedAt>watch.knownAt);
  const today=await fetchReviewLimitPool(sessions.at(-1),'sealed',async()=>({json:read(3)}));
  assert(today.complete);
  const byCode=new Map(today.records.map(r=>[r.symbol,r.consecutiveLimits]));
  const promoted=r=>byCode.get(r.code)===r.limitUpCount+1;
  const results=groups=>{
    const rows=groups.flatMap(g=>g.members);
    return Object.fromEntries(['leader','deputy','mid','follow'].map(role=>{
      const part=rows.filter(x=>x.role===role);
      return [role,{count:part.length,promoted:part.filter(promoted).length}];
    }));
  };
  const both=core.filter(g=>g.members.some(x=>x.role==='follow'));
  const byGroup=core.map(g=>({label:g.sector,firstSealLeaderRole:g.earlyRole,roles:results([g])}));
  return {methodSha256,days:sessions.slice(-2),knownAt:watch.knownAt,receivedAt:meta.receivedAt,
    grouping:'closeWatch.items.sector (first named ref, provider not retained)',
    originalCount:watch.items.length,groups:fixed.length,all:results(fixed),
    twoOrHigherWithPeers:results(core),withStrictFollowers:results(both),byGroup,
    nextPoolCount:today.totalCount,observedLabelsOnly:true,pointInTimeCertified:false,
    leaderEffectIdentified:false,canTrade:false};
}
compare().then(result=>console.log(JSON.stringify(result,null,2))).catch(e=>{console.error(e);process.exitCode=1;});
