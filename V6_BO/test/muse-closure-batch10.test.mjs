import test from 'node:test';import assert from 'node:assert/strict';
import {parseSinaQuote,fetchSinaQuotes} from '../public/nova/muse-closure-batch4.mjs';
import {validateNoEvidenceCard,createCandidateChain,dualViewportSimulation} from '../public/nova/muse-closure-batch5.mjs';
const sina=(code,date='2026-12-18')=>`hq_str_${code}="${['n','10','10','10.5','11','9','0','0','100','1000',...Array(20).fill('0'),date,'10:00:00'].join(',')}";`;
const resp=t=>({ok:true,arrayBuffer:async()=>new TextEncoder().encode(t).buffer});
test('第十批:新浪空回包/异股回包不报ok,部分缺失partial,未来日invalid',async()=>{
 assert.equal((await fetchSinaQuotes(['sh600000'],{fetchImpl:async()=>resp('')})).status,'missing');
 const wrong=await fetchSinaQuotes(['sh600000'],{fetchImpl:async()=>resp(sina('sz000001'))});
 assert.equal(wrong.status,'missing');assert.deepEqual(wrong.quotes,{});
 const part=await fetchSinaQuotes(['sh600000','sz000001'],{fetchImpl:async()=>resp(sina('sh600000'))});
 assert.equal(part.status,'partial');assert.deepEqual(part.missingCodes,['sz000001']);
 assert.equal(parseSinaQuote(sina('sh600000','2099-01-01')).sh600000.status,'invalid');
 assert.equal(parseSinaQuote(sina('sh600000'),'2026-02-31').sh600000.status,'invalid');});
test('第十批:无证据卡空对象missing,嵌套空empty,empty矛盾invalid',()=>{
 assert.equal(validateNoEvidenceCard('C20',{},{role:'view'}).status,'missing');
 assert.equal(validateNoEvidenceCard('C20',{items:[[null],{a:undefined}]},{role:'view'}).status,'empty');
 assert.equal(validateNoEvidenceCard('C20',{empty:true,items:[{x:1}]},{role:'view'}).status,'invalid');
 assert.equal(validateNoEvidenceCard('C20',{empty:false,items:[null]},{role:'view'}).status,'invalid');
 assert.equal(validateNoEvidenceCard('C20',{items:[{x:1}]},{role:'view'}).status,'partial');});
const bar={date:'2026-12-18',open:10,high:11,low:9,close:10.5,volume:100};
const chain=(basis,marketDate='2026-12-18')=>createCandidateChain({role:'view',expectedDate:'2026-12-18',fetchers:{
 market:async()=>({date:marketDate,summary:'m'}),pool:async()=>({date:'2026-12-18',poolId:'p',members:[{code:'600000'}]}),
 stock:async()=>({code:'600000',bars:[bar]}),evidence:async()=>({code:'600000',bars:[bar],basis})}}).run({poolId:'p',code:'600000'});
test('第十批:中文否定依据/裸数字不冒充证据,日期垃圾后缀invalid',async()=>{
 for(const b of ['未知','暂无','待判定','无法判断','不确定',[0],{a:0},0])
  assert.equal((await chain(b)).status,'missing',JSON.stringify(b));
 assert.equal((await chain(['量比放大'], '2026-12-18garbage')).status,'invalid');
 assert.equal((await chain([{score:82,reason:'放量突破'}])).status,'partial-ok');});
test('第十批:双端模拟空格/大小写/vw/%/calc超宽绕过拦截',()=>{
 const base=w=>`<meta name="viewport" content="width=device-width, viewport-fit=cover"><style>.a{overflow-x:hidden;min-height:44px;max-width:1120px}@media(max-width:640px){.a{}}.b{overflow-x:auto}.c{${w}}</style>`;
 for(const w of ['width :2000px','WIDTH:2000PX','width:200vw','width:500%','width:calc(2000px)','flex-basis:2000px','width:60cm'])
  assert.equal(dualViewportSimulation(base(w)).pass,false,w);
 assert.equal(dualViewportSimulation(base('width:100%')).pass,true);});
import {validateBoundCard} from '../public/nova/muse-closure-batch4.mjs';
import {redactText,stripSensitive} from '../public/nova/muse-wiring-sensitive.mjs';
test('第十批红方独立:F1顶层聚合/F2拒绝换名/F3脱敏形态',async()=>{
 const stale=await fetchSinaQuotes(['sh600000'],{expectedDate:'2026-12-18',fetchImpl:async()=>resp(sina('sh600000','2020-01-02'))});
 assert.equal(stale.status,'partial');
 const http=await fetchSinaQuotes(['sh600000'],{fetchImpl:async()=>({ok:'false',status:500,arrayBuffer:async()=>new ArrayBuffer(0)})});
 assert.equal(http.status,'error');
 assert.equal(validateBoundCard('C04',{code:'600000',date:'2026-12-18',signal:'s',outcome:'o',status:'locked',success:false}).status,'locked');
 assert.equal(validateNoEvidenceCard('C20',{items:[{x:1}],status:'locked',success:false},{role:'view'}).status,'locked');
 for(const t of ['{"token":"SECRET123"}',"'apiKey': 'SECRET123'",'access_token=SECRET123','client_secret=SECRET123','Authorization: Basic dXNlcjpwYXNz','https://user:pass123@example.com/x'])
  assert.ok(!redactText(t).includes('SECRET123')&&!redactText(t).includes('pass123')&&!redactText(t).includes('dXNlcjpwYXNz'),t);
 assert.deepEqual(stripSensitive({bearer:'x',jwt:'y',signingKey:'z',token2:'w',keep:1}),{keep:1});});
test('第十批红方独立:H4矛盾字段/H5否定items/H8跨步矛盾',async()=>{
 assert.equal(validateNoEvidenceCard('C20',{items:['无证据']},{role:'view'}).status,'empty');
 assert.equal(validateNoEvidenceCard('C20',{items:[{status:'locked'}]},{role:'view'}).status,'empty');
 const mk=patch=>createCandidateChain({role:'view',expectedDate:'2026-12-18',fetchers:{
  market:async()=>({date:'2026-12-18',summary:'m',status:'locked',success:false}),
  pool:async()=>({date:'2026-12-18',poolId:'p',members:[{code:'600000'}]}),
  stock:async()=>({code:'600000',bars:[bar]}),
  evidence:async()=>({code:'600000',bars:[bar],basis:['依据']}),...patch}}).run({poolId:'p',code:'600000'});
 assert.equal((await mk({})).status,'locked');
 assert.equal((await mk({market:async()=>({date:'2026-12-18',summary:'m'}),
  stock:async()=>({code:'600000',symbol:'000001',bars:[bar]})})).status,'cross-stock');
 assert.equal((await mk({market:async()=>({date:'2026-12-18',summary:'m'}),
  evidence:async()=>({code:'600000',bars:[{...bar,open:99,high:100,low:98,close:99}],basis:['依据']})})).status,'invalid');});
