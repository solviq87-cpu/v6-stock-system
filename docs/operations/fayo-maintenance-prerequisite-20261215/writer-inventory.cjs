'use strict';
// Read-only local maintenance evidence. Never sends signals, invokes a service manager,
// reads environment values, or creates a network endpoint.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
const inside=(root,p)=>p===root||p.startsWith(root+path.sep);
function processIdentity(proc,pid){
 const base=path.join(proc,String(pid)),raw=fs.readFileSync(path.join(base,'stat'),'utf8');
 const end=raw.lastIndexOf(')');if(end<0)throw Error('INVALID_PROC_STAT');
 const f=raw.slice(end+2).trim().split(/\s+/);if(!/^\d+$/.test(f[19]||''))throw Error('INVALID_START_TICKS');
 return {pid,ppid:Number(f[1]),startTicks:f[19]};
}
function inventory({proc='/proc',root='/workspace/v6-fayo',excludePid=process.pid,maxProcesses=100000,deadlineMs=15000}={}){
 root=fs.realpathSync(root);const started=process.hrtime.bigint(),deadline=started+BigInt(deadlineMs)*1000000n;
 const errors=[],candidates=[],all=[],globalMatches=[];
 const enumerate=()=>fs.readdirSync(proc).filter(s=>/^\d+$/.test(s)).map(Number).filter(p=>p!==excludePid).sort((a,b)=>a-b);
 const pids=enumerate();
 if(pids.length>maxProcesses)throw Error('PROCESS_LIMIT');
 for(const pid of pids){
  if(pid===excludePid)continue;
  if(process.hrtime.bigint()>deadline)throw Error('OBSERVATION_DEADLINE');
  const base=path.join(proc,String(pid));
  try{
   const before=processIdentity(proc,pid),raw=fs.readFileSync(path.join(base,'cmdline')),args=raw.toString('utf8').split('\0').filter(Boolean);
   if(!args.length)continue;
   const cwd=fs.realpathSync(path.join(base,'cwd')),exe=fs.realpathSync(path.join(base,'exe'));
   const literalServer=args.length===2&&args[0]==='node'&&args[1]==='server.js';
   const business=literalServer&&cwd===root&&path.basename(exe)==='node';
   const roles=[];
   if(business)roles.push('business');
   if(inside(root,cwd))roles.push('production-cwd');
   if(args.some(a=>a.startsWith(root+path.sep)))roles.push('production-command-reference');
   if(args.some(a=>/(?:^|\/)deploy-gateway\/guardian\.js$/.test(a)))roles.push('guardian');
   if(args.some(a=>/tunnel-ssh\.sh$|localhost\.run/.test(a)))roles.push('tunnel-candidate');
   if(path.basename(exe).includes('supervisor')||args.some(a=>/\/supervisord$/.test(a)))roles.push('platform-service-manager-review-only');
   const writable=[];
   for(const fd of fs.readdirSync(path.join(base,'fd'))){
    if(!/^\d+$/.test(fd))continue;
    try{
     const info=fs.readFileSync(path.join(base,'fdinfo',fd),'utf8'),m=info.match(/^flags:\s*([0-7]+)$/m);
     if(!m)throw Error('FD_FLAGS_UNAVAILABLE');
     if((BigInt('0o'+m[1])&3n)===0n)continue;
     const link=fs.readlinkSync(path.join(base,'fd',fd)),deleted=link.endsWith(' (deleted)'),target=deleted?link.slice(0,-10):link;
     if(!path.isAbsolute(target)||!inside(root,target))continue;
     const relative=path.relative(root,target)||'.';
     writable.push({fd:Number(fd),path:relative,pathSha256:sha(relative),deleted,access:(BigInt('0o'+m[1])&3n)===1n?'write-only':'read-write'});
    }catch(e){errors.push({pid,stage:'fd',code:e.code||'FD_UNVERIFIED'});}
   }
   const after=processIdentity(proc,pid);
   if(before.startTicks!==after.startTicks||before.ppid!==after.ppid||fs.realpathSync(path.join(base,'cwd'))!==cwd||fs.realpathSync(path.join(base,'exe'))!==exe||!fs.readFileSync(path.join(base,'cmdline')).equals(raw))throw Error('PROCESS_IDENTITY_CHANGED');
   const threadCount=fs.readdirSync(path.join(base,'task')).filter(s=>/^\d+$/.test(s)).length;
   const r={...before,commandSha256:sha(raw),executable:exe,executablePathSha256:sha(exe),cwd,cwdMatchesProduction:cwd===root,threadCount,roles,writable};
   all.push(r);if(literalServer)globalMatches.push({pid,startTicks:r.startTicks,cwdMatchesProduction:r.cwdMatchesProduction});
   if(roles.length||writable.length)candidates.push(r);
  }catch(e){errors.push({pid,stage:'process',code:e.code||e.message||'UNVERIFIED'});}
 }
 // Children may have changed cwd and have no currently open production file.
 const scoped=new Set(candidates.filter(r=>!r.roles.includes('platform-service-manager-review-only')).map(r=>r.pid));
 let changed=true;while(changed){changed=false;for(const r of all)if(scoped.has(r.ppid)&&!scoped.has(r.pid)){scoped.add(r.pid);r.roles.push('descendant-of-scoped-process');if(!candidates.includes(r))candidates.push(r);changed=true;}}
 candidates.sort((a,b)=>a.pid-b.pid);
 for(const row of candidates){
  try{const final=processIdentity(proc,row.pid);if(final.startTicks!==row.startTicks||final.ppid!==row.ppid)throw Error('PROCESS_IDENTITY_CHANGED');}
  catch(e){errors.push({pid:row.pid,stage:'final-process-identity',code:e.code||e.message||'UNVERIFIED'});}
 }
 const afterPids=enumerate(),beforeSet=new Set(pids),afterSet=new Set(afterPids);
 const processSetChanges={started:afterPids.filter(p=>!beforeSet.has(p)),exited:pids.filter(p=>!afterSet.has(p))};
 const processSetStable=processSetChanges.started.length===0&&processSetChanges.exited.length===0;
 const publicRows=candidates.map(({cwd,executable,writable,...r})=>({...r,executableName:path.basename(executable),cwdSha256:sha(cwd),writable:writable.map(({path,...v})=>v)}));
 return {privateRecord:{root,processes:candidates},publicRecord:{schemaVersion:1,status:'inspection_only',asOf:new Date().toISOString(),visibleProcesses:pids.length,observedScopedProcesses:publicRows,guardianLiteralServerMatches:globalMatches,observationErrors:errors,processSetChanges,processSetStable,scanComplete:errors.length===0&&processSetStable,quiescenceCertified:false,futureWritersCertified:false,signalsSent:0,servicesChanged:0,environmentValuesRead:false,note:'Open writable descriptors and process ownership are observations, not proof of drained work or exclusive future writing. Kernel threads, remote writers and namespaced processes may not be visible. Never stop a platform service manager. This tool cannot authorize maintenance.',elapsedMs:Number(process.hrtime.bigint()-started)/1e6}};
}
function main(){
 if(process.argv.length!==2)throw Error('This inspection tool accepts no production control arguments');
 const root='/workspace/v6-fayo',out='/workspace/fayo-maintenance-prerequisite-evidence';
 if(fs.realpathSync(root)!==root)throw Error('PRODUCTION_ROOT_IDENTITY_CHANGED');
 fs.mkdirSync(out,{recursive:true,mode:0o700});const stat=fs.lstatSync(out);
 if(!stat.isDirectory()||stat.isSymbolicLink()||(stat.mode&0o077)!==0)throw Error('PRIVATE_EVIDENCE_DIRECTORY_REQUIRED');
 const result=inventory({root}),stamp=Date.now()+'-'+crypto.randomBytes(4).toString('hex');
 const privatePath=path.join(out,stamp+'-private.json'),publicPath=path.join(out,stamp+'-redacted.json');
 const privateBytes=Buffer.from(JSON.stringify(result.privateRecord,null,2)+'\n');
 fs.writeFileSync(privatePath,privateBytes,{mode:0o600,flag:'wx'});
 const publicRecord={...result.publicRecord,privateEvidenceSha256:sha(privateBytes)};
 const bytes=Buffer.from(JSON.stringify(publicRecord,null,2)+'\n');fs.writeFileSync(publicPath,bytes,{mode:0o600,flag:'wx'});
 console.log(JSON.stringify({redactedReceipt:publicPath,sha256:sha(bytes),...publicRecord},null,2));
}
module.exports={inventory,processIdentity};
if(require.main===module){try{main();}catch(e){console.error(JSON.stringify({status:'inspection_failed',code:e.code||e.message,signalsSent:0,servicesChanged:0}));process.exitCode=1;}}
