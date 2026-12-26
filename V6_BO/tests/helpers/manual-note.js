'use strict';

// Execute the original route, identity check, pushAll and private queue. Only
// network transport, clock, persistence and timer boundaries are isolated.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const assert=require('node:assert/strict'),{createRequire}=require('node:module');
const file=path.resolve(__dirname,'../../server.js'),source=fs.readFileSync(file,'utf8'),serverRequire=createRequire(file);
const {createQueue}=require('../../feishuq');
const START=Date.parse('2026-11-30T10:00:00+08:00');
const section=(from,to)=>{const a=source.indexOf(from),b=source.indexOf(to,a+from.length);assert.ok(a>=0&&b>a,from);return source.slice(a,b);};
const original=name=>{const a=source.indexOf('function '+name+'('),b=source.indexOf('\n}',a);assert.ok(a>=0&&b>a,name);return source.slice(a,b+2);};
const route=section("  if (p === '/api/push-note' && req.method === 'POST') {",'  // ── 发布看板移动端 API');
const push=section('function pushAll(text, force, opts) {','const pushWecom = pushAll;');
const privateQueue=section('const _fsPrivateQueue = FSQ.createQueue(','// 将同一轮触发的信号');

function fixture(){
  const f={at:START,revision:1,epoch:1,primary:true,private:true,quiet:false,rawCalls:[],sleeps:[],jobs:[],logs:[],
    channel:{id:'isolated-private',secret:'isolated-secret',revision:1},reply:{ok:true,status:'accepted',msg:'success'}};
  class Clock extends Date{constructor(...args){super(...(args.length?args:[f.at]));}static now(){return f.at;}}
  const c={Date:Clock,crypto,structuredClone,require:serverRequire,process:{env:{}},console:{log(){},error(){},warn(){}},
    S:{config:{},stocks:[],sectors:[]},_pushLast:{sent:false},MSG_STAT:{blocked:0},
    _tokens:new Map([['isolated-editor',START+3600000]]),_vtokens:new Map(),_editSessionDevices:new Map([['isolated-editor','isolated-device']]),
    _viewSessionDevices:new Map(),_passwordOnlyEditSessions:new Map(),
    accessSecret:{gen:1,devices:{'isolated-device':{role:'edit'}}},verifyDeviceToken:()=>null,
    devDigest:token=>crypto.createHash('sha256').update(token).digest('hex'),isRevoked:()=>false,
    hasDev:()=>true,SYSTEM_FP:new Set(),authorizedDevice:()=>null,authorizedReplica:()=>false,isLocalReq:()=>false,clientIp:()=> 'isolated-origin',
    json:(_res,value)=>{f.response=value;return value;},
    isReplica:()=>!f.primary,inManualPush:()=>false,privReady:()=>f.private,
    researchNoticeConfiguration(){if(f.configError)throw Error('settings unavailable');return {revision:f.revision,configured:c.S.config.investmentAssistant!==undefined,preferences:c.S.config.investmentAssistant};},
    userConfigStore:{verify(){if(f.configError)throw Error('settings unavailable');return f.revision;}},
    prepareRecommendationDelivery:text=>({ok:true,text,kind:'informational',requiresNewsReview:false}),
    redactSecrets:text=>text,extractStockCodes:()=>[],msgGate:()=>({ok:true}),
    inQuietHours:()=>f.quiet,quietWindow:()=>({start:'00:30',end:'08:30'}),_hhmm:(_value,fallback)=>fallback,
    govReleaseAll(){},modDayRelease(){},pushLog:(status,text,extra)=>f.logs.push({status,text,...extra}),sseSendEdit(){},sseSend(){},
    feishuSecId:()=>f.private?f.channel.id:'',feishuChannel:()=>({...f.channel}),feishuSecMask:()=> '[isolated private]',
    feishuProbeAuthority:()=>f.primary&&!f.configError?{revision:f.revision,epoch:f.epoch}:null,
    sendResultUnknown:message=>/unknown|未知|ETIMEDOUT|超时|异常/i.test(String(message)),
    feishuProbeSend:async(_id,_secret,text)=>{f.rawCalls.push(text);return f.reply;},
    feishuTransportScheduler:{schedule:attempt=>attempt.run()},
    FSQ:{createQueue:(send,options)=>{
      assert.equal(options.minGap,1200,'retain native spacing');
      const queue=createQueue(send,{...options,now:()=>f.at,sleep:(_ms,fn)=>f.sleeps.push(fn),setTimer:()=>1,clearTimer(){}});
      const originalSend=queue.send;queue.send=(job,callback,opts)=>{f.jobs.push({job,opts});return originalSend(job,callback,opts);};return queue;
    }}};
  f.c=require('./notice-archive-fixture').createContext(c);
  const editorLine=original('isEditorReq');
  vm.runInContext(original('roleOf')+'\n'+editorLine+'\n'+original('requireEditor')+'\n'+privateQueue+'\n'+push,f.c);
  const handler=vm.runInContext('(function(p,req,res,body,u){'+route+'\n})',f.c);
  f.call=(body={title:'原文便笺',text:'这是用户主动提交的原文。'},token='isolated-editor')=>{
    f.response=undefined;handler('/api/push-note',{method:'POST',__tok:token},{},JSON.stringify(body),new URL('http://localhost/api/push-note'));
    return f.response;
  };
  f.flush=async()=>{while(f.sleeps.length){f.sleeps.shift()();await new Promise(resolve=>setImmediate(resolve));}};
  f.receipts=()=>f.logs.filter(row=>row.extra?.manualNote).map(row=>row.extra.manualNote);
  return f;
}
module.exports={fixture,START};
