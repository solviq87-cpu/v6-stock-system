'use strict';
// Linux-only evidence harness. Pin local Git objects, omit unrelated files and tests,
// disallow remote acquisition and use only an offline npm cache. Does not call update().
const cp=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),os=require('node:os');
const [,,controls,repo,mode]=process.argv;
const sha=fs.readFileSync(path.join(__dirname,'baseline'),'utf8').trim();
const work=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-prepare-'));
const spawn=cp.spawnSync;
const log=(obj)=>console.log(JSON.stringify(obj));
const sparse=[
 '/V6_BO/*.js','/V6_BO/package.json','/V6_BO/package-lock.json','/V6_BO/themeMap.json',
 '/V6_BO/requirements*.txt','/V6_BO/deploy/windows-host/','/V6_BO/scripts/','/V6_BO/strategies/',
 '/V6_BO/config/','/V6_BO/public/','/V6_BO/src/','/V6_BO/tools/','/V6_BO/third_party/',
 '/.github/workflows/','/.github/rulesets/','/scripts/ci/browser-suites.json',
 '/V6_BO/tests/full-server-isolated-smoke.js','/V6_BO/tests/windows-update-resources.test.js',
 '/V6_BO/tests/windows-host-safe-update.test.js','/V6_BO/tests/windows-host-update-watcher.test.js',
 '/V6_BO/tests/windows-restricted-assets.test.js','/V6_BO/tests/access-receipts.test.mjs'
];
const git=(args,opts={})=>{
 const result=spawn('git',args,{encoding:'utf8',...opts});
 assert.equal(result.status,0,result.stderr);
 return result;
};
const localObjects=git(['-C',repo,'rev-parse','--path-format=absolute','--git-path','objects']).stdout.trim();
log({sha,node:process.version,mode,sparse,network:'No GitHub, npm offline only; loopback HTTP. Limited test selection is not full CI.'});
cp.spawnSync=function(command,args,opts){
 if(command==='git'&&args[2]==='fetch'){
  assert.equal(args.at(-1),sha);
  const bare=args[1];
  fs.writeFileSync(path.join(bare,'objects/info/alternates'),localObjects+'\n');
  git(['-C',bare,'update-ref','refs/heads/offline',sha],opts);
  log({localGit:'Using existing local object database and a disposable bare repo instead of GitHub'});
  return git(['-C',bare,'fetch','--no-tags','.','refs/heads/offline'],opts);
 }
 if(command==='git'&&args[2]==='worktree'){
  const target=args.at(-2);
  git([...args.slice(0,-2),'--no-checkout',...args.slice(-2)],opts);
  git(['-C',target,'sparse-checkout','set','--no-cone','--stdin'],{...opts,input:sparse.join('\n')+'\n'});
  const result=git(['-C',target,'checkout','--detach',sha],opts);
  assert.equal(fs.existsSync(path.join(target,'V6_BO/node_modules')),false);
  return result;
 }
 if(command==='npm'){
  assert.equal(opts.cwd,path.join(work,'source','V6_BO'));
  assert.equal(opts.env.HOME,path.join(work,'synthetic-home'));
  opts={...opts,env:{...opts.env,npm_config_offline:'true',npm_config_cache:mode==='empty'?path.join(work,'empty-cache'):process.env.FAYO_PROBE_CACHE}};
 }
 const result=spawn(command,args,opts);
 if(command==='npm'||command==='python3'||args.includes('tests/full-server-isolated-smoke.js')){
  log({command:command==='npm'?'npm '+args.join(' '):args[0],status:result.status});
  if(result.stdout)process.stdout.write(result.stdout);
  if(result.stderr)process.stderr.write(result.stderr);
 }
 if(command==='npm'&&args[0]==='ci'&&result.status===0){
  const pinned=require(path.join(opts.cwd,'package-lock.json')).packages['node_modules/typescript'].version;
  const ts=require(path.join(opts.cwd,'node_modules/typescript'));
  assert.equal(ts.version,pinned);
  const sdk=fs.existsSync(path.join(opts.cwd,'node_modules/@tencent-ai/workbuddy-cloud-sdk'));
  assert.equal(sdk,false);
  log({pinned,installed:ts.version,optionalSdkInstalled:sdk});
 }
 return result;
};
const updater=require(path.resolve(controls,'V6_BO/deploy/windows-host/safe-updater'));
(async()=>{
 try{
  const result=await updater.prepareCandidate({sha},work,{stagingPort:39874});
  log({packageHash:result.packageHash,testSubset:result.tests,skipped:result.skipped,sourceSha:result.manifest.sourceSha,files:result.manifest.files.length,prepared:true,apply:false});
  assert.equal(mode,'fixed');
 }catch(e){
  log({code:e.code,prepared:false,apply:false});
  assert.equal(e.code,mode==='empty'?'candidate-dependencies-failed':mode==='base'?'candidate-tests-failed':'expected-success');
 }finally{
  fs.rmSync(work,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
