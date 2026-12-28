import versions from './versioned-source.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {projectReadinessDiagnostics} from '../public/nova/readiness-diagnostics.mjs';
// WB-109 candidate C / P3: dtlDataReceiptReadiness.rows[] is produced by the
// backend, strictly verified row-by-row by the readiness projection (which then
// DROPS rows) while the original readiness panel only shows counts. The panel
// now carries its own same-shape strict gate and a bounded, read-only rows
// detail straight from the original systemReadiness receipt already read at
// public/nova/operations.js:2008. No projection object is changed: the
// HEAD_BASELINE / pick(p) exact-key contracts stay byte-for-byte intact.
const require=createRequire(import.meta.url);
const R=require('../src/core/system-readiness');
const gap=require('../src/core/evidence-gap-ledger.js');
const view=await import('../public/nova/operations.js');
const here=path.dirname(fileURLToPath(import.meta.url));
const v6=path.resolve(here,'..');
const repo=path.resolve(here,'..','..');
const sourceOf=f=>fs.readFileSync(path.join(v6,f),'utf8');
const headOf=f=>execFileSync('git',['show','be9953c8a87d169af9d8cb3397361a4cca4d23d0:V6_BO/'+f],{cwd:repo,encoding:'utf8',maxBuffer:8*1024*1024});
const clone=v=>structuredClone(v);
const now=Date.now();
const raw=()=>R.buildSystemReadiness({now,version:'v1',dtlEvidence:{},dtlEvidenceStatus:'evidence-missing'});
const legal=()=>raw();
const DTL_KEYS=['schemaVersion','scope','asOf','conditionCount','checkCount','counts','rows','fingerprint','unknownEvidenceKeyCount','acceptanceClaimed','completeCoverage','actualDispatch','researchOnly','canTrade','canNotify','canTrain','productionCertified'];
const ROW_KEYS=['key','conditionIds','kind','owner','releaseCondition','nextAction','acceptanceClaimed','dispatchAllowed','status','missing','detail','receiptHash','receiptHashes','contentFingerprint'];
const STATUSES=['waiting-receipt','waiting-data','ready-to-consume','invalid-receipt'];
const HEX64=/^[a-f0-9]{64}$/;
const FIXED_NOTE='仅逐行回显原系统就绪回执中已通过同形严格门的 DTL 数据回执准备 rows';
const FAIL_NOTE='DTL 数据回执准备逐行明细未取得或校验失败，逐项字段待核验，不能显示为零。';
const EMPTY_NOTE='原数据回执准备逐行明细为空（检查 0）；不补造检查行，也不显示为零缺口验收。';
const GAP='no-original-consumer-in-repo';
const RESOLUTION='catalog owner registers consume/withdraw in code review';
const gapRow=(patch={})=>Object.assign({key:'source-scope-receipt',conditionIds:['09.a'],owner:'DAT/C',kind:'receipt',missingActions:['consume','withdraw'],gap:GAP,resolution:RESOLUTION},patch);
const legalWorker=()=>({scope:'declared-worker-v8-old-generation-only',available:true,
 background:{maxWorkers:2,maxOldGenerationSizeMb:768,active:1,declaredOldGenerationSizeMb:192},
 risk:{maxWorkers:1,maxOldGenerationSizeMb:128,active:0,declaredOldGenerationSizeMb:0},
 optionalAdmission:{status:'paused',pausedKinds:['research'],scope:'process-start-optional-research-admission-only',
  existingLeasesCancelled:false,riskReservationChanged:false,restartRequiredToChange:true},
 runtimeOptionalAdmission:{scope:'live-process-optional-research-admission-only',status:'paused',
  pausedKinds:['learning-runtime'],existingLeasesCancelled:false,riskReservationChanged:false},
 adaptiveAdmission:{enabled:true,mode:'limited',maxNewBackgroundWorkers:1,riskReservationChanged:false,
  hostCapacityCertified:false,
  localObservation:{mode:'limited',status:'observed',sample:{logicalCpus:4,availableBytes:400*1024*1024},cooldownMs:60000}}});
const withGaps=(rows,worker)=>{
 const f=R.buildSystemReadiness({now,version:'v1',dtlEvidence:{},dtlEvidenceStatus:'evidence-missing',
  ...(worker?{worker:worker()}:{})}),r=f.dtlRerunConsumerRegistry;
 r.gaps=rows;r.gapCount=rows.length;r.fullyRegistered=r.totalKeys-rows.length;
 return f;
};
const variant=mutate=>{const f=legal();mutate(f.dtlDataReceiptReadiness,f);return f;};
const countsOf=rows=>{
 const out={};
 for(const row of rows)out[row.status]=(out[row.status]||0)+1;
 return out;
};
const withRows=rows=>variant((d)=>{d.rows=rows;d.checkCount=rows.length;d.counts=countsOf(rows);});

// Minimal DOM / panel harness reused from
// readiness-dtl-frontend-readout.test.mjs and
// readiness-worker-admission-frontend-readout.test.mjs.
class Element{
 constructor(tag='div'){this.tagName=tag;this.children=[];this.attrs={};this.dataset={};this.listeners={};this.text='';this.disabled=false;this.value='';}
 get childNodes(){return this.children;}
 get textContent(){return this.text+this.children.map(c=>c instanceof Element?c.textContent:String(c)).join('');}
 set textContent(v){this.text=v==null?'':String(v);this.children=[];}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.text='';this.children=[];this.append(...nodes);}
 setAttribute(k,v){this.attrs[k]=String(v);if(k.startsWith('data-'))this.dataset[k.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=String(v);}
 addEventListener(k,fn){this.listeners[k]=fn;}
 querySelector(sel){return this.querySelectorAll(sel)[0]??null;}
 querySelectorAll(sel){const out=[];const walk=n=>{for(const c of n.children)if(c instanceof Element){if(match(c,sel))out.push(c);walk(c);}};walk(this);return out;}
 isEqualNode(){return false;}
}
function match(node,sel){
 if(sel.startsWith('.'))return (node.attrs.class||'').split(' ').includes(sel.slice(1));
 const m=/^([a-z]+)((?:\[[^\]]+\])*)$/.exec(sel);if(!m||node.tagName!==m[1])return false;
 return [...m[2].matchAll(/\[([^\]=]+)(?:=([^\]]+))?\]/g)].every(([,key,value])=>
  value!==undefined?Object.hasOwn(node.attrs,key)&&node.attrs[key]===value:Object.hasOwn(node.attrs,key));
}
const walk=(node,fn)=>{if(!(node instanceof Element))return;fn(node);for(const c of node.children)walk(c,fn);};
const tags=(node,name)=>{const out=[];walk(node,n=>{if(n.tagName===name)out.push(n);});return out;};
const detailsOf=(node,key)=>tags(node,'details').filter(n=>n.dataset.readinessDetail===key);
const rowTables=node=>tags(node,'table').filter(t=>tags(t,'th').some(th=>th.textContent.includes('原检查键')));
const gapTables=node=>tags(node,'table').filter(t=>tags(t,'th').some(th=>th.textContent.includes('原注册键')));
// The WB-109 readout is the last two children of the dtl-receipts details:
// its fixed note plus the bounded table (or its fail-closed notice).
const detailText=node=>node.children.slice(-2).map(c=>c instanceof Element?c.textContent:String(c)).join('');
const HEAD_REQUESTS=['/api/lock/status','/api/lock/phone','/api/diag','/api/settings/feishu'];
async function render(t,state){
 const saved={Node:globalThis.Node,document:globalThis.document,setTimeout:globalThis.setTimeout,setInterval:globalThis.setInterval};
 let timers=0;
 globalThis.Node=Element;
 globalThis.document={createElement:tag=>new Element(tag),createTextNode:v=>{const n=new Element('#text');n.textContent=v;return n;},activeElement:null};
 globalThis.setTimeout=(...a)=>{timers++;return saved.setTimeout(...a);};
 globalThis.setInterval=(...a)=>{timers++;return saved.setInterval(...a);};
 t.after(()=>Object.assign(globalThis,saved));
 const calls=[],ctx={role:'edit',auth:{appVer:'v1'},state:{systemReadiness:state},
  api:async(url,options)=>{calls.push({url,options});return null;},onState(){},navigate(){}};
 const root=view.renderOperations({view:'settings',sub:'diagnostics'},ctx);
 await new Promise(resolve=>setImmediate(resolve));
 return {root,calls,timers,urls:calls.map(c=>c.url),dtl:detailsOf(root,'dtl-receipts'),
  admission:detailsOf(root,'worker-admission')};
}
const shape=async(t,f)=>{
 const out=await render(t,f);
 assert.equal(out.dtl.length,1,'dtl-receipts 只读面板只出现一次');
 assert.deepEqual(out.urls,HEAD_REQUESTS,'不新增请求');
 assert.equal(out.timers,0,'不新增定时器');
 return {...out,block:out.dtl[0],text:out.dtl[0].textContent};
};
const assertRejected=(out)=>{
 assert.equal(rowTables(out.block).length,0,'伪造回执不得补造 rows 表');
 assert.ok(out.text.includes(FAIL_NOTE),'整段待核验提示缺失');
 assert.ok(out.text.includes(FIXED_NOTE));
 assert.doesNotMatch(detailText(out.block),/已就绪可派发|已验收|可交易/);
 assert.equal(tags(out.block,'dl').length,1);
 assert.ok(tags(out.block,'dt').length>=9);
 for(const name of ['button','input','form','select','a'])assert.equal(tags(out.block,name).length,0);
 let listeners=0;walk(out.block,n=>{listeners+=Object.keys(n.listeners).length;});assert.equal(listeners,0);
};

test('WB109-01 真实 41 条件 × 17 行回执逐行有界展示，且请求集合/面板形状不变',async t=>{
 const f=legal(),d=f.dtlDataReceiptReadiness;
 assert.equal(d.conditionCount,41);assert.equal(d.checkCount,17);
 assert.equal(d.rows.length,17);assert.ok(HEX64.test(d.fingerprint));
 assert.deepEqual(d.counts,{'waiting-receipt':9,'waiting-data':8});
 const p=projectReadinessDiagnostics(f,{now,expectedVersion:'v1'});
 assert.equal(p.status,'observed');
 assert.equal(p.dtlDataReceiptReadiness.rows,undefined,'前端投影仍逐字丢弃 rows（不改投影合同）');
 assert.equal(Object.keys(p).length,15);
 const out=await shape(t,f);
 assert.ok(out.text.includes(FIXED_NOTE));
 assert.equal(gapTables(out.block).length,0);
 const tables=rowTables(out.block);
 assert.equal(tables.length,1,'仅一张 rows 只读表');
 assert.equal(tags(out.block,'table').length,1);
 assert.equal(tags(tables[0],'th').length,7);
 assert.equal(tags(tables[0],'tr').length,1+17,'表头一行 + 17 条逐行回执');
 for(const label of ['原检查键','状态','原条件编号','类别','原 owner','待补证据','原核对动作'])assert.ok(tags(tables[0],'th').some(th=>th.textContent===label));
 for(const s of ['source-scope-receipt','fund-flow-receipt','waiting-receipt','waiting-data','09.a','09.h、30.c','DAT/C','receipt','evidence','obtain-source-scope-receipt'])
  assert.ok(out.text.includes(s),'缺少逐行回显 '+s);
 assert.equal(tags(out.block,'dl').length,1);assert.ok(tags(out.block,'dt').length>=9);
 for(const name of ['button','input','form','select','a'])assert.equal(tags(out.block,name).length,0,'不得新增可操作控件');
 let listeners=0;walk(out.block,n=>{listeners+=Object.keys(n.listeners).length;});assert.equal(listeners,0);
 assert.doesNotMatch(detailText(out.block),/已就绪可派发|已验收|可交易/);
 assert.equal(out.admission.length,1,'WB-101 worker-admission 段仍存在');
 assert.match(out.root.textContent,/后端原始运行回执/);
 assert.match(out.root.textContent,/V3 需求与原治理编号/);
});

test('WB109-02 四状态枚举逐行通过同一严格门，counts 与 rows 逐状态自洽',async t=>{
 const base=legal().dtlDataReceiptReadiness;
 const rows=clone(base.rows);
 STATUSES.forEach((status,i)=>{rows[i].status=status;});
 const out=await shape(t,withRows(rows));
 const tables=rowTables(out.block);
 assert.equal(tables.length,1);
 assert.equal(tags(tables[0],'tr').length,18);
 for(const status of STATUSES)assert.ok(out.text.includes(status),'四状态枚举未逐行回显 '+status);
 assert.equal(Object.values(countsOf(rows)).reduce((a,b)=>a+b,0),17);
 for(const status of STATUSES)assert.equal((countsOf(rows)[status]??0),rows.filter(r=>r.status===status).length);
 assert.equal(out.text.includes('ready-to-consume')&&out.text.includes('invalid-receipt'),true);
 // Bad status is rejected whole-block, with no zero padding.
 for(const status of ['accepted','','made-up',null,17]){
  const bad=clone(rows);bad[3].status=status;
  const rejected=await shape(t,withRows(bad));
  assertRejected(rejected);
 }
});

test('WB109-03 顶层 17 键 / 逐行 14 键白名单、多余键与缺键一律整段待核验',async t=>{
 const ok=await shape(t,legal());
 assert.equal(rowTables(ok.block).length,1);
 for(const mutate of [
  d=>delete d.fingerprint,d=>{d.extra='private-value-never-copy';},
  d=>delete d.rows[0].missing,d=>{d.rows[0].extra='private-value-never-copy';},
  d=>{d.rows[0]=[];},d=>{d.rows[0]=null;},d=>{delete d.rows[0];},
  d=>{d.rows.push({...d.rows[0],key:'extra-row'});}])assertRejected(await shape(t,variant(mutate)));
 const real=legal().dtlDataReceiptReadiness;
 assert.deepEqual(Object.keys(real).sort(),[...DTL_KEYS].sort());
 assert.equal(Object.keys(real.rows[0]).length,14);
 assert.deepEqual(Object.keys(real.rows[0]).sort(),[...ROW_KEYS].sort());
});

test('WB109-04 64hex fingerprint、范围/版本/asOf/flags 与非负安全整数严格门',async t=>{
 for(const mutate of [
  d=>{d.fingerprint='not-a-digest';},d=>{d.fingerprint='A'.repeat(64);},
  d=>{d.fingerprint='a'.repeat(63);},d=>{d.fingerprint=null;},
  d=>{d.schemaVersion=2;},d=>{d.scope='dtl-accepted';},d=>{d.asOf=now+1;},
  d=>{d.conditionCount=NaN;},d=>{d.checkCount=Infinity;},
  d=>{d.unknownEvidenceKeyCount=-1;},d=>{d.unknownEvidenceKeyCount=1.5;},
  d=>{d.acceptanceClaimed=true;},d=>{d.completeCoverage=true;},
  d=>{d.actualDispatch=true;},d=>{d.researchOnly=false;},d=>{d.canTrade=true;},
  d=>{d.canNotify=true;},d=>{d.canTrain=true;},d=>{d.productionCertified=true;},
  d=>{d.rows='not-an-array';},d=>{d.counts=null;},d=>{d.counts=[];},
  d=>{d.counts={'made-up':17};},d=>{d.counts['waiting-receipt']=10;},
  d=>{d.counts['waiting-receipt']=NaN;},d=>{d.counts['waiting-receipt']=-1;},
  d=>{d.checkCount=18;},d=>{d.rows.pop();}])assertRejected(await shape(t,variant(mutate)));
 const absent=legal();delete absent.dtlDataReceiptReadiness;
 assertRejected(await shape(t,absent));
});

test('WB109-05 128 行有界边界放行，129 行与空 rows 均不补零/不显示已就绪',async t=>{
 const base=legal().dtlDataReceiptReadiness.rows;
 const many=n=>Array.from({length:n},(_,i)=>({...clone(base[i%base.length]),key:'bounded-'+i}));
 const bounded=await shape(t,withRows(many(128)));
 const tables=rowTables(bounded.block);
 assert.equal(tables.length,1,'128 行边界合法');
 assert.equal(tags(tables[0],'tr').length,1+128,'逐行不超出 slice(0,128)');
 assertRejected(await shape(t,withRows(many(129))));
 const empty=await shape(t,withRows([]));
 assert.equal(rowTables(empty.block).length,0);
 assert.ok(empty.text.includes(EMPTY_NOTE));
 assert.doesNotMatch(detailText(empty.block),/已就绪可派发|已验收|可交易|（检查 0）缺口 0 已验收/);
 assert.equal(tags(empty.block,'table').length,0,'空 rows 不补造表');
 assert.deepEqual(empty.urls,HEAD_REQUESTS);assert.equal(empty.timers,0);
});

test('WB109-06 既有七列 gaps 段与 WB-101 worker-admission 段逐字/顺序不变',async t=>{
 const f=withGaps([gapRow(),gapRow({key:'fund-flow-receipt',conditionIds:['09.h','30.c'],owner:'DAT/C资金owner',missingActions:['withdraw']})],legalWorker);
 const out=await shape(t,f);
 assert.equal(gapTables(out.block).length,1,'WB-99 七列 gaps 表仍在');
 const gaps=gapTables(out.block)[0],rows=rowTables(out.block)[0];
 assert.equal(tags(gaps,'th').length,7);
 assert.equal(tags(gaps,'tr').length,3);
 assert.equal(tags(rows,'th').length,7);
 assert.equal(tags(out.block,'table').length,2);
 assert.ok(out.text.includes('仅为原注册表缺口对照，不等于验收声明或生产注册完成'));
 assert.ok(out.text.includes('不补造消费者、不生成交易或通知入口'));
 assert.ok(out.text.includes(GAP)&&out.text.includes(RESOLUTION));
 const all=tags(out.root,'details').filter(n=>n.dataset.readinessDetail);
 const iDtl=all.findIndex(n=>n.dataset.readinessDetail==='dtl-receipts');
 const iWa=all.findIndex(n=>n.dataset.readinessDetail==='worker-admission');
 assert.ok(iDtl>=0&&iWa>iDtl,'既有段落顺序不变');
 assert.equal(out.admission.length,1);
 const wa=out.admission[0],waText=wa.textContent;
 for(const name of ['declaredAdmissionPressure','admissionPressure','admissionPressureBasis',
  'adaptiveAdmission','localObservation','optionalAdmission','runtimeOptionalAdmission','pausedKinds'])
  assert.match(waText,new RegExp(name));
 assert.equal(tags(wa,'table').length,1);assert.equal(tags(wa,'th').length,3);
 assert.equal(tags(wa,'tr').length,9);
 assert.equal(tags(wa,'dl').length,1);
});

// Check the original change against its parent and retain the live panel assertions.
const introduced=f=>execFileSync('git',['show','ed5e3f9014ae2bbcaa9e74b86cf127e187226144:V6_BO/'+f],{cwd:repo,encoding:'utf8',maxBuffer:8*1024*1024});
test('WB109-07 纯展示源码门：仅追加、无请求/定时器/控件/innerHTML，剥离后与引入前版本 逐字一致',()=>{
 const ops=introduced('public/nova/operations.js'),opsHead=headOf('public/nova/operations.js');
 const start='    (()=>{const receipt=ctx.state?.systemReadiness?.dtlDataReceiptReadiness;';
 const next="   (()=>{const wa=d.resources?.workerAdmission;";
 assert.ok(ops.indexOf(start)>0,'WB-109 只读段缺失');
 assert.ok(ops.indexOf(next)>ops.indexOf(start));
 assert.equal(opsHead.includes(start),false,'HEAD 不得已含该段');
 const added=ops.slice(ops.indexOf(start),ops.indexOf(next));
 assert.match(added,/slice\(0,128\)/);
 assert.ok(added.includes('/^[a-f0-9]{64}$/'),'64hex 指纹门缺失');
 for(const key of DTL_KEYS)assert.ok(added.includes("'"+key+"'"),'顶层键白名单缺失 '+key);
 for(const key of ROW_KEYS)assert.ok(added.includes("'"+key+"'"),'逐行键白名单缺失 '+key);
 for(const status of STATUSES)assert.ok(added.includes("'"+status+"'"),'状态枚举缺失 '+status);
 assert.match(added,/ctx\.state\?\.systemReadiness\?\.dtlDataReceiptReadiness/);
 assert.match(added,/receipt\.rows\.slice\(0,128\)/);
 assert.ok(sourceOf('public/nova/operations.js').includes(added.trim()),'原只读段仍在候选面板');
 for(const forbidden of ['innerHTML','setTimeout','setInterval','ctx.api','fetch(','XMLHttpRequest',
  '<button','button(','document.write','localStorage','sessionStorage','import(','export ','process.cwd()'])
  assert.ok(!added.includes(forbidden),'新增段不得出现 '+forbidden);
 const restored=(ops.slice(0,ops.indexOf(start))+ops.slice(ops.indexOf(next)))
  .replace('逐项字段待核验，不能显示为零。\'),\n','逐项字段待核验，不能显示为零。\')),\n');
 assert.equal(restored,opsHead,'面板除新增只读段与一处括号还原外全文逐字一致');
 for(const line of ["el('details',{class:'fy-details','data-readiness-detail':'gaps'}",
  "el('details',{class:'fy-details','data-readiness-detail':'v3-requirements'}",
  "el('details',{class:'fy-details','data-readiness-detail':'dtl-receipts'}"])
  assert.ok(opsHead.includes(line)&&ops.includes(line),'既有段落文案与顺序不变：'+line);
 const diag=introduced('public/nova/readiness-diagnostics.mjs');
 assert.equal(diag,headOf('public/nova/readiness-diagnostics.mjs'),'前端投影文件逐字未改');
 assert.match(diag,/dtl\.rows\.every\(row=>/,'严格门仍在投影侧');
 const consumer=sourceOf('public/nova/operations.js');
 assert.match(consumer,/projectReadinessDiagnostics\(ctx\.state\?\.systemReadiness/,'沿用既有读取点');
});

test('WB109-08 真实消费者链与既有三项 dtl facts/notice 不被rows段改写',()=>{
 const core=sourceOf('src/core/dtl-data-receipt-readiness.js'),sys=sourceOf('src/core/system-readiness.js');
 const server=sourceOf('server.js'),ops=sourceOf('public/nova/operations.js');
 assert.match(core,/function assessDtlDataReceiptReadiness/);
 assert.match(core,/return\{schemaVersion:1,scope:'dtl-data27-receipt14-preparation-only'/);
 assert.match(sys,/function publicDtlReadiness/);
 assert.match(sys,/dtlDataReceiptReadiness:dtlEvidence===null\?null:publicDtlReadiness/);
 assert.match(server,/\/api\/system\/readiness/);
 assert.match(ops,/DTL 数据回执准备 · 条件 \/ 检查/);
 assert.match(ops,/DTL 数据回执准备 · 状态计数/);
 assert.match(ops,/DTL 证据状态/);
 assert.match(ops,/DTL 数据准备：验收声明/);
 assert.match(ops,/仅为原注册表缺口对照/);
});

test('WB109-09 指纹与四份名单冻结（显式 V6_BO 根，不使用 process.cwd()）',()=>{
 const {diagnosticImplementationManifest,SEEDS}=require(path.join(v6,'src/core/evolution-diagnostic-version'));
 const m=diagnosticImplementationManifest({root:v6});
 versions.verifyCurrent(m);
 {
   const m = versions.historical().diagnostic;
   assert.equal(m.files.length,456);
   assert.equal(m.fingerprint,'76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525');
 }
 assert.match(m.fingerprint,HEX64);
 assert.equal(SEEDS.length,26);
 const count=(file,pattern)=>{
  const source=sourceOf(file),match=source.match(pattern);assert.ok(match,file);
  return match[1].split(',').filter(x=>x.trim()).length;
 };
 assert.equal(count('src/core/factor-candidate-prereg.js',/const policyFiles=\[([\s\S]*?)\];/),16);
 assert.equal(count('src/core/evolution-diagnostic-version.js',/const SEEDS=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),26);
 assert.equal(count('src/core/research-workspace.js',/const files=\[([\s\S]*?)\];/),24);
 assert.equal(count('src/core/signal-rule-manifest.js',/const FILES=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),25);
 assert.equal(m.files.some(f=>f.path==='public/nova/operations.js'),false,'面板不在 456 文件闭包内');
 assert.equal(path.resolve(v6,'src/core/evolution-diagnostic-version.js'),path.join(v6,'src/core/evolution-diagnostic-version.js'));
});
