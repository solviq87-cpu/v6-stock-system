'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict'),os=require('node:os');
const base=path.resolve(process.env.REVIEW_ROOT||'base/V6_BO');
const budgetFile=path.join(base,'src/core/hithink-free-budget');
const {reserveHithinkDispatch}=require(budgetFile);
const now=Date.parse('2026-12-24T09:27:18+08:00');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'concurrent-grants-'));
const code='600519',scopes=['prices','auction','history'];
const grant={schemaVersion:1,zeroCostOnly:true,validFrom:now-1000,validUntil:now+30000,maxRequests:1,remainingRequests:1,scopes,codes:[code],last:{}};
const fresh=()=>{const p=path.join(fs.mkdtempSync(path.join(root,'g-')),'grant.json');fs.writeFileSync(p,JSON.stringify(grant),{mode:0o600});return p};
const read=p=>JSON.parse(fs.readFileSync(p));
const release=()=>new Promise(r=>setImmediate(r));
async function compete(file,scope,go){
 const js=`
 const {reserveHithinkDispatch}=require(process.argv[1]),fs=require('node:fs');
 const [file,scope,go,now,code]=process.argv.slice(2);
 const limit=Date.now()+5000;
 fs.writeFileSync(file+'.'+scope,'');
 while(!fs.existsSync(go)&&Date.now()<limit)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,3);
 if(!fs.existsSync(go))throw Error('no barrier');
 const ticket=reserveHithinkDispatch(file,Number(now),scope,[code]);
 const first=!!ticket&&ticket(()=>Number(now)),second=!!ticket&&ticket(()=>Number(now));
 console.log(JSON.stringify({scope,first,second}));
 `;
 return JSON.parse((await require('node:util').promisify(cp.execFile)(process.execPath,['-e',js,budgetFile,file,scope,go,String(now),code],{timeout:10000})).stdout);
}
(async()=>{
 const file=fresh(),go=file+'.go';
 const tasks=scopes.map(s=>compete(file,s,go));
 const limit=Date.now()+4500;
 while(!scopes.every(s=>fs.existsSync(file+'.'+s))&&Date.now()<limit)await new Promise(r=>setTimeout(r,5));
 fs.writeFileSync(go,'');
 const out=await Promise.all(tasks);
 assert.equal(out.filter(x=>x.first).length,1);assert.equal(out.filter(x=>x.second).length,0);
 assert.equal(read(file).remainingRequests,0);
 assert.deepEqual(Object.keys(read(file).last),[out.find(q=>q.first).scope+':'+code]);
 console.log(JSON.stringify({case:'three-processes-one-allowance',contenders:out.length,winners:1,reused:0,remaining:0}));
 for(const scope of scopes){
  for(const action of ['identical-new-file','different-same-file','ticket-expired']){
   const f=fresh(),ticket=reserveHithinkDispatch(f,now,scope,[code]);assert.equal(typeof ticket,'function');
   const original=fs.statSync(f).ino,raw=fs.readFileSync(f);
   cp.execFileSync(process.execPath,['-e',`
    const fs=require('node:fs'),[f,mode]=process.argv.slice(1);const data=fs.readFileSync(f);
    if(mode==='identical-new-file'){fs.writeFileSync(f+'.next',data,{mode:0o600});fs.renameSync(f+'.next',f);}
    if(mode==='different-same-file')fs.appendFileSync(f,' ');
   `,f,action]);
   const first=ticket(()=>action==='ticket-expired'?grant.validUntil:now);
   assert.equal(first,false);
   const newInode=fs.statSync(f).ino!==original;
   assert.equal(newInode,action==='identical-new-file');
   assert.equal(fs.readFileSync(f).equals(raw),action!=='different-same-file');
   if(action==='different-same-file')fs.writeFileSync(f,raw);
   assert.equal(ticket(()=>now),false);
   assert.equal(read(f).remainingRequests,0);
   console.log(JSON.stringify({scope,case:action,allowed:false,usedAgain:false,remaining:0}));
  }
 }
})().finally(()=>fs.rmSync(root,{recursive:true,force:true}));
