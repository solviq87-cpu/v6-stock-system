"use strict";
const test=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {createDashboardServer}=require('../src/server/bootstrap');
function start(handle=(_req,res)=>res.end('ok')){
 return new Promise((resolve,reject)=>{
  let instance;
  instance=createDashboardServer({handle,sameOriginOk:()=>true,bodyLimit:32,port:0,host:'127.0.0.1',onListen:()=>resolve(instance)});
  instance.server.once('error',reject);
 });
}
function request(port,method='GET',data=''){
 return new Promise((resolve,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port,path:'/api/check',method},res=>{
   let body='';res.setEncoding('utf8');res.on('data',x=>body+=x);res.on('end',()=>resolve({status:res.statusCode,body}));
  });req.on('error',reject);req.end(data);
 });
}
test('HTTP 请求头/请求体接收超时和头部数量均受限制',async()=>{
 const {server}=await start();
 try{
  assert.equal(server.requestTimeout,30000);
  assert.equal(server.headersTimeout,15000);
  assert.equal(server.maxHeadersCount,200);
  assert.deepEqual(await request(server.address().port),{status:200,body:'ok'});
 }finally{await new Promise(resolve=>server.close(resolve));}
});
test('请求体超限返回413，不分发给业务处理器',async()=>{
 let called=false;
 const {server}=await start((_req,res)=>{called=true;res.end('bad')});
 try{
  const r=await request(server.address().port,'POST','x'.repeat(100));
  assert.equal(r.status,413);assert.equal(called,false);
 }finally{await new Promise(resolve=>server.close(resolve));}
});

test('Content-Length 已超限时无需上传请求体就立即返回 413',async()=>{
 let called=false;
 const {server}=await start((_req,res)=>{called=true;res.end('unexpected')});
 try {
  const result=await new Promise((resolve,reject)=>{
   const req=http.request({hostname:'127.0.0.1',port:server.address().port,
     path:'/api/check',method:'POST',headers:{'Content-Length':'1000000'}},res=>{
       let body='';res.on('data',x=>body+=x);res.on('end',()=>resolve({status:res.statusCode,body,connection:res.headers.connection}));
     });
   req.on('error',reject);
   req.flushHeaders();
  });
  assert.equal(result.status,413);
  assert.equal(result.connection,'close');
  assert.equal(called,false);
 } finally {await new Promise(resolve=>server.close(resolve));}
});

// 分块请求没有 Content-Length，也没有发送 end()：服务端必须及时拒绝。
test('chunked 流式请求超限立即 413，不等待上传结束', async () => {
 let called=false;
 const {server}=await start((_req,res)=>{called=true;res.end('unexpected')});
 try {
  const result=await Promise.race([
   new Promise((resolve,reject)=>{
    const req=http.request({hostname:'127.0.0.1',port:server.address().port,
     path:'/api/check',method:'POST',headers:{'Transfer-Encoding':'chunked'}},res=>{
      let body='';res.on('data',x=>body+=x);res.on('end',()=>resolve({status:res.statusCode,body,connection:res.headers.connection}));
    });
    req.on('error',reject);
    req.write('x'.repeat(100)); // 不调用 req.end()
   }),
   new Promise((_,reject)=>setTimeout(()=>reject(new Error('超限后未及时响应')),2000))
  ]);
  assert.equal(result.status,413);
  assert.equal(result.connection,'close');
  assert.equal(called,false);
 }finally{await new Promise(resolve=>server.close(resolve));}
});

test('POST 请求体恰好等于上限时正常分发，超出 1 字节立即拒绝', async () => {
 const received=[];
 const {server}=await start((_req,res,_url,body)=>{received.push(body);res.end('accepted');});
 try {
  const ok=await request(server.address().port,'POST','a'.repeat(32));
  assert.equal(ok.status,200);
  assert.equal(ok.body,'accepted');
  assert.deepEqual(received,['a'.repeat(32)]);
  const bad=await request(server.address().port,'POST','a'.repeat(33));
  assert.equal(bad.status,413);
  assert.equal(received.length,1);
 } finally {await new Promise(resolve=>server.close(resolve));}
});

test('请求体拆成多个 chunk，累计超限时拒绝且不进入业务处理', async () => {
 let called=false;
 const {server}=await start((_req,res)=>{called=true;res.end('unexpected');});
 try {
  const result=await new Promise((resolve,reject)=>{
   const req=http.request({hostname:'127.0.0.1',port:server.address().port,
    path:'/api/check',method:'POST',headers:{'Transfer-Encoding':'chunked'}},res=>{
    let body='';res.on('data',x=>body+=x);res.on('end',()=>resolve({status:res.statusCode,body}));
   });
   req.on('error',reject);
   req.write('a'.repeat(20));
   req.write('b'.repeat(13));
   req.end();
  });
  assert.equal(result.status,413);
  assert.equal(called,false);
 } finally {await new Promise(resolve=>server.close(resolve));}
});

test('HTTP 预检和异步处理异常沿用脱敏诊断，保留拒绝状态和故障位置', async t => {
 const lines=[];
 t.mock.method(console,'error',(...args)=>lines.push(args.join(' ')));
 for(const preflight of [true,false]){
  const fault=()=>{throw new Error('fixture-fault token=fixturePrivate\nCookie: a=fixtureCookie; b=fixtureOther');};
  const {server}=createDashboardServer({
   handle:async()=>fault(),sameOriginOk:preflight?fault:()=>true,
   bodyLimit:32,host:'127.0.0.1',port:0,onListen:()=>{}
  });
  await require('node:events').once(server,'listening');
  try{
   const result=await request(server.address().port);
   assert.equal(result.status,preflight?400:500);
   assert.equal(JSON.parse(result.body).ok,false);
   assert.doesNotMatch(result.body,/fixture/);
  }finally{await new Promise(resolve=>server.close(resolve));}
 }
 assert.equal(lines.length,2);
 for(const [i,stage] of ['preflight','handler'].entries()){
  assert.ok(lines[i].includes('[http '+stage+']'));
  assert.match(lines[i],/fixture-fault/);
  assert.doesNotMatch(lines[i],/fixturePrivate|fixtureCookie|fixtureOther|[\r\n]/);
 }
});
