'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {audit,verifyMergeHistory}=require('../scripts/verify-pr-commit-statuses');
const owner='solviq87-cpu',repo='v6-stock-system';
const shas=count=>Array.from({length:count},(_,i)=>(i+1).toString(16).padStart(40,'0'));
function fixture(count,{missing,failed,missingJob,incomplete,duplicate,badRange,wrongHead}={}){
 const commits=shas(count),pr={number:368,commits:count,head:{sha:commits.at(-1),repo:{full_name:owner+'/'+repo}},base:{sha:'f'.repeat(40)}};
 const read=[],jobsRead=[];
 function pageRows({per_page,page}){
  assert.equal(per_page,100);
  const rows=commits.map(sha=>({sha}));
  if(incomplete)rows.pop();
  if(duplicate)rows[Math.min(100,count-2)]=rows[0];
  if(wrongHead)rows[count-1]={sha:'e'.repeat(40)};
  return rows.slice((page-1)*100,page*100);
 }
 const github={rest:{pulls:{get:async()=>({data:pr}),listCommits:async args=>{
  assert.ok(count<=250);return {data:pageRows(args)};
 }},repos:{compareCommits:async args=>{
  assert.ok(count>250);assert.equal(args.head,pr.head.sha);assert.equal(args.base,pr.base.sha);
  return {data:{status:'diverged',base_commit:pr.base,ahead_by:badRange?count-1:count,total_commits:count,commits:pageRows(args)}};
 },listCommitStatusesForRef:async({ref})=>{
  read.push(ref);const index=commits.indexOf(ref);
  return {data:index===missing?[]:[{context:'v6/per-commit-smoke',state:index===failed?'failure':'success',creator:{login:'github-actions[bot]'},target_url:`https://github.com/${owner}/${repo}/actions/runs/${1000+index}/attempts/1`}]};
 }},actions:{getWorkflowRun:async()=>({data:{name:'V6 Per-Commit Smoke',event:'push',path:'.github/workflows/v6-per-commit-smoke.yml',run_attempt:1,head_repository:{full_name:owner+'/'+repo},status:'completed',conclusion:'success'}}),listJobsForWorkflowRunAttempt:async({run_id})=>{
  const index=run_id-1000;jobsRead.push(index);
  const jobs=[{name:'per-commit-evidence',status:'completed',conclusion:'success'}];
  if(index!==missingJob)jobs.push({name:'per-sha-'+commits[index],status:'completed',conclusion:'success'});
  return {data:{total_count:jobs.length,jobs}};
 }}}};
 return {github,commits,read,jobsRead,run:()=>audit({github,owner,repo,pr})};
}
test('PR verification spans multiple REST pages and the pull commits endpoint truncation boundary',async()=>{
 for(const n of [33,64,65,100,101,250,251,304]){
  const f=fixture(n),r=await f.run();
  assert.deepEqual({ok:r.ok,checked:r.checked,passed:r.passed},{ok:true,checked:n,passed:n});
  assert.deepEqual(f.read.slice().sort(),f.commits);assert.equal(f.jobsRead.length,n);
 }
});
test('a failed, missing or unmatched historical receipt in a long PR blocks the whole PR',async()=>{
 for(const options of [{missing:0},{failed:16},{missingJob:31},{missing:100},{failed:249},{missingJob:251}]){
  const f=fixture(252,options),r=await f.run();
  assert.equal(r.ok,false);assert.equal(r.passed,251);assert.equal(r.checked,252);assert.equal(r.failures.length,1);
 }
});
test('short, repeated, mismatched or truncated pages fail before inspecting statuses',async()=>{
 for(const count of [64,101,208,251,301]){
  for(const [options,pattern] of [[{incomplete:true},/incomplete-pr-commit-page/],[{duplicate:true},/invalid-pr-commit-shas/],[{wrongHead:true},/incomplete-pr-commit-page/]]){
   const f=fixture(count,options);await assert.rejects(f.run(),pattern);assert.deepEqual(f.read,[]);
  }
 }
 await assert.rejects(fixture(280,{badRange:true}).run(),/inconsistent-pr-comparison/);
});

test('matrix overflow requires an identical full merge range and official exact historical jobs',async()=>{
 for(const mode of ['ok','missing','failed','missingJob','wrongParent','noHead','repeat','badCount']){
  const count=257,before='e'.repeat(40),after='a'.repeat(40);
  const {github,commits,read}=fixture(count,{[mode]:200});
  const rows=commits.map(sha=>({sha}));
  rows.push({sha:after,parents:[{sha:before},{sha:commits.at(-1)}]});
  if(mode==='wrongParent')rows.at(-1).parents.reverse();
  if(mode==='noHead')rows.pop();
  if(mode==='repeat')rows[103]=rows[0];
  github.rest.repos.compareCommits=async({base,head,page,per_page})=>{
   assert.equal(base,before);assert.equal(head,after);assert.equal(per_page,100);
   return {data:{base_commit:{sha:before},status:'ahead',ahead_by:count+1,total_commits:mode==='badCount'?count:count+1,
    commits:rows.slice((page-1)*100,page*100)}};
  };
  const run=()=>verifyMergeHistory({github,owner,repo,before,after,count});
  if(['wrongParent','noHead','repeat','badCount'].includes(mode)){
   await assert.rejects(run(),/invalid-merge-history|incomplete-merge-range/);assert.deepEqual(read,[]);continue;
  }
  const result=await run();assert.equal(result.ok,mode==='ok');assert.equal(result.checked,count);
  assert.deepEqual(read.sort(),commits);assert.equal(result.passed,mode==='ok'?count:count-1);
 }
});

test('long PR defers expensive reads until the push completes, then rechecks every SHA including the head',async()=>{
 const {auditUntilReady}=require('../scripts/verify-pr-commit-statuses');
 for(const failure of ['none','old','changed-head-status','timeout']){
  const {github,read,commits}=fixture(394,{failed:failure==='old'?41:undefined});
  const pr=(await github.rest.pulls.get()).data;
  const original=github.rest.repos.listCommitStatusesForRef;
  let probes=0;
  github.rest.repos.listCommitStatusesForRef=async args=>{
   const result=await original(args);
   if(args.ref===pr.head.sha){
    probes++;
    if(probes<=2||failure==='timeout')return {data:[]};
    if(probes>3&&failure==='changed-head-status')result.data[0].state='failure';
   }
   return result;
  };
  const r=await auditUntilReady({github,owner,repo,pr,maxAttempts:3,wait:async()=>{
   assert.deepEqual(read,Array(probes).fill(pr.head.sha));
  }});
  assert.equal(r.ok,failure==='none');
  if(failure==='timeout'){
   assert.ok(r.timedOut);assert.equal(r.checked,1);assert.equal(r.passed,0);assert.equal(r.total,394);
   assert.equal(read.length,3);
  }else{
   assert.equal(r.checked,394);assert.equal(probes,4);
   assert.deepEqual(read.slice(3).sort(),commits);
   if(!r.ok)assert.equal(r.failures[0].reason,'failed-smoke-status');
  }
 }
});

function batched(options={}){
 const f=fixture(406,options);
 const {actions}=f.github.rest,lookup=actions.getWorkflowRun;
 const calls={queries:0,lists:0,individual:0};
 f.github.graphql=async(query,params)=>{
  calls.queries++;
  assert.deepEqual(params,{owner,repo});
  assert.match(query,/context\(name:"v6\/per-commit-smoke"\)/);
  const repository={};
  for(const [,alias,oid] of query.matchAll(/(c\d+):object\(oid:"([a-f0-9]{40})"\)/g)){
   const index=f.commits.indexOf(oid);
   assert.ok(index>=0);
   const context={context:'v6/per-commit-smoke',state:'SUCCESS',
    targetUrl:`https://github.com/${owner}/${repo}/actions/runs/${1000+index}/attempts/1`,
    creator:{__typename:'Bot',login:'github-actions',databaseId:41898282}};
   repository[alias]={oid,status:{context}};
   if(index===32)options.change?.(repository[alias],context);
  }
  return {repository};
 };
 actions.listWorkflowRuns=async({page,per_page,workflow_id,event})=>{
  calls.lists++;
  assert.equal(workflow_id,'v6-per-commit-smoke.yml');assert.equal(event,'push');
  const row=(await lookup()).data;
  return {data:{workflow_runs:f.commits.slice((page-1)*per_page,page*per_page)
   .map((_,i)=>({...row,id:1000+(page-1)*per_page+i})).filter(r=>r.id!==1405)}};
 };
 actions.getWorkflowRun=async args=>{calls.individual++;return lookup(args);};
 return {...f,calls};
}
test('batched statuses retain 406 exact attempt job checks and individually read absent run metadata',async()=>{
 const f=batched(),result=await f.run();
 assert.equal(result.passed,406);
 assert.deepEqual(f.calls,{queries:9,lists:5,individual:1});
 assert.equal(f.read.length,0);
 assert.deepEqual(f.jobsRead.sort((a,b)=>a-b),f.commits.map((_,i)=>i));
});
test('bulk coverage cannot replace missing, failed, spoofed or different-commit evidence',async()=>{
 for(const options of [{missingJob:32},{change:n=>n.status=null},{change:(_,r)=>r.state='FAILURE'},
  {change:(_,r)=>r.creator.databaseId=1},{change:(_,r)=>r.creator.__typename='User'},
  {change:(_,r)=>r.targetUrl=r.targetUrl.replace('/1032/','/1033/')}]){
  const f=batched(options),result=await f.run();
  assert.equal(result.ok,false);assert.equal(result.passed,405);
  assert.equal(result.failures[0].sha,f.commits[32].slice(0,12));
 }
 await assert.rejects(batched({change:n=>n.oid='0'.repeat(40)}).run(),/unexpected-smoke-commit/);
});
test('a depleted jobs quota stops further requests without granting unchecked SHAs',async()=>{
 const f=batched();
 let calls=0;
 f.github.rest.actions.listJobsForWorkflowRunAttempt=async()=>{
  calls++;
  throw Object.assign(Error('API rate limit exceeded'),{status:403});
 };
 const result=await f.run();
 assert.ok(calls>=1&&calls<=4);
 assert.equal(result.ok,false);
 assert.equal(result.passed,0);
 assert.equal(result.failures.length,406);
 assert.equal(result.failures.at(-1).reason,'api-rate-limit-unverified');
});

test('long PR polling with a missing status does not fetch or credit unrelated jobs',async()=>{
 const {auditUntilReady}=require('../scripts/verify-pr-commit-statuses');
 for(const reason of ['missing','pending','failed','issuer']){
  const f=batched({change(node,row){
   if(reason==='missing')node.status=null;
   if(reason==='pending')row.state='PENDING';
   if(reason==='failed')row.state='FAILURE';
   if(reason==='issuer')row.creator.databaseId=42;
  }});
  const pr=(await f.github.rest.pulls.get()).data;
  const result=await auditUntilReady({github:f.github,owner,repo,pr,maxAttempts:1});
  assert.equal(result.ok,false);
  assert.equal(result.passed,0);
  assert.equal(result.checked,406);
  assert.equal(result.failures[0].sha,f.commits[32].slice(0,12));
  assert.equal(result.failures[0].retryable,['missing','pending'].includes(reason));
  assert.equal(f.calls.lists,0);
  assert.deepEqual(f.jobsRead,[405]); // head probe only
 }
});
test('once a missing status appears all exact jobs are required, including historical failures',async()=>{
 const {auditUntilReady}=require('../scripts/verify-pr-commit-statuses');
 for(const missingJob of [undefined,136]){
  let ready=false;
  const f=batched({missingJob,change(node){if(!ready)node.status=null;}});
  const pr=(await f.github.rest.pulls.get()).data;
  const result=await auditUntilReady({github:f.github,owner,repo,pr,maxAttempts:2,wait:async()=>{
   assert.deepEqual(f.jobsRead,[405]);ready=true;
  }});
  assert.equal(result.attempts,2);
  assert.equal(result.ok,missingJob===undefined);
  assert.equal(result.passed,missingJob===undefined?406:405);
  assert.deepEqual(f.jobsRead.slice(-406).sort((a,b)=>a-b),f.commits.map((_,i)=>i));
 }
});
test('a partial retry after a status-only sweep never grants job credit',async()=>{
 const {auditUntilReady}=require('../scripts/verify-pr-commit-statuses');
 const f=batched({missing:32,change(node){node.status=null;}});
 const pr=(await f.github.rest.pulls.get()).data;
 const result=await auditUntilReady({github:f.github,owner,repo,pr,maxAttempts:2,wait:async()=>{}});
 assert.equal(result.timedOut,true);
 assert.equal(result.passed,0);
 assert.equal(result.checked,406);
 assert.deepEqual(f.jobsRead,[405]);
});
