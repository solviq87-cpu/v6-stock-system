'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
const start = src.indexOf('function closeRevokedSseConnections() {');
const end = src.indexOf('function sseSend(evt, data)', start);
assert.ok(start >= 0 && end > start);
const fn = src.slice(start,end);
test('撤权即时关闭失效 SSE，本机也须有有效所有者凭据', () => {
  const SSE = new Set(), SSE_CLIENTS = new Map();
  const responses = Array.from({length:4},()=>({ended:0,end(){this.ended++}}));
  const metas = [
    {role:'view',authToken:'revoked',authIp:'ip',local:false},
    {role:'edit',authToken:'valid',authIp:'ip',local:false},
    {role:'edit',authToken:'expired-editor',authIp:'ip',local:false},
    {role:'edit',local:true}
  ];
  responses.forEach((r,i)=>{SSE.add(r);SSE_CLIENTS.set(r,metas[i]);});
  const ctx={SSE,SSE_CLIENTS,roleOf:t=>t==='valid'?'edit':null};
  vm.createContext(ctx);vm.runInContext(fn+'\nthis.close = closeRevokedSseConnections;',ctx);
  assert.equal(ctx.close(),3);
  assert.deepEqual(responses.map(r=>r.ended),[1,0,1,1]);
  assert.equal(SSE.size,1);assert.equal(SSE_CLIENTS.size,1);
  assert.equal(ctx.close(),0);
});
test('撤权和清理必须持久化后断流',()=>{
  for(const route of ['revoke','devices']){
    const start=src.indexOf("if (p === '/api/lock/"+route+"' && req.method === 'POST')");
    const block=src.slice(start,src.indexOf('\n  }',start));
    const write=block.indexOf('if (!saveAccessOrRestore(');
    const revoke=block.indexOf('revokeEditSessionsForDevices(');
    const close=block.indexOf('closeRevokedSseConnections()');
    assert.ok(start!==-1 && write!==-1 && write<revoke && revoke<close);
  }
});
