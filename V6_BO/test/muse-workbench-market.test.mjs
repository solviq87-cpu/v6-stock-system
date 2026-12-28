import test from 'node:test';import assert from 'node:assert/strict';
import {parseSmartbox,workbenchSupplyFromText,createRefreshGuard,
  detectWorkbenchAnomalies,WORKBENCH_META} from '../public/nova/muse-workbench-market.mjs';
// 真实样本:2026-12-19工作台实测回包(12-18收盘,已脱敏无凭据)
const sina=[
'var hq_str_sh600519="XD贵州茅,1490,1486.4,1516.44,1522,1486.6,1516.44,1517.34,3347004,5044425977,117,1516.44,700,1516.42,100,1516.27,200,1516.01,400,1516,700,1517.34,3900,1518,100,1518.11,200,1519,300,1519.1,2026-12-18,15:34:58,00";',
'var hq_str_sh000001="上证指数,3615,3616.0424,3619.74,3625,3610,0,0,1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2026-12-18,15:30:00,00,";',
'var hq_str_sz399001="深证成指,10800,10813.261,10722.55,10850,10700,0,0,1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2026-12-18,15:30:00,00";',
'var hq_str_sz399006="创业板指,2350,2366.462,2338.39,2370,2330,0,0,1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2026-12-18,15:30:00,00";'].join('\n');
test('等价实现标注',()=>{assert.equal(WORKBENCH_META.equivalentImplementation,true);
  assert.equal(WORKBENCH_META.originalSourceExportable,false);});
test('报价五档指数真实样本',()=>{const r=workbenchSupplyFromText(sina,'sh600519');
  assert.equal(r.status,'ok');assert.equal(r.quote.price,1516.44);
  assert.equal(r.quote.bids[0].volumeHands,1.17);
  assert.equal(r.quote.volumeShares,3347004);
  assert.equal(r.indices.length,3);assert.ok(Math.abs(r.indices[0].pct-0.1)<0.01);});
test('串股/缺失不填零',()=>{assert.equal(workbenchSupplyFromText(sina,'sz000001').status,'missing');
  assert.equal(workbenchSupplyFromText('','bad').status,'invalid');});
test('腾讯搜索代码名称拼音',()=>{const r=parseSmartbox(
  'v_hint="sz~000001~平安银行~payh~GP-A^sh~000001~上证指数~szzs~ZS^hk~00700~腾讯~tx~GP-HK"');
  assert.equal(r.length,2);assert.equal(r[0].symbol,'sz000001');
  assert.equal(r[0].pinyin,'payh');assert.equal(r[1].kind,'指数');});
test('刷新代际与同戳去重',()=>{const g=createRefreshGuard();const a=g.next();
  assert.equal(g.accept(a,'2026-12-18 15:34:58').accepted,true);
  assert.equal(g.accept(a,'2026-12-18 15:34:58').accepted,false);
  const b=g.next();assert.equal(g.accept(a,'2026-12-18 15:35:00').accepted,false);
  assert.equal(g.accept(b,'2026-12-18 15:35:00').accepted,true);});
test('异动识别与未确认去重',()=>{const q={symbol:'sh600519',price:1600,pct:5,
  volumeShares:900,asOf:'2026-12-18 15:00:00'};
  const r=detectWorkbenchAnomalies({quote:q,
    history:[{price:1500,volumeShares:100},{price:1510,volumeShares:100},{price:1520,volumeShares:100}],
    dailyBars:Array.from({length:20},()=>({high:1550,low:1400,close:1500}))});
  assert.ok(r.events.length>=3);assert.ok(r.events.every(e=>e.signal===false));
  const r2=detectWorkbenchAnomalies({quote:q,unacked:new Set(r.events.map(e=>e.key))});
  assert.equal(r2.events.length,0);});

test('判定真源:拒绝/锁定报价不产异动事件',()=>{
  for(const q of [{symbol:'sh600000',price:11,pct:9,ok:false},
      {symbol:'sh600000',price:11,pct:9,locked:'locked'}]){
    const r=detectWorkbenchAnomalies({quote:q});
    assert.equal(r.status,'rejected');assert.deepEqual(r.events,[]);}});
