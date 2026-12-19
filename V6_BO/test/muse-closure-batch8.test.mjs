import test from 'node:test'; import assert from 'node:assert/strict';
import {validateBoundCard,parseSinaQuote,fetchSinaQuotes} from '../public/nova/muse-closure-batch4.mjs';
import {validateNoEvidenceCard,createCandidateChain,dualViewportSimulation} from '../public/nova/muse-closure-batch5.mjs';
test('ok变体假正常拦截',()=>{for(const ok of [0,'0','FALSE','No'])
  assert.equal(validateBoundCard('C04',{ok,code:'600000'}).status,'rejected');
  assert.equal(validateNoEvidenceCard('C20',{ok:'FALSE',items:[1]},{role:'view'}).status,'rejected');});
test('新浪非法日历日期与fetch错误脱敏',async()=>{
  const p=Array(33).fill('0');p[1]='10';p[2]='10';p[3]='10.5';p[4]='11';p[5]='9';p[30]='2026-02-31';p[31]='15:00:00';
  assert.equal(parseSinaQuote(`hq_str_sh600000="${p.join(',')}";`,'2026-02-31').sh600000.status,'invalid');
  const r=await fetchSinaQuotes(['sh600000'],{fetchImpl:async()=>{throw new Error('call 13800138000')}});
  assert.ok(!r.error.includes('13800138000'));});
const chain=(bars,basis)=>createCandidateChain({role:'view',expectedDate:'2026-12-18',fetchers:{simulated:true,
  market:async()=>({date:'2026-12-18',summary:'m'}),pool:async({poolId})=>({date:'2026-12-18',poolId,members:[{code:'600000'}]}),
  stock:async()=>({code:'600000',bars}),evidence:async()=>({code:'600000',bars:[{date:'2026-12-18',open:10,high:11.0,low:9.0,close:10,volume:100}],basis})}});
test('K线OHLC矛盾/重复日期/空依据不走通',async()=>{
  assert.equal((await chain([{date:'2026-12-18',close:10,open:99,high:9,low:11,volume:-5}],['x']).run({poolId:'p',code:'600000'})).status,'invalid');
  assert.equal((await chain([{date:'2026-12-18',open:10,high:11.0,low:9.0,close:10,volume:100},{date:'2026-12-18',open:10,high:11.0,low:9.0,close:10,volume:100}],['x']).run({poolId:'p',code:'600000'})).status,'invalid');
  assert.equal((await chain([{date:'2026-12-18',open:10,high:11.0,low:9.0,close:10,volume:100}],['   ']).run({poolId:'p',code:'600000'})).status,'missing');
  assert.equal((await chain([{date:'2026-12-18',open:10,high:11.0,low:9.0,close:10,volume:100}],{a:null}).run({poolId:'p',code:'600000'})).status,'missing');});
test('双端min-width超宽伪造拦截',()=>{
  const html=`<meta name="viewport" content="width=device-width,viewport-fit=cover"><style>body{overflow-x:hidden;min-height:44px;max-width:1120px}.t{overflow-x:auto;min-width:2000px}@media(max-width:640px){}</style>`;
  assert.equal(dualViewportSimulation(html).pass,false);});
