'use strict';
// Small isolated CLI fault controls, never provider data or market performance.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync,execFileSync}=require('node:child_process'),crypto=require('node:crypto');
const script=path.resolve(__dirname,'../scripts/unified-strategy-project.js');
const MAX_BYTES=30*1024*1024;
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-research-input-bounds-'));fs.chmodSync(dir,0o700);
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const dates=Array.from({length:44},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));
 const history={source:'fixture',asOf:dates.at(-1),stocks:[{code:'600001',bars:dates.map((date,i)=>({date,open:10+i*.01,close:10+i*.01,high:10.5+i*.01,low:9.5+i*.01,volume:100000}))}]};
 const files=['history','snapshots','python-evidence'].map(n=>path.join(dir,n+'.json'));
 const payloads=[{...history,note:'隔离研究输入'},{note:'合法冻结快照'},{note:'合法研究证据'}];for(let i=0;i<files.length;i++)fs.writeFileSync(files[i],JSON.stringify(payloads[i]),{mode:0o600});
 const noEgress=path.join(dir,'no-egress.cjs');
 fs.writeFileSync(noEgress,"'use strict';const deny=()=>{throw Error('synthetic CLI attempted network I/O');};for(const name of ['node:http','node:https']){const m=require(name);m.request=deny;m.get=deny;}require('node:net').Socket.prototype.connect=deny;require('node:tls').connect=deny;global.fetch=deny;",{mode:0o600});
 const root=path.join(dir,'research'),config=path.join(dir,'experiment.json');
 fs.writeFileSync(config,JSON.stringify({root,experimentId:'input_bounds',seed:0,action:'pause'}),{mode:0o600});
 return {dir,files,payloads,root,config,noEgress};
}
function invoke(f,{preload,timeout=5000}={}){
 return spawnSync(process.execPath,['--require',f.noEgress,...(preload?['--require',preload]:[]),script,...f.files,'--experiment-config',f.config],{encoding:'utf8',timeout,maxBuffer:2*1024*1024,env:{...process.env,V6_OPTIONAL_RESEARCH_FILE:''}});
}
function rejected(f,r,reason){
 assert.equal(r.error,undefined,'CLI must reject instead of blocking until killed');
 assert.equal(r.status,1,r.stderr);
 assert.match(r.stderr,reason);
 assert.equal(fs.existsSync(f.root),false,'input failure must precede experiment registration');
}
function fault(f,index,kind){
 const preload=path.join(f.dir,'fault.cjs'),target=f.files[index];
 fs.writeFileSync(preload,`'use strict';const fs=require('node:fs'),path=require('node:path');const target=${JSON.stringify(target)};let changed=false;
 function trigger(file){if(changed||typeof file!=='string'||path.resolve(file)!==target)return;changed=true;
 ${kind==='growth'?"fs.appendFileSync(target,' ');":"fs.copyFileSync(target,target+'.replacement');fs.renameSync(target+'.replacement',target);"}}
 const originalRead=fs.readFileSync,originalOpen=fs.openSync;
 fs.readFileSync=function(file,...args){trigger(file);return originalRead.call(this,file,...args);};
 fs.openSync=function(file,...args){trigger(file);return originalOpen.call(this,file,...args);};
 `,{mode:0o600});
 return preload;
}
test('legal UTF8 inputs run the original CLI without changing input bytes or parsed identities',t=>{
 const f=fixture(t),sizes=f.files.map(file=>fs.statSync(file).size),before=f.files.map(file=>fs.readFileSync(file));
 assert.ok(sizes.every(size=>size<8192));
 const r=invoke(f);assert.equal(r.error,undefined);assert.equal(r.status,0,r.stderr);
 const result=JSON.parse(r.stdout);assert.equal(result.experiment.state,'paused-before-replay');
 assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);
 assert.deepEqual(f.files.map(file=>fs.readFileSync(file)),before);
 const records=fs.readdirSync(f.root).filter(n=>/^\d{6}\.json$/.test(n));assert.equal(records.length,2);
 const registration=JSON.parse(fs.readFileSync(path.join(f.root,records[0]),'utf8'));
 for(const [i,key] of ['history','snapshots','pythonEvidence'].entries())assert.equal(registration.data.inputFingerprints[key],crypto.createHash('sha256').update(JSON.stringify(f.payloads[i])).digest('hex'));
});
test('exactly 30MiB of valid JSON bytes is admitted without truncating or altering content',t=>{
 const f=fixture(t),file=f.files[1],before=fs.readFileSync(file);
 fs.appendFileSync(file,Buffer.alloc(MAX_BYTES-before.length,0x20));
 const r=invoke(f);assert.equal(r.error,undefined);assert.equal(r.status,0,r.stderr);
 assert.equal(JSON.parse(r.stdout).experiment.state,'paused-before-replay');
 assert.equal(fs.statSync(file).size,MAX_BYTES);assert.ok(fs.readFileSync(file).subarray(0,before.length).equals(before));
});
for(let index=0;index<3;index++){
 const label=['history','snapshots','python evidence'][index];
 test(label+' refuses a FIFO without opening or registering an experiment',t=>{
  const f=fixture(t);fs.unlinkSync(f.files[index]);execFileSync('mkfifo',[f.files[index]]);
  rejected(f,invoke(f,{timeout:2000}),/普通JSON|普通.*JSON|有界普通JSON/);
 });
 test(label+' refuses bytes beyond 30MiB before parsing or registering',t=>{
  const f=fixture(t),fd=fs.openSync(f.files[index],'w');fs.ftruncateSync(fd,MAX_BYTES+1);fs.closeSync(fd);
  rejected(f,invoke(f),/30MiB/);
 });
 test(label+' rejects invalid UTF8 rather than silently freezing replacement characters',t=>{
  const f=fixture(t),payload=JSON.stringify({...f.payloads[index],ignoredPadding:'BAD_UTF8'}),needle=Buffer.from('BAD_UTF8'),raw=Buffer.from(payload),offset=raw.indexOf(needle);
  raw[offset]=0xff;fs.writeFileSync(f.files[index],raw);
  rejected(f,invoke(f),/有效UTF-8/);
 });
 for(const kind of ['growth','replacement'])test(label+' rejects '+kind+' between validation and opening',t=>{
  const f=fixture(t);rejected(f,invoke(f,{preload:fault(f,index,kind)}),/变化|修改/);
 });
}
