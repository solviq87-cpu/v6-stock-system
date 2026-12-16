// Run in the backend checkout with Node 22+, supplying a local copy of the frozen HTML.
// All writes are restricted to a disposable, network-denied fixture. No sends.
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {createFixture}=require(process.cwd()+'/V6_BO/tests/helpers/v6-studio-fixture');
const ui=fs.readFileSync(process.argv[2],'utf8');
const hash=crypto.createHash('sha256').update(ui).digest('hex');
assert.equal(hash,'8111922bcebb92bb682e03c9541e21714c51eeba2548828fee13091ea0f07392');
const start=ui.indexOf('window.TIANSHU_CONFIG = window.TIANSHU_CONFIG ||');
const adapter=ui.slice(start,ui.indexOf('</script>',start));
assert(start>0 && adapter.includes('window.TianShuAPI = API'));
const routes=['/api/state','/api/quant-picks','/api/auction-resonance','/api/intraday-strong','/api/wash-trend','/api/preseal','/api/shortline','/api/v6/matches','/api/analyze?code=600000','/api/kline?code=600000&n=600','/api/search?q=600000','/api/holdings','/api/decision-center/pick-review','/api/push-log','/api/config','/api/fast-stock-moves/watch','/api/diag','/api/lock/status','/api/research/evidence-workbench','/api/research/deep/capital-policy','/api/lock/devices','/api/lock/phone'];
async function run(){
 const {createClient}=await import(process.cwd()+'/V6_BO/public/nova/client.js');
 const f=await createFixture({count:4,barEndAtLatestSession:true});
 try{
  global.location={origin:'http://127.0.0.1:'+f.port,search:'?live=1'};
  const out={uiSHA256:hash,mode:'isolated synthetic QD_CLOUD=1, no external data',requests:[],adapter:[]};
  const window={AbortController};
  const originalFetch=async(path,opts)=>{
    const url=new URL(path,location.origin); assert.equal(url.origin,location.origin);
    assert(routes.includes(path),'unexpected URL');
    assert(!opts.method||opts.method==='GET'||path==='/api/fast-stock-moves/watch');
    const res=await fetch(url,opts);
    const raw=await res.clone().json();
    out.adapter.push({path,method:opts.method||'GET',http:res.status,locked:raw.locked===true,needPassword:raw.needPassword===true});
    return res;
  };
  vm.runInNewContext(adapter,{window,location,fetch:originalFetch,setTimeout,clearTimeout,AbortController},{timeout:2000});
  const api=window.TianShuAPI;
  for(const op of [()=>api.pushLog(),()=>api.opportunities('quant'),()=>api.removeSelfSub(0,{code:'600000'})]){
    const r=await op(); out.adapter.at(-1).uiStatus=r.status;
  }
  for(const [role,token] of [['view',f.viewerToken],['edit',f.token]]){
    const {api:read}=createClient({getToken:()=>token});
    for(const path of routes){
      const r={role,path}; out.requests.push(r);
      try{
        const d=await read(path,{timeoutMs:7000});
        r.result='json';r.keys=Object.keys(d);
        r.arrays=Object.fromEntries(Object.entries(d).filter(([,v])=>Array.isArray(v)).map(([k,v])=>[k,v.length]));
        for(const key of ['summary','cfg','result','dashboard','marketClock','investmentAssistant'])
          if(d[key] && typeof d[key]==='object')r[key]=Object.keys(d[key]);
        if(path==='/api/state'){assert.equal(d.sessionRole,role);r.sessionRole=d.sessionRole;}
        if(path==='/api/push-log')assert(Array.isArray(d.log));
      }catch(e){
        if(e.name==='AssertionError')throw e;
        r.result=e.name;r.http=e.status||null;r.locked=!!e.body?.locked;r.readOnly=!!e.body?.readOnly;r.hidden=!!e.body?.hidden;
      }
    }
  }
  const revoked=createClient({getToken:()=>''});
  await assert.rejects(()=>revoked.api('/api/fast-stock-moves/watch',{method:'POST',body:{code:'600000',enabled:false}}),e=>e.body?.locked===true&&e.body?.needPassword===true);
  out.nativeDeniedUnauthenticatedWrite=true;
  for(const path of ['/api/config','/api/holdings','/api/push-log','/api/decision-center/pick-review']){
   assert.equal(out.requests.find(r=>r.path===path&&r.role==='view').result,'ApiError');
  }
  console.log(JSON.stringify(out,null,2));
 }finally{await f.close();}
}
run().catch(e=>{console.error(e.name,e.message,e.stack?.split('\n').slice(1,3));process.exitCode=1;});
