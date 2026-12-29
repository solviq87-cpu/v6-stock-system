'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const api=import('../public/nova/market.js');
class El {
 constructor(tag){this.tag=tag;this.children=[];this.listeners={};this.value='';this.hidden=false;this.disabled=false;this.dataset={};}
 append(...items){this.children.push(...items);}
 replaceChildren(...items){this.children=items;}
 addEventListener(name,fn){this.listeners[name]=fn;}
 setAttribute(key,value){this[key]=value;}
 contains(){return false;}
 querySelector(){return null;}
 querySelectorAll(){return [];}
 get firstElementChild(){return this.children.find(child=>child.tag!=="text");}
 insertBefore(node,before){this.children.splice(before==null?this.children.length:this.children.indexOf(before),0,node);}
}
const text=el=>[el?.textContent||'',...(el?.children||[]).map(text)].join(' ');
const find=(el,predicate)=>predicate(el)?el:(el.children||[]).map(child=>find(child,predicate)).find(Boolean);
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function dom(){global.Node=El;global.document={createElement:tag=>new El(tag),createElementNS:(_ns,tag)=>new El(tag),createTextNode:textContent=>Object.assign(new El('text'),{textContent})};}
function context(state,role='edit') {const controller=new AbortController(),calls=[],listeners=[];return {state,role,signal:controller.signal,calls,listeners,api:async url=>{calls.push(url);if(url.startsWith('/api/quant'))return {items:[],freezeUnavailable:true,note:'没有已保存的盘中卡片'};if(url.startsWith('/api/auction'))throw Error('源暂不可用');return {items:[]};},readPool:(_key,loader)=>loader(),refresh:async()=>{},navigate(){},selectStock(){},notify(){},onState:fn=>listeners.push(fn),controller};}
test('system picks refresh in place and keep the source result and display read times separate',async()=>{
 dom();const {renderOpportunities,systemPicks}=await api;
 const at=Date.parse('2026-11-17T08:00:00+08:00');
 const legacy={code:'600101',name:'合成旧候选',paths:['旧命中条件']};
 const old=systemPicks({pool:[legacy],dashboard:{snapshotDay:'20261117'},snapshotDay:'20261117'});
 assert.equal(old.snapshotDay,null);assert.equal(old.items[0].poolDay,undefined);assert.deepEqual(old.items[0].signals,['旧命中条件']);
 const ctx=context({isSnapshot:true,pool:[legacy],snapshotFieldDays:{candidatePool:'20261116'}});
 ctx.refresh=async()=>{
  ctx.lastRead=at;
  ctx.state={...ctx.state,dashboard:{rows:[{code:'600199',name:'刷新后新候选',quoteAt:at-1000,quoteSource:'fixture',score:99,signals:['新命中条件']}],snapshotDay:'20261117'}};
  for(const update of ctx.listeners)await update();
 };
 const view=renderOpportunities({sub:'ranked'},ctx);
 assert.match(text(view),/合成旧候选/);
 assert.match(text(view),/原始交易日 2026-11-16/);
 await find(view,el=>el?.tag==='button'&&text(el).trim()==='刷新结果').listeners.click();
 assert.match(text(view),/刷新后新候选/);assert.match(text(view),/新命中条件/);
 assert.match(text(view),/最近读取 2026\/11\/17/);assert.doesNotMatch(text(view),/合成旧候选/);
 assert.deepEqual(ctx.calls,[],'the view does not request source scans');
 ctx.controller.abort();
});
test('default home exposes each index original timestamp and single-source status',async()=>{
 dom();const {renderAllOpportunities}=await api;
 const ctx=context({dashboard:{indices:[{code:'1.000001',price:3584.58,pct:-.5,quoteAt:Date.parse('2026-11-17T15:00:00+08:00'),quoteSource:'tencent-index'}]}});
 const view=renderAllOpportunities(ctx);assert.match(text(view),/3,584.58/);assert.match(text(view),/tencent-index/);assert.match(text(view),/单源观测/);assert.match(text(view),/报价时点待核验/);
 ctx.state={dashboard:{indices:[{code:'1.000001',price:3580,quoteSource:'sina'}]}};for(const update of ctx.listeners)await update();
 assert.doesNotMatch(text(view),/3,584.58|tencent-index/);assert.match(text(view),/报价时点待核验 · sina/);ctx.controller.abort();
});
test('aggregate unions pools, deduplicates without grafting quotes, keeps dates and evidence',async()=>{
 const {combinePoolResults}=await api,inputs=[{label:'量化',data:{snapshotDay:'2026-11-16',items:[{code:'600001',price:10,quoteAt:100,hit:['原条件'],mainInflow:null}]}},{label:'趋势',data:{snapshotDay:'2026-11-17',items:[{code:'600001',price:20,quoteAt:200,hit:['趋势条件']},{code:'000001',price:1}]}},{label:'缺时点',data:{items:[{code:'600001',price:999}]}},{label:'未来',data:{items:[{code:'600001',price:777,quoteAt:999}]}}];
 const before=JSON.stringify(inputs),out=combinePoolResults(inputs,500);assert.equal(out.length,2);assert.equal(out[0].price,20);assert.equal(out[0].quoteAt,200);assert.equal(out[0].poolDay,'2026-11-17');assert.equal(out[0].poolEvidence[0].row.mainInflow,null);assert.deepEqual(out[0].hit,['趋势条件']);assert.equal(out[0].poolLabels.length,4);assert.equal(JSON.stringify(inputs),before);
});
test('second-board card excludes higher boards and unknown levels, keeps its own date',async()=>{
 const {POOLS,poolStateResult}=await api;
 const result=poolStateResult(POOLS.find(p=>p[0]==='relay-second'),{snapshotDay:'20261117',lianbanAsOf:'2026-11-16',lianbanList:[{code:'600001',level:2,targetLevel:3},{code:'600002',level:3,targetLevel:4},{code:'600003'},{code:'600004',level:2,targetLevel:4}]});
 assert.deepEqual(result.items.map(x=>x.code),['600001']);assert.equal(result.snapshotDay,'2026-11-16');
});
test('fourteen-rule pool uses the producer trade date for evaluated rows without quotes',async()=>{
 const {POOLS,poolStateResult}=await api;
 const pool=POOLS.find(p=>p[0]==='conditions');
 const items=[{code:'600101',hits:1,hitList:[4],items:[{i:4,ok:true,note:'原条件说明'}]}];
 const myrules={date:'2024-11-18',generatedDate:'2024-11-19',items};
 const result=poolStateResult(pool,{myrules,snapshotDay:'20241119',snapshotFieldDays:{myrules:null}});
 assert.equal(result.snapshotDay,'2024-11-18');
 assert.deepEqual(result.items,items);
});
test('fourteen-rule pool rejects missing and contradictory producer or row dates',async()=>{
 const {POOLS,poolStateResult}=await api;
 const pool=POOLS.find(p=>p[0]==='conditions');
 const day='2024-11-18',at=Date.parse(day+'T00:30:00+08:00');
 const stock={code:'600101',tradeDate:'20241118',quoteAt:at};
 const read=(date=day,fieldDay=day,row=stock)=>poolStateResult(pool,{
  myrules:{date,items:[row]},snapshotFieldDays:{myrules:fieldDay},snapshotDay:day
 }).snapshotDay;
 assert.equal(read(),'2024-11-18','the quote belongs to the Beijing date');
 assert.equal(read(null),null,'quote and field dates cannot replace a missing evaluation date');
 assert.equal(read('2024-02-30'),null,'an impossible calendar date cannot anchor a batch');
 assert.equal(read(day,'2024-11-19'),null,'snapshot-field dates cannot contradict the evaluation');
 assert.equal(read(day,day,{...stock,sourceTradeDate:'2024-11-17'}),null);
 assert.equal(read(day,day,{...stock,vendorQuoteAt:at-86400000}),null);
 assert.equal(read(day,day,{...stock,quoteAt:'unknown'}),null);
});
test('default home paints existing candidates before slow APIs; failures do not erase them or request writes',async()=>{
 dom();const {renderPulse}=await api,ctx=context({pool:[{code:'600001',name:'已有候选',price:10,quoteAt:100}],dashboard:{rows:[{code:'000001',name:'首页候选'}]},snapshotDay:'20261116'});
 const view=renderPulse({sub:'overview'},ctx);assert.match(text(view),/已有候选/);assert.match(text(view),/今日复盘/);assert.match(text(view),/一进二/);assert.match(text(view),/二进三/);await tick();assert.match(text(view),/源暂不可用/);assert.match(text(view),/没有已保存的盘中卡片/);assert.match(text(view),/已有候选/);assert.ok(ctx.calls.every(url=>!url.includes('force=')&&!url.includes('/refresh')));
 const count=ctx.calls.length;ctx.listeners[0]();await tick();assert.equal(ctx.calls.length,count,'state polling reuses remote responses for 60 seconds');ctx.controller.abort();
});
test('retired viewer cannot load or display any pool, including a cached public row',async()=>{
 dom();const {renderAllOpportunities}=await api,ctx=context({yierList:[{code:'600999',name:'私密接力'}],lianbanList:[{code:'600998',name:'私密高板'}],pool:[{code:'600001',name:'公开候选'}]},'view');
 const view=renderAllOpportunities(ctx);await tick();assert.doesNotMatch(text(view),/私密接力|私密高板|公开候选/);assert.match(text(view),/本人身份/);assert.equal(ctx.calls.length,0);ctx.controller.abort();
});
test('daily market review uses market state and original day, never private execution endpoint',async()=>{
 dom();const {renderDailyReview}=await api,ctx=context({review:{date:'20260102',items:[{code:'600001',name:'历史复盘票'}]}});const view=renderDailyReview(ctx);assert.match(text(view),/最近复盘 · 2026-01-02/);assert.match(text(view),/今天的报告尚未返回/);assert.match(text(view),/历史复盘票/);assert.equal(ctx.calls.length,0);
 ctx.state={};for(const paint of ctx.listeners)paint();assert.match(text(view),/今日复盘尚未生成/);assert.doesNotMatch(text(view),/历史复盘票/);ctx.controller.abort();
});
test('more stocks and search do not require choosing strategy pools',async()=>{
 dom();const {renderAllOpportunities}=await api,ctx=context({pool:Array.from({length:30},(_,i)=>({code:String(600000+i),name:'测试候选'+i}))});const view=renderAllOpportunities(ctx);await tick();assert.doesNotMatch(text(view),/测试候选29/);
 const more=find(view,e=>e.tag==='button'&&String(e.textContent||'').startsWith('显示更多股票'));more.listeners.click();assert.match(text(view),/测试候选29/);
 const search=find(view,e=>e['aria-label']==='筛选全部候选');search.value='600029';search.listeners.input();assert.match(text(view),/测试候选29/);assert.doesNotMatch(text(view),/测试候选28/);ctx.controller.abort();
});
test('relay refresh selects only the pure strategy-card task and reports backend errors',async()=>{
 dom();const {renderOpportunities}=await api,ctx=context({lianbanAsOf:'20261116',lianbanList:[{code:'600002',name:'二板候选',level:2,targetLevel:3},{code:'600003',name:'高板候选',level:3,targetLevel:4}]}),calls=[];
 ctx.api=async(url,options)=>{calls.push({url,options});return {ok:true};};
 const view=renderOpportunities({sub:'relay-second'},ctx);assert.match(text(view),/二板候选/);assert.doesNotMatch(text(view),/高板候选/);assert.match(text(view),/2026-11-16/);
 const refresh=find(view,e=>e.tag==='button'&&text(e).trim()==='刷新二进三');await refresh.listeners.click();assert.equal(calls.length,1);assert.equal(calls[0].url,'/api/refresh');assert.deepEqual(calls[0].options.body,{module:'lianban'});ctx.controller.abort();
});
test('automatic live aggregation does not run the legacy wash scanner with notification side effects',async()=>{
 dom();const {renderAllOpportunities}=await api,ctx=context({trading:true});const view=renderAllOpportunities(ctx);await tick();assert.deepEqual(ctx.calls.filter(url=>url.includes('wash-trend')),['/api/wash-trend?board=all&max=30&publishedOnly=1']);ctx.controller.abort();
});
test('review summary separates board levels, deduplicates codes and does not double-count sector money',async()=>{
 const {summarizeReview}=await api;
 const result=summarizeReview({ztN:6,items:[{code:'600001',sector:'芯片',limitUpCount:1,sectorInflow:100,breakCount:0,aboveMa5:true,sealAmount:50},{code:'600002',sector:'芯片',limitUpCount:2,sectorInflow:100,breakCount:2,aboveMa5:false,sealAmount:100},{code:'600003',sector:'机械',limitUpCount:3,aboveMa5:null},{code:'600004',limitUpCount:null},{code:'600002',sector:'芯片',limitUpCount:2,sectorInflow:100,breakCount:2,aboveMa5:false,sealAmount:100}]});
 assert.equal(result.rows.length,4);assert.equal(result.reported,6);assert.equal(result.first,1);assert.equal(result.continued,2);assert.equal(result.unknownLevel,1);assert.equal(result.highest,3);assert.equal(result.groups[0].count,2);assert.equal(result.groups[0].name,'芯片');assert.equal(result.groups[0].netInflow,undefined);assert.equal(result.opened.length,1);assert.equal(result.belowMa.length,1);assert.equal(result.missingHistory.length,2);assert.equal(result.seals[0].code,'600002');
});
test('review exposes analysis sections, coverage mismatch and rejects stale relay as next-session candidates',async()=>{
 dom();const {renderDailyReview}=await api,ctx=context({snapshotDay:'20261116',review:{date:'20261117',ztN:10,items:[{code:'600001',name:'本日报告股票',sector:'芯片',limitUpCount:2,breakCount:1}]},yierAsOf:'20261116',yierList:[{code:'600999',name:'昨日接力不应混入'}]});
 const view=renderDailyReview(ctx),body=text(view);for(const title of ['市场概况','强势主线','连板梯队','封单与开板情况','风险线索','下一交易日观察重点'])assert.ok(body.includes(title),title);assert.match(body,/与明细 1 不一致/);assert.match(body,/未提供完整炸板池/);assert.match(body,/与本次复盘未确认一致/);assert.doesNotMatch(body,/昨日接力不应混入/);ctx.controller.abort();
});
test('review refresh keeps failed requests and unknown dates visibly distinct from a current report',async()=>{
 dom();const {renderDailyReview}=await api,ctx=context({review:{items:[]}});const view=renderDailyReview(ctx);assert.match(text(view),/报告缺少原始日期/);assert.match(text(view),/源数据未就绪/);assert.doesNotMatch(text(view),/最近复盘 · 1970/);ctx.controller.abort();
});
test('detailed relay shows all evidence and distinct ratio definitions without certifying model probability',async()=>{
 dom();const {detailedStockCard}=await api,ctx=context({}),view=detailedStockCard({code:'600001',name:'详细候选',role:'leader',level:2,targetLevel:3,sealRatio:1.19,sealStrength:4.02,turnover:3.4,breakCount:0,sealAmount:270000000,floatCap:6750000000,mainInflow:null,prob:63,fused:62,why:['依据甲','依据乙','依据丙','第四条完整依据'],poolDay:'20261117',sectorStrength:{theme:'芯片',score:70,grade:'强',sectorZT:16,maxLb:3}},ctx);
 const body=text(view);for(const value of ['龙头','2进3','119%','4.02%','第四条完整依据','主力净额','未知','同主线涨停 16','不等于经验证的胜率'])assert.ok(body.includes(value),value);
});
test('sector role cards keep server roles, strong non-limit tags and source date isolation',async()=>{
 dom();const {sectorRoleCards}=await api,ctx=context({}),state={ztDay:'20261117',ztBySector:[{sector:'芯片',count:3,stocks:[{name:'龙头甲',role:'leader',lb:3},{name:'中军乙',role:'mid',strong:true}]}]};
 const body=text(sectorRoleCards(state,'2026-11-17',ctx));assert.match(body,/龙头.*龙头甲/);assert.match(body,/中军.*中军乙.*题材强势/);assert.doesNotMatch(text(sectorRoleCards(state,'2026-11-18',ctx)),/龙头甲/);
});
test('next plans show reasons risks confirmation and applicability only for matching generation day',async()=>{
 dom();const {nextPlanCards}=await api,ctx=context({}),state={nextplan:{date:'20261117',applyDate:'20261118',plan:{picked:[{code:'600001',name:'计划甲',entry:[10,11],stop:9,target:12,reasons:['量价依据'],risks:['回落风险'],confirm:['量能确认'],invalid:['条件失效']}]}}};
 const body=text(nextPlanCards(state,'2026-11-17',ctx));for(const value of ['2026-11-18','10.00 ～ 11.00','量价依据','回落风险','量能确认','条件失效'])assert.ok(body.includes(value),value);assert.doesNotMatch(text(nextPlanCards(state,'2026-11-18',ctx)),/计划甲/);
});
test('review exposes exact same-batch missing names instead of silently calling 33 the total',async()=>{
 dom();const {renderDailyReview,reviewCoverage}=await api;
 const members=Array.from({length:37},(_,i)=>({code:String(600000+i),name:'覆盖样本'+i,src:'em'}));
 const review={date:'20261117',ztN:37,items:members.slice(0,33),poolMembers:members,poolEvidence:[{source:'em',tradeDate:'20261117',reportedCount:37,returnedCount:37,uniqueCount:37}]};
 const coverage=reviewCoverage(review);assert.equal(coverage.sourceIncomplete,false);assert.deepEqual(coverage.missing.map(x=>x.code),members.slice(33).map(x=>x.code));
 const ctx=context({review}),body=text(renderDailyReview(ctx));assert.match(body,/东财池统计 37 只/);assert.match(body,/本报告 33 只/);assert.match(body,/4 只未进入本报告/);for(const row of members.slice(33))assert.ok(body.includes(row.name));ctx.controller.abort();
});
test('partial upstream, old metadata and derived additions stay separate in coverage',async()=>{
 const {reviewCoverage}=await api;
 const review={date:'20261117',items:[{code:'600001'}],poolMembers:[{code:'600001',src:'em'},{code:'600002',src:'derive'}],poolEvidence:[{source:'em',tradeDate:'20261117',reportedCount:37,returnedCount:33,uniqueCount:33}]};
 assert.equal(reviewCoverage(review).sourceIncomplete,true);assert.equal(reviewCoverage(review).supplements[0].code,'600002');
 review.poolEvidence[0].tradeDate='20261116';assert.equal(reviewCoverage(review).source,null);
 assert.equal(reviewCoverage({items:review.items}).missing,null);
});
test('aggregate pages the original six-rule snapshot without rescanning or mixing snapshots',async()=>{
 dom();
 const {renderAllOpportunities}=await api;
 const {createV6MatchesSnapshotStore}=require('../src/core/v6-matches-snapshot');
 const store=createV6MatchesSnapshotStore();
 const publish=base=>{
  const asOf=Date.now(),{counts}=require('../src/core/candidate-scan-coverage').quantUniverse([],asOf);
  Object.assign(counts,{receivedRows:120,evaluated:120,stockSnapshotAt:asOf,stockSnapshotVersion:'e'.repeat(64)});
  const result=store.publish({board:'all',totalScanned:120,asOf,evidence:{scanCoverage:counts,hotSectorsReady:true},
   items:Array.from({length:58},(_,i)=>({code:String(base+i),name:'分页证券'+i,quoteAt:asOf-2,receivedAt:asOf-1,
     quoteSource:'tencent',hit:[{id:'2',text:'分页测试'}]}))});
  assert.equal(result.ok,true);
 };
 publish(600000);
 const ctx=context({trading:true}),calls=[];
 ctx.api=async url=>{
  calls.push(url);
  if(!url.startsWith('/api/v6/matches'))return {items:[]};
  const params=new URL(url,'http://localhost').searchParams;
  const page=store.page({limit:Number(params.get('limit')),cursor:params.get('cursor')||''});
  if(!page.ok)throw Object.assign(Error(page.error),{body:page});
  return page;
 };
 const view=renderAllOpportunities(ctx);await tick();
 const choices=find(view,e=>e['aria-label']==='候选来源');
 assert.ok(choices.children.every(e=>e.tag==='option'));
 assert.ok(choices.children.some(e=>text(e).trim()==='全部命中'));
 const next=find(view,e=>e.tag==='button'&&text(e).includes('读取更多命中'));
 assert.ok(next);assert.equal(next.hidden,false);
 await next.listeners.click();
 assert.equal(next.hidden,true);assert.match(text(view),/已汇总 58 只候选/);
 assert.match(text(view),/收到 120 行，已评估 120 只，本批输入齐全/);
 const search=find(view,e=>e['aria-label']==='筛选全部候选');search.value='600057';search.listeners.input();
 assert.match(text(view),/分页证券57/);
 publish(601000);await find(view,e=>e.tag==='button'&&text(e).trim()==='刷新结果').listeners.click();
 const before=calls.length;
 publish(603000);await next.listeners.click();
 assert.ok(calls.slice(before).every(url=>url.startsWith('/api/v6/matches')));
 search.value='601000';search.listeners.input();assert.doesNotMatch(text(view),/分页证券0/);
 search.value='603000';search.listeners.input();assert.match(text(view),/分页证券0/);
 ctx.controller.abort();
});
test('aggregate retains both conflicting same-time prices for review and clears the conflict on a later quote',async()=>{
 const {combinePoolResults}=await api;
 const sources=[{label:'源甲',data:{items:[{code:'600000',price:6,quoteAt:500}]}},{label:'源乙',data:{items:[{code:'600000',price:7,quoteAt:500}]}}];
 const [conflict]=combinePoolResults(sources,600);
 assert.equal(conflict.price,null);assert.equal(conflict.quoteSourceConflict,true);
 assert.deepEqual(conflict.poolEvidence.map(proof=>proof.row.price),[6,7]);
 const [resolved]=combinePoolResults([...sources,{label:'源丙',data:{items:[{code:'600000',price:8,quoteAt:590}]}}],600);
 assert.equal(resolved.price,8);assert.equal(resolved.quoteSourceConflict,undefined);
});
test('research levels require matching date, risk review and original reasons',async()=>{
 const {opportunityResearchLevel}=await api,day='2026-11-17',now=Date.parse(day+'T10:00:00+08:00');
 const row={code:'600000',poolDay:day,hit:['原策略条件']},board={day,conclusions:{},cards:[],sessionOpen:true,weather:{canConsider:true}};
 const level=(changes={})=>opportunityResearchLevel({...row,...changes},board,now).label;
 assert.equal(level(),'持续观察');assert.equal(level({hit:[] }),'风险或资料待核验');
 board.conclusions[row.code]={authority:'fayo-decision-center',schemaVersion:1,code:row.code,day,asOf:now,quoteAt:now,label:'等待回封',reason:'分歧待确认',evidence:[]};
 assert.equal(level(),'等待确认');board.conclusions[row.code].quoteAt=now-15001;assert.equal(level(),'持续观察');
 board.cards=[{code:row.code,conclusion:{reason:'已验决策卡'}}];assert.equal(level(),'优先研究');
 assert.equal(level({poolDay:'2026-11-16'}),'风险或资料待核验');
 assert.equal(level({poolEvidence:[{row:{...row,blocked:true},day}]}),'风险或资料待核验');
});

test('raw daily review shows missing flags and partial coverage without manufacturing zeros',async()=>{
 dom();const {renderDailyReview}=await api;
 const ctx=context({review:{date:'20261117',items:[{code:'600001',breakCount:-1},{code:'600002',breakCount:0.5}]}});
 try{
  const view=renderDailyReview(ctx),body=text(view);
  assert.match(body,/首板\s*缺板次/);assert.match(body,/开板的涨停股：缺开板次数/);
  assert.match(body,/未站上 MA5 缺均线标记/);
  Object.assign(ctx.state.review.items[0],{limitUpCount:1,aboveMa5:true,breakCount:0});
  for(const paint of ctx.listeners)paint();
  assert.match(text(view),/有开板记录 0 只（已核 1\/2）/);
  assert.match(text(view),/未站上 MA5 0 只（已核 1\/2）/);
 }finally{ctx.controller.abort();}
});

test('a board change or failed first-page read clears prior pool evidence and pagination',async()=>{
 dom();
 const {renderOpportunities}=await api;
 const ctx=context({});
 let reject;
 ctx.api=async()=>({items:[],cycle:{reason:'原范围独有依据'},nextCursor:'next',hasMore:true});
 const view=renderOpportunities({sub:'quant'},ctx);
 await tick();
 const board=find(view,e=>e['aria-label']==='市场范围');
 const more=find(view,e=>e.tag==='button'&&text(e).includes('加载下一页'));
 assert.match(text(view),/原范围独有依据/);
 assert.equal(more.hidden,false);
 ctx.api=()=>new Promise((_,fail)=>{reject=fail;});
 board.value='gem';board.listeners.change();
 await tick();
 assert.doesNotMatch(text(view),/原范围独有依据/);
 assert.equal(more.hidden,true);
 reject(Error('本轮读取失败'));
 await tick();
 assert.match(text(view),/本轮读取失败/);
 assert.doesNotMatch(text(view),/原范围独有依据/);
 assert.equal(more.hidden,true);
 ctx.controller.abort();
});
test('next plan rejects conflicting dates or symbol and labels invalid legacy prices as history',async()=>{
 dom();const {nextPlanCards}=await api,ctx=context({});
 const p={date:'20261117',applyDate:'20261118',picked:[{code:'600001',name:'计划乙',entry:[10,11],
  participationPlan:{code:'600001',state:'invalid'},dims:{资金:0},invalid:['压力位失守']}]};
 const read=plan=>text(nextPlanCards({nextplan:plan},'2026-11-17',ctx));
 for(const reason of ['已失效或暂停','资金 0','历史参考区间','压力位失守'])assert.ok(read(p).includes(reason));
 for(const bad of [{date:'20261117bad'},{plan:{date:'20261116'}},{plan:{applyDate:'20261119'}},
   {picked:[{...p.picked[0],symbol:'600003'}]}])assert.doesNotMatch(read({...p,...bad}),/计划乙/);
 assert.match(read({}),/不能判定为零命中/);
});

test('next plans distinguish unknown trading dates from impossible or conflicting dates',async()=>{
 dom();const {nextPlanCards}=await api,ctx=context({});
 const read=(applyDate,nested=applyDate)=>text(nextPlanCards({nextplan:{
  date:'20261120',applyDate,plan:{date:'2026-11-20',applyDate:nested,picked:[{code:'000001',name:'计划丙'}]}
 }},'2026-11-20',ctx));
 for(const day of ['20261119','20261120','20261121','20261122','20261131','2026-11-23bad',0]){
  assert.match(read(day),/日期冲突/,String(day));
  assert.doesNotMatch(read(day),/计划丙/);
 }
 assert.match(read('下一交易日','bad'),/日期冲突/);
 for(const day of [null,undefined,'','下一交易日']){
  assert.match(read(day),/日期待核验/);
  assert.match(read(day),/计划丙/);
 }
 assert.match(read('20261123','2026-11-23'),/适用 2026-11-23.*计划丙/);
 assert.match(read('20261125'),/适用 2026-11-25.*计划丙/);
});

test('only an explicit editor action submits a pool recompute, with one request per click group',async()=>{
 dom();
 const {renderOpportunities}=await api;
 for(const [sub,endpoint] of [['quant','quant-picks'],['auction','auction-resonance'],['intraday','intraday-strong'],['wash','wash-trend']]){
  const ctx=context({trading:true}),posts=[];
  ctx.canEdit=true;
  const guarded=[];
  ctx.readPool=(key,loader,options)=>{if(options.recalculate)guarded.push(key);return loader();};
  let resume;
  ctx.api=async(url,options)=>{
   if(options?.method==='POST'){
    posts.push(url);
    await new Promise(resolve=>{resume=resolve;});
   }
   return {items:[],board:'all',count:0,completeForScope:false,marketFrozen:false,snapshotDay:'20261218'};
  };
  const view=renderOpportunities({sub},ctx);await tick();
  const compute=find(view,e=>e.tag==='button'&&text(e).trim()==='盘中重算本池');
  assert.ok(compute,sub);assert.deepEqual(posts,[]);
  const pending=compute.listeners.click();
  await compute.listeners.click();assert.deepEqual(guarded,[sub+':all']);await tick();
  assert.deepEqual(posts,['/api/'+endpoint+'?board=all&max='+(sub==='wash'?30:50)]);
  resume();await pending;
  assert.match(text(view),/主动重算/);assert.match(text(view),/接口报告数量 待核验/);
  ctx.state.trading=false;await compute.listeners.click();assert.equal(posts.length,1);
  ctx.controller.abort();
 }
});

test('single match pool keeps the original page and retries the same cursor after an inconsistent reply',async()=>{
 dom();
 const {renderOpportunities}=await api;
 const {createV6MatchesSnapshotStore}=require('../src/core/v6-matches-snapshot');
 const store=createV6MatchesSnapshotStore(),ctx=context({trading:true});
 const published=store.publish({board:'all',totalScanned:60,asOf:Date.now(),
  items:Array.from({length:52},(_,i)=>({code:String(600000+i),name:'分页证券'+i,hit:[{id:'2',text:'条件2'}]}))});
 assert.ok(published.ok);
 let change=page=>({...page,items:[{...page.items[0],code:'600000'},page.items[1]]});
 const cursors=[];
 ctx.api=async url=>{
  const cursor=new URL(url,'http://localhost').searchParams.get('cursor')||'';
  const page=store.page({limit:50,cursor});
  if(!cursor)return page;
  cursors.push(cursor);return change(page);
 };
 const view=renderOpportunities({sub:'matches'},ctx);
 await tick();
 const more=find(view,e=>e.tag==='button'&&text(e).includes('加载下一页'));
 assert.equal(more.hidden,false);
 await more.listeners.click();
 assert.equal(more.hidden,false);assert.doesNotMatch(text(view),/分页证券51/);
 change=p=>({...p,offset:0});
 await more.listeners.click();
 assert.equal(more.hidden,false);
 change=p=>p;
 await more.listeners.click();
 assert.equal(new Set(cursors).size,1);
 assert.equal(cursors.length,3);
 assert.equal(more.hidden,true);
 assert.match(text(view),/分页证券51/);
 ctx.controller.abort();
});

test('ranked and focused pools keep conflicting receipts out without erasing valid risk watches',async()=>{
 const {poolStateResult,selectResearchPicks,partitionResearchPicks}=await api;
 const day='2026-11-16',quoteAt=Date.parse(day+'T14:00:00+08:00');
 const good={code:'600001',name:'样本',focused:true,signals:['原始判据'],quoteAt,tradeDate:day};
 const bad=[{sourceConflict:true},{quoteSourceConflict:true},{quoteConflict:true},{withdrawn:true},
  {missingReason:'conflicting-quote-evidence'},{quoteStatus:'future'},{missingReason:'observation-only-source'},
  {tradeDate:'2026-11-15'}].map((change,i)=>({...good,code:String(600010+i),...change}));
 const state={closeSession:{day},dashboard:{rows:[good,...bad]}};
 const focus=()=>poolStateResult(['focused','','','state:focused'],state).items.map(x=>x.code);
 assert.deepEqual(focus(),[good.code]);
 const picks=partitionResearchPicks(selectResearchPicks(state));
 assert.deepEqual(picks.selected.map(x=>x.code),[good.code]);
 assert.doesNotMatch(picks.selected[0].selectionRisk,/封板/);
 state.dashboard.rows=[{...good,blocked:true},{...good,code:'600002',focused:'false',blocked:true}];
 assert.deepEqual(focus(),[good.code]);
 assert.equal(partitionResearchPicks(selectResearchPicks(state)).count,null);
 state.dashboard.rows=[good];
 state.snapshotFieldDays={dashboard:'20261115'};
 assert.equal(partitionResearchPicks(selectResearchPicks(state)).count,null);
 assert.deepEqual(focus(),[]);
});

test('held board candidates are neither current picks nor a completed empty pool',async()=>{
 const {poolStateResult,POOLS,emptyPoolOutcome}=await api;
 const {poolBoard}=await import('../public/nova/muse-wiring-shell.mjs');
 const {projectStateRead}=await import('../public/nova/market-read-scope.mjs');
 for(const key of ['pre','buzhang']){
  const state={staleState:{[key]:{kind:'held'}},[key]:{items:[{code:'600884',name:'杉杉股份',price:9.84}]}};
  const definition=POOLS.find(p=>p[0]===key);
  assert.throws(()=>projectStateRead({...state,sessionRole:'view',snapshotSchemaVersion:1,authenticated:true,
    marketClock:{day:'2026-12-21',trading:false},dashboard:{}}),/状态协议/);
  {
   const role='edit';
   const result=poolStateResult(definition,state);
   assert.deepEqual(result.items,[]);
   assert.equal(emptyPoolOutcome(result,key).state,'unjudged');
   const projected=projectStateRead({...state,sessionRole:role,snapshotSchemaVersion:1,authenticated:true,
    marketClock:{day:'2026-12-21',trading:false},dashboard:{}}).state;
   assert.deepEqual(projected[key].items,[]);
   const panel=poolBoard({'/api/state':projected},role).find(p=>p.id===key);
   assert.equal(panel.count,null);assert.match(panel.label,/未判定/);
  }
  state.staleState[key].kind='fresh';
  assert.equal(poolStateResult(definition,state).items.length,1);
 }
});

test('scan timing stays independent of rejected quote rows and cannot bind a different dashboard',async()=>{
 const {projectStateRead}=await import('../public/nova/market-read-scope.mjs');
 const {payloadRejection}=await import('../public/nova/muse-wiring-state.mjs');
 const {batchPanel}=await api;
 const now=Date.parse('2026-12-22T02:30:00Z'),snapshotVersion='a'.repeat(64);
 const raw={snapshotSchemaVersion:1,authenticated:true,sessionRole:'edit',marketClock:{day:'2026-12-22',trading:true},
  dashboard:{snapshotVersion,observedAt:now-10,simulated:true,rows:[{code:'600884'}]},
  marketAcquisition:{snapshotVersion,stockSnapshotAt:now-10,startedAt:now-100,publishedAt:now,
   canTrade:false,canNotify:false,fullMarketCertified:false,batchTimings:[{}],staleAtPublication:1}};
 const {state}=projectStateRead(raw);
 assert.equal(state.dashboard,undefined);
 assert.deepEqual(state.acquisitionBinding,{snapshotVersion,observedAt:now-10});
 assert.equal(raw.marketAcquisition.staleAtPublication,1);
 assert.equal(payloadRejection(state),null);
 const different=projectStateRead({...raw,acquisitionBinding:state.acquisitionBinding,
  dashboard:{...raw.dashboard,observedAt:now-20}}).state;
 assert.equal(batchPanel(different,now),null);
 assert.equal(batchPanel(state,now-1),null);
 const conflict=projectStateRead({...raw,marketAcquisition:{...raw.marketAcquisition,conflict:true}}).state;
 assert.equal(batchPanel(conflict,now),null);
});

test('publication coverage separates roster, primary gap and backup recovery from confirmation',async()=>{
 const {batchCoverage,coverageKey}=await import('../public/nova/market-batch-timing.mjs');
 const day='2026-12-22',publishedAt=Date.parse(day+'T02:30:00Z');
 const a={startedAt:publishedAt-5000,publishedAt,rosterSha256:'b'.repeat(64),
  captureSession:{status:'continuous',startWindow:'morning-continuous-window',endWindow:'morning-continuous-window'},
  listings:{day,expected:12,receivedAt:publishedAt-10000,covered:10,missing:2},
  rosterQuality:{absent:1,duplicate:1,outside:2,conflict:1},sourceComparison:{returned:8,absent:4},
  base10m:{expected:12,maxAgeMs:600000,checkedAt:publishedAt,eligible:7,expired:2,unverified:3,
   primaryEligible:5,backupRecovered:2}};
 const display=patch=>batchCoverage({...a,...patch},day);
 const {projectStateRead}=await import('../public/nova/market-read-scope.mjs');
 const raw={snapshotSchemaVersion:1,authenticated:true,sessionRole:'edit',marketClock:{day,trading:true},dashboard:{},
  marketAcquisition:{...a,canTrade:false,canNotify:false,fullMarketCertified:false}};
 const projected=projectStateRead(raw).state.marketAcquisition;
 assert.equal(projected[coverageKey],display());
 assert.equal(projected.base10m,undefined);
 assert.equal(raw.marketAcquisition.base10m.expired,2);
 assert.match(display(),/名册 12 .*覆盖 10 .*缺失 2 .*名册外 2 .*冲突 1 .*10分钟初筛有效 7 .*过期 2 .*未核 3 .*主源缺报 4 .*主源有效 5 .*备源补回 2。即时确认仍须核对15秒/);
 for(const patch of [{sourceComparison:null},{sourceComparison:{returned:8,absent:5}},
   {base10m:{...a.base10m,primaryEligible:null}},{base10m:{...a.base10m,backupRecovered:3}}]){
  assert.match(display(patch),/主备对照未判定/);
  assert.doesNotMatch(display(patch),/备源补回/);
 }
 for(const patch of [{rosterSha256:null},{startedAt:a.listings.receivedAt-1},
  {listings:{...a.listings,day:'2026-12-21'}},{captureSession:{...a.captureSession,endWindow:'afternoon-continuous-window'}},
  {rosterQuality:{...a.rosterQuality,duplicate:0}},{base10m:{...a.base10m,unverified:2}},
  {base10m:{...a.base10m,checkedAt:publishedAt-1}},{base10m:{...a.base10m,maxAgeMs:15000}}])
  assert.equal(display(patch),'');
});

test('actual opening receipts keep quote coverage separate from missing strategy inputs',async()=>{
 const {batchCoverage}=await import('../public/nova/market-batch-timing.mjs');
 const day='2026-12-22';
 const first=require('../../docs/validation/fayo-1149-opening-108.json').published;
 const second=require('../../docs/validation/fayo-1149-market-priority.json').receipt;
 assert.match(batchCoverage(first,day),/初筛有效 5582 .*主源熔断 .*主备对照未判定 .*缺涨速 5582 .*字段齐备 0/);
 assert.match(batchCoverage(second,day),/覆盖 2400 .*缺失 3182 .*未核 3182 .*缺涨速 2400/);
 assert.doesNotMatch(batchCoverage({...second,baseInputs:first.baseInputs},day),/缺涨速/);
});

test('15-second publication buckets are exclusive and cannot imply trade approval',async()=>{
 const {batchCoverage}=await import('../public/nova/market-batch-timing.mjs');
 const [a]=require('../../docs/validation/fayo-1149-published-age.json').observations;
 const display=q=>batchCoverage({...a,rosterQuality:{...a.rosterQuality,...q}},a.listings.day);
 assert.match(display({}),/同时段有效 2312 · 收到时已超时 208 · 收到后至发布超时 3062 .*即时确认仍须核对15秒内报价/);
 for(const q of [{afterReceipt:3063},{beforeReceipt:null},{unclassified:-1}]){
  assert.doesNotMatch(display(q),/同时段有效/);
  assert.match(display(q),/初筛有效 5582/);
 }
});

test('a newly received quote cannot confirm selection in either pool or the home count',async()=>{
 const {systemPicks,poolStateResult,homeCommandReadout}=await api;
 const quoteAt=Date.now(),day=new Date(quoteAt+28800000).toISOString().slice(0,10);
 const row={code:'600001',focused:true,tradeDate:day,quoteAt,currentQuote:{quoteAt,price:10}};
 const state={marketClock:{trading:true},pool:[row],dashboard:{rows:[row],counts:{focused:null}}};
 const read=()=>[systemPicks(state).items.length,poolStateResult(['focused','','','state:focused'],state).items.length,
   homeCommandReadout(state).focused.count];
 assert.deepEqual(read(),[1,1,1]);
 state.dashboard.candidateDisplay={pending:true};
 assert.deepEqual(read(),[0,0,null]);
 state.dashboard.rows=[];
 assert.deepEqual(read(),[0,0,null]);
 state.dashboard.rows=[row];
 state.dashboard.candidateDisplay={published:1};
 assert.deepEqual(read(),[1,1,1]);
 state.marketFrozen=true;
 assert.deepEqual(read(),[0,0,null]);
 state.marketClock.trading=false;
 assert.deepEqual(read(),[1,1,1]);
 assert.equal(row.currentQuote.price,10);
});

test('pending focus keeps independently timed prices separate from picks, details and the aggregate',async t=>{
 dom();t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-11-16T10:10:00+08:00')});
 const {renderOpportunities,renderAllOpportunities,poolStateResult,POOLS}=await api;
 const now=Date.now(),day='2026-11-16',code='600000',pool=POOLS.find(p=>p[0]==='focused');
 const row={code,name:'核价记录',focused:true,price:8.25,priceBasis:'qfq',tradeDate:day,
  quoteAt:now-60000,receivedAt:now-59000,quoteSource:'tencent',selectionWhy:'旧入选理由',selectionRisk:'旧入选风险',signals:['旧信号'],
  currentQuote:{code,price:14.56,quoteAt:now-15000,receivedAt:now-500,tradeDate:day,quoteSource:'tencent',quoteStatus:'recent-unverified',priceBasis:'unadjusted'}};
 const dashboard={candidateDisplay:{pending:true},rows:[row]};
 const ctx=context({marketClock:{day,trading:true},dashboard}),opened=[];
 ctx.selectStock=(symbol,item)=>opened.push([symbol,item]);
 try{
  const read=()=>poolStateResult(pool,ctx.state);
  assert.deepEqual(read().items,[]);
  for(const change of [{withdrawn:true},{tradeDate:'2026-11-15',quoteAt:now-86400000},{quoteAt:now+1},{sourceConflict:true}]){
   dashboard.rows=[{...row,...change}];assert.equal(read().priceRecords.length,0);
  }
  dashboard.rows=[row];
  const view=renderOpportunities({sub:'focused'},ctx),all=renderAllOpportunities(ctx);
  await tick();
  assert.match(text(view),/本批入选待核验/);assert.match(text(view),/8\.25/);assert.match(text(view),/14\.56/);
  assert.doesNotMatch(text(view),/旧入选|旧信号|已完成筛选，0只/);
  const card=find(view,e=>e['data-code']===code),host=find(view,e=>e.children?.some(c=>c.className?.includes('fy-pool-board')));
  host.contains=child=>!!find(host,e=>e===child);
  const click=()=>card.listeners.click({currentTarget:card});
  click();assert.deepEqual(opened,[[code,{code,name:row.name,tradeDate:day}]]);
  const search=find(view,e=>e['aria-label']==='筛选股票池');
  t.mock.timers.tick(1);search.listeners.input();
  assert.doesNotMatch(text(view),/14\.56/);assert.match(text(view),/8\.25/);
  assert.doesNotMatch(text(all),/核价记录|已汇总 1 只候选|旧入选/);
  dashboard.candidateDisplay.pending=false;
  const refresh=()=>ctx.listeners.forEach(fn=>fn());
  refresh();assert.deepEqual(read().items.map(x=>x.code),[code]);assert.match(text(all),/核价记录/);
  dashboard.snapshotRetained=true;refresh();
  assert.doesNotMatch(text(all),/核价记录/);assert.match(text(view),/本批入选待核验/);
  click();assert.equal(opened.length,1);
  ctx.role=null;refresh();search.listeners.input();
  assert.doesNotMatch(text(view),/8\.25|核价记录/);
  ctx.role='edit';ctx.controller.abort();search.listeners.input();
  assert.doesNotMatch(text(view),/8\.25|核价记录/);
 }finally{ctx.controller.abort();}
});
test('C03 FD176 a replaced cursor also retires its quant preview, and a missing roster is never a zero',async t=>{
 dom();
 const now=Date.parse('2026-12-29T13:20:00+08:00');
 t.mock.timers.enable({apis:['Date'],now});
 const {renderAllOpportunities}=await api;
 const {createV6MatchesSnapshotStore}=require('../src/core/v6-matches-snapshot');
 const {quantUniverse,quantCoverage}=require('../src/core/candidate-scan-coverage');
 for(const roster of [true,false])for(const source of ['independent','sector','other-version','auction','wrong-day']){
  const ctx=context({trading:true}),calls=[],store=createV6MatchesSnapshotStore();
  const publish=(size,asOf,version)=>{
   const {counts}=quantUniverse([],asOf);
   Object.assign(counts,{receivedRows:62,evaluated:62,stockSnapshotAt:asOf-1,stockSnapshotVersion:version.repeat(64)});
   if(roster)Object.assign(counts,{expectedListed:62,listedWithoutSource:0,outsideListing:0,rosterHash:'a'.repeat(64)});
   const c=quantCoverage(counts,62,true,size);
   const items=Array.from({length:size},(_,i)=>({code:String(600000+i),name:'旧批次证券'+i,price:10,quoteAt:asOf-3,receivedAt:asOf-2,
    quoteSource:'tencent',hit:[{id:'2',text:'分页测试'}]}));
   const result=store.publish({board:'all',totalScanned:62,asOf,items,evidence:{scanCoverage:c,hotSectorsReady:true}});
   assert.equal(result.ok,true);
   const first=store.page({limit:50});
   return {asOf,board:'all',snapshotDay:first.snapshotDay,snapshotId:first.snapshotId,
    count:size,totalScanned:62,completeForScope:c.completeForScope,scanCoverage:c,items:items.slice(0,50)};
  };
  const old=publish(62,now-50,'a');
  const home={code:'600004',name:'原首页重点',price:12,quoteAt:now-100,tradeDate:'2026-12-29',focused:true};
  if(source==='sector'||source==='other-version'){
   ctx.state.pool=[home];
   ctx.state.dashboard={rows:[home],snapshotDay:'20261229',observedAt:old.scanCoverage.stockSnapshotAt,
    snapshotVersion:source==='other-version'?'c'.repeat(64):old.scanCoverage.stockSnapshotVersion};
  }
  const day='2026-12-29',observation={code:'000001',name:'独立交易日来源',price:12,quoteAt:now-100};
  const auction=source==='independent'?{items:[observation]}:{
   board:'all',isSnapshot:true,asOf:old.asOf,stockSnapshotAt:old.scanCoverage.stockSnapshotAt,
   stockSnapshotVersion:source==='other-version'?'f'.repeat(64):old.scanCoverage.stockSnapshotVersion,
   auctionEvidence:{status:'no-auction-evidence',stockSnapshotDay:'20261229',eligibleForAuctionEvidence:false},
   baseResearchUntil:now+300000,totalScanned:62,count:1,
   items:[{...observation,tradeDate:source==='wrong-day'?'2026-12-28':day,
    auctionInputStatus:source==='auction'?'provider-opening-field':'sector-only'}]};
  const original=JSON.stringify(auction);
  ctx.api=async url=>{
   calls.push(url);
   if(url.startsWith('/api/quant-picks'))return old;
   if(url.startsWith('/api/auction-resonance'))return auction;
   if(!url.startsWith('/api/v6/matches'))return {items:[]};
   const params=new URL(url,'http://localhost').searchParams;
   const page=store.page({limit:50,cursor:params.get('cursor')||''});
   if(!page.ok)throw Object.assign(Error(page.error),{body:page});
   return page;
  };
  const view=renderAllOpportunities(ctx);await tick();
  const next=find(view,e=>e.tag==='button'&&text(e).includes('读取更多命中'));
  assert.match(text(view),/已汇总 51 只候选/);
  if(source==='sector')assert.match(text(view),/仅板块观察 1 只.*行情日 2026-12-29.*本批扫描 62 行.*未取得.*竞价依据/);
  if(source==='wrong-day')assert.doesNotMatch(text(view),/仅板块观察 1 只 · 行情日 2026-12-29/);
  const zero=publish(0,now,'b');
  assert.equal(zero.scanCoverage.zeroHitsVerified,roster);
  await next.listeners.click();
  assert.equal(next.hidden,true);
  assert.equal(calls.filter(path=>path.startsWith('/api/quant-picks')).length,1);
  assert.equal(calls.filter(path=>path.startsWith('/api/auction-resonance')).length,1);
  assert.equal(JSON.stringify(auction),original);
  if(['sector','wrong-day'].includes(source)){
   assert.match(text(view),/旧板块观察已移出汇总/);
   assert.doesNotMatch(text(view),/独立交易日来源|已汇总 1 只候选/);
  }else{
   if(source==='other-version'){
    assert.match(text(view),/已汇总 2 只候选/);
    assert.match(text(view),/原首页重点/);
   }else assert.match(text(view),/已汇总 1 只候选/);
   assert.match(text(view),/独立交易日来源/);
  }
  assert.doesNotMatch(text(view),/旧批次证券|已读取 50 \/ 62/);
  if(roster)assert.match(text(view),/已完成范围内零命中/);
  else assert.doesNotMatch(text(view),/零命中|命中 0 只/);
  if(source==='sector'){
   assert.match(text(view),/首页候选来自旧批次/);
   assert.doesNotMatch(text(view),/原首页重点/);
   Object.assign(ctx.state.dashboard,{observedAt:now-1,snapshotVersion:'b'.repeat(64)});
   ctx.listeners.forEach(refresh=>refresh());
   assert.match(text(view),/原首页重点/);
   assert.doesNotMatch(text(view),/首页候选来自旧批次/);
  }
  ctx.controller.abort();
 }
});

test('pool unavailable receipt keeps the reason, clears previous hits and recovers on a read-only retry',async()=>{
 dom();
 const {renderOpportunities}=await api;
 for(const [sub,path] of [['intraday','/api/intraday-strong?board=all&max=50'],
  ['auction','/api/auction-resonance?board=all&max=50'],['wash','/api/wash-trend?board=all&max=30&publishedOnly=1']]){
  const ctx=context({trading:true}),requests=[];
  let phase='ready';
  ctx.api=async(url,options)=>{
   requests.push([options?.method||'GET',url]);
   if(phase==='failed')return sub==='wash'?
    {status:'not-ready',items:[],completeForScope:false,note:'尚无同批次洗盘观察结果，等待后台发布，未触发扫描或通知'}:
    {asOf:Date.now(),status:'unavailable',items:[],completeForScope:false,note:'行情未就绪',
     ...(sub==='intraday'?{count:null,momentumScope:{receivedRows:0,eligibleQuotes:0,zeroHitsVerified:false}}:{})};
   return {asOf:Date.now(),status:'ready',board:'all',items:[{name:phase==='ready'?'旧读数':'新读数',code:'600001'}]};
  };
  const view=renderOpportunities({sub},ctx);
  await tick();
  assert.match(text(view),/旧读数/);
  phase='failed';
  for(const refresh of ctx.listeners)await refresh(null,{manual:false});
  assert.doesNotMatch(text(view),/旧读数/);
  assert.match(text(view),sub==='wash'?/等待后台发布.*命中数待核验/:/行情未就绪.*命中数待核验/);
  if(sub==='intraday')assert.match(text(view),/本批未收到行情记录/);
  if(sub==='auction')assert.match(text(view),/竞价共振未判定.*共振筛选正在等/);
  const details=find(view,node=>node['data-pool-unavailable']===sub);
  assert.equal(details['data-fy-professional'],'true');
  assert.ok(text(details).includes('GET '+path));
  if(sub==='wash')assert.match(text(details),/状态 not-ready/);
  else assert.match(text(details),/非报价时点/);
  phase='recovered';
  await find(view,node=>node.tag==='button'&&text(node).trim()==='读取最新结果').listeners.click();
  await tick();
  assert.match(text(view),/新读数/);
  assert.doesNotMatch(text(view),/旧读数|行情未就绪|本次读取详情|共振筛选正在等/);
  assert.deepEqual(requests.filter(([,url])=>url===path),Array(3).fill(['GET',path]));
  assert.ok(requests.every(([method])=>method==='GET'));
  ctx.controller.abort();
 }
});
