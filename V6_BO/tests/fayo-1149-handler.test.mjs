// SYS15/22/25/28 隔离的 HTTP 适配层回归，不加载主服务和生产配置。
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {createServerAuth,createMemorySessionStore} from '../server/muse-server-auth.mjs';
import {createServerHandler} from '../server/muse-server-handler.mjs';
import {createWriteExecutor,createMemoryIdempotencyStore} from '../server/muse-server-write.mjs';

test('会话、持仓单写、回读、重放与回调异常均经本地 HTTP 验证',async t=>{
  const auth=createServerAuth({ownerSubject:'audit-owner',secret:randomBytes(48).toString('base64url'),sessionStore:createMemorySessionStore()});
  const login=(role,sub='audit-owner')=>auth.createSession({sub,role,ttlMs:60000,accountIds:['audit-account']}).token;
  assert.throws(()=>login('view'),/role/);
  assert.throws(()=>login('edit','unbound'),/唯一所有者/);
  const edit=login('edit');
  const writeExecutor=createWriteExecutor({sessionAuthority:auth.sessionAuthority,
    requireAccountOwnership:true,store:createMemoryIdempotencyStore()});
  const marker='private-row-for-another-user';
  const fault=()=>{throw new Error('database row '+marker)};
  let mode='ok',calls=0,position;
  const handler=createServerHandler({auth,writeExecutor,readHandlers:{'/api/state':fault},
    writeHandlers:{'/api/holdings':{
      apply:async body=>{
        calls++;
        if(mode==='apply')fault();
        position={...body};
        return {ok:true,...body};
      },
      readback:async()=>{
        if(mode==='readback')fault();
        return {positions:[mode==='different'?{...position,qty:1}:position]};
      }
    }}});
  const server=createServer(async(req,res)=>{
    let body='';for await(const chunk of req)body+=chunk;
    const out=await handler.handle({method:req.method,url:req.url,headers:req.headers,body:body?JSON.parse(body):undefined});
    res.writeHead(out.status,{'content-type':'application/json'}).end(JSON.stringify(out.body));
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>server.close());
  const call=async (token,id,accountId='audit-account')=>{
    const url='http://127.0.0.1:'+server.address().port+(id?'/api/holdings':'/api/state');
    const response=await fetch(url,{method:id?'POST':'GET',
      headers:{authorization:'Bearer '+token,'x-idempotency-key':'audit-1149-key-'+id},
      body:id?JSON.stringify({action:'add',code:'600000',qty:100,price:10.5,accountId}):undefined});
    return {status:response.status,body:await response.json()};
  };
  assert.equal((await call('',1)).status,401);
  assert.equal((await call('retired-session',1)).status,401);
  assert.equal((await call(edit,1,'unowned')).status,403);
  assert.equal(calls,0);
  assert.equal((await call(edit,1)).body.state,'verified');
  assert.equal((await call(edit,1)).body.replayed,true);
  assert.equal(calls,1);
  mode='different';
  assert.equal((await call(edit,2)).body.ok,false);
  const errors=[await call(edit)];
  mode='apply';errors.push(await call(edit,3),await call(edit,3));
  mode='readback';errors.push(await call(edit,4),await call(edit,4));
  assert.equal(calls,4);
  assert.deepEqual(errors.map(x=>x.status),[500,500,500,502,502]);
  assert.deepEqual(errors.filter(x=>JSON.stringify(x).includes(marker)).map(x=>x.body.state??'GET'),[]);
});

import {readPushHistorySlices,createPushHistoryReader} from '../public/nova/push-log-readout.mjs';
test('SYS24 拒绝或错误响应即使带流水数组也不能成为成功历史',async()=>{
  for(const extra of [{ok:'false'},{error:'denied'},{ok:true,locked:true},
    {status:403},{ok:null},{success:false},{status:'blocked'}]){
    const read=async()=>({...extra,log:[]});
    const pair=await readPushHistorySlices(read,true);
    assert.deepEqual(pair,{overview:null,list:null});
    const reader=createPushHistoryReader({read});
    assert.equal(await reader.list(''),null);
    assert.equal(reader.snapshot().status,'unavailable');
  }
});
