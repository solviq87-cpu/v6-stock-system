import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {closedDailyRows, parseSelectionCommand, evaluateSelectionCommand, selectionCommandDay, createCommandSelection} from '../public/nova/command-selection.mjs';
const require = createRequire(import.meta.url);
const {closedDailyContext, commandSelectionContext} = require('../src/core/command-selection-view.js');
const now = Date.parse('2026-11-25T14:00:00+08:00'), day = '2026-11-25';
const dates = ['2026-11-19','2026-11-20','2026-11-23','2026-11-24','2026-11-25'];
const isTradingDay = value => ![0, 6].includes(new Date(value + 'T12:00:00Z').getUTCDay());
const stock = (code, overrides = {}) => ({code, name: '隔离测试股票 ' + code, sector: '半导体', score: 80,
  quoteAt: now - 1000, quoteSource: 'eastmoney', tradeDate: day, price: 10, ...overrides});
const funds = (main = 100, overrides = {}) => dates.map(date => ({date, main, source: 'eastmoney',
  fundsMethod: 'vendor-order-size-estimate', unit: 'CNY', retrievedAt: now - 100, sourceTimestamp: null, ...overrides}));
function scenario(overrides = {}) {
  const rows = [stock('600001'), stock('600002', {score: 90}), stock('600003', {sector: '材料', score: 95})];
  const server = {candidatePool: rows, fundDays: new Map([['600001', funds(100)], ['600002', funds(300)], ['600003', funds(1000)]])};
  const state = {marketClock: {day, trading: true}, pool: rows, ...overrides};
  const flowContext = commandSelectionContext(server, {day, days: 5, now, isTradingDay});
  return {server, state, flowContext};
}

test('bounded grammar accepts the requested five-day chip query and normalizes fullwidth digits', () => {
  const query = parseSelectionCommand('近５日主力净流入前５的芯片股');
  assert.deepEqual({...query, raw: ''}, {ok: true, metric: 'flow', days: 5, limit: 5, theme: '芯片', explicitAllMarket: false, raw: ''});
  assert.equal(parseSelectionCommand('芯片股按精选评分前3').theme, '芯片');
  assert.equal(parseSelectionCommand('共振分前3').metric, 'resonance');
});

test('unsupported conditions and historical score windows fail visibly instead of dropping clauses', () => {
  for (const query of ['近5日评分前3', '评分前3且利润大于2', '明日保证涨停', '评分前0', '评分前99', '近11日主力净流入前5', '评分共振前3', ''])
    assert.equal(parseSelectionCommand(query).ok, false, query);
});

test('compound conditions preserve every comparison and normalize percentages and CNY amount units',()=>{
  const query=parseSelectionCommand('近５日主力净流入前５的芯片股，评分至少８０且涨幅小于５％且成交额大于１亿元且排除ST');
  assert.equal(query.ok,true);assert.equal(query.days,5);assert.equal(query.theme,'芯片');
  assert.deepEqual(query.filters.map(f=>[f.metric,f.op,f.value]),[['score','>=',80],['pct','<',5],['amount','>',1e8],['notST','exclude',undefined]]);
  assert.equal(parseSelectionCommand('评分前3且共振>=2').filters[0].value,2);
  for(const text of ['评分前3且换手率小于2亿元','评分前3或者共振前3','评分前3且未知条件','评分前3且精选评分大于101',
    '评分前3且共振大于2.5','评分前3且涨幅小于5%且保证明天盈利','评分前3且不含次新'])
    assert.equal(parseSelectionCommand(text).ok,false,text);
});

test('compound ranking excludes failed conditions, retains original evidence and never turns missing values into zero',()=>{
  const args=scenario();
  args.state.pool.forEach(row=>Object.assign(row,{receivedAt:now-500,quoteMode:'public-live-unverified',pct:3,amount:2e8,turnover:2,suspended:false}));
  args.state.pool[0].pct=6;
  const query='近5日主力净流入前5的芯片股且评分至少80且涨幅小于5%且成交额大于1亿元且排除停牌';
  const value=evaluateSelectionCommand(query,{...args,now});
  assert.deepEqual(value.items.map(row=>row.code),['600002']);assert.equal(value.coverage.filtered,1);
  assert.equal(value.items[0].commandConditions.length,4);assert.match(value.items[0].selectionWhy,/涨幅.*实际 3%.*原时点/);
  args.state.pool[1].amount=null;
  const missing=evaluateSelectionCommand(query,{...args,now});
  assert.equal(missing.status,'data-missing');assert.equal(missing.coverage.missing,1);assert.match(missing.message,/成交额.*原值、单位或时点/);
  args.state.pool[1].amount=0;
  const zero=evaluateSelectionCommand(query,{...args,now});assert.equal(zero.status,'no-match');assert.equal(zero.coverage.missing,0);
});

test('compound filters require their own original quote clocks and cannot silently assume normal trade status',()=>{
  const state={marketClock:{day},pool:[stock('600001',{pct:2,amount:1e8,quoteMode:'public-live-unverified'})]};
  assert.equal(evaluateSelectionCommand('评分前3且涨幅大于1%',{state,now}).status,'data-missing');
  state.pool[0].receivedAt=now-500;
  assert.equal(evaluateSelectionCommand('评分前3且涨幅大于1%',{state,now}).items.length,1);
  assert.equal(evaluateSelectionCommand('评分前3且排除停牌',{state,now}).status,'data-missing');
  state.pool[0].suspended=false;
  assert.equal(evaluateSelectionCommand('评分前3且排除停牌',{state,now}).items.length,1);
  state.pool[0].amountUnit='USD';
  assert.equal(evaluateSelectionCommand('评分前3且成交额大于1万元',{state,now}).items.length,0);
});

test('the read projection preserves original daily dates, unknown amounts and knownAt without altering state', () => {
  const {server} = scenario();
  server.fundDays.get('600001')[0].main = null;
  const before = JSON.stringify([...server.fundDays]);
  const result = commandSelectionContext(server, {day, days: 5, now, isTradingDay});
  assert.deepEqual(result.expectedDays, dates);
  assert.equal(result.flowHistory['600001'][0].main, null);
  assert.equal(result.flowHistory['600001'][0].knownAt, now - 100);
  assert.equal(result.flowHistory['600001'][0].sourceTimestamp, null);
  assert.equal(result.coverage.complete, 2);
  assert.equal(result.canTrade, false);
  assert.equal(JSON.stringify([...server.fundDays]), before);
});

test('a complete five-trading-day history ranks chip/semiconductor samples with original evidence', () => {
  const args = scenario();
  const result = evaluateSelectionCommand('近5日主力净流入前5的芯片股', {...args, now});
  assert.deepEqual(result.items.map(row => row.code), ['600002', '600001']);
  assert.deepEqual(result.items.map(row => row.commandValue), [1500, 500]);
  assert.match(result.items[0].selectionWhy, /半导体.*2026-11-19 至 2026-11-25.*eastmoney/);
  assert.match(result.scope, /非全市场/);
  assert.ok(result.items.every(row => row.canTrade === false && row.commandObservation));
});

test('today funds cannot impersonate five days and incomplete coverage stays explicit', () => {
  const args = scenario();
  args.flowContext.flowHistory['600002'].pop();
  args.state.pool[1].mainInflow = 1e12;
  args.state.pool[1].fundsSourceTimestamp = now - 2000;
  args.state.pool[1].fundsRetrievedAt = now - 1000;
  args.state.pool[1].fundsSource = 'eastmoney';
  args.state.pool[1].fundsMethod = 'vendor-order-size-estimate';
  args.state.pool[1].fundsUnit = 'CNY';
  const result = evaluateSelectionCommand('近5日主力净流入前5的芯片股', {...args, now});
  assert.equal(result.status, 'partial');
  assert.equal(result.coverage.missing, 1);
  assert.deepEqual(result.items.map(row => row.code), ['600001']);
  assert.match(result.message, /1 只缺少完整 5 个交易日/);
});

test('unknown/zero/negative funds remain distinct and never become a positive inflow candidate', () => {
  const args = scenario();
  args.flowContext.flowHistory['600001'].forEach(row => row.main = 0);
  args.flowContext.flowHistory['600002'].forEach(row => row.main = -1);
  let result = evaluateSelectionCommand('近5日主力净流入前5的芯片股', {...args, now});
  assert.equal(result.status, 'no-match');assert.equal(result.coverage.missing, 0);assert.equal(result.items.length, 0);
  args.flowContext.flowHistory['600001'][0].main = null;
  result = evaluateSelectionCommand('近5日主力净流入前5的芯片股', {...args, now});
  assert.equal(result.status, 'data-missing');assert.equal(result.coverage.missing, 1);
});

test('duplicate dates, mixed sources, future receipts and unverified units invalidate a funds window', () => {
  const mutations = [
    rows => rows.push({...rows[0], main: 999999}),
    rows => {rows[0].source = 'another-provider';},
    rows => {rows[0].knownAt = now + 1;rows[0].retrievedAt = now + 1;},
    rows => {rows[0].unit = '万元';},
    rows => {rows[0].fundsMethod = 'price-proxy';},
    rows => {rows[0].sourceTimestamp = now - 1000;}
  ];
  for (const mutate of mutations) {
    const args = scenario();
    args.state.pool = args.state.pool.slice(0, 1);
    mutate(args.flowContext.flowHistory['600001']);
    const result = evaluateSelectionCommand('近5日主力净流入前5', {...args, now});
    assert.equal(result.status, 'data-missing');assert.deepEqual(result.items, []);
  }
});

test('the projection rejects future, synthetic and missing acquisition times without inventing timestamps', () => {
  const {server} = scenario();
  server.fundDays.set('600001', funds(100, {retrievedAt: undefined}));
  server.fundDays.set('600002', funds(100, {retrievedAt: now + 1}));
  server.fundDays.set('600003', funds(100, {synthetic: true}));
  const result = commandSelectionContext(server, {day, days: 5, now, isTradingDay});
  assert.equal(result.coverage.complete, 0);assert.equal(result.coverage.rejectedRecords, 15);
  assert.ok(Object.values(result.flowHistory).every(rows => rows.length === 0));
});

test('missing trading calendar does not treat five observed records as five consecutive trading days', () => {
  const args = scenario();
  args.flowContext = commandSelectionContext(args.server, {day, days: 5, now});
  assert.equal(args.flowContext.status, 'missing-calendar');
  assert.deepEqual(args.flowContext.expectedDays, []);
  assert.equal(evaluateSelectionCommand('近5日主力净流入前5', {...args, now}).status, 'data-missing');
});

test('old dates, source-less quotes and blocked candidates cannot enter same-day score results', () => {
  const state = {marketClock: {day}, pool: [stock('600001'), stock('600002', {blocked: true}),
    stock('600003', {quoteAt: now - 86400000, tradeDate: '2026-11-24'}),
    stock('600004', {quoteSource: undefined}), stock('600005', {quoteAt: undefined, tradeDate: undefined}),
    stock('600006', {synthetic: true}), stock('600007', {score: null})]};
  const result = evaluateSelectionCommand('精选评分前5', {state, now});
  assert.deepEqual(result.items.map(row => row.code), ['600001']);
  assert.equal(result.coverage.missing, 1);
});

test('score and resonance rankings use independent strategy membership rather than repeated factors', () => {
  const {state} = scenario();
  state.pool[1].signals = ['趋势条件', '资金条件', '位置条件'];
  const resonanceByCode = {
    '600001': {day, count: 2, strategies: [{id: 'ranked', day}, {id: 'relay-first', day}, {id: 'relay-first', day}]},
    '600002': {day, count: 1, strategies: [{id: 'ranked', day}]},
    '600003': {day, count: 1, strategies: [{id: 'ranked', day}]}
  };
  const result = evaluateSelectionCommand('共振分前3', {state, now, resonanceByCode});
  assert.equal(result.items[0].code, '600001');assert.equal(result.items[0].commandValue, 2);
  assert.equal(result.items.find(row => row.code === '600002').commandValue, 1);
  const score = evaluateSelectionCommand('精选评分前2', {state, now});
  assert.deepEqual(score.items.map(row => row.code), ['600003', '600002']);
  assert.equal(evaluateSelectionCommand('共振分前3', {state, now}).status, 'data-missing', 'the frontend never invents missing authoritative resonance');
});

test('source date remains the closed-session day and limits are enforced by the projection', () => {
  assert.equal(selectionCommandDay({closeSession: {day: '2026-11-24'}, marketClock: {day}}), '2026-11-24');
  assert.equal(commandSelectionContext({}, {day: '2026-02-30', now}).ok, false);
  assert.equal(commandSelectionContext({}, {day: '2026-11-26', now}).ok, false);
  assert.equal(commandSelectionContext({}, {day, days: 0, now}).ok, false);
  assert.equal(commandSelectionContext({}, {day, days: 11, now}).ok, false);
  const rows = Array.from({length: 205}, (_, n) => stock(String(600001 + n)));
  const result = commandSelectionContext({candidatePool: rows}, {day, days: 5, now, isTradingDay});
  assert.equal(result.coverage.returned, 200);assert.equal(result.coverage.truncated, true);
});

class El {
  constructor(tag) {this.tag = tag;this.children = [];this.listeners = {};this.dataset = {};this.disabled = false;this.value = '';}
  append(...children) {this.children.push(...children);}
  prepend(...children) {this.children.unshift(...children);}
  replaceChildren(...children) {this.children = children;}
  addEventListener(name, callback) {this.listeners[name] = callback;}
  setAttribute(key, value) {this[key] = value;}
}
const text = node => [node?.textContent || '', ...(node?.children || []).map(text)].join(' ');
const find = (node, fn) => fn(node) ? node : (node.children || []).map(child => find(child, fn)).find(Boolean);
test('command UI loads only on submit, reuses same-day history and exposes no mutating API', async () => {
  global.Node = El;
  global.document = {createElement: tag => new El(tag), createTextNode: textContent => Object.assign(new El('text'), {textContent})};
  const actualNow = Date.now(), actualDay = new Date(actualNow + 28800000).toISOString().slice(0,10);
  const row = stock('600001', {tradeDate: actualDay, quoteAt: actualNow - 1000});
  const calls = [], updates = [], controller = new AbortController();
  const ctx = {state: {marketClock: {day: actualDay}, pool: [row]}, signal: controller.signal,
    api: async (...args) => {calls.push(args);return {ok: true, day: actualDay, days: 5, expectedDays: [], flowHistory: {}};},
    onState: fn => updates.push(fn), selectStock() {}};
  const view = createCommandSelection(ctx);
  assert.deepEqual(calls, []);
  const input = find(view, node => node.tag === 'input'), form = find(view, node => node.tag === 'form');
  input.value = '近5日主力净流入前5的芯片股';
  form.listeners.submit({preventDefault() {}});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 1);assert.equal(calls[0][0], '/api/selection-command/context?days=5');
  assert.equal(calls[0][1].method, undefined);
  assert.match(text(view), /暂不生成排名/);
  form.listeners.submit({preventDefault() {}});await new Promise(resolve => setImmediate(resolve));
  updates[0]();assert.equal(calls.length, 1);
  controller.abort();
});

test('shared template controls delete through the original endpoint and do not revive stale device shortcuts',async()=>{
 global.Node=El;
 global.document={createElement:tag=>new El(tag),createTextNode:textContent=>Object.assign(new El('text'),{textContent})};
 const controller=new AbortController(),raw='精选评分前5且股价低于20元',id='a'.repeat(64),calls=[],updates=[];
 let active=true,delay=null;
 const ctx={role:'edit',state:{},signal:controller.signal,viewMemory:{commandTemplates:['旧设备模板']},
  api:async(url,options={})=>{
   calls.push({url,options});
   if(options.method==='POST'){
    assert.equal(options.body.action,'delete-template');assert.equal(options.body.id,id);assert.equal(options.body.expectedRevision,1);
    active=false;return {ok:true,result:{id,revision:2,removed:true,canTrade:false}};
   }
   if(delay)await delay;
   return {ok:true,result:{researchOnly:true,canTrade:false,templates:active?[{id,raw,revision:1}]:[],
    removed:active?[]:[{id,revision:2}]}};
  },onState:fn=>updates.push(fn),selectStock(){}};
 const view=createCommandSelection(ctx),read=find(view,n=>n.tag==='button'&&text(n).trim()==='读取共享模板');
 assert.equal(calls.length,0);assert.equal(text(view).includes('旧设备模板'),false);
 await read.listeners.click({});assert.ok(text(view).includes(raw));
 const remove=find(view,n=>n.tag==='button'&&text(n).trim()==='删除模板');assert.ok(remove);
 await remove.listeners.click({});assert.ok(calls.some(c=>c.options.method==='POST'));
 assert.equal(text(view).includes(raw),false);assert.deepEqual(ctx.viewMemory.commandTemplates,[]);
 active=true;await read.listeners.click({});assert.ok(text(view).includes(raw));
 let resume;delay=new Promise(resolve=>{resume=resolve;});const pending=read.listeners.click({});
 ctx.role='view';updates.forEach(fn=>fn());assert.equal(text(view).includes(raw),false);
 resume();await pending;assert.equal(text(view).includes(raw),false);assert.deepEqual(ctx.viewMemory.commandTemplates,[]);
 controller.abort();
});

test('conflicting original quotes and future score receipts cannot select a security', () => {
  const first=stock('600001'), changed={...first,price:first.price+1};
  const rank=pool=>evaluateSelectionCommand('精选评分前5',{state:{pool},day,now});
  const declared=[{sourceConflict:true},{quoteSourceConflict:true},{conflict:true},
    {evidenceStatus:'conflict'},{quoteStatus:'conflict'}].map(patch=>[{...first,...patch}]);
  for(const pool of [[first,changed],[changed,first],...declared]){
    const result=rank(pool);
    assert.equal(result.status,'evidence-conflict');
    assert.equal(result.coverage.conflicting,1);
    assert.deepEqual(result.items,[]);
  }
  assert.equal(rank([first,{...first}]).items.length,1);
  const latest={...first,quoteAt:first.quoteAt+1,price:11,score:85};
  for(const rows of [[first,changed,latest],[latest,first,changed]]){
    const result=rank(rows);
    assert.equal(result.status,'observed');assert.equal(result.items[0].commandValue,85);
  }
  const mixed=rank([first,changed,stock('600002')]);
  assert.equal(mixed.status,'partial');assert.deepEqual(mixed.items.map(row=>row.code),['600002']);
  for(const late of [{receivedAt:now+1},{strategyAt:now+1}]){
    assert.equal(rank([{...first,...late}]).status,'data-missing');
  }
});

test('conflict visibility cannot bypass withdrawal, identity, artificial-data, trading or risk vetoes',()=>{
  const first=stock('600001');
  const rank=patch=>evaluateSelectionCommand('精选评分前5',{state:{pool:[{...first,sourceConflict:true,...patch}],marketClock:{day}},day,now});
  for(const patch of [{withdrawn:true},{quoteConflict:true},{quoteMissingReason:'conflicting-quote-evidence'},
    {missingReason:'invalid-reception-time'},{quoteStatus:'future'},{symbol:'600002'},{synthetic:true},
    {tradeStatus:'suspended'},{riskBlocked:true}]){
    const result=rank(patch);
    assert.equal(result.status,'data-missing',JSON.stringify(patch));
    assert.equal(result.coverage.observed,0);
    assert.equal(result.coverage.conflicting,0);
    assert.deepEqual(result.items,[]);
  }
});

test('hard suspension and padded ST labels exclude candidates before ranking or a favorable OR condition',()=>{
  for(const risk of [{tradeStatus:'suspended'},{tradeStatus:'halted'},{name:'　*ST测试'}]){
    const row=stock('600001',{receivedAt:now,pct:3,score:99,...risk});
    const state={pool:[row],marketClock:{day}};
    for(const query of ['精选评分前5','组合【测试】任一：精选评分前5且涨幅>0%且股价>9元']){
      assert.deepEqual(evaluateSelectionCommand(query,{state,now}).items,[]);
    }
  }
});

test('counted conditions retain each executed comparison and reject impossible prices or negative turnover',()=>{
  const raw='组合【观察】任一：评分前3且股价>9元且换手率>=2%且涨幅>5%';
  const state={pool:[stock('600001',{receivedAt:now,turnover:-1,pct:2})],marketClock:{day}};
  const first=evaluateSelectionCommand(raw,{state,now}).items[0];
  assert.deepEqual(first.commandConditions.map(c=>c.satisfied),[true,null,false]);
  assert.match(first.selectionWhy,/不成立，实际 2%/);
  for(const price of [0,-1]){
    state.pool[0].price=price;
    assert.equal(evaluateSelectionCommand('评分前3且股价<1元',{state,now}).status,'data-missing');
  }
});

test('graphical all, any and counted clauses enumerate unknowns and mandatory exclusion independently',()=>{
  const values=[false,true,null];
  for(const minimum of [1,2,3]){
    const mode=minimum===1?'任一':minimum===2?'至少2项':'全部';
    const raw='组合【考察】'+mode+'：评分前3且股价>10元且换手率>2%且涨幅>5%且排除停牌';
    for(const a of values)for(const b of values)for(const c of values)for(const halt of [false,null]){
      const set=(value,threshold)=>value===null?null:threshold+(value?1:0);
      const state={marketClock:{day},pool:[stock('600001',{receivedAt:now,price:set(a,10),turnover:set(b,2),pct:set(c,5),suspended:halt})]};
      const r=evaluateSelectionCommand(raw,{now,state}),facts=[a,b,c];
      const yes=facts.filter(v=>v===true).length,unknown=facts.filter(v=>v===null).length;
      const expected=yes+unknown<minimum?'no-match':halt===null||yes<minimum?'data-missing':'observed';
      assert.equal(r.status,expected,JSON.stringify({minimum,a,b,c,halt}));
      if(expected==='observed')assert.deepEqual(r.items[0].commandConditions.map(v=>v.satisfied),[...facts,true]);
    }
  }
});

test('exclusive bounds and equality reject unreachable full conjunctions while alternatives remain reachable',()=>{
  for(const [lo,hi] of [['>','<='],['>=','<'],['=','<'],['>','=']]){
    const comparison='精选评分前5且成交额'+lo+'1亿元且成交额'+hi+'10000万元';
    for(const prefix of ['','组合【边界】全部：','组合【边界】至少2项：']){
      const result=parseSelectionCommand(prefix+comparison);
      assert.equal(result.ok,false);assert.match(result.error,/阈值互斥/);
    }
    assert.equal(parseSelectionCommand('组合【区间外】任一：'+comparison).ok,true);
  }
  assert.equal(parseSelectionCommand('精选评分前5且评分>=80且评分<=80').ok,true);
});

test('date cells share Shanghai formatting across browser time zones and reject invalid epochs',async()=>{
  const {dateTime}=await import('../public/nova/ui.js');
  const reference=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'medium',hour12:false});
  const times=[Date.parse('2026-12-01T15:59:59Z'),Date.parse('2026-12-01T16:00:00Z'),Date.parse('2026-12-02T16:00:00Z')];
  for(const n of times)assert.equal(dateTime(n),reference.format(n));
  for(const n of [1e18,NaN,null,'','invalid'])assert.equal(dateTime(n),'日期未知');
});

test('nested count/all/not preserves unknown and vetoes across the real selection path',()=>{
 const raw='组合【复核】至少2项：评分前3且全部（股价>10元、取反（换手率>2%））且涨幅>5%且精选评分>=80分且排除停牌';
 const parsed=parseSelectionCommand(raw);
 assert.equal(parsed.ok,true);assert.equal(parsed.tree.op,'count');
 for(const a of [true,false,null])for(const b of [true,false,null])for(const c of [true,false,null]){
  const above=(state,limit)=>state===null?null:state?limit+1:limit;
  const sample=stock('600001',{price:above(a,10),turnover:above(b,2),pct:above(c,5),suspended:false,receivedAt:now});
  const state={marketClock:{day},pool:[sample]};
  // The third count input is the known 80-point score. At least one of
  // (a AND NOT b) or c must therefore be supported by actual evidence.
  const first=a===false||b===true?false:a===true&&b===false?true:null;
  const expected=first===true||c===true?'observed':first===false&&c===false?'no-match':'data-missing';
  const r=evaluateSelectionCommand(raw,{state,now});
  assert.equal(r.status,expected,JSON.stringify({a,b,c}));
  for(const patch of [{suspended:true},{riskBlocked:true},{name:'*ST示例'}]){
   assert.equal(evaluateSelectionCommand(parsed,{state:{...state,pool:[{...sample,...patch}]},now}).items.length,0);
  }
 }
 const single='组合【未知】全部：评分前3且取反（换手率>2%）';
 const row=stock('600001',{receivedAt:now});
 const run=(q,pool,context)=>evaluateSelectionCommand(q,{state:{pool,marketClock:{day}},now,context});
 assert.equal(run(single,[row]).status,'data-missing');
 assert.equal(run(single,[{...row,sourceConflict:true}]).status,'evidence-conflict');
 assert.equal(run(single,[row,{...row,price:12}]).status,'evidence-conflict');
 const metric='组合【资料】任一：评分前3且涨幅>-8%且取反（报告期净资产收益率>5%）';
 const context={day,byCode:{'600001':{roePct:{value:4,source:'归档财报',unit:'%',knownAt:now,conflict:true}}}};
 for(const value of [4,null]){
   context.byCode['600001'].roePct.value=value;
   assert.equal(run(metric,[{...row,pct:3}],context).status,'evidence-conflict');
 }
 const negateGroup='组合【组内取反】全部：评分前3且取反（任一（涨幅>5%、换手率>2%））';
 for(const [pct,turnover,expected] of [[0,0,'observed'],[8,null,'no-match'],[0,null,'data-missing']]){
   assert.equal(run(negateGroup,[{...row,pct,turnover}]).status,expected);
 }
});

test('bounded nested grammar refuses unknown nodes, duplicated evidence, in-group exclusions and impossible counts',()=>{
 const prefix='组合【校验】全部：评分前3且';
 for(const clause of ['取反（）','取反（股价>9元、换手率>2%）','未知（股价>9元）','任一（排除ST、股价>9元）',
  '至少3项（股价>9元、涨幅>1%）','任一（股价>9元、取反（价格超过9元））','任一（股价>9元、、涨幅>1%）',
  '任一（股价>9元、换手率>1%','任一（全部（取反（涨幅>1%）））','取反（未登记属性>0）',
  '全部（股价>9元、股价<=9元）','全部（股价>9元、涨幅>1%、换手率>1%、共振分>1次、精选评分>5分、主力净额>0元、成交额>0元）']){
  assert.equal(parseSelectionCommand(prefix+clause).ok,false,clause);
 }
 assert.equal(parseSelectionCommand(prefix+'任一（股价<9元、股价>20元）').ok,true);
 const original='组合【旧式】任一：评分前3且股价<9元且股价>20元且排除ST';
 const old=parseSelectionCommand(original);assert.equal(old.ok,true);assert.equal(old.raw,original);assert.equal(old.tree,undefined);
});

test('command funds reject foreign, withdrawn, late and contradictory evidence before projection',()=>{
 for(const patch of [{code:'600002'},{symbol:'600002'},{fundsConflict:true},{withdrawn:true},
  {knownAt:now+1},{availableAt:now+1},{upstream:'other'},{fundsUnit:'shares'},{mainInflow:999}]){
  const args=scenario(),cache=args.server.fundDays.get('600001');
  Object.assign(cache[2],patch);
  args.flowContext=commandSelectionContext(args.server,{day,days:5,now,isTradingDay});
  assert.equal(args.flowContext.coverage.complete,2,JSON.stringify(patch));
  const result=evaluateSelectionCommand('近5日主力净流入前5的芯片股',{...args,now});
  assert.deepEqual(result.items.map(r=>r.code),['600002']);
  assert.equal(result.status,'partial');
 }
});
test('an invalid duplicate cannot leave an apparently unique good match or leak next-day receipts',()=>{
 const {server}=scenario(),cache=server.fundDays.get('600001');
 cache.push({...cache[0],withdrawn:true});
 server.fundDays.get('600002')[0].retrievedAt=now+86400000;
 const result=commandSelectionContext(server,{day,days:5,now:now+86400000,isTradingDay});
 assert.equal(result.coverage.complete,1);
 for(const code of ['600001','600002'])assert.equal(result.flowHistory[code].some(r=>r.date===dates[0]),false);
});

test('no verifiable candidate rows cannot be described as a checked negative result',()=>{
 const result=evaluateSelectionCommand('精选评分前3',{state:{marketClock:{day},pool:[]},now});
 assert.equal(result.status,'data-missing');
 assert.equal(evaluateSelectionCommand('精选评分前3',{state:{marketClock:{day},pool:[null,undefined]},now}).status,'data-missing');
 assert.equal(commandSelectionContext({candidatePool:[]},{day,days:5,now,isTradingDay}).status,'data-missing');
 assert.match(result.message,/无法判断命中/);
 assert.deepEqual(result.items,[]);
});

test('closed daily stays retrospective and rejects mixed dates, stale receipts, inconsistent gaps and unsafe flags', () => {
  const receipt = Date.parse(day+'T15:16:00+08:00');
  const flags = {canTrade:false, canNotify:false, canTrain:false};
  const item = {code:'600001', name:'单元校验', tradeDate:day, src:'tx', priceBasis:'qfq',
    receivedAt:receipt, price:10, ma5:9, ma10:10, ma20:10, priorMa20:9,
    risk:{through:day, from:'2026-10-29', amp20:3, maxUp:4, maxDown:-2, swingDays:0, gentle:false, strong:false}, ...flags};
  const response = {day, asOf:receipt, scope:'closed-daily-cache', retrospective:true, ok:true,
    listed:2, stored:1, reviewed:1, gaps:{identity:0,history:0,session:0,excluded:0}, items:[item], ...flags};
  const show = change => closedDailyRows({...response,...change},day,receipt);
  const [row]=show({});
  assert.equal(row.above5,true);
  assert.equal(row.above10,false);
  assert.equal(row.rising,true);
  assert.equal(row.canTrade,false);
  for(const change of [{day:'2026-11-24'}, {canNotify:true}, {retrospective:false}, {asOf:receipt+1}, {reviewed:0},
    {gaps:{...response.gaps,history:1}}, {items:[item,item]}]) assert.throws(()=>show(change));
  for(const change of [{receivedAt:now}, {tradeDate:'2026-11-24'}, {priceBasis:'raw'}, {canTrain:true},
    {risk:{...item.risk,through:'2026-11-24'}}, {ma5:null}, {name:'*ST 单元校验'}, {src:'unknown'}])
    assert.throws(()=>show({items:[{...item,...change}]}));
});

test('closed daily never queries a nonmember or starts collection and requires the same verified trading day', async () => {
  const codes = ['600001','600001','600002','600003'], reads=[];
  const roster={day, receivedAt:now, codes:new Set(['600001','600002']), identity:{verifiedMembership:true}};
  const input={day,now:now+7200000,isTradingDay,codes,roster,read:async code=>{reads.push(code);return {rows:[]};}};
  for(const bad of [{now},{roster:{...roster,day:'2026-11-24'}},{roster:{...roster,identity:{}}}])
    assert.equal((await closedDailyContext({...input,...bad})).ok,false);
  assert.deepEqual(reads,[]);
  const result=await closedDailyContext(input);
  assert.deepEqual(reads,['600001','600002']);
  assert.equal(result.gaps.history,2);
  assert.deepEqual(closedDailyRows(result,day,input.now),[]);
});
