'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
// Exercise the real home controller with a deterministic DOM and market fixture.
// The existing Chromium suite independently checks real DOM/layout behavior.
const source=fs.readFileSync(path.join(__dirname,'../public/nova/home-layout.js'),'utf8')
 .replace(/^import .*;\r?$/gm,'').replace(/^export function /gm,'function ');
const market=fs.readFileSync(path.join(__dirname,'../public/nova/market.js'),'utf8');
const auctionClock=market.slice(market.indexOf('export function auctionDeadlines'),market.indexOf('function auctionOpeningPanel')).replace(/^export function /gm,'function ');
const discovery=market.slice(market.indexOf('export function listingLabel'),market.indexOf('function simpleNavigation')).replace(/^export function /gm,'function ');
let projectHomeSession,projectHomePick,createExpiryRepaint,readDecisionBoard;
test.before(async()=>{
 ({readDecisionBoard}=await import('../public/nova/decision-model.mjs'));
 ({projectHomeSession}=await import('../public/nova/home-session.mjs'));
 ({projectHomePick}=await import('../public/nova/home-pick-readout.mjs'));
 // ui.js has no imports; load its actual ESM bytes without changing the
 // repository's CommonJS mode or substituting the new deadline behavior.
 const ui=fs.readFileSync(path.join(__dirname,'../public/nova/ui.js'));
 ({createExpiryRepaint}=await import('data:text/javascript;base64,'+ui.toString('base64')));
});
class Element {
 constructor(tag,attrs={},children=[]){this.tag=tag;this.attrs={...attrs};this.dataset={};this.disabled=!!attrs.disabled;this.children=children.flat(Infinity).filter(x=>x!=null&&x!==false);this.text='';}
 append(...children){this.children.push(...children);}
 replaceChildren(...children){this.children=children.filter(x=>x!=null);}
 setAttribute(key,value){this.attrs[key]=String(value);}
 click(){if(!this.disabled)this.attrs.onClick?.({currentTarget:this});}
 get textContent(){return this.text+this.children.map(x=>x instanceof Element?x.textContent:String(x)).join(' ');}
 set textContent(value){this.text=String(value);this.children=[];}
}
function descendants(node){return [node,...node.children.filter(x=>x instanceof Element).flatMap(descendants)];}
const h=(tag,attrs,...children)=>new Element(tag,attrs,children);
const day='2026-11-13',at=Date.parse(day+'T09:25:00+08:00');
function fixture({role='edit',memory={},hasMemory=true}={}){
 const calls=[],controller=new AbortController();let currentMemory=memory;
 const ctx={role,signal:controller.signal,get viewMemory(){return hasMemory?currentMemory:undefined;},navigate:(...args)=>calls.push(['navigate',...args]),selectStock:(code)=>calls.push(['stock',code])};
 const create=vm.runInNewContext(auctionClock+discovery+source+'\ncreateTradingHome',{Date,readDecisionBoard,h,opportunityRadarPanel:()=>h('section',{}),button:(label,onClick)=>h('button',{onClick},label),updateReadout:(node,...children)=>node.replaceChildren(...children),dateTime:String,percent:String,format:String,projectHomeSession,projectHomePick,createExpiryRepaint,
  POOLS:[['relay-first']],closeSessionDay:s=>s.closeSession?.day??null,reviewDate:v=>v||null,marketOverviewParts:()=>({indexAvailability:[],indices:[],sentiment:h('p',{}),environment:h('p',{}),risk:h('p',{}),hasSentiment:true,hasEnvironment:true,hasRisk:true}),
  poolStateResult:(pool,state)=>state.relay,homeCommandReadout:()=>({headline:'',cells:[],focused:{count:null,detail:'',names:[]},nextplan:{summary:'',invalid:''},holding:{declared:'',paper:''}}),selectResearchPicks:(_state,{native})=>native||{day,items:[]}});
 const home=create(ctx,h('div',{}));const nodes=()=>descendants(home.opportunity);
 const tab=label=>nodes().find(n=>n.tag==='button'&&n.textContent===label);
 const detail=()=>nodes().find(n=>n.attrs.class==='fy-home-opportunity-detail');
 const selected=()=>nodes().filter(n=>n.attrs['aria-pressed']==='true').map(n=>n.textContent);
 const state={now:at,closeSession:{day},marketClock:{day,trading:false},relay:{day,items:[]},auctionObservations:{day,phase:'matched',items:[{code:'000001',name:'竞价样本',day,quoteAt:at,knownAt:at+1000,sealSource:'隔离测试'}]}};
 const paint=(picks={day,items:[]},snapshot=state)=>home.paint(snapshot,picks,false,null);
 return {ctx,home,tab,selected,detail,paint,calls,memory,state,abort:()=>controller.abort(),switchMemory:m=>{currentMemory=m;}};
}
test('tabs are safe before initial data, and an explicit choice survives the first refresh',()=>{
 const f=fixture();assert.doesNotThrow(()=>f.tab('竞价引力').click());assert.deepEqual(f.selected(),['竞价引力']);assert.match(f.detail().textContent,/正在读取/);f.paint();assert.deepEqual(f.selected(),['竞价引力']);assert.match(f.detail().textContent,/竞价样本/);assert.equal(f.memory.homeChannel,'auction');
});
test('obsolete or permission-incompatible remembered channels fall back to a permitted observation',()=>{
 for(const [role,homeChannel] of [['edit','removed-channel'],['view','relay-first']]){
  const f=fixture({role,memory:{homeChannel}});assert.doesNotThrow(()=>f.paint());assert.deepEqual(f.selected(),['竞价引力']);assert.equal(f.memory.homeChannel,undefined);assert.doesNotMatch(f.detail().textContent,/权限研究样本/);if(role==='view')assert.equal(f.tab('一进二').disabled,true);
 }
});
test('role changes reject restricted tab choices and discard old restricted rows before repaint',()=>{
 // The real selectResearchPicks producer adds poolDay to its selected rows.
 const f=fixture();f.state.relay.items=[{code:'600001',name:'权限研究样本',poolDay:day,selectionWhy:'隔离测试'}];f.paint();f.tab('一进二').click();assert.match(f.detail().textContent,/权限研究样本/);const stale=descendants(f.detail()).find(n=>n.attrs['data-code']==='600001');f.ctx.role='view';stale.click();assert.deepEqual(f.calls,[]);f.paint();assert.equal(f.tab('一进二').disabled,true);assert.deepEqual(f.selected(),['竞价引力']);assert.doesNotMatch(f.detail().textContent,/权限研究样本/);assert.equal(f.memory.homeChannel,undefined);
});
test('aborted view callbacks do not navigate, select a stock, or write memory belonging to another view',()=>{
 const f=fixture();f.paint();const stale=descendants(f.detail()).find(n=>n.attrs['data-code']==='000001');const other={homeChannel:'ranked'};f.switchMemory(other);f.abort();f.tab('盘中异动').click();stale.click();f.tab('查看全部推荐 →').click();f.paint();assert.deepEqual(f.calls,[]);assert.deepEqual(other,{homeChannel:'ranked'});assert.equal(f.memory.homeChannel,undefined);
});
test('valid explicit choice uses the captured view memory, not a different route memory',()=>{
 const f=fixture();f.paint();const other={};f.switchMemory(other);f.tab('精选').click();assert.equal(f.memory.homeChannel,'ranked');assert.deepEqual(other,{});
});
test('missing or mismatched candidate scope shows an unverified state rather than a confirmed zero',()=>{
 const f=fixture();f.paint({day:'2026-11-12',items:[]});assert.match(f.home.opportunity.textContent,/系统精选 · 待核验/);f.tab('精选').click();assert.match(f.detail().textContent,/尚无同日可核验/);f.paint({day,items:[]});assert.match(f.home.opportunity.textContent,/系统精选 · 待核验/);assert.match(f.detail().textContent,/尚无同日可核验/);f.paint({day,items:[{code:'600001',name:'研究列表夹具',poolDay:day,pickSource:'V6 策略命中',selectionWhy:'原条件命中'}]});assert.match(f.home.opportunity.textContent,/系统精选 · 1 只/);
});

test('integrated home tolerates malformed observation collections without dropping the original full-list entry',()=>{
 const f=fixture();f.state.auctionObservations.items={bad:'not-an-array'};
 f.state.fastStockMoves={tradeDate:day,checkedAt:at,items:'not-an-array'};
 assert.doesNotThrow(()=>f.paint());f.tab('竞价引力').click();
 assert.ok(f.tab('查看全部推荐 →'));assert.doesNotThrow(()=>f.tab('盘中异动').click());f.abort();
});

test('integrated pick readout preserves original quote time at expiry and never turns a ranking score into execution authority',()=>{
 const now=Date.parse(day+'T10:00:00+08:00'),quoteAt=now-1000;
 const row={code:'600000',name:'隔离样本',poolDay:day,price:10,pct:1,score:88,
  quoteSource:'tencent',quoteAt,vendorQuoteAt:quoteAt,receivedAt:now,selectionWhy:'原条件命中'};
 const before=JSON.stringify(row),fresh=projectHomePick(row,{dataDay:day,now});
 assert.equal(fresh.price,10);assert.equal(fresh.quoteAt,quoteAt);assert.match(fresh.scoreLabel,/非上涨概率/);
 assert.equal(fresh.validUntil,null);assert.equal(fresh.selectedAt,null);assert.equal(fresh.horizon,null);
 assert.match(projectHomePick(row,{dataDay:day,now:quoteAt+15001}).quoteLabel,/历史.*不能据此执行/);
 assert.equal(projectHomePick({...row,receivedAt:quoteAt-1},{dataDay:day,now}).price,null);
 assert.equal(projectHomePick({...row,synthetic:true},{dataDay:day,now}),null);
 assert.equal(projectHomePick({...row,code:600000},{dataDay:day,now}),null);
 assert.equal(Object.hasOwn(fresh,'canTrade'),false);assert.equal(JSON.stringify(row),before);
});

test('closing observations remain separate and cannot establish a completed zero-selection scan',()=>{
 const f=fixture({memory:{homeChannel:'ranked'}});
 f.paint({day,items:[{code:'600001',name:'收盘观察样本',poolDay:day,pickSource:'收盘观察精选',selectionWhy:'隔离测试'}]});
 assert.match(f.home.opportunity.textContent,/系统精选 · 待核验/);
 assert.match(f.detail().textContent,/收盘观察 · 研究候选/);
 assert.match(f.detail().textContent,/收盘观察样本/);
 f.abort();
});

test('same-day strategy matches still count as selected',()=>{
 const f=fixture();f.paint({day,label:'策略精选',items:[{code:'600001',name:'策略命中样本',poolDay:day,pickSource:'V6 策略命中',selectionWhy:'原条件'}]});
 assert.match(f.home.opportunity.textContent,/系统精选 · 1 只/);assert.match(f.home.opportunity.textContent,/策略命中样本/);f.abort();
});

test('market overview uses the ten-minute roster receipt and treats the focus gate separately',()=>{
 const {listingLabel,marketCountDetails}=vm.runInNewContext(discovery+'\n({listingLabel,marketCountDetails})',
  {Date,h,dateTime:String,decisionSelectionSummary:()=>({title:'待核验',count:0})});
 const checkedAt=at+60000;
 const base10m={expected:10,eligible:7,expired:2,unverified:1,checkedAt,maxAgeMs:600000};
 const quotes={batchAt:at,matched:9,absent:1,dated:9,conflict:0,unknown:0,priorDay:0,
  within15s:1,olderThan15s:8,base10m};
 const listing={day,listed:10,quotes};
 const read=record=>marketCountDetails(record,{}).textContent;
 assert.match(listingLabel(listing),/全市场 10 分钟基础覆盖 7 \/ 10 只/);
 assert.match(read(listing),/全市场 10 分钟基础覆盖 7 \/ 10 只/);
 assert.match(read(listing),/超过 10 分钟 2 只，未核 1 只/);
 assert.match(read(listing),/重点股.*15 秒时效门槛/);
 assert.doesNotMatch(read(listing),/原时点在 15 秒内|同日超过 15 秒/);
 const zero={...listing,quotes:{...quotes,base10m:{...base10m,eligible:0,expired:9}}};
 assert.match(listingLabel(zero),/全市场 10 分钟基础覆盖 0 \/ 10 只/);
 for(const receipt of [undefined,null,{...base10m,maxAgeMs:15000},{...base10m,eligible:8},
  {...base10m,checkedAt:at-1},{...base10m,checkedAt:at+86400000},{...base10m,expected:9,eligible:6}]){
  const archive={...listing,quotes:{...quotes,base10m:receipt}};
  assert.match(listingLabel(archive),/全市场 10 分钟基础覆盖 待核验/);
  assert.match(read(archive),/全市场 10 分钟基础覆盖 待核验/);
  assert.doesNotMatch(read(archive),/全市场 10 分钟基础覆盖 1 \/ 10/);
 }
});
test('home and both auction panels expire indicative prices at the earlier age or matching boundary',()=>{
 const {auctionDeadlines,indicativeCurrent}=vm.runInNewContext(auctionClock+'\n({auctionDeadlines,indicativeCurrent})');
 const matchAt=Date.parse('2026-12-21T09:25:00+08:00'),row={quoteAt:matchAt-180000},recent={quoteAt:matchAt-60000};
 const tape={matchAt,phase:'before-match',indicative:[row,recent]};
 assert.deepEqual([...auctionDeadlines(tape)],[matchAt,row.quoteAt+120001,recent.quoteAt+120001]);
 assert.equal(indicativeCurrent(tape,row,row.quoteAt+120000),true);
 assert.equal(indicativeCurrent(tape,row,row.quoteAt+120001),false);
 assert.equal(indicativeCurrent(tape,recent,matchAt-1),true);
 assert.equal(indicativeCurrent(tape,recent,matchAt),false);
});
