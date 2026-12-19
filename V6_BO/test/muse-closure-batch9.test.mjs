import test from 'node:test'; import assert from 'node:assert/strict';
import {validateBoundCard,parseSinaQuote} from '../public/nova/muse-closure-batch4.mjs';
import {validateNoEvidenceCard,createCandidateChain,dualViewportSimulation} from '../public/nova/muse-closure-batch5.mjs';
test('ok非真值变体假正常拦截',()=>{for(const ok of [-1,'-1','fail','error','off','n',null,'失败'])
  assert.equal(validateBoundCard('C04',{ok,code:'600000'}).status,'rejected');
  assert.equal(validateBoundCard('C04',{ok:true,code:'600000'}).status,'partial');});
test('空白/空对象/空数组不算present',()=>{const r=validateBoundCard('C04',{code:'   ',date:{},signal:[],outcome:'y'});
  assert.equal(r.present,1);assert.equal(r.missing,3);});
test('无证据卡空项/声称非空无items不显正常',()=>{
  assert.equal(validateNoEvidenceCard('C20',{items:[null,'',{}]},{role:'view'}).status,'empty');
  assert.equal(validateNoEvidenceCard('C20',{empty:false},{role:'view'}).status,'missing');});
test('新浪高低零/量额零与现价矛盾invalid',()=>{const p=Array(33).fill('0');
  p[1]='10';p[2]='10';p[3]='10.5';p[4]='0';p[5]='0';p[8]='100';p[9]='1000';p[30]='2026-12-18';p[31]='15:00:00';
  assert.equal(parseSinaQuote(`hq_str_sh600000="${p.join(',')}";`,'2026-12-18').sh600000.status,'invalid');
  p[4]='11';p[5]='9';p[8]='0';p[9]='0';
  assert.equal(parseSinaQuote(`hq_str_sh600000="${p.join(',')}";`,'2026-12-18').sh600000.status,'invalid');});
const bar={date:'2026-12-18',open:10,high:11,low:9,close:10,volume:100};
const chain=(bars,basis,expectedDate='2026-12-18')=>createCandidateChain({role:'view',expectedDate,fetchers:{simulated:true,
  market:async()=>({date:expectedDate,summary:'m'}),pool:async({poolId})=>({date:expectedDate,poolId,members:[{code:'600000'}]}),
  stock:async()=>({code:'600000',bars}),evidence:async()=>({code:'600000',bars:[bar],basis})}});
test('依据未判定/仅close K线/非法expectedDate不走通',async()=>{
  assert.equal((await chain([bar],['未判定：无证据']).run({poolId:'p',code:'600000'})).status,'missing');
  assert.equal((await chain([{date:'2026-12-18',close:10}],['依据x']).run({poolId:'p',code:'600000'})).status,'invalid');
  assert.equal((await chain([bar],['依据x'],'2026-02-31').run({poolId:'p',code:'600000'})).status,'rejected');
  assert.equal((await chain([bar],['量价齐升']).run({poolId:'p',code:'600000'})).status,'partial-ok');});
test('双端小数px/rem超宽伪造拦截',()=>{const base=w=>`<meta name="viewport" content="width=device-width,viewport-fit=cover"><style>body{overflow-x:hidden;min-height:44px;max-width:1120px}.t{overflow-x:auto;width:${w}}@media(max-width:640px){}</style>`;
  assert.equal(dualViewportSimulation(base('2000.5px')).pass,false);
  assert.equal(dualViewportSimulation(base('125rem')).pass,false);});
