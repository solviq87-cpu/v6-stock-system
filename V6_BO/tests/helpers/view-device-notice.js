'use strict';

// Actual original device handlers, pushAll and private queue. Only the external
// transport, timers and storage boundary are isolated; no message leaves here.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),source=fs.readFileSync(path.join(root,'server.js'),'utf8');
const {createQueue}=require('../../feishuq');
const audit=require('../../src/server/feishu-delivery-audit');
const section=(from,to)=>{const a=source.indexOf(from),b=source.indexOf(to,a+from.length);assert.ok(a>=0&&b>a,from);return source.slice(a,b);};
const pending=section('  function _vpBag() {','  // ---------------- 忘记密码：');
const revoke=section("  if (p === '/api/lock/revoke' && req.method === 'POST') {","  // 一键清理重复/过期设备");
const push=section('function pushAll(text, force, opts) {','const pushWecom = pushAll;');
const privateQueue=section('const _fsPrivateQueue = FSQ.createQueue(','// opts.priority = true');
const tokens=section('function _devGen(role) {','// 该摘要是否处在');
const rollback=section('function saveAccessOrRestore(previousAccess) {','// ── 双密码体系');
const idle=section('function viewIdleKeys(devs, now, idleMs, opts) {','function expireIdleViewDevices(');
const START=Date.parse('2026-11-30T10:00:00+08:00');
function fixture(){
  const f={at:START,revision:1,epoch:1,primary:true,editor:true,rawCalls:[],sleeps:[],logs:[],jobs:[],auditLoads:0,failSave:false};
  class Clock extends Date{constructor(...a){super(...(a.length?a:[f.at]));}static now(){return f.at;}}
  const c={require(name){assert.equal(name,'./src/server/feishu-delivery-audit','only the original metadata helper is admitted');f.auditLoads++;return audit;},Date:Clock,crypto,structuredClone,console:{log(){},error(){},warn(){}},process:{env:{}},
    accessSecret:{hash:'isolated-account',gen:1,devices:{},view:{hash:'isolated-view',gen:1,devices:{},pending:{}}},
    S:{config:{pushRole:'primary',investmentAssistant:{enabled:false}},stocks:[],sectors:[]},_pushLast:{sent:false},
    clientIp:()=> 'isolated-origin',viewStore:()=>c.accessSecret.view,viewIdleMs:()=>86400000,
    saveAccess:()=>{if(f.failSave)return false;f.saved=JSON.stringify(c.accessSecret);return true;},json:(_res,value)=>value,
    requireEditor:()=>f.editor,isEditorReq:()=>f.editor,devDigest:token=>crypto.createHash('sha256').update(token).digest('hex'),
    _hmac:value=>crypto.createHmac('sha256','isolated-device-key').update(String(value)).digest('hex'),
    revokeViewSessionsForDevices(){},revokeEditSessionsForDevices(){},closeRevokedSseConnections(){},
    isReplica:()=>!f.primary,inManualPush:()=>false,privReady:()=>true,
    prepareRecommendationDelivery:text=>({ok:true,text,kind:'informational',requiresNewsReview:false}),
    redactSecrets:text=>text,extractStockCodes:()=>[],msgGate:()=>({ok:true}),inQuietHours:()=>false,
    govReleaseAll(){},modDayRelease(){},pushLog:status=>f.logs.push(status),sseSendEdit(){},sseSend(){},
    feishuSecId:()=> 'isolated-private',feishuChannel:()=>({id:'isolated-private',secret:'isolated-secret',revision:1}),
    feishuProbeAuthority:()=>f.primary?{revision:f.revision,epoch:f.epoch}:null,
    feishuSecMask:()=> '[isolated private]',sendResultUnknown:()=>false,
    feishuProbeSend:async(_id,_secret,text)=>{f.rawCalls.push(text);return {ok:true,status:'accepted',msg:'success'};},
    feishuTransportScheduler:{schedule:attempt=>attempt.run()},
    FSQ:{createQueue:(send,options)=>{
      const queue=createQueue(send,{...options,now:()=>f.at,sleep:(_ms,fn)=>f.sleeps.push(fn),setTimer:()=>1,clearTimer(){}});
      const original=queue.send;queue.send=(job,callback,opts)=>{f.jobs.push({job,opts});return original(job,callback,opts);};return queue;
    }}};
  f.c=require('./notice-archive-fixture').createContext(c);vm.runInContext(tokens+'\n'+rollback+'\n'+idle+'\n'+privateQueue+'\n'+push,f.c);
  const handler=vm.runInContext('(function(p,req,res,body,u){'+pending+'\n'+revoke+
    '\nif(p==="audit-request")return _viewGate(req,res,body);})',f.c);
  f.call=(p,body={},method='POST')=>handler(p,{method,__tok:'isolated-editor'},{setHeader(){}},JSON.stringify(body),new URL('http://localhost'+p));
  f.request=(fp='isolated-device')=>{
    let result;c.json=(_res,value)=>(result=value);
    f.call('audit-request',{fp,name:'isolated device'});
    assert.equal(result.pending,true);assert.ok(f.jobs.length>0,'original request must reach the original private queue');assert.ok(f.auditLoads>0,'original audit helper must load before testing later cancellation');f.id=result.req;return result;
  };
  f.approve=allow=>f.call('/api/lock/pending-approve',{req:f.id,allow});
  f.status=()=>handler('/api/lock/pending-status',{method:'GET'}, {},'',new URL('http://localhost/api/lock/pending-status?req='+f.id));
  f.flush=async()=>{while(f.sleeps.length){f.sleeps.shift()();await new Promise(resolve=>setImmediate(resolve));}};
  return f;
}
module.exports={fixture,START};
