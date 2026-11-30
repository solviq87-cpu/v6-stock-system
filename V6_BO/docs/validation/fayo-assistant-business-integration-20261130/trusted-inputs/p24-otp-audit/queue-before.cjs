'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root='/workspace/scratch/d1231d228727/fayo-integrated/V6_BO',source=fs.readFileSync(root+'/server.js','utf8');
const originalQueue=require(root+'/feishuq');
const section=(from,to)=>{const a=source.indexOf(from),b=source.indexOf(to,a+from.length);assert.ok(a>=0&&b>a,from);return source.slice(a,b);};
const pending=section('  function _vpBag() {','  // ---------------- 忘记密码：');
const revoke=section("  if (p === '/api/lock/revoke' && req.method === 'POST') {","  // 一键清理重复/过期设备");
const push=section('function pushAll(text, force, opts) {','const pushWecom = pushAll;');
const privateQueue=section('const _fsPrivateQueue = FSQ.createQueue(','// opts.priority = true');
const START=Date.parse('2026-11-30T10:00:00+08:00');
function fixture(){
  const f={at:START,revision:1,epoch:1,primary:true,rawCalls:[],sleeps:[],logs:[],counter:0};
  class Clock extends Date{constructor(...a){super(...(a.length?a:[f.at]));}static now(){return f.at;}}
  const c={Date:Clock,crypto,structuredClone,console:{log(){},error(){},warn(){}},process:{env:{}},
    accessSecret:{hash:'isolated-account',gen:1,devices:{},view:{hash:'isolated-view',gen:1,devices:{},pending:{}}},
    S:{config:{pushRole:'primary',investmentAssistant:{enabled:false}},stocks:[],sectors:[]},_pushLast:{sent:false},
    clientIp:()=> 'isolated-origin',viewStore:()=>c.accessSecret.view,
    saveAccess:()=>true,saveAccessOrRestore:()=>true,json:(_res,value)=>value,
    requireEditor:()=>true,isEditorReq:()=>true,devDigest:token=>crypto.createHash('sha256').update(token).digest('hex'),
    mkDeviceToken:()=> 'isolated-native-device-'+(++f.counter),
    _revokedBag:()=>c.accessSecret.revoked??=( {} ),
    revokeViewSessionsForDevices(){},revokeEditSessionsForDevices(){},closeRevokedSseConnections(){},
    isReplica:()=>!f.primary,inManualPush:()=>false,privReady:()=>true,
    prepareRecommendationDelivery:text=>({ok:true,text,kind:'informational',requiresNewsReview:false}),
    redactSecrets:text=>text,extractStockCodes:()=>[],msgGate:()=>({ok:true}),inQuietHours:()=>false,
    govReleaseAll(){},modDayRelease(){},pushLog:(status)=>f.logs.push(status),sseSendEdit(){},sseSend(){},
    feishuSecId:()=> 'isolated-private',feishuChannel:()=>({id:'isolated-private',secret:'isolated-secret',revision:1}),
    feishuProbeAuthority:()=>f.primary?{revision:f.revision,epoch:f.epoch}:null,
    feishuSecMask:()=> '[isolated private]',sendResultUnknown:()=>false,
    feishuProbeSend:async(_id,_secret,text)=>{f.rawCalls.push(text);return {ok:true,status:'accepted',msg:'success'};},
    feishuTransportScheduler:{schedule:attempt=>attempt.run()},
    FSQ:{createQueue:(send,options)=>originalQueue.createQueue(send,{...options,now:()=>f.at,
      sleep:(_ms,fn)=>f.sleeps.push(fn),setTimer:()=>1,clearTimer(){}})}};
  f.c=vm.createContext(c);vm.runInContext(privateQueue+'\n'+push,f.c);
  const handler=vm.runInContext('(function(p,req,res,body,u){'+pending+'\n'+revoke+
    '\nif(p==="audit-request")return _viewGate(req,res,body);})',f.c);
  f.call=(p,body={},method='POST')=>handler(p,{method,__tok:'isolated-editor'},{},JSON.stringify(body),new URL('http://localhost'+p));
  f.request=()=>{
    let result;
    c.json=(_res,value)=>(result=value);
    f.call('audit-request',{fp:'isolated-device',name:'isolated device'});
    assert.equal(result.pending,true);f.id=result.req;return result;
  };
  f.approve=allow=>f.call('/api/lock/pending-approve',{req:f.id,allow});
  f.consume=()=>f.call('/api/lock/pending-status?req='+f.id,{},'GET');
  f.status=()=>handler('/api/lock/pending-status',{method:'GET'}, {},'',new URL('http://localhost/api/lock/pending-status?req='+f.id));
  f.flush=async()=>{while(f.sleeps.length){f.sleeps.shift()();await new Promise(resolve=>setImmediate(resolve));}};
  return f;
}
async function run(){
  const rows=[];
  for(const kind of ['denied','superseded','consumed','expired','view-generation','primary-control','config-control']){
    const f=fixture();f.request();const record=f.c.accessSecret.view.pending[f.id];
    if(kind==='denied')f.approve(false);
    if(kind==='superseded')record.state='superseded';
    if(kind==='consumed')delete f.c.accessSecret.view.pending[f.id];
    if(kind==='expired')f.at+=86400001;
    if(kind==='view-generation')f.c.accessSecret.view.gen++;
    if(kind==='primary-control')f.primary=false;
    if(kind==='config-control')f.revision++;
    await f.flush();rows.push({case:'pending-notice-after-'+kind,expectedRawCalls:0,actualRawCalls:f.rawCalls.length});
  }
  for(const kind of ['revoked','view-generation','consumed-valid-control']){
    const f=fixture();f.request();await f.flush();f.rawCalls=[];
    assert.equal(f.approve(true).ok,true);const key=Object.keys(f.c.accessSecret.view.devices)[0];
    if(kind==='revoked')assert.equal(f.call('/api/lock/revoke',{id:key.slice(0,8)}).revoked,1);
    if(kind==='view-generation')f.c.accessSecret.view.gen++;
    if(kind==='consumed-valid-control')assert.equal(f.status().state,'allowed');
    await f.flush();rows.push({case:'approved-notice-after-'+kind,expectedRawCalls:kind==='consumed-valid-control'?1:0,actualRawCalls:f.rawCalls.length});
  }
  const result={scope:'actual original pending/revoke route blocks, pushAll and original private queue; original informational review allowed, transport replaced by an in-memory recorder',
    sourceSha256:crypto.createHash('sha256').update(source).digest('hex'),sourceModified:false,privateProductionStateRead:false,
    realExternalRequests:0,realDeviceReceipt:false,secretValuesPrinted:false,rows};
  fs.writeFileSync(path.join(__dirname,'queue-before.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
run().catch(error=>{console.error(JSON.stringify({auditFailed:true,name:error?.name,code:error?.code||null,message:String(error?.message||'').replace(/isolated-native-device-\d+/g,'[redacted]').slice(0,180)}));process.exitCode=1;});
