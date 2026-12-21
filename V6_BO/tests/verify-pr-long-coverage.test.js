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
