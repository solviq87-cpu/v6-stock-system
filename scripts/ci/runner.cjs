'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const {plan,hash,git}=require('./impact.cjs');
const root=path.resolve(__dirname,'../..'),repo='solviq87-cpu/v6-stock-system';
const out=path.join(process.env.RUNNER_TEMP||os.tmpdir(),'fayo-smart-ci');
const planFile=path.join(out,'plan.json');
function write(file,value){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(value,null,2)+'\n');}
function outputs(values){if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,Object.entries(values).map(([k,v])=>k+'='+v).join('\n')+'\n');}
function ensureCommit(sha){if(!/^[a-f0-9]{40}$/.test(sha||''))throw Error('invalid-plan-base');try{cp.execFileSync('git',['cat-file','-e',sha+'^{commit}'],{cwd:root,stdio:'ignore'});}catch{cp.execFileSync('git',['fetch','--no-tags','--depth=1','origin',sha],{cwd:root,stdio:'inherit'});}}
function readPlan(){const p=JSON.parse(fs.readFileSync(planFile));if(p.sourceSha!==git(root,'rev-parse','HEAD').trim()||!['L0','L1','L2','L3','L4'].includes(p.level))throw Error('plan-source-identity-mismatch');ensureCommit(p.baseSha);return p;}
function changedDocs(p){
 for(const f of p.changed.filter(f=>f.endsWith('.md'))){
  const body=fs.existsSync(path.join(root,f))?fs.readFileSync(path.join(root,f),'utf8'):'';
  if(body.includes('\u0000')||/^<<<<<<< |^>>>>>>> /m.test(body))throw Error('invalid-document:'+f);
  const diff=git(root,'diff','--unified=0',p.baseSha,'HEAD','--',f);
  for(const line of diff.split('\n').filter(l=>l.startsWith('+')&&!l.startsWith('+++'))){
   for(const m of line.matchAll(/\]\(([^\s)]+)\)/g)){
    const ref=m[1];if(/^(?:https?:|mailto:|#|\/|skill:)/.test(ref))continue;
    const target=ref.split('#')[0];if(!target||/[<>`]/.test(target))continue;
    const full=path.resolve(root,path.dirname(f),decodeURIComponent(target));if(!full.startsWith(root+path.sep)||!fs.existsSync(full))throw Error('new-document-link-missing:'+f+':'+ref);
   }
  }
 }
 const removed=new Set(p.changed.filter(f=>f.endsWith('.md')&&!fs.existsSync(path.join(root,f))));
 if(removed.size){for(const f of git(root,'ls-files','-z','--','*.md').split('\0').filter(Boolean)){
  if(!fs.existsSync(path.join(root,f)))continue;
  for(const m of fs.readFileSync(path.join(root,f),'utf8').matchAll(/\]\(([^\s)]+)\)/g)){
   if(/^(?:https?:|mailto:|#|\/|skill:)/.test(m[1]))continue;
   const target=path.relative(root,path.resolve(root,path.dirname(f),decodeURIComponent(m[1].split('#')[0]))).split(path.sep).join('/');
   if(removed.has(target))throw Error('deleted-document-still-referenced:'+f+':'+target);
  }
 }}
 cp.execFileSync('git',['diff','--check',p.baseSha,'HEAD'],{cwd:root,stdio:'inherit'});
}
function environment(){
 const version=(cmd,args)=>{try{const r=cp.spawnSync(cmd,args,{encoding:'utf8',timeout:5000});return r.status===0?((r.stdout||'')+(r.stderr||'')).trim().slice(0,200):'unavailable';}catch{return 'unavailable';}};
 return {node:process.version,platform:process.platform,arch:process.arch,image:process.env.ImageVersion||'local-unpinned',
  release:os.release(),cpu:os.cpus()[0]?.model||'unknown',day:new Date().toISOString().slice(0,10),chinaDay:new Date(Date.now()+8*3600000).toISOString().slice(0,10),timezone:process.env.TZ||'system',python:version('python3',['--version']),bwrap:version('bwrap',['--version']),poppler:version('pdftotext',['-v']),browser:['google-chrome-stable','google-chrome','chromium'].map(cmd=>version(process.env.V6_UI_BROWSER||cmd,['--version'])).find(v=>v!=='unavailable')||'unavailable',osRelease:hash(fs.existsSync('/etc/os-release')?fs.readFileSync('/etc/os-release','utf8'):os.release())};
}
function identity(p,suite){return {schemaVersion:1,repository:repo,sourceSha:p.sourceSha,sourceTree:p.sourceTree,baseSha:p.baseSha,level:p.level,clockSensitive:p.clockSensitive||false,phase:p.validationPhase||'acceptance',suite,
 policyHash:p.policyHash,lock:p.dependencyLockHash,config:p.testConfigHash,runnerHash:hash(fs.readFileSync(__filename)),environment:environment()};}
function validateReceipt(receipt,expected,run,job,loggedKey){
 // Existing ML requirements do not lock transitive wheels. Always perform fresh L4 acceptance.
 if(expected.level==='L4'||expected.clockSensitive)return false;
 if(loggedKey!==hash(expected)||!receipt||receipt.result!=='success'||hash(receipt.identity)!==hash(expected)||expected.environment.image==='local-unpinned')return false;
 const n=Number(receipt.runId),j=Number(receipt.jobId);
 return Number.isSafeInteger(n)&&n>0&&Number.isSafeInteger(j)&&j>0&&run?.id===n&&job?.id===j&&run.repository?.full_name===repo&&run.head_repository?.full_name===repo&&
  run.path===receipt.workflowPath&&['.github/workflows/v6-ci.yml','.github/workflows/v6-ui-browser.yml'].includes(run.path)&&
  run.head_sha===receipt.eventHeadSha&&job.head_sha===receipt.eventHeadSha&&run.run_attempt===receipt.attempt&&job.run_attempt===receipt.attempt&&
  run.status==='completed'&&run.conclusion==='success'&&job.status==='completed'&&job.conclusion==='success'&&job.run_id===n&&job.name===receipt.jobName&&
  receipt.jobName===(expected.suite==='browser'?'visual-geometry':'verify');
}
async function api(url){
 if(!process.env.GITHUB_TOKEN)throw Error('read-only-actions-token-unavailable');
 const r=await fetch('https://api.github.com/repos/'+repo+'/'+url,{headers:{Authorization:'Bearer '+process.env.GITHUB_TOKEN,Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('evidence-api-unavailable:'+r.status);return r.json();
}
function firstLoggedKey(text){return text.match(/(?:^|\n)\d{4}-\d{2}-\d{2}T[0-9:.]+Z FAYO_EVIDENCE_KEY=([a-f0-9]{64})(?:\r?\n)/)?.[1]||null;}
async function loggedEvidenceKey(jobId){
 if(!Number.isSafeInteger(Number(jobId))||Number(jobId)<=0)throw Error('invalid-evidence-job');
 const r=await fetch('https://api.github.com/repos/'+repo+'/actions/jobs/'+jobId+'/logs',{headers:{Authorization:'Bearer '+process.env.GITHUB_TOKEN,Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(10000)});
 if(!r.ok||!r.body)throw Error('immutable-job-log-unavailable');
 const reader=r.body.getReader(),decoder=new TextDecoder();let text='',bytes=0;
 try{while(bytes<524288){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;text+=decoder.decode(value,{stream:true});const key=firstLoggedKey(text);if(key)return key;}}finally{await reader.cancel();}
 throw Error('source-bound-key-not-in-immutable-log-prefix');
}
async function reuse(p,suite){
 const expected=identity(p,suite),key=hash(expected),dir=path.join(out,'cache-'+suite);fs.mkdirSync(dir,{recursive:true});write(path.join(out,'identity-'+suite+'.json'),expected);
 let ok=false;try{const file=path.join(dir,'receipt.json'),st=fs.lstatSync(file);if(st.isSymbolicLink()||st.size>16384)throw Error();const saved=JSON.parse(fs.readFileSync(file));
  // The cache is merely an index. A matching filename/hash never establishes a pass.
  const [run,job]=await Promise.all([api('actions/runs/'+Number(saved.runId)+'/attempts/'+Number(saved.attempt)),api('actions/jobs/'+Number(saved.jobId))]);ok=validateReceipt(saved,expected,run,job,await loggedEvidenceKey(saved.jobId));
 }catch{}
 outputs({reused:String(ok),key:'fayo-evidence-v1-'+suite+'-'+key});write(path.join(out,'reuse-'+suite+'.json'),{reused:ok,key});return ok;
}
async function report(p,suite,result){
 const reused=JSON.parse(fs.readFileSync(path.join(out,'reuse-'+suite+'.json'),'utf8')).reused;
 const executions=fs.existsSync(path.join(out,'executions-'+suite+'.json'))?JSON.parse(fs.readFileSync(path.join(out,'executions-'+suite+'.json'))):[];
 const started=JSON.parse(fs.readFileSync(path.join(out,'started.json'))).at;
 const r={...p,suite,result,reused,executions,phaseElapsedMs:Date.now()-started,suiteReady:result==='success',mergeAllowed:false,mergeCondition:'Requires all canonical required checks, current base and this suite to succeed; a suite alone cannot authorize merge.',deployAllowed:false,
  stepOutcomes:Object.fromEntries(Object.entries(JSON.parse(process.env.FAYO_CI_STEPS_JSON||'{}')).map(([k,v])=>[k,v.outcome])),excluded:p.validationPhase==='draft-preflight'?['complete-acceptance-deferred-until-ready']:p.level==='L4'?[]:['full-account-security-suites','full-python-and-packaging','unaffected-browser-consumers'],
  exclusionReason:p.validationPhase==='draft-preflight'?'Draft commits are batched; ready_for_review triggers actual risk acceptance, with a separate evidence identity.':p.unexecutedReason,computeSavedMs:null,computeSavingsReason:'Requires paired same-resource job timing; no invented percentage.',evidenceScope:'isolated/offline-CI; not real market or production acceptance'};
 write(path.join(out,'report-'+suite+'.json'),r);
 if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,'\n## FAYO 智能验收 '+suite+'\n\n'+
  '| 字段 | 实际值 |\n|---|---|\n|源码|'+p.sourceSha+'|\n|风险|'+p.level+'|\n|变更 / 依赖消费者|'+p.changed.length+' / '+p.affected.length+'|\n|复用|'+reused+'|\n|结果|'+result+'|\n|耗时ms|'+r.phaseElapsedMs+'|\n|部署|需独立L4及签名/备份/回滚门禁，本报告不授权|\n\n详见上传的 JSON（实际命令、未执行原因、未知现场验收）。\n');
 if(result!=='success'||reused)return;
 try{const run=await api('actions/runs/'+process.env.GITHUB_RUN_ID),jobs=await api('actions/runs/'+process.env.GITHUB_RUN_ID+'/jobs?per_page=100');
  if(jobs.total_count>100)throw Error();const matches=jobs.jobs.filter(j=>j.name===(suite==='browser'?'visual-geometry':'verify'));if(matches.length!==1)throw Error();
  write(path.join(out,'cache-'+suite,'receipt.json'),{identity:identity(p,suite),result,runId:run.id,attempt:run.run_attempt,workflowPath:run.path,eventHeadSha:run.head_sha,jobId:matches[0].id,jobName:matches[0].name});
 }catch{/* No receipt is preferable to unprovable reuse. Tests remain valid. */}
}
function classifyFailure(code,signal,stderr){return signal||code===null?'infrastructure-or-timeout':/ENOSPC|EAI_AGAIN|ECONNRESET/.test(stderr||'')?'infrastructure-unconfirmed':'test-or-program-failure';}
function childEnvironment(){const env={...process.env};delete env.NODE_TEST_CONTEXT;
 const [major,minor]=process.versions.node.split('.').map(Number);if(major===22&&minor<12)env.NODE_OPTIONS=[env.NODE_OPTIONS,'--experimental-require-module'].filter(Boolean).join(' ');return env;}
function nodeRun(args,cwd=root){const at=Date.now(),r=cp.spawnSync(process.execPath,args,{cwd,encoding:'utf8',maxBuffer:16*1024*1024,timeout:600000,env:childEnvironment()});process.stdout.write(r.stdout||'');process.stderr.write(r.stderr||'');return {args,exitCode:r.status,signal:r.signal,durationMs:Date.now()-at,failure:r.status===0?null:classifyFailure(r.status,r.signal,r.stderr)};}
function targeted(p){changedDocs(p);const executions=[];if(p.tests.length&&p.tests[0]!=='*'){
 const tests=[...new Set([...p.tests,...(p.level==='L3'?['V6_BO/tests/market-feed-consensus.test.js','V6_BO/tests/paper-order-state-machine.test.js']:[])])];
 for(const f of tests)if(path.isAbsolute(f)||f.startsWith('--')||f.split(/[\\/]/).includes('..')||!fs.existsSync(path.join(root,f)))throw Error('invalid-selected-test');
 executions.push(nodeRun(['--test','--test-concurrency=2',...tests]));
 }
 write(path.join(out,'executions-backend.json'),executions);if(executions.some(x=>x.exitCode!==0))throw Error('targeted-suite-failed');}
function browserWorkerCount(requested=process.env.FAYO_CI_BROWSER_WORKERS,cores=os.availableParallelism(),memory=os.totalmem()){return requested==='2'&&cores>=4&&memory>=8*1024**3?2:1;}
function runBrowserChild(args,env,log){
 const fd=fs.openSync(log,'w');
 let child;
 try{
  child=cp.spawn(process.execPath,args,{cwd:path.join(root,'V6_BO'),env,stdio:['ignore',fd,fd]});
 }finally{
  // spawn duplicates the descriptor for the child.
  fs.closeSync(fd);
 }
 return new Promise(resolve=>{
  let killTimer,timedOut=false;
  const timer=setTimeout(()=>{
   timedOut=true;
   child.kill('SIGTERM');
   killTimer=setTimeout(()=>child.kill('SIGKILL'),5000);
  },600000);
  function finish(exitCode,signal){
   clearTimeout(timer);
   clearTimeout(killTimer);
   // Cleanup handlers can exit zero after a timeout. Preserve the actual
   // exit code and classify the missed deadline independently.
   const failure=timedOut?'timeout':exitCode===0?null:classifyFailure(exitCode,signal,'');
   resolve({exitCode,signal,failure});
  }
  child.once('error',()=>finish(null,null));
  child.once('close',finish);
 });
}
async function browserBatch(p){
 const all=JSON.parse(fs.readFileSync(path.join(__dirname,'browser-suites.json'))),selected=p.browsers.includes('*')?all:all.filter(args=>args.some(s=>p.browsers.includes('V6_BO/'+s)));
 const covered=new Set(selected.flat().map(s=>'V6_BO/'+s));
 if(p.browsers.some(f=>f==='*'?!selected.length:!covered.has(f)))throw Error('browser-consumer-not-mapped');
 const background=[],count=browserWorkerCount(),records=[],exclusive=count>1?selected.filter(args=>args.includes('scripts/fayo-session-paths-browser-check.js')):[],pending=selected.filter(args=>!exclusive.includes(args));let failed=false;
 const worker=async(initial=null)=>{const solo=Boolean(initial);while(initial||!solo&&pending.length){const args=initial||pending.shift();initial=null;
  if(count===1&&!solo&&args.includes('scripts/ui-unified-workspace-browser-check.js')){background.push(worker(args));continue;}
  const id=hash(args).slice(0,12),log=path.join(out,'browser-'+id+'.log'),at=Date.now(),env=childEnvironment();
  for(const [k,v]of Object.entries(env))if(/(?:QA_DIR|_OUTPUT)$/.test(k)&&v){env[k]=k.endsWith('_OUTPUT')?path.join(path.dirname(v),id,path.basename(v)):path.join(v,id);fs.mkdirSync(k.endsWith('_OUTPUT')?path.dirname(env[k]):env[k],{recursive:true});}
  const outcome=await runBrowserChild(args,env,log);
  const r={args,...outcome,durationMs:Date.now()-at,log:path.basename(log)};
  records.push(r);
  if(r.failure){failed=true;process.stderr.write(fs.readFileSync(log,'utf8').slice(-12000));}
 }};
 await Promise.all(Array.from({length:count},()=>worker()));await Promise.all(background);pending.push(...exclusive);await worker();write(path.join(out,'executions-browser.json'),records);if(failed)throw Error('browser-batch-failed');
}
async function main(){fs.mkdirSync(out,{recursive:true});const cmd=process.argv[2],suite=process.argv[3]||'backend';
 if(cmd==='plan'){
  const event=process.env.GITHUB_EVENT_PATH?JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH)):{};
  let base=event.pull_request?.base?.sha||event.before;
  const full=process.env.GITHUB_EVENT_NAME==='workflow_dispatch'||process.env.GITHUB_EVENT_NAME==='schedule';
  let fallbackFull=false;
  if(!/^[a-f0-9]{40}$/.test(base||'')||/^0+$/.test(base)){fallbackFull=true;base=git(root,'cat-file','-p','HEAD').match(/^parent ([a-f0-9]{40})$/m)?.[1]||git(root,'rev-parse','HEAD').trim();}
  try{git(root,'cat-file','-e',base+'^{commit}');}catch{cp.execFileSync('git',['fetch','--no-tags','--depth=1','origin',base],{cwd:root,stdio:'inherit'});}
  const p={...plan(root,{base,forceFull:full||fallbackFull}),validationPhase:event.pull_request?.draft?'draft-preflight':'acceptance'};write(planFile,p);write(path.join(out,'started.json'),{at:Date.now()});outputs({level:p.level,clockSensitive:p.clockSensitive||false,phase:p.validationPhase,browsers:String(p.browsers.length>0&&p.validationPhase==='acceptance')});console.log(JSON.stringify(p));return;
 }
 const p=readPlan();
 if(cmd==='draft'){changedDocs(p);const r=nodeRun(['--test','V6_BO/tests/ci-smart-impact.test.js','V6_BO/tests/ci-smart-runtime.test.js','V6_BO/tests/ci-smart-acceptance.test.js','V6_BO/tests/fayo-integration-gates.test.js','V6_BO/tests/commit-check-triggers.test.js']);write(path.join(out,'executions-backend.json'),[r]);if(r.exitCode!==0)throw Error('draft-policy-preflight-failed');return;}
 if(cmd==='push-report'){
  write(path.join(out,'report-push.json'),{...p,result:process.env.FAYO_SMOKE_RESULT||'unknown',actualExecuted:['syntax: server/bootstrap/app/web-build','node:test commit-check-triggers, market-feed-consensus, paper-order-state-machine'],mergeAllowed:false,deployAllowed:false,deferred:'Canonical PR acceptance or explicit L4 workflow required; push smoke is not full validation.',computeSavedMs:null});return;
 }
 if(cmd==='targeted')return targeted(p);
 if(cmd==='browser')return browserBatch(p);
 if(cmd==='reuse')return reuse(p,suite);
 if(cmd==='key'&&suite==='backend')require('./release-compatibility.cjs').verify(root,p);
 if(cmd==='key'){const id=identity(p,suite);console.log('FAYO_EVIDENCE_KEY='+hash(id));outputs({key:'fayo-evidence-v1-'+suite+'-'+hash(id)});return;}
 if(cmd==='report')return report(p,suite,process.argv[4]||'failure');
 throw Error('unknown-CI-command');
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={validateReceipt,identity,classifyFailure,changedDocs,browserBatch,firstLoggedKey,browserWorkerCount};
