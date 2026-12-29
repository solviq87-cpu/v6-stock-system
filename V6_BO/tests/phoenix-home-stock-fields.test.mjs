import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {stockCardFieldLines,stockStrategyNames,homeCommandReadout,
 readPoolGroupOpen,writePoolGroupOpen,POOL_GROUP_STORAGE_KEY}
 from '../public/nova/market.js';

const read=name=>readFileSync(new URL('../public/nova/'+name,import.meta.url),'utf8');

test('stockCard fields show only present flow/caps and label the rest',()=>{
 const at=Date.parse('2026-12-25T10:00:00+08:00');
 const lines=stockCardFieldLines({amount:123456789,turnover:3.456,volumeRatio:1.8,
  totalCap:2e10,floatCap:1e10,selectedAt:at,signals:['趋势突破',{label:'量价共振'}],
  paths:['趋势突破'],hit:'首板回踩',stop:7.77},at+1000);
 const text=lines.join('\n');
 assert.match(text,/成交额 1\.23 亿 元 · 换手率 3\.46% · 量比 1\.80/);
 assert.match(text,/总市值 200\.00 亿 元 · 流通市值 100\.00 亿 元/);
 assert.match(text,/入选时间 /);
 assert.match(text,/策略 趋势突破 \/ 量价共振 \/ 首板回踩/);
 assert.match(text,/失效位 7\.77 元/);
 assert.deepEqual(stockStrategyNames({hit:['甲',{name:'乙'}]}),['甲','乙']);
});

test('stockCard missing fields stay 未判定, never fabricated',()=>{
 const text=stockCardFieldLines({}).join('\n');
 assert.doesNotMatch(text,/成交额|换手率|量比|总市值|流通市值/);
 assert.match(text,/入选时间 未判定/);
 assert.match(text,/策略 未判定/);
 assert.match(text,/失效位未判定/);
 const textOnly=stockCardFieldLines({invalid:'跌破平台且不能收回'}).join('\n');
 assert.match(textOnly,/失效位未判定 · 失效条件 跌破平台且不能收回/);
 const atOnly=stockCardFieldLines({at:Date.parse('2026-12-25T09:40:00+08:00')},
  Date.parse('2026-12-25T10:00:00+08:00')).join('\n');
 assert.match(atOnly,/入选时间 /);
});

test('home command: same-day distribution beside labelled turnover',()=>{
 const day='2026-12-24';
 const quoteAt=Date.parse(day+'T15:05:00+08:00');
 const state={trading:false,
  marketRecovery:{referenceDay:day,coverage:[{kind:'market-distribution',day,
   source:'打板客',scope:'沪深京A股',quoteAt,knownAt:quoteAt+60000,
   adv:3000,dec:2000,flat:100,observed:5100,total:5200,upLimit:60,downLimit:20}]},
  dabanke:{day,mode:'收盘',knownAt:quoteAt+120000,
   market:{quoteAt,amountLabel:'沪深北成交额',amount:9000,amountText:'9000亿元'}},
  dashboard:{counts:{signals:12,focused:2},
   rows:[{code:'002559',name:'亚威股份',focused:true},{code:'600884',name:'杉杉股份',focused:true}]},
  nextplan:{date:day,applyDate:'2026-12-25',
   plan:{picked:[{code:'002559',name:'亚威股份',invalid:'跌破7.77且不能收回'}]},relay:[]},
  paper:{pool:{positions:[{code:'002559'}]}}};
 const cmd=homeCommandReadout(state,{role:'edit',positions:1});
 assert.equal(cmd.day,day);
 assert.deepEqual(cmd.cells.map(([label,value])=>[label,value]),[
  ['上涨','3,000 家'],['下跌','2,000 家'],['平盘','100 家'],
  ['涨停','60 家'],['跌停','20 家'],['成交额','9000亿元']]);
 assert.match(cmd.cells[0][2],/沪深京A股 · 2026-12-24 · 打板客/);
 assert.match(cmd.cells[5][2],/沪深北成交额.*不同源，口径分列/);
 assert.match(cmd.headline,/盘中命中 12 只/);
 assert.equal(cmd.focused.count,2);
 assert.match(cmd.focused.names.join('、'),/亚威股份 002559/);
 assert.match(cmd.nextplan.summary,/生成日 2026-12-24 · 适用 2026-12-25 · 计划 1 只/);
 assert.match(cmd.nextplan.invalid,/失效条件：跌破7\.77/);
 assert.match(cmd.holding.declared,/申报持仓：.*未判定.*不与模拟盘相加/);
 assert.match(cmd.holding.paper,/模拟盘：持仓 1 只（模拟口径/);
});

test('home command missing data stays 未判定',()=>{
 const cmd=homeCommandReadout({},{role:'view'});
 assert.ok(cmd.cells.every(([,value])=>value==='未判定'));
 assert.match(cmd.headline,/盘中命中 未判定/);
 assert.equal(cmd.focused.count,null);
 assert.match(cmd.nextplan.summary,/未判定/);
 assert.match(cmd.nextplan.invalid,/失效条件未判定/);
 assert.match(cmd.holding.paper,/所有者权限待核验/);
});

test('pool group folding persists via localStorage-shaped storage',()=>{
 const store=new Map();
 const storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
 assert.deepEqual(readPoolGroupOpen(storage),{});
 writePoolGroupOpen('趋势形态',true,storage);
 writePoolGroupOpen('连板接力',false,storage);
 assert.deepEqual(readPoolGroupOpen(storage),{'趋势形态':true,'连板接力':false});
 assert.ok(store.has(POOL_GROUP_STORAGE_KEY));
 const broken={getItem:()=>'{bad',setItem:()=>{throw Error('full');}};
 assert.deepEqual(readPoolGroupOpen(broken),{});
 writePoolGroupOpen('精选与扫描',true,broken); // must not throw
});

test('wiring: home cards, owner-only pools, review date, drawer MA/nine-axis',()=>{
 const market=read('market.js'),home=read('home-layout.js'),terminal=read('terminal-workbench.js');
 assert.match(home,/data-home-focused/);
 assert.match(home,/data-home-nextplan/);
 assert.match(home,/data-holding-scope':'declared'/);
 assert.match(home,/navigate\('opportunities','focused'\)/);
 assert.doesNotMatch(market,/data-pool-locked|只读不可进入/);
 assert.match(market,/opportunityPoolGroups\(POOLS,ctx.role\)/);
 assert.match(market,/请先验证本人身份/);
 assert.match(market,/writePoolGroupOpen\(label,details\.open\)/);
 assert.match(market,/复盘历史日期/);
 assert.match(market,/retainedReviewUrl\(day,'paired'\)/);
 assert.match(market,/原始快照.*后效.*分开展示/);
 assert.match(market,/data-nine-axis-entry/);
 assert.match(market,/九项候选评分入口/);
 assert.match(market,/data-ma-toggle/);
 assert.match(terminal,/模拟盘口径，非申报持仓/);
 // Bottom/top bars are handled by the global scroll area: these modules add
 // no fixed/sticky inline positioning that could cover cards or controls.
 for(const source of [market,home,terminal])
  assert.doesNotMatch(source,/position\s*:\s*(fixed|sticky)|style:\s*['"][^'"]*(fixed|sticky)/);
});

test('home distinguishes a sourced zero, stale turnover and an expired distribution without another network read',()=>{
 const day='2026-12-24',now=Date.parse(day+'T10:17:00+08:00'),quoteAt=now-1000;
 const state={marketClock:{day,trading:true},trading:true,dashboard:{counts:{signals:0}},
  marketDistribution:{kind:'market-distribution-intraday',scope:'沪深京A股',source:'隔离样本',day,
   quoteAt,knownAt:now,adv:3020,dec:1850,flat:100,observed:4970,total:5020,upLimit:30,downLimit:0},
  dabanke:{day,mode:'盘中',knownAt:now,
   market:{quoteAt:now-900001,amountLabel:'沪深北成交额',amount:12345.68,amountText:'12,345.68 亿元'}}};
 const current=homeCommandReadout(state,{now});
 assert.equal(current.cells[4][1],'0 家');
 assert.equal(current.cells[5][1],'12,345.68 亿元');
 assert.match(current.headlineSummary,/盘中命中 0 只/);
 assert.match(current.amountBasis,/旧统计.*10:01:59/);
 assert.match(current.marketBasis,/沪深京A股.*10:16:59.*4970 \/ 5020/);
 assert.deepEqual(current.deadlines,[quoteAt+900001]);
 const expired=homeCommandReadout(state,{now:current.deadlines[0]});
 assert.ok(expired.cells.every(([,value])=>value==='未判定'));
 assert.match(expired.marketBasis,/已过期.*10:16:59/);
 assert.deepEqual(expired.deadlines,[]);
 const conflict=homeCommandReadout({...state,marketDistribution:{...state.marketDistribution,conflict:true}},{now});
 assert.match(conflict.marketBasis,/来源冲突/);
 assert.ok(conflict.cells.every(([,value])=>value==='未判定'));
});

test('home stops the morning statistic at the session boundary and labels retained counts separately',()=>{
 const day='2026-12-24',now=Date.parse(day+'T11:29:00+08:00');
 const state={trading:true,marketClock:{day,trading:true},marketDistribution:{
  kind:'market-distribution-intraday',scope:'沪深京A股',source:'隔离样本',day,
  quoteAt:now,knownAt:now,adv:150,dec:220,flat:10,observed:380,total:380,upLimit:1,downLimit:0}};
 const atClose=Date.parse(day+'T11:30:00+08:00');
 assert.deepEqual(homeCommandReadout(state,{now}).deadlines,[atClose+1]);
 assert.equal(homeCommandReadout(state,{now:atClose}).cells[0][1],'150 家');
 assert.equal(homeCommandReadout(state,{now:atClose+1}).cells[0][1],'未判定');
 const snapshot=homeCommandReadout({isSnapshot:true,dashboard:{counts:{signals:12}}},{now});
 assert.match(snapshot.headlineSummary,/快照命中 12 只/);
 assert.doesNotMatch(snapshot.headline,/盘中命中/);
});

test('TianShu candidate list sizes do not claim a strategy hit and keep verified zeros',()=>{
 const html=read('tianshu.html');
 const block=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
 const candidateKpi=runInNewContext(block('  function num(v){','  function str(')+
  block('  function fmtNum(','  function fmtPct(')+
  block('  function candidateKpi(','  function mapMarket(')+'\ncandidateKpi');
 const values=candidateKpi({candidates:0,signals:0,risk:0});
 assert.equal(values[0],'机会池候选');
 assert.equal(values[1],'0 只');
 assert.doesNotMatch(values.join(' '),/命中/);
 assert.equal(values[4],'信号 0 · 风险标记 0');
 for(const value of [undefined,null,false,'0',-1,1.5,NaN,Number.MAX_SAFE_INTEGER+1]){
  const missing=candidateKpi({candidates:value,focused:value,signals:value,risk:value});
  assert.equal(missing[1],'待核验');
  assert.equal(missing[4],'信号 待核验 · 风险标记 待核验');
  assert.doesNotMatch(missing[2],/重点/);
 }
 assert.equal(candidateKpi({candidates:7,focused:2})[2],'重点 2 只');
});
