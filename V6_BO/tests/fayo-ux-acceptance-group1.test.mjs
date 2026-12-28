import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {productRows,workspaceSubLabel,visibleProductRows} from '../public/nova/product-workspaces.mjs';
import {createReadingMode,plainResearchMeaning} from '../public/nova/ui.js';
const root=new URL('../../',import.meta.url);
const read=p=>readFileSync(new URL(p,root),'utf8');
const inventory=JSON.parse(read('docs/validation/fayo-ux-depth-20261202/ROUTE_INVENTORY.json'));
const app=read('V6_BO/public/nova/app.js'),research=read('V6_BO/public/nova/research.js'),risk=read('V6_BO/public/nova/risk-workbench-view.mjs'),css=read('V6_BO/public/nova/product-shell.css');
test('83 original named routes cover all 17 workspaces and 22 pools, and all 117 mappings retain a valid declared context',()=>{
 const routes=new Set([...productRows.map(row=>row[2]+'/'+row[3]),...Object.values(inventory.secondaryWorkspaces).flat().map(row=>row[1]+'/'+row[2])]);
 assert.equal(routes.size,83);assert.equal(productRows.length,17);assert.equal(inventory.pools.length,22);
 const rows=inventory.originalCapabilities;assert.equal(rows.length,117);assert.equal(new Set(rows.map(x=>x.id)).size,117);
 for(const row of rows){assert.ok(existsSync(new URL(row.nativeFile,root)));assert.ok(['view','edit','public'].includes(row.role));for(const m of row.nativeRoute.matchAll(/#\/([\w-]+\/[\w-]+)/g))assert.ok(routes.has(m[1]),row.id);}
});
test('original endpoint references retain declared or explicit shared/dynamic paths; migrations are not certified by the audit',()=>{
 const allowedLegacy=new Set(['digest','trust']);
 const retired=new Set(['pendingList','pendingApprove','pendingStatus','testPush']);
 const shared=new Set(['forgot','verifyCode']),dynamic=new Set(['cacheScan','cacheLedger','diskScan','diskLedger']);
 const helper=read('V6_BO/public/nova/ui.js');
 for(const row of inventory.originalCapabilities){
  const source=read(row.nativeFile);
  if(retired.has(row.id)){assert.ok(!source.includes(row.endpoint),row.id);retired.delete(row.id);continue;}
  if(source.includes(row.endpoint))continue;
  if(row.id==='nativeDaily'){
   const extensions=read('V6_BO/public/nova/research-extensions.js');
   assert.ok(source.includes("referenceStrategyRoute,nativeSignalPages} from './research-extensions.js'"));
   assert.ok(extensions.includes("export const referenceStrategyRoute='"+row.endpoint+"'"));
   assert.ok(source.includes('request(ctx,referenceStrategyRoute')&&extensions.includes("ctx.api(referenceStrategyRoute,{method:'POST'"));
   continue;
  }
  if(shared.has(row.id)){assert.ok(source.includes('privateChallenge')&&helper.includes(row.endpoint),row.id);continue;}
  if(dynamic.has(row.id)){assert.ok(source.includes("'"+row.endpoint.split('/').at(-1)+"'")&&source.includes("'/api/research/'+path"),row.id);continue;}
  assert.ok(allowedLegacy.has(row.id)&&row.priorStatus==='consolidated',row.id);
 }
 assert.equal(retired.size,0);
});
test('workspace captions reflect permitted actual leaf without exposing editor-only captions to viewer',()=>{
 const routes=Object.values(inventory.secondaryWorkspaces).flat();
 assert.equal(workspaceSubLabel(routes,'view','pulse','chart'),null);
 assert.equal(workspaceSubLabel(routes,'edit','pulse','chart'),'专业图表');
 assert.equal(workspaceSubLabel(routes,'view','settings','security'),null);
 assert.equal(workspaceSubLabel(routes,'edit','settings','security'),'访问安全');
 assert.equal(workspaceSubLabel(routes,null,'pulse','chart'),null);
 assert.equal(visibleProductRows('view').length,0);
 assert.match(app,/main\.dataset\.fyCurrentRoute/);
});
function fixture(){
 let callback,options;const nodes=[];
 const host={contains:n=>n===host||nodes.includes(n),querySelectorAll:()=>nodes.filter(n=>n.marked)};
 const make=(marked,open=false,active=false)=>({marked,open,active,matches(){return this.marked;},querySelectorAll(){return [];},querySelector(){return this.active?{}:null;}});
 class Observer{constructor(cb){callback=cb;}observe(_,opts){options=opts;}disconnect(){}}
 const a=make(true,true),b=make(false,true),c=make(true,true,true);nodes.push(a,b,c);
 const abort=new AbortController(),mode=createReadingMode(host,{signal:abort.signal,Observer});
 return {a,b,c,mode,abort,options,mark(n,next){const oldValue=n.marked?'true':null;n.marked=next;callback([{type:'attributes',target:n,oldValue}]);},add(n){nodes.push(n);callback([{type:'childList',addedNodes:[n]}]);},make};
}
test('ordinary and professional mode switch only passive evidence; never auto-close a marked active form',()=>{
 const f=fixture();assert.equal(f.a.open,false);assert.equal(f.b.open,true);assert.equal(f.c.open,true);f.mode.setMode('professional');assert.equal(f.a.open,true);f.mode.setMode('plain');assert.equal(f.a.open,false);assert.equal(f.c.open,true);
});
test('in-place marker addition/removal is reconciled without closing ordinary risk details',()=>{
 const f=fixture();assert.deepEqual(f.options.attributeFilter,['data-fy-professional']);f.mark(f.b,true);assert.equal(f.b.open,false);f.mode.setMode('professional');assert.equal(f.b.open,true);f.mark(f.b,false);f.mode.setMode('plain');assert.equal(f.b.open,true);
});
test('manual close survives unrelated insertions and revoked session prevents future switching',()=>{
 const f=fixture();f.mode.setMode('professional');f.a.open=false;const n=f.make(true);f.add(n);assert.equal(n.open,true);assert.equal(f.a.open,false);f.abort.abort();assert.equal(f.mode.setMode('plain'),false);
});
test('real report keeps explicit conclusions, supporting evidence, risk and full original evidence; release gate before metrics',()=>{
 for(const x of ['原结论：','服务端未返回明确结论','支持：','反对及风险：','查看全部支持、反对及逐项依据','导出本次证据'])assert.ok(research.includes(x),x);
 const gate=research.indexOf("readingLayer(box('研究门禁'"),observations=research.indexOf('const observations=arr(r.observations)');
 assert.ok(gate>=0&&observations>=0&&gate<observations);
 assert.equal((research.match(/box\('研究门禁'/g)||[]).length,1);
});
test('risk release controls stay unmarked while read-only history and classification evidence support professional mode',()=>{
 assert.match(risk,/'data-fy-professional':'true',id:'risk-equity-history'/);
 assert.match(risk,/'data-fy-professional':'true',id:'risk-classification-sources'/);
 assert.match(risk,/class:'fy-details',id:'risk-proof-'/);
 assert.match(risk,/解除条件/);
});
test('glossary explains original meanings without inventing results',()=>{
 for(const word of ['成交集中度（HHI）','滑点','T+1','独立成熟样本','样本外验证','可用资金'])assert.ok(plainResearchMeaning(word)?.length>10);
 assert.equal(plainResearchMeaning('不存在术语'),null);assert.match(research,/plainResearchMeaning\('成交集中度（HHI）'\)/);
});
test('shared component styles and mode guidance preserve original reading controls',()=>{
 assert.match(css,/\.fy-mode-description\{/);assert.match(css,/\[data-fy-layer="risk"\]/);assert.match(css,/var\(--product-muted\)/);
 assert.match(app,/普通模式/);assert.match(app,/专业模式/);assert.match(app,/不改变权限、交易规则或实际操作/);
});
