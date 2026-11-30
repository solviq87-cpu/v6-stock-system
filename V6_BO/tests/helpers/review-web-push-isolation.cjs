'use strict';
// Test child/worker transport only. No request is delegated to the network.
const fs=require('node:fs'),{EventEmitter}=require('node:events'),{isMainThread}=require('node:worker_threads');
const deny=()=>{throw Error('isolated review notice test denies network');};
require('node:http').request=deny;require('node:http').get=deny;globalThis.fetch=deny;
require('node:https').get=deny;
require('node:https').request=(target,options,callback)=>{
 const url=new URL(target);
 if(url.origin!=='https://fcm.googleapis.com'||!/^\/fcm\/send\/IsolatedReviewNotice\d+$/.test(url.pathname))return deny();
 const req=new EventEmitter();
 req.destroy=error=>{if(error)req.emit('error',error);req.emit('close');};
 req.end=body=>{
  fs.appendFileSync(process.env.FAYO_REVIEW_NOTICE_TRACE,JSON.stringify({worker:!isMainThread,method:options.method,
   contentLength:options.headers['Content-Length'],bodyBytes:body?Buffer.byteLength(body):0})+'\n');
  queueMicrotask(()=>{callback({statusCode:201,headers:{},resume(){}});req.emit('close');});
 };
 return req;
};
