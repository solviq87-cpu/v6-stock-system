'use strict';
// Uses the existing authenticated Guardian MCP. No shell, signal or arbitrary action.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const allowed={deactivate:['maintenance_deactivate',{confirm:true}],status:['maintenance_status',{}],drain:['maintenance_drain',{confirm:true}],resume:['maintenance_resume',{confirm:true}],stop:['maintenance_stop',{confirm:true}],
 'freeze-on':['release_freeze',{confirm:true,active:true,reason:'fayo-two-blocker-maintenance'}],
 'freeze-off':['release_freeze',{confirm:true,active:false,reason:'fayo-two-blocker-maintenance'}],start:['recovery_start',{confirm:true,reason:'fayo-two-blocker-maintenance'}]};
async function main(){
 const action=process.argv[2];if(!Object.hasOwn(allowed,action))throw Error('FIXED_ACTION_REQUIRED');
 if(action!=='status'&&process.argv[3]!=='--authorized-maintenance')throw Error('SEPARATE_PRODUCTION_AUTHORIZATION_REQUIRED');
 if(process.argv.length>(action==='status'?3:4))throw Error('UNEXPECTED_ARGUMENTS');
 const root='/workspace/v6-fayo',guardian=fs.readFileSync(path.join(root,'deploy-gateway','guardian.js'),'utf8');
 const match=guardian.match(/const A = '([^'\n]+)';/);if(!match||!path.isAbsolute(match[1]))throw Error('ORIGINAL_PRIVATE_LOCATION_REQUIRED');
 const priv=path.join(match[1],'deploy-gateway-poc','private');let token;
 try{token=fs.readFileSync(path.join(priv,'guardian_token.txt'),'utf8').trim();}
 catch{const base=fs.readFileSync(path.join(priv,'prod_token.txt'),'utf8').trim();if(!base)throw Error('ORIGINAL_AUTH_REQUIRED');token=crypto.createHash('sha256').update('guardian|'+base).digest('hex').slice(0,32);}
 if(!token)throw Error('ORIGINAL_AUTH_REQUIRED');
 const [name,args]=allowed[action],body=Buffer.from(JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}}));
 const result=await new Promise((resolve,reject)=>{
  const req=http.request({host:'127.0.0.1',port:4317,path:'/mcp',method:'POST',timeout:7000,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Content-Length':body.length}},res=>{
   let data='';res.on('data',chunk=>{data+=chunk;if(Buffer.byteLength(data)>131072)res.destroy(Error('RESPONSE_LIMIT'));});res.on('error',()=>reject(Error('GUARDIAN_UNAVAILABLE')));
   res.on('end',()=>{try{if(res.statusCode!==200)throw Error('HTTP_REJECTED');const rpc=JSON.parse(data);if(rpc.error)throw Error('RPC_REJECTED');resolve(rpc.result?.structuredContent||JSON.parse(rpc.result?.content?.find(x=>x.type==='text')?.text||'null'));}catch{reject(Error('GUARDIAN_RESPONSE_REJECTED'));}});
  });req.on('timeout',()=>req.destroy());req.on('error',()=>reject(Error('GUARDIAN_UNAVAILABLE')));req.end(body);
 });
 if(!result)throw Error('GUARDIAN_RESPONSE_EMPTY');
 const keys=['ok','code','error_code','mode','controllerActive','controllerVersion','startupOnly','loadedPreloadSha256','pid','startTicks','owner','pendingResources','pendingTypes','untrackedResources','quietForMs','blockedProducerCalls','ready','signalsSent','publicControlPortsOpened','stopAccepted','exitConfirmed','active','scheduled','alreadyRunning','productionMutation'];
 const redacted={};for(const key of keys)if(Object.hasOwn(result,key))redacted[key]=result[key];
 console.log(JSON.stringify(redacted,null,2));if(result.ok===false)process.exitCode=1;
}
main().catch(e=>{console.error(JSON.stringify({ok:false,code:/^[A-Z_]+$/.test(e.message)?e.message:'MAINTENANCE_CLIENT_FAILED'}));process.exitCode=1;});
