import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Minimal DOM double, same shape as v6-terminal-workbench.test.js.
class El{
 constructor(tag){
  this.tag=tag;this.children=[];this.listeners={};this.dataset={};this.className='';this.hidden=false;
  this.classList={add:(...t)=>{this.className=[...new Set([...this.className.split(/\s+/).filter(Boolean),...t])].join(' ');},
   remove:(...t)=>{this.className=this.className.split(/\s+/).filter(x=>x&&!t.includes(x)).join(' ');},
   contains:t=>this.className.split(/\s+/).includes(t)};
 }
 append(...items){for(const i of items){i?.remove?.();if(i&&typeof i==='object')i.parentNode=this;this.children.push(i);}}
 remove(){if(this.parentNode){const p=this.parentNode;p.children=p.children.filter(i=>i!==this);this.parentNode=null;}}
 replaceChildren(...items){for(const i of this.children)if(i&&typeof i==='object')i.parentNode=null;this.children=[];this.append(...items);}
 addEventListener(n,f){this.listeners[n]=f;}
 setAttribute(k,v){this[k]=v;}
 get childElementCount(){return this.children.filter(x=>x.tag!=='text').length;}
 querySelectorAll(sel){const all=this.children.flatMap(c=>[c,...(c.querySelectorAll?.('*')||[])]);
  return sel==='*'?all:all.filter(c=>sel.startsWith('.')?c.classList?.contains(sel.slice(1)):c.tag===sel);}
}
globalThis.Node=El;
globalThis.document={createElement:t=>new El(t),createElementNS:(_n,t)=>new El(t),
 createTextNode:s=>Object.assign(new El('text'),{textContent:s})};
const textOf=el=>[el?.textContent||'',...(el?.children||[]).map(textOf)].join(' ');
const all=(el,pred)=>[el,...(el.children||[]).flatMap(c=>all(c,pred))].filter(pred);
const read=n=>readFileSync(new URL('../public/nova/'+n,import.meta.url),'utf8');
const {marketOverviewParts,ticker,indexChartPanel}=await import('../public/nova/market.js');

// A 10:00 receipt is in the future if the runner starts before market open.
const day='2026-12-25';
const at=Date.parse(day+'T10:00:00+08:00');
test.beforeEach(t=>t.mock.timers.enable({apis:['Date'],now:at+1000}));
const quote=(code,price,pct,quoteAt=at)=>({code,price,pct,quoteAt,receivedAt:quoteAt+1000,
 vendorQuoteAt:quoteAt,quoteSource:'tencent-index'});
const state=()=>({marketClock:{day,trading:true},dashboard:{indices:[
 quote('1.000001',3210.5,0.62),quote('0.399001',10230.25,-0.31),quote('0.399006',2150.75,1.05),
 quote('1.000688',980.5,0.2)]},
 marketRecovery:{referenceDay:day,indexSeries:[{code:'1.000001',day,knownAt:at,source:'腾讯指数',
  bars:[['2026-12-22',3180],['2026-12-23',3195],['2026-12-24',3201]]}]}});

test('home indices are one compact strip card, not one big card per index',()=>{
 const parts=marketOverviewParts(state());
 const strip=parts.indexStrip;
 assert.equal(strip.tag,'article');
 assert.equal(all(strip,el=>el.classList?.contains('fy-index-strip')).length,1,'one strip row inside the single card');
 const cells=all(strip,el=>el.classList?.contains('fy-index-cell'));
 assert.equal(cells.length,3);
 assert.deepEqual(cells.map(c=>c['data-index']),['1.000001','0.399001','0.399006']);
 const text=textOf(strip);
 for(const s of ['三大指数','上证指数','3,210.50','+0.62%','深证成指','创业板指','tencent-index'])assert.match(text,new RegExp(s.replace(/[+]/g,'\\+')));
 // No per-index sparkline cards on home; trend detail lives in market window.
 assert.equal(all(strip,el=>el.tag==='svg').length,0);
 assert.equal(parts.indexRows.length,3);
 assert.ok(parts.indexRows.every(r=>r.ready&&r.rawSource==='tencent-index'));
});

test('ticker is one compact strip with a single provenance footer',()=>{
 const node=ticker(state());
 assert.equal(all(node,el=>el.classList?.contains('fy-index-strip')).length,1);
 assert.equal(all(node,el=>el.classList?.contains('fy-index-cell')).length,4);
 const text=textOf(node);
 assert.equal(text.match(/单源观测/g).length,1,'provenance stated once, not per index');
 assert.match(text,/最新源端/);
});

test('index chart panel switches locally with zero requests and accumulates observed points',t=>{
 const listeners=[];let apiCalls=0;
 const ctx={state:state(),signal:new AbortController().signal,
  api:async()=>{apiCalls++;return{};},onState:cb=>listeners.push(cb)};
 const panel=indexChartPanel(ctx);
 assert.match(textOf(panel),/上证指数/);
 assert.match(textOf(panel),/服务端未提供指数分时序列/);
 // A later state tick with a newer original quote time adds one observed point.
 t.mock.timers.tick(60000);
 ctx.state.dashboard.indices[0]=quote('1.000001',3215,0.76,at+60000);
 listeners.forEach(cb=>cb());
 assert.equal(all(panel,el=>el.tag==='svg').length,1,'two observed points draw the intraday line');
 // Switch index and to daily mode: pure local state, still no request.
 const sz=all(panel,el=>el['data-index-switch']==='0.399001')[0];
 sz.listeners.click();
 assert.match(textOf(panel),/深证成指/);
 assert.match(textOf(panel),/暂未收到|服务端未提供指数分时序列/);
 const daily=all(panel,el=>el['data-index-mode']==='daily')[0];
 daily.listeners.click();
 assert.match(textOf(panel),/暂无可核对的深证成指日线序列/);
 const sh=all(panel,el=>el['data-index-switch']==='1.000001')[0];
 sh.listeners.click();
 assert.match(textOf(panel),/近 3 日收盘线/);
 assert.match(textOf(panel),/非 OHLC K线/);
 assert.equal(apiCalls,0,'switching never requests or refetches data');
});

test('layout dedupe wiring: home summary, market-window detail, folded evidence',()=>{
 const market=read('market.js'),home=read('home-layout.js'),terminal=read('terminal-workbench.js');
 assert.match(home,/parts\.indexStrip/);
 assert.match(home,/navigate\('pulse','market-overview'\)/);
 assert.match(home,/fy-home-stock-evidence/);
 assert.match(market,/section\('指数行情'/);
 assert.match(market,/板块强弱/);assert.match(market,/涨跌排行/);
 assert.match(market,/navigate\('pulse','etf'\)/);assert.match(market,/navigate\('inbox','all'\)/);
 assert.doesNotMatch(market,/section\('大盘总体情况'/);
 assert.doesNotMatch(market,/section\('市场情绪与风险'/);
 assert.doesNotMatch(market,/指数雷达/);
 assert.doesNotMatch(terminal,/全部指数与报价来源/);
 assert.doesNotMatch(terminal,/ticker\(state/);
});

test('future index observations remain unavailable until their receipt',t=>{
 t.mock.timers.setTime(at-1);
 const pending=state();
 pending.marketRecovery.indexSeries=[];
 assert.ok(marketOverviewParts(pending).indexRows.every(r=>!r.ready));
 t.mock.timers.tick(1001);
 assert.ok(marketOverviewParts(pending).indexRows.every(r=>r.ready&&r.at===at));
});
