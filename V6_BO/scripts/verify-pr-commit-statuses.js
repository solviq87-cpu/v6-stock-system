'use strict';
// Read-only PR coverage verifier. Full V6 CI is a separate required gate.
// The pulls endpoint truncates at 250. For longer histories, enumerate
// base..head using immutable SHAs and the paginated comparison instead.
const CONTEXT='v6/per-commit-smoke', PAGE_SIZE=100;
const REPO='solviq87-cpu/v6-stock-system';
const HASH=/^[a-f0-9]{40}$/;
function ensure(condition,message){if(!condition)throw new Error(message);}
function pending(message){throw Object.assign(new Error(message),{retryable:true});}
function parseRunUrl(value){
 const match=/^https:\/\/github\.com\/solviq87-cpu\/v6-stock-system\/actions\/runs\/([1-9][0-9]*)\/attempts\/([1-9][0-9]*)$/.exec(value||'');
 if(!match)return null;
 const run_id=Number(match[1]),attempt_number=Number(match[2]);
 return Number.isSafeInteger(run_id)&&Number.isSafeInteger(attempt_number)?{run_id,attempt_number}:null;
}
function statusCandidate(data){
 ensure(Array.isArray(data),'invalid-status-list');
 // GitHub returns most recent statuses first. Always use the most recent
 // matching context; never fall back from a later failure to an earlier success.
 return data.find(item=>item.context===CONTEXT)||null;
}
async function readPages(load,expected,message){
 const rows=[];
 for(let page=1; ;page++){
   const {items,total}=await load(page);
   if(expected==null)expected=total;
   ensure(Number.isSafeInteger(expected)&&expected>0&&total===expected&&Array.isArray(items)&&
     items.length===Math.min(PAGE_SIZE,expected-rows.length),message);
   rows.push(...items);
   if(rows.length===expected)return rows;
 }
}
// Repeat only the failed metadata read. A pending/failed check or an API
// quota denial must never trigger another full sweep of historical receipts.
async function readRunMetadata(read){
 try{return await read();}
 catch(error){
   if(![500,502,503,504].includes(error?.status))throw error;
   await new Promise(resolve=>setTimeout(resolve,500));
   return read();
 }
}
async function getJobs(github,args){
 const jobs=await readPages(async page=>{
   const {data}=await readRunMetadata(()=>github.rest.actions.listJobsForWorkflowRunAttempt({...args,per_page:PAGE_SIZE,page}));
   return {items:data.jobs,total:data.total_count};
 },null,'incomplete-smoke-jobs');
 const ids=jobs.filter(j=>j.id!=null).map(j=>j.id);
 ensure(new Set(ids).size===ids.length,'duplicate-smoke-jobs');
 return jobs;
}
async function audit(options){return auditOnce(options);}
async function auditOnce({github,owner,repo,pr},previous,waitForPush=false){
 ensure(github&&github.rest,'github-read-client-missing');
 ensure(owner==='solviq87-cpu'&&repo==='v6-stock-system','repository-mismatch');
 ensure(pr&&Number.isSafeInteger(pr.number)&&pr.number>0&&HASH.test(pr.head?.sha||'')&&HASH.test(pr.base?.sha||''),'invalid-pr-identity');
 const params={owner,repo,pull_number:pr.number};
 async function current(){
   const live=(await github.rest.pulls.get(params)).data;
   ensure(live.head?.sha===pr.head.sha&&live.base?.sha===pr.base.sha,'pr-head-or-base-changed');
   ensure(live.head.repo?.full_name===REPO,'fork-branch-no-source-receipts');
   return live;
 }
 const live=await current(), n=live.commits;
 ensure(Number.isSafeInteger(n)&&n>0,'invalid-pr-commit-count');
 // A long PR can spend most of its REST allowance before reaching the
 // concurrently launched push. While it is pending check only that head.
 // The probe cannot grant coverage. Once ready, start a fresh full audit
 // including the head, and check both refs again before reporting success.
 if(waitForPush&&n>250&&(!previous||previous.waitingForHead)){
   const probe=await auditReceipts({github,owner,repo,shas:[pr.head.sha]});
   if(!probe.ok)return {...probe,total:n,waitingForHead:true};
   previous=undefined;
 }
 const commits=await readPages(async page=>{
   if(n<=250){
     const {data}=await github.rest.pulls.listCommits({...params,per_page:PAGE_SIZE,page});
     return {items:data,total:n};
   }
   const {data}=await github.rest.repos.compareCommits({owner,repo,base:pr.base.sha,head:pr.head.sha,per_page:PAGE_SIZE,page});
   ensure(['ahead','diverged'].includes(data.status)&&data.ahead_by===n&&data.total_commits===n&&
     data.base_commit?.sha===pr.base.sha,'inconsistent-pr-comparison');
   return {items:data.commits,total:n};
 },n,'incomplete-pr-commit-page');
 ensure(commits.at(-1)?.sha===live.head.sha,'incomplete-pr-commit-page');
 const shas=commits.map(c=>c?.sha);
 ensure(!shas.includes(pr.base.sha)&&new Set(shas).size===n&&shas.every(s=>typeof s==='string'&&HASH.test(s)),'invalid-pr-commit-shas');
 // Do not exhaust the REST budget re-reading a long verified history
 // every 15 s while the newest push is in progress. A partial retry can
 // never pass: once ready, re-read every latest status and both PR refs.
 if(previous){
   const failed=new Set(previous.failures.map(f=>f.sha));
   const retry=shas.filter(sha=>failed.has(sha.slice(0,12)));
   if(retry.length&&retry.length<shas.length){
     const probe=await auditReceipts({github,owner,repo,shas:retry});
     if(!probe.ok)return {...previous,failures:probe.failures,passed:previous.statusesOnly?0:n-probe.failures.length};
   }
 }
 const result=await auditReceipts({github,owner,repo,shas,preflight:waitForPush});
 if(result.ok)ensure((await current()).commits===n,'pr-commit-count-changed');
 return {...result,head:pr.head.sha};
}
// GitHub's Status.context returns the current value for the named context.
// Resolve by immutable OID, never by branch or by searching for a green run.
function checkedAttempt(record){
 if(!record)pending('missing-smoke-status');
 ensure(record.creator?.login==='github-actions[bot]','unexpected-status-source');
 const runRef=parseRunUrl(record.target_url);
 ensure(runRef,'untrusted-status-run-link');
 if(record.state==='pending')pending('smoke-status-pending');
 ensure(record.state==='success','failed-smoke-status');
 return runRef;
}
async function bulkReceipts(github,owner,repo,shas,preflight){
 const records=new Map(),runs=new Map(),needed=new Set();
 for(let start=0;start<shas.length;start+=50){
  const batch=shas.slice(start,start+50);
  const fields=batch.map((sha,i)=>{
   ensure(HASH.test(sha),'invalid-commit-oid');
   return `c${i}:object(oid:"${sha}"){...on Commit{oid status{context(name:"${CONTEXT}"){
    context state targetUrl creator{__typename login ...on Bot{databaseId}}
   }}}}`;
  });
  const {repository}=await github.graphql(`query($owner:String!,$repo:String!){
    repository(owner:$owner,name:$repo){${fields.join('\n')}}
  }`,{owner,repo});
  batch.forEach((sha,i)=>{
   const node=repository?.['c'+i];
   ensure(node?.oid===sha,'unexpected-smoke-commit');
   const row=node.status?.context;
   if(!row){records.set(sha,null);return;}
   ensure(row.context===CONTEXT,'unexpected-smoke-context');
   const actor=row.creator;
   const trusted=actor?.__typename==='Bot'&&actor.databaseId===41898282&&actor.login==='github-actions';
   const ref=parseRunUrl(row.targetUrl);
   if(trusted&&ref&&row.state==='SUCCESS')needed.add(ref.run_id);
   records.set(sha,{state:row.state?.toLowerCase(),target_url:row.targetUrl,
    creator:{login:trusted?'github-actions[bot]':null}});
  });
 }
 // During PR polling, missing or invalid statuses already rule out a
 // pass. Do not spend hundreds of job reads or credit unverified SHAs.
 // The final successful sweep still checks every run and exact attempt.
 if(preflight){
  const failures=[];
  for(const [sha,record] of records){
   try{checkedAttempt(record);}
   catch(error){failures.push({sha:sha.slice(0,12),reason:error.message,retryable:error.retryable===true});}
  }
  if(failures.length)return {blocked:{ok:false,checked:shas.length,passed:0,failures,statusesOnly:true}};
 }
 // This index only saves per-run metadata requests. Missing older runs are
 // read individually. Jobs are always fetched for the precise run attempt.
 for(let page=1;needed.size&&page<=10;page++){
  const {data}=await github.rest.actions.listWorkflowRuns({owner,repo,workflow_id:'v6-per-commit-smoke.yml',
    event:'push',per_page:PAGE_SIZE,page});
  for(const run of data.workflow_runs)if(needed.delete(run.id))runs.set(run.id,run);
  if(data.workflow_runs.length<PAGE_SIZE)break;
 }
 return {records,runs};
}
async function currentStatus(github,owner,repo,sha){
 const raw=await github.rest.repos.listCommitStatusesForRef({owner,repo,ref:sha,per_page:100,page:1});
 ensure(raw.data.length<100,'status-pagination-not-covered:'+sha.slice(0,12));
 return statusCandidate(raw.data);
}
async function auditReceipts({github,owner,repo,shas,preflight=false}){
 const failures=[];
 const cache=new Map();
 const bulk=shas.length>250&&typeof github.graphql==='function'?
   await bulkReceipts(github,owner,repo,shas,preflight):null;
 if(bulk?.blocked)return bulk.blocked;
 let cursor=0,limited=false;
 async function worker(){
  while(cursor<shas.length){
   const index=cursor++,sha=shas[index];
   if(limited){
     failures[index]={sha:sha.slice(0,12),reason:'api-rate-limit-unverified',retryable:false};
     continue;
   }
   try{
     const record=bulk?bulk.records.get(sha):await currentStatus(github,owner,repo,sha);
     const runRef=checkedAttempt(record);
     const key=runRef.run_id+'/'+runRef.attempt_number;
     let saved=cache.get(key);
     if(!saved){
       saved=(async()=>{
         const run=bulk?.runs.get(runRef.run_id)??(await readRunMetadata(()=>github.rest.actions.getWorkflowRun({owner,repo,run_id:runRef.run_id}))).data;
         ensure(run.name==='V6 Per-Commit Smoke'&&run.head_repository?.full_name===REPO&&
           run.path==='.github/workflows/v6-per-commit-smoke.yml'&&run.event==='push','unverified-smoke-run');
         if(['queued','in_progress','waiting','pending','requested'].includes(run.status))pending('smoke-run-pending');
         ensure(run.conclusion==='success'&&run.status==='completed'&&
           run.run_attempt===runRef.attempt_number,'unverified-smoke-run');
         return getJobs(github,{owner,repo,...runRef});
       })();
       cache.set(key,saved);
     }
     const jobs=await saved;
     const matching=jobs.filter(j=>j.name==='per-sha-'+sha);
     const evidence=jobs.filter(j=>j.name==='per-commit-evidence');
     ensure(matching.length===1&&matching[0].status==='completed'&&matching[0].conclusion==='success'&&
            evidence.length===1&&evidence[0].conclusion==='success','specific-sha-job-unverified');
   }catch(err){
     if(err.status===429||err.status===403&&(err.response?.headers?.['x-ratelimit-remaining']==='0'||
       /rate limit/i.test(err.message)))limited=true;
     failures[index]={sha:sha.slice(0,12),reason:String(err.message||err).slice(0,160),retryable:err.retryable===true};
   }
 }
 }
 // Limit concurrent REST requests, not the number of commits in a PR.
 await Promise.all(Array.from({length:Math.min(4,shas.length)},worker));
 const bad=failures.filter(Boolean);
 return {ok:bad.length===0,checked:shas.length,passed:shas.length-bad.length,failures:bad};
}
// A pull_request event can arrive before its concurrent push smoke publishes
// evidence. Wait only for evidence that is absent or explicitly still running;
// terminal failures and invalid identities are never hidden by an older receipt.
async function auditUntilReady({maxAttempts=21,pollIntervalMs=15000,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),...options}){
 ensure(Number.isSafeInteger(maxAttempts)&&maxAttempts>=1&&maxAttempts<=21,'invalid-coverage-attempt-limit');
 ensure(Number.isSafeInteger(pollIntervalMs)&&pollIntervalMs>=0&&pollIntervalMs<=15000&&typeof wait==='function','invalid-coverage-wait');
 let previous;
 for(let attempt=1;attempt<=maxAttempts;attempt++){
   const result=await auditOnce(options,previous,true);
   previous=result;
   if(result.ok||result.failures.some(failure=>!failure.retryable))return {...result,attempts:attempt};
   if(attempt===maxAttempts)return {...result,attempts:attempt,timedOut:true};
   await wait(pollIntervalMs);
 }
}

// Large direct merges can exceed GitHub's matrix capacity. Re-read the
// immutable forward range and verify the exact successful job for every
// older SHA. No new status is issued for reused evidence.
async function verifyMergeHistory({github,owner,repo,before,after,count}){
 ensure(owner+'/'+repo===REPO&&HASH.test(before)&&HASH.test(after)&&before!==after&&
   Number.isSafeInteger(count)&&count>0,'invalid-merge-range');
 const rows=await readPages(async page=>{
   const {data}=await github.rest.repos.compareCommits({owner,repo,base:before,head:after,per_page:PAGE_SIZE,page});
   ensure(data.status==='ahead'&&data.base_commit?.sha===before&&data.ahead_by===count+1,'invalid-merge-comparison');
   return {items:data.commits,total:data.total_commits};
 },count+1,'incomplete-merge-range');
 const merge=rows.pop(),shas=rows.map(r=>r?.sha);
 ensure(merge?.sha===after&&merge.parents?.length===2&&merge.parents[0]?.sha===before&&
   shas.includes(merge.parents[1]?.sha)&&!shas.includes(before)&&!shas.includes(after)&&
   shas.every(s=>typeof s==='string'&&HASH.test(s))&&new Set(shas).size===count,'invalid-merge-history');
 return auditReceipts({github,owner,repo,shas});
}
module.exports={audit,auditUntilReady,verifyMergeHistory,statusCandidate,parseRunUrl,CONTEXT};
