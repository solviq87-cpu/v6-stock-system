'use strict';
// Independent review probe only. All network APIs are replaced; no request is delegated.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {EventEmitter}=require('node:events');
const {isMainThread,workerData}=require('node:worker_threads');
const deny=()=>{throw Error('independent review probe denies network');};
require('node:http').request=deny;require('node:http').get=deny;
require('node:https').get=deny;globalThis.fetch=deny;
require('node:https').request=(target,options,callback)=>{
 const u=new URL(target),root=workerData?.root;
 if(isMainThread||u.origin!=='https://fcm.googleapis.com'||!/^\/fcm\/send\/IsolatedReviewNotice\d+$/.test(u.pathname)||
  typeof root!=='string'||!root.startsWith(path.join(os.tmpdir(),'assistant-web-notices-')))return deny();
 const req=new EventEmitter();
 req.destroy=error=>{if(error)req.emit('error',error);req.emit('close');};
 req.end=body=>{
  const data=JSON.parse(fs.readFileSync(path.join(root,'research-notices-v1.json'),'utf8'));
  const status=Number(process.env.FAYO_INDEPENDENT_STATUS||201);
  fs.appendFileSync(process.env.FAYO_INDEPENDENT_TRACE,JSON.stringify({case:process.env.FAYO_INDEPENDENT_CASE,
   worker:true,method:options.method,contentLength:options.headers['Content-Length'],bodyBytes:body?Buffer.byteLength(body):0,
   primary:Atomics.load(new Int32Array(workerData.primaryFlag),0),review:Atomics.load(new Int32Array(workerData.reviewFlag),0),
   pendingTypes:data.devices.map(d=>d.pending?.types||null),isolatedStatus:status})+'\n');
  const gate=workerData.__independentReviewBarrier;
  if(gate instanceof SharedArrayBuffer){
   const control=new Int32Array(gate);
   if(Atomics.compareExchange(control,0,0,1)===0){
    Atomics.notify(control,0);
    if(Atomics.wait(control,0,1,5000)==='timed-out')return req.destroy(Error('independent review barrier timed out'));
   }
  }
  queueMicrotask(()=>{callback({statusCode:status,headers:{},resume(){}});req.emit('close');});
 };
 return req;
};
