'use strict';
// Run against fresh localhost owner sandbox. Uses native HTTP handlers and previously received source bytes only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),z=require('node:zlib'),http=require('node:http'),net=require('node:net'),os=require('node:os'),{spawn}=require('node:child_process');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-learning-'));
const source=process.cwd(),out=process.argv[2];
const req=require('node:module').createRequire(path.join(source,'server.js'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise((resolve,reject)=>{const s=net.createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
const D=process.env.FAYO_PRIVATE;
const data=JSON.parse(z.gunzipSync(fs.readFileSync(path.join(D,'extended.json.gz'))));
const sourceMismatches=JSON.parse(fs.readFileSync(path.join(D,'scan-panel-mismatches.json')));
const sourceHashes=Object.fromEntries(['src/strategy/a-share-patterns.js','server.js'].map(k=>[k,sha(fs.readFileSync(k))]));
const result={sourceHashes,witnesses:[],statuses:{},nonOwner:0};
const owner=crypto.randomBytes(32).toString('hex');
let server,port,log='';
const request=(name,api='/api/learn-status',body)=>new Promise((resolve,reject)=>{
 const q=body===undefined?'':JSON.stringify(body);
 const request=http.request({hostname:'127.0.0.1',port,path:api,method:body?'POST':'GET',headers:{Authorization:'Bearer '+owner,...(body?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(q)}:{})},timeout:25000},res=>{
   let all='';res.on('data',b=>all+=b);res.on('end',()=>{try{
    assert(!all.includes(owner));
    const r={api,method:body?'POST':'GET',requestSha256:sha(q),status:res.statusCode,cache:res.headers['cache-control'],responseSha256:sha(all),response:JSON.parse(all)};
    if(name)result.raw[name]=r;resolve(r);
   }catch(e){reject(e);}});
 });
 request.on('error',reject);request.on('timeout',()=>request.destroy(new Error('Local HTTP timeout')));request.end(q);
});
const stop=async()=>{if(server&&server.exitCode===null&&server.signalCode===null){const done=new Promise(r=>server.once('exit',r));server.kill('SIGKILL');await done;}};
async function start(){
 port=await freePort();server=spawn(process.execPath,['--require',path.join(tmp,'offline.cjs'),'server.js'],{cwd:tmp,env:{PORT:String(port),HOST:'127.0.0.1',QD_CLOUD:'1',V6_ISOLATED_BOOT_SMOKE:'1',HOME:tmp,TZ:'Asia/Shanghai',PATH:process.env.PATH,LANG:'C.UTF-8',TMPDIR:tmp},stdio:['ignore','pipe','pipe']});
 server.stdout.on('data',b=>log+=b);server.stderr.on('data',b=>log+=b);
 for(let i=0;i<200;i++){
  if(server.exitCode!==null)throw Error('isolated sandbox exited');
  try{if((await request(null)).response.ok)return;}catch{}await pause(40);
 }
 throw Error('Owner sandbox failed to start');
}
const save=(f,obj)=>fs.writeFileSync(path.join(tmp,f),JSON.stringify(obj));
(async()=>{
 try{
  for(const p of ['src','scripts','strategies','public','config','package.json'])fs.cpSync(path.join(source,p),path.join(tmp,p),{recursive:true});
  for(const f of fs.readdirSync(source))if(f.endsWith('.js'))fs.copyFileSync(path.join(source,f),path.join(tmp,f));
  const salt=crypto.randomBytes(16).toString('hex');
  save('access.json',{salt,hash:crypto.scryptSync(crypto.randomBytes(24),salt,32).toString('hex'),devices:{[sha(owner)]:{role:'edit',ts:Date.now()}}});
  fs.writeFileSync(path.join(tmp,'offline.cjs'),`const deny=()=>{require('node:fs').appendFileSync('denied','blocked\\n');throw Error('network disabled')};
for(const n of ['node:http','node:https'])require(n).get=require(n).request=deny;
global.fetch=deny;require('node:net').Socket.prototype.connect=deny;require('node:dgram').createSocket=deny;`);
  await start();
  const byDate=Object.fromEntries(data.calendar.map(day=>{
    const m=data.sources.filter(x=>x.name.startsWith('quotes')&&x.name.slice(6,16)<=day&&x.name.slice(16,26)>=day);
    assert.equal(m.length,1);return [day,Date.parse(m[0].knownAt)];
  }));
  const order=sourceMismatches.filter(r=>r.n>=27);
  for(const r of order){
    const code=r.symbol,last=data.calendar.indexOf(r.day),start=last-r.n+1,dates=data.calendar.slice(start,last+1);
    const rows=data.prices[code].slice(start,last+1).map((a,j)=>{
     const [name,pre,open,high,low,close,pct,volume,amount]=a,date=dates[j],knownAt=byDate[date];
     return {code,date,name,prevClose:pre/100,open:open/100,high:high/100,low:low/100,close:close/100,pct:pct/100,volume,amount,knownAt,firstObservedAt:knownAt,complete:true,priceBasis:'unadjusted'};
    });
    const f={symbol:code,name:rows.at(-1).name,bars:rows,feed:{source:'imported',timestamp:Math.max(...rows.map(q=>q.knownAt))},priceBasis:'unadjusted'};
    const p={stocks:[f],priceBasis:'unadjusted',tradingDates:dates};
    const q=await request(null,'/api/research/scan',p);
    result.statuses[q.status]=(result.statuses[q.status]??0)+1;
    const it=q.response.result?.items?.[0],check=it?.patterns?.checks?.find(s=>s.id===r.id);
    result.witnesses.push({symbol:code,day:r.day,id:r.id,expected:r.expected,prior:r.actual,request:q.requestSha256,response:q.responseSha256,status:q.status,
      verified:it?.patternDate===r.day&&it?.symbol===code&&it?.quality?.historical===true&&it?.quality?.source==='imported'&&it?.quality?.simulated===false,detected:({matched:'p',not_matched:'f',insufficient_data:'?'})[check?.status]??null,error:q.response.error||null});
  }
  result.deniedAttempts=fs.existsSync(path.join(tmp,'denied'))?fs.readFileSync(path.join(tmp,'denied'),'utf8').trim().split('\n').length:0;
  result.matchedOriginal=result.witnesses.filter(w=>w.verified&&w.detected===w.prior).length;
  result.matchedExpected=result.witnesses.filter(w=>w.verified&&w.detected===w.expected).length;
  console.log({attempts:result.witnesses.length,statuses:result.statuses,original:result.matchedOriginal,expected:result.matchedExpected,denied:result.deniedAttempts,example:result.witnesses[0]});
  fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n');
 }finally{await stop();fs.rmSync(tmp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
