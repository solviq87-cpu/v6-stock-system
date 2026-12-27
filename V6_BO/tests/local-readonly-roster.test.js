'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');

test('review-only roster refresh never invokes the Python collector on an empty trading morning',t=>{
 const app=fs.mkdtempSync(path.join(os.tmpdir(),'roster-test-'));
 t.after(()=>fs.rmSync(app,{recursive:true,force:true}));
 const calls=[];
 t.mock.method(require('node:child_process'),'execFile',(bin,args)=>calls.push({bin,args}));
 const {createExchangeRoster}=require('../src/server/exchange-roster');
 const now=Date.parse('2026-12-28T08:40:00+08:00'),session={day:'20261228',minute:520,openDay:true};
 const previous=process.env.V6_LOCAL_READONLY_MARKET;
 t.after(()=>{if(previous===undefined)delete process.env.V6_LOCAL_READONLY_MARKET;else process.env.V6_LOCAL_READONLY_MARKET=previous;});
 process.env.V6_LOCAL_READONLY_MARKET='1';
 const local=createExchangeRoster(app);
 local.refresh(session,now,{listingOnly:true});
 local.refresh(session,now);
 assert.equal(calls.length,0);
 assert.equal(local.forDay('2026-12-28'),null);
 delete process.env.V6_LOCAL_READONLY_MARKET;
 const normal=createExchangeRoster(app);
 normal.refresh(session,now);normal.refresh(session,now);
 assert.equal(calls.length,1);
 assert.equal(path.basename(calls[0].args[2]),'exchange-roster.py');
});
