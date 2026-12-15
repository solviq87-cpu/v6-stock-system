'use strict';
// WorkBuddy independent maintenance terminal only. Metadata reads, no business calls.
// Write evidence outside the production root so this observer cannot change its input.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root='/workspace/v6-fayo',out='/workspace/fayo-two-blockers-evidence';
const mode=process.argv[2],started=Date.now();
if(!['before','after'].includes(mode))throw Error('Use before or after');
if(fs.realpathSync(root)!==root)throw Error('Production root identity differs');
fs.mkdirSync(out,{recursive:true,mode:0o700});
const outStat=fs.lstatSync(out);
if(!outStat.isDirectory()||outStat.isSymbolicLink()||(outStat.mode&0o077)!==0)throw Error('Evidence directory must be private');
const rows=[];
function walk(file,relative){
 if(rows.length>=100000||Date.now()-started>15000)throw Error('Metadata observation exceeded its bound');
 const s=fs.lstatSync(file,{bigint:true});
 const kind=s.isDirectory()?'directory':s.isFile()?'file':s.isSymbolicLink()?'symlink':'other';
 rows.push({path:relative||'.',kind,identity:[s.dev,s.ino,s.mode,s.size,s.mtimeNs,s.ctimeNs].map(String).join(':')});
 if(kind==='directory')for(const child of fs.readdirSync(file).sort()){
  if(!relative&&['node_modules','.git'].includes(child))continue;
  walk(path.join(file,child),relative?relative+'/'+child:child);
 }
}
walk(root,'');rows.sort((a,b)=>a.path.localeCompare(b.path));
const privateFile=path.join(out,mode+'.json');
fs.writeFileSync(privateFile,JSON.stringify({startedAt:new Date(started).toISOString(),finishedAt:new Date().toISOString(),rows}),{mode:0o600,flag:'wx'});
if(mode==='after'){
 const saved=fs.lstatSync(path.join(out,'before.json'));
 if(!saved.isFile()||saved.isSymbolicLink()||(saved.mode&0o077)!==0)throw Error('Unsafe baseline evidence');
 const previous=JSON.parse(fs.readFileSync(path.join(out,'before.json'),'utf8'));
 const prior=new Map(previous.rows.map(r=>[r.path,r])),next=new Map(rows.map(r=>[r.path,r]));
 const changes=[];
 for(const name of [...new Set([...prior.keys(),...next.keys()])].sort()){
  const a=prior.get(name),b=next.get(name);
  if(a?.identity===b?.identity&&a?.kind===b?.kind)continue;
  const category=name==='data/market-recovery-public.json'?'market-recovery':name==='data/shortline-research/research.json'?'research-archive':name.startsWith('deploy-gateway/')?'gateway':name.startsWith('data/')?'other-data':name.endsWith('.log')?'log':'other';
  changes.push({pathSha256:crypto.createHash('sha256').update(name).digest('hex'),category,change:!a?'added':!b?'removed':'changed',kind:(b||a).kind});
 }
 // Raw paths remain only in the private local snapshots. No file bodies are read.
 console.log(JSON.stringify({scope:'production-root-metadata-excluding-node_modules-and-git',beforeCount:previous.rows.length,afterCount:rows.length,changed:changes,elapsedMs:Date.now()-started,applicationTransactionSnapshot:false,backupCertified:false},null,2));
}else console.log(JSON.stringify({savedPrivateBaseline:true,entries:rows.length,elapsedMs:Date.now()-started}));
