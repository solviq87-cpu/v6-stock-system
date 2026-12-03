'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {prepareRiskSummary,sendPrivateRiskSummary}=require('../src/core/private-risk-feishu-delivery');
const URL='https://open.feishu.cn/open-apis/bot/v2/hook/12345678-1234-1234-1234-123456789012';
const tick=Date.parse('2026-11-09T14:00:00+08:00');
function report({alerts=[{id:'600001:cost-loss',symbol:'600001',code:'loss-warning',
 severity:'warning',message:'private-123456',canNotify:false}]}={}){
 return {schemaVersion:1,mode:'manual-holding-risk-readonly',status:'evaluated',
 asOf:new Date(tick).toISOString(),canTrade:false,canNotify:false,verifiedLive:false,
 alerts,counts:{positions:1,warningAlerts:alerts.filter(a=>['warning','critical'].includes(a.severity)).length,
 withRecentSourceQuote:1,conflictingQuotes:0}};
}
function workspace(fn){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-feishu-safe-'));
 return Promise.resolve().then(()=>fn(path.join(dir,'receipt.json'))).finally(()=>
  fs.rmSync(dir,{recursive:true,force:true}));
}
test('private risk digest never reveals symbol or personal text and rejects stale evidence',()=>{
 const r=prepareRiskSummary(report(),{now:tick});
 assert.equal(r.actionable,true);
 assert.equal(r.containsPositions,false);
 assert.doesNotMatch(JSON.stringify(r),/600001|private-123456/);
 assert.throws(()=>prepareRiskSummary(report(),{now:tick+15001}),/过期/);
 const x=report();x.canNotify=true;
 assert.throws(()=>prepareRiskSummary(x,{now:tick}),/协议/);
});
test('only explicit opt-in may call an official Feishu gateway, and same digest is never resent',()=>workspace(async stateFile=>{
 let calls=0;
 const fetchImpl=async (url,init)=>{
  calls++;
  assert.equal(url,URL);
  assert.equal(init.method,'POST');
  assert.ok(init.signal);
  assert.doesNotMatch(init.body,/600001|private-123456/);
  assert.match(init.body,/V6 本机只读风险观察/);
  return {ok:true,status:200,json:async()=>({code:0})};
 };
 const first=await sendPrivateRiskSummary({report:report(),webhookUrl:URL,
   stateFile,fetchImpl,now:tick});
 assert.equal(first.status,'dry-run');assert.equal(calls,0);
 const sent=await sendPrivateRiskSummary({report:report(),webhookUrl:URL,
   stateFile,fetchImpl,now:tick,enableDelivery:true});
 assert.equal(sent.status,'gateway-accepted');
 assert.equal(sent.deliveredToDevice,false);
 assert.equal(calls,1);
 const repeated=await sendPrivateRiskSummary({report:report(),webhookUrl:URL,
   stateFile,fetchImpl,now:tick,enableDelivery:true});
 assert.equal(repeated.status,'deduplicated-gateway-accepted');
 assert.equal(calls,1);
 assert.match(fs.readFileSync(stateFile,'utf8'),/gateway-accepted/);
 assert.doesNotMatch(fs.readFileSync(stateFile,'utf8'),/600001|private-123456/);
}));
test('unknown network outcome is reserved and does not resend on process restart',()=>workspace(async stateFile=>{
 let calls=0;
 const fetchImpl=async()=>{calls++;throw Error('connection reset');};
 const a=await sendPrivateRiskSummary({report:report(),webhookUrl:URL,
  stateFile,fetchImpl,now:tick,enableDelivery:true});
 assert.equal(a.status,'pending-unknown');
 const b=await sendPrivateRiskSummary({report:report(),webhookUrl:URL,
  stateFile,fetchImpl,now:tick,enableDelivery:true});
 assert.equal(b.status,'deduplicated-pending-unknown');
 assert.equal(calls,1);
}));
test('invalid webhook, linked state file, corrupt record and stale lock fail closed',()=>workspace(async stateFile=>{
 let calls=0;const fetchImpl=async()=>{calls++;return {ok:true,json:async()=>({code:0})};};
 const opts={report:report(),webhookUrl:URL,stateFile,fetchImpl,now:tick,enableDelivery:true};
 await assert.rejects(()=>sendPrivateRiskSummary({...opts,
  webhookUrl:'https://example.com/steal'}),/飞书/);
 fs.writeFileSync(stateFile,'{"broken":true}');
 await assert.rejects(()=>sendPrivateRiskSummary(opts),/损坏/);
 fs.rmSync(stateFile);
 fs.writeFileSync(stateFile+'.lock','pending');
 await assert.rejects(()=>sendPrivateRiskSummary(opts),/EEXIST/);
 fs.rmSync(stateFile+'.lock');
 fs.symlinkSync(path.join(path.dirname(stateFile),'target'),stateFile);
 await assert.rejects(()=>sendPrivateRiskSummary(opts),/不安全/);
 assert.equal(calls,0);
}));
test('stale/unknown-only prices do not trigger network delivery',()=>workspace(async stateFile=>{
 const unknown={id:'600001:quote-gap',symbol:'600001',code:'quote-gap',
 severity:'unknown',message:'source invalid',canNotify:false};
 const a=await sendPrivateRiskSummary({report:report({alerts:[unknown]}),
  webhookUrl:URL,stateFile,now:tick,enableDelivery:true,fetchImpl:()=>{throw Error('must not call')}});
 assert.equal(a.status,'no-actionable-risk');
 assert.equal(fs.existsSync(stateFile),false);
}));
test('HTTP rejection cannot erase a contradictory or uncertain Feishu business receipt',async()=>{
 for(const [status,payload] of [[403,{code:0,msg:'ok'}],[429,{code:0,StatusCode:19001}],
  [400,{code:19001,msg:'timeout after submission'}]])await workspace(async stateFile=>{
  let calls=0,reads=0;
  const options={report:report(),webhookUrl:URL,stateFile,now:tick,enableDelivery:true,
   fetchImpl:async()=>{calls++;return {ok:false,status,json:async()=>{reads++;return {...payload,privateText:'private-response-secret'};}};}};
  const result=await sendPrivateRiskSummary(options);
  assert.equal(result.status,'pending-unknown',JSON.stringify({status,payload}));
  assert.equal(result.gatewayAccepted,false);assert.equal(result.deliveredToDevice,false);
  assert.equal(reads,1,'non-2xx bodies still contribute evidence about uncertainty');
  const repeated=await sendPrivateRiskSummary(options);
  assert.equal(repeated.status,'deduplicated-pending-unknown');assert.equal(calls,1);
  assert.doesNotMatch(JSON.stringify(result)+fs.readFileSync(stateFile,'utf8'),/private-response-secret|timeout after submission/);
 });
});
test('explicit 4xx rejection survives a missing or non-JSON body while 2xx malformed and 5xx stay unknown',async()=>{
 for(const [status,payload,expected] of [[403,{code:19001},'gateway-rejected'],[429,{code:19001,msg:'too many requests'},'gateway-rejected'],
  [403,null,'gateway-rejected'],[200,null,'pending-unknown'],[502,{code:0},'pending-unknown']])await workspace(async stateFile=>{
  const result=await sendPrivateRiskSummary({report:report(),webhookUrl:URL,stateFile,now:tick,enableDelivery:true,
   fetchImpl:async()=>({ok:status>=200&&status<300,status,json:async()=>{if(payload===null)throw Error('not JSON');return payload;}})});
  assert.equal(result.status,expected,String(status));assert.equal(result.deliveredToDevice,false);
 });
});
test('actual local HTTP 403 JSON reaches the original risk sender and remains unknown across a repeated call',()=>workspace(async stateFile=>{
 const http=require('node:http');let requests=0,submitted='';
 const server=http.createServer((req,res)=>{
  requests++;req.setEncoding('utf8');req.on('data',part=>submitted+=part);req.on('end',()=>{
   res.writeHead(403,{'Content-Type':'application/json'});res.end(JSON.stringify({code:0,msg:'ok'}));
  });
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const options={report:report(),webhookUrl:URL,stateFile,now:tick,enableDelivery:true,
   fetchImpl:(official,init)=>{assert.equal(official,URL);return fetch('http://127.0.0.1:'+server.address().port,init);}};
  assert.equal((await sendPrivateRiskSummary(options)).status,'pending-unknown');
  assert.equal((await sendPrivateRiskSummary(options)).status,'deduplicated-pending-unknown');
  assert.equal(requests,1);assert.doesNotMatch(submitted,/600001|private-123456/);
  assert.equal(JSON.parse(fs.readFileSync(stateFile)).history.at(-1).status,'pending-unknown');
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
}));
