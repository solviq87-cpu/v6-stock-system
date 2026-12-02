import test from 'node:test';
import assert from 'node:assert/strict';
import {projectPushContent,pushReadingGroup,validateFeishuDraft,channelReadout,createPushHistoryReader} from '../public/nova/push-log-readout.mjs';
test('separate original message sections, internal and unknown history; never infer delivery from text',()=>{
 const row={title:'绯曜 FAYO · 持仓与账户风险',text:'绯曜 FAYO · 持仓与账户风险\n\n结论：原结论\n\n依据：原依据\n\n条件：原条件\n\n风险：原风险',codes:['600001','600001','invalid']};
 const before=JSON.stringify(row),r=projectPushContent(row);
 assert.equal(r.group,'holding-risk');assert.equal(r.summary,'原结论');assert.equal(r.basis,'原依据');assert.equal(r.risk,'原风险');assert.deepEqual(r.codes,['600001']);assert.equal(JSON.stringify(row),before);
 assert.equal(pushReadingGroup({title:'稳赚涨停'}),'history');
 assert.equal(pushReadingGroup({status:'🧠 学习完成',deliveryStatus:'unknown'}),'internal');
 assert.equal(pushReadingGroup({title:'绯曜 FAYO · 市场 · 收盘复盘'}),'daily');
});
test('validate Feishu draft before authorization, allow original blank and never expose credential text',()=>{
 assert.equal(validateFeishuDraft('','',true),null);assert.ok(validateFeishuDraft('','',false));
 assert.equal(validateFeishuDraft('https://open.feishu.cn/open-apis/bot/v2/hook/fixture-only','',false),null);
 assert.ok(validateFeishuDraft('https://example.invalid/fixture-only','',false));assert.ok(validateFeishuDraft('','a'.repeat(513),true));
 assert.ok(!validateFeishuDraft('invalid-credential-value','',false).includes('invalid-credential-value'));
});
test('configuration is separate from a receiving-device receipt',()=>{
 const result=channelReadout({status:'ready',settings:{ok:true,revision:1,private:{configured:true}}},null,'private',false,[]);
 assert.equal(result.status,'configured');assert.equal(result.lastDeviceReceiptAt,null);assert.equal(result.connection,'尚未验证当前连接');
});

test('all eight reading groups accept explicit fields, unclassified messages stay in history',()=>{
 const rows=[[{center:'stock',kind:'intraday-recommendation'},'opportunity'],[{center:'portfolio'},'holding-risk'],[{center:'market',kind:'risk'},'market-risk'],[{contentCategories:['announcement']},'news'],[{title:'盘前计划'},'daily'],[{center:'stock',kind:'summary'},'selection'],[{center:'operations'},'operations'],[{title:'未归类旧消息'},'history']];
 for(const [row,group]of rows)assert.equal(pushReadingGroup(row),group);
});


test('webhook draft validation rejects raw whitespace rather than normalizing input',()=>{
 const address='https://open.feishu.cn/open-apis/bot/v2/hook/fixture-exact-address';
 for(const value of [' '+address,address+' ',address+'\n','\t'+address,' ','\u3000',address+'\u00a0']){
  for(const configured of [false,true]){
   const issue=validateFeishuDraft(value,'',configured);assert.ok(issue);assert.ok(!issue.includes(address));
  }
 }
 assert.equal(validateFeishuDraft(address,'',false),null);
 assert.equal(validateFeishuDraft(address+'/','',false),null);
 assert.equal(validateFeishuDraft('','',true),null);
});

const fullPath='/api/push-log?n=200',sentPath=fullPath+'&only=sent';
const failedRow={channel:'飞书·私密',deliveryStatus:'unconfirmed',attemptFailed:true,ts:1800000002000};
const acceptedRow={channel:'飞书·私密',deliveryStatus:'gateway-accepted',gatewayAccepted:true,ts:1800000001000};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return{promise,resolve,reject};};
test('history reader separates full diagnostics from the sent-only list and preserves server scope',async()=>{
 const calls=[],full={ok:true,replica:false,log:[failedRow,acceptedRow]},sent={ok:true,replica:true,log:[acceptedRow]};
 const reader=createPushHistoryReader({read:async path=>{calls.push(path);return path===sentPath?sent:full;}});
 assert.equal(await reader.list(''),full);
 assert.equal(await reader.list('sent'),sent);
 assert.equal(reader.snapshot().data,full);
 assert.deepEqual(calls,[fullPath,sentPath]);
 assert.equal(channelReadout(null,null,'private',false,reader.snapshot().data.log).lastFailureLogAt,failedRow.ts);
 assert.equal(reader.snapshot().data.replica,false);
 assert.equal(await reader.list('failed'),full);
 assert.equal(await reader.list('internal'),full);
 assert.equal(calls.length,2);
});
test('sent list failure leaves unfiltered diagnostic successful',async()=>{
 const reader=createPushHistoryReader({read:async path=>{if(path===sentPath)throw Error('list unavailable');return{log:[failedRow]};}});
 await assert.rejects(reader.list('sent'),/list unavailable/);
 await reader.list('');
 assert.equal(reader.snapshot().status,'ready');assert.equal(reader.snapshot().data.log[0],failedRow);
});
test('full diagnostic failure does not block a valid sent list; refresh retries',async()=>{
 let fail=true;
 const reader=createPushHistoryReader({read:async path=>{if(path===fullPath&&fail)throw Error('diagnostic unavailable');return{log:path===sentPath?[acceptedRow]:[failedRow]};}});
 assert.deepEqual((await reader.list('sent')).log,[acceptedRow]);
 await reader.list('');assert.equal(reader.snapshot().status,'unavailable');assert.equal(reader.snapshot().data,null);
 fail=false;assert.deepEqual((await reader.list('',true)).log,[failedRow]);assert.equal(reader.snapshot().status,'ready');
});
test('a slow diagnostic does not delay the independently valid sent list',async()=>{
 const delayed=deferred(),reader=createPushHistoryReader({read:path=>path===sentPath?Promise.resolve({log:[acceptedRow]}):delayed.promise});
 assert.deepEqual((await reader.list('sent')).log,[acceptedRow]);
 assert.equal(reader.snapshot().status,'loading');
 const full=reader.list('');delayed.resolve({log:[failedRow]});await full;
 assert.equal(reader.snapshot().status,'ready');
});
test('full reads coalesce across rapid filters; explicit refresh replaces cached data',async()=>{
 const first=deferred(),second=deferred();let n=0;
 const reader=createPushHistoryReader({read:()=>++n===1?first.promise:second.promise});
 const a=reader.list(''),b=reader.list('failed');await Promise.resolve();assert.equal(n,1);
 first.resolve({log:[failedRow]});assert.equal(await a,await b);
 const c=reader.list('',true);assert.equal(reader.snapshot().status,'loading');assert.equal(reader.snapshot().data,null);
 second.resolve({log:[]});assert.deepEqual((await c).log,[]);assert.equal(n,2);
});
test('older full response cannot overwrite newer explicit refresh',async()=>{
 const first=deferred(),second=deferred();let n=0;
 const reader=createPushHistoryReader({read:()=>++n===1?first.promise:second.promise});
 const a=reader.list('');await Promise.resolve();const b=reader.list('',true);
 second.resolve({log:[acceptedRow]});await b;first.resolve({log:[failedRow]});assert.equal(await a,null);
 assert.deepEqual(reader.snapshot().data.log,[acceptedRow]);
});
test('invalid diagnostic response clears previous authority; valid empty array stays distinct',async()=>{
 let data={log:[failedRow]};
 const reader=createPushHistoryReader({read:async()=>data});
 await reader.list('');data={log:null};assert.equal(await reader.list('',true),null);
 assert.equal(reader.snapshot().status,'unavailable');assert.equal(reader.snapshot().data,null);
 data={log:[]};await reader.list('',true);assert.equal(reader.snapshot().status,'ready');
 assert.deepEqual(reader.snapshot().data.log,[]);
});
test('inactive route neither starts a read nor publishes a late result',async()=>{
 let active=true,n=0;const d=deferred(),reader=createPushHistoryReader({active:()=>active,read:()=>{n++;return d.promise;}});
 const a=reader.list('');await Promise.resolve();active=false;d.resolve({log:[failedRow]});
 assert.equal(await a,null);assert.equal(reader.snapshot().data,null);assert.equal(await reader.list('sent'),null);assert.equal(n,1);
});
test('malformed sent response cannot be promoted into diagnostics',async()=>{
 const reader=createPushHistoryReader({read:async path=>path===sentPath?{ok:false,log:[]}:{log:[failedRow]}});
 await assert.rejects(reader.list('sent'));await reader.list('');
 assert.deepEqual(reader.snapshot().data.log,[failedRow]);
});
test('failed explicit full refresh never preserves old failure timestamps as current read',async()=>{
 let fail=false;const reader=createPushHistoryReader({read:async()=>{if(fail)throw Error('no history');return{log:[failedRow]};}});
 await reader.list('');fail=true;await reader.list('',true);
 assert.equal(channelReadout(null,null,'private',null,reader.snapshot().data?.log||[]).lastFailureLogAt,null);
 assert.equal(reader.snapshot().status,'unavailable');
});

test('shared Feishu draft validator rejects raw whitespace without trimming and preserves explicitly empty input',()=>{
 const hook='https://open.feishu.cn/open-apis/bot/v2/hook/fixture-exact-address';
 for(const value of [' ', '\t', ' '+hook,hook+' ',hook+'\n','\r\n'+hook,hook+'\u00a0',hook.replace('hook/','hook/ '),null,42]){
  const issue=validateFeishuDraft(value,'',true);
  assert.ok(issue);assert.ok(!issue.includes('fixture-exact-address'));
 }
 assert.equal(validateFeishuDraft(hook,'',false),null);
 assert.equal(validateFeishuDraft(hook+'/','',false),null);
 assert.equal(validateFeishuDraft(undefined,'',true),null);
 assert.equal(validateFeishuDraft('','',true),null);
});
