import versions from './versioned-source.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import vm from 'node:vm';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const path=require('node:path');
// Explicit V6_BO root resolved from this file's URL; never from process.cwd().
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>fs.readFileSync(path.join(ROOT,file),'utf8');
const script=read('public/assets/complete-workbench.js');
const {runCompleteWorkbench}=require('../src/core/complete-workbench');
const {projectRunEvidenceTraceability}=require('../src/core/acceptance-ledger-validator');
const {diagnosticImplementationManifest}=require('../src/core/evolution-diagnostic-version');
const FINGERPRINT='76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525';
// history() fixture copied from tests/final-evaluation-ledger-diff-readout.test.js:35
// and tests/dtl-final-evaluation-consumer.test.js real workbench fixtures.
const history=(n=65)=>({source:'fixture',asOf:'2026-04-30',stocks:[{symbol:'000001',market:'main',volumeUnit:'shares',
 bars:Array.from({length:n},(_,i)=>{const p=10+i*.03;return {date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),
  open:p,high:p+.2,low:p-.2,close:p+.05,volume:100000,amount:1000000};})}]});
const backend=runCompleteWorkbench({history:history()});
const realUnknown=backend.finalEvaluation80.runEvidence80p;
// A genuine descriptive-only projection from the real producer, over a bounded
// original artifact in a temporary root (no production file is written).
const conditions=Array.from({length:25},(_,i)=>'80.'+String.fromCharCode(97+i));
function descriptiveOnly(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wb110-80p-'));
 try{
  const evidencePath='V6_BO/docs/validation/digital-twin-20261211/isolated-trace.json';
  const file=path.join(dir,evidencePath);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const artifact={conditionId:'80.a',runId:'wb110-real-run',entryPoint:'original/cli',scope:'limited',
   reportOnly:false,execution:{exitCode:0}};
  const bytes=Buffer.from(JSON.stringify(artifact));fs.writeFileSync(file,bytes);
  const evidence={...artifact,evidencePath,evidenceHash:crypto.createHash('sha256').update(bytes).digest('hex')};
  return projectRunEvidenceTraceability({declaredConditionIds:conditions,evidence:[evidence],artifactRoot:dir});
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
const sample=descriptiveOnly();
// The other render sections keep the same fixture wording as the existing
// complete-workbench-*-display.test.mjs vm/DOM harnesses.
const existing={
 selectionEvidence:backend.selectionEvidence,
 publicRuleForwardAudit:{status:'evaluated',configuration:{horizons:[1]},
  rules:[{id:'rule-x',label:'规则X',byHorizon:{1:{signals:1,modeled:1,averageNetReturnPct:null,winRatePct:null}}}]},
 eightPointFlow:backend.eightPointFlow,
 multiWindowValidation:{schemaVersion:1,mode:'offline-multi-window-validation',status:'unavailable',
  canTrade:false,verifiedLive:false,weightsChanged:false,reason:'样本不足以容纳预热期、隔离期和所有样本外窗口'}
};
// vm / DOM harness copied from complete-workbench-eight-core-opportunity-display.test.mjs:39-74.
class Element{
 constructor(tag='div'){this.tag=tag;this.children=[];this.handlers={};this.textContent='';this.checked=false;this.value='';this.hidden=false;this.disabled=false;}
 append(...children){this.children.push(...children);}
 after(node){this.afterNode=node;}
 replaceChildren(...children){this.children=children;}
 remove(){this.removed=true;}
 addEventListener(type,callback){this.handlers[type]=callback;}
 trigger(type){return this.handlers[type]?.();}
}
function flatten(node,out=[]){
 if(!(node instanceof Element))return out;
 out.push(node.textContent||'');
 for(const child of node.children||[])flatten(child,out);
 return out;
}
function harness(result){
 const ids=Object.fromEntries(['completeRun','paperAppend','paperRead','completeStatus','completeOutput',
  'completeSummary','payload','paperAccountId','token','publicRuleAuditEnabled'].map(id=>[id,new Element()]));
 const created=[],afterLog=[],calls=[];
 ids.payload.value=JSON.stringify({history:history()});
 ids.token.value='private-test-token';
 ids.completeSummary.after=node=>{afterLog.push(node.id);};
 const document={getElementById(id){return ids[id]||created.find(e=>e.id===id&&!e.removed)||null;},
  createElement(tag){const e=new Element(tag);created.push(e);return e;}};
 const fetch=async(url,options)=>{calls.push({url,options});return {json:async()=>({ok:true,result})};};
 vm.runInNewContext(script,{document,fetch});
 return {ids,created,afterLog,calls,document};
}
async function display(readout){
 const h=harness({...existing,finalEvaluation80:{runEvidence80p:readout}});
 await h.ids.completeRun.trigger('click');
 const section=h.document.getElementById('runEvidence80pSummary');
 return {h,section,all:section?flatten(section).join(' | '):''};
}
function tags(node,name){const out=[];(function go(n){if(!(n instanceof Element))return;if(n.tag===name)out.push(n);for(const c of n.children||[])go(c);})(node);return out;}
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const five=['historicalSelection','publicRuleAuditSummary','eightPointSummary',
 'multiWindowValidationSummary','patternEnvironmentQualitySummary'];
// WB-114: the original cleanup list gained exactly one appended id.
const cleanupIds=[...five,'costStressSummary'];
const shown=['historicalSelection','publicRuleAuditSummary','eightPointSummary',
 'multiWindowValidationSummary'];
const order=[...shown,'runEvidence80pSummary'];
const annotation='可追溯投影不等于独立验收通过；来源真实性、真实执行及独立效果仍须原验收证据';

test('真实消费链：runEvidence80p 经 runCompleteWorkbench 到原完整工作台 assets 页',async()=>{
 const workbench=read('src/core/complete-workbench.js');
 assert.match(workbench,/projectRunEvidenceTraceability\(/);
 assert.match(workbench,/runEvidence80p:require\('\.\/acceptance-ledger-validator'\)/);
 assert.match(workbench,/return \{schemaVersion:1,mode:'integrated-research'/);
 // WB-116 裁决 4=A：worker 改为 options 首跑 + 观察池回执二次跑同一生产链。
 assert.match(read('src/server/research-worker.js'),/let result=runCompleteWorkbench\(workerData,options\)/);
 assert.match(read('src/server/research-worker.js'),/if\(journal\)result=runCompleteWorkbench\(workerData,\{\.\.\.options,watchJournal:journal\}\)/);
 assert.match(read('src/server/research-job.js'),/require\.resolve\('\.\/research-worker'\)/);
 assert.match(read('server.js'),/p === '\/api\/research\/complete-run'/);
 assert.match(script,/renderRunEvidence80p\(result\.finalEvaluation80\?\.runEvidence80p\);/);
 assert.equal((script.match(/renderRunEvidence80p\(/g)||[]).length,2);
 assert.equal(realUnknown.status,'unknown');
 assert.equal(realUnknown.denominator,15);
 assert.equal(realUnknown.rows.length,15);
 assert.equal(realUnknown.acceptanceRegistered,false);
 assert.equal(realUnknown.autoModified,false);
 assert.equal(realUnknown.canTrade,false);
 const {h,section,all}=await display(realUnknown);
 assert.ok(section,'80.p 只读投影必须出现在原完整工作台页面');
 assert.equal(h.calls.length,1,'不得新增请求');
 assert.equal(h.calls[0].url,'/api/research/complete-run');
 assert.equal(h.calls[0].options.headers.Authorization,'Bearer private-test-token');
 assert.match(all,new RegExp(escape(annotation)));
 assert.deepEqual(h.afterLog,order);
});

test('合法 descriptive-only 正例：逐行明细有界展示且只写描述性投影',async()=>{
 assert.equal(sample.kind,'dtl-run-evidence-traceability');
 assert.equal(sample.status,'descriptive-only');
 assert.equal(sample.rows.length,25);
 assert.equal(sample.traceable,1);
 assert.equal(sample.denominator,25);
 assert.equal(sample.completeness,'incomplete');
 assert.equal(sample.rows[0].status,'traceable-descriptive');
 assert.match(sample.rows[0].evidenceHash,/^[0-9a-f]{64}$/);
 assert.equal(sample.rows[0].artifactVerified,true);
 const {h,section,all}=await display(sample);
 assert.ok(section);
 assert.match(all,/80\.p 逐条件运行证据可追溯性 · 只读投影/);
 assert.match(all,new RegExp(escape(annotation)));
 assert.match(all,/80\.p 运行证据状态 descriptive-only｜kind dtl-run-evidence-traceability｜schemaVersion 1｜完整性 incomplete｜原条件 80\.p/);
 assert.match(all,/声明分母 25｜逐行数 25｜可追溯 1｜未可追溯 24｜无效证据行 0｜未申报证据 0/);
 assert.match(all,/标志：canTrade false｜acceptanceRegistered false｜autoModified false｜交易资格 否｜验收登记 否｜自动修改 否/);
 for(const limit of sample.limitations)assert.match(all,new RegExp(escape(limit)));
 assert.equal(tags(section,'details').length,1);
 assert.match(all,/逐条件运行证据 25 项｜有界展示前 20 项（只读描述）/);
 assert.match(all,new RegExp('逐行 1 · 80\\.a｜状态 traceable-descriptive｜运行身份 wb110-real-run｜证据指纹 '+sample.rows[0].evidenceHash));
 assert.match(all,/其余 5 项按有界展示省略/);
 assert.doesNotMatch(all,new RegExp('逐行 21 ·'));
 assert.equal(flatten(tags(section,'details')[0]).filter(x=>/^逐行 /.test(x)).length,20,'逐行明细必须有界');
 for(const tag of ['button','a','select','input'])assert.equal(tags(section,tag).length,0,tag);
 assert.doesNotMatch(all,/全部条件可追溯|已验收通过|可交易结论|已认证独立验收|提交订单|立即交易|发送通知|可晋级|概率/);
 assert.equal(h.calls.length,1);
 assert.deepEqual(h.afterLog,order);
});

test('unknown 态只显示状态与可核原因，不列逐行明细、不补零',async()=>{
 const {section,all}=await display(realUnknown);
 assert.match(all,/80\.p 运行证据状态 unknown｜完整性 incomplete｜可核原因：本次未取得可核验运行证据原件，逐行状态未达 descriptive-only；不补零、不列逐行明细/);
 assert.match(all,/不认证独立验收、来源真实性、真实执行或独立效果；不生成晋级、交易或通知结论。/);
 assert.equal(tags(section,'details').length,0);
 assert.doesNotMatch(all,/逐行 1 ·|声明分母 15｜逐行数 15|有界展示前/);
 assert.doesNotMatch(all,/可追溯 0｜未可追溯 15|逐条件运行证据 15 项/);
 assert.doesNotMatch(all,/全部条件可追溯|已验收通过|可交易|提交订单|立即交易|发送通知|可晋级/);
 for(const tag of ['button','a','select','input'])assert.equal(tags(section,tag).length,0,tag);
});

test('kind/schema/枚举/算术/64hex/多余键/伪造 artifactVerified 负例整段未知',async()=>{
 const cases=[
  ['kind 伪造',c=>{c.kind='dtl-other';},'kind 不等于 dtl-run-evidence-traceability'],
  ['schemaVersion 伪造',c=>{c.schemaVersion=2;},'schemaVersion 缺失或不等于 1'],
  ['originalConditions 伪造',c=>{c.originalConditions=['80.p','80.j'];},'originalConditions 不恰为 [80.p]'],
  ['状态枚举伪造',c=>{c.status='certified';},'状态 certified 未按 unknown/descriptive-only 判定'],
  ['canTrade 伪造',c=>{c.canTrade=true;},'canTrade/acceptanceRegistered/autoModified 标志不符'],
  ['acceptanceRegistered 伪造',c=>{c.acceptanceRegistered=true;},'canTrade/acceptanceRegistered/autoModified 标志不符'],
  ['autoModified 伪造',c=>{c.autoModified=true;},'canTrade/acceptanceRegistered/autoModified 标志不符'],
  ['denominator 为 0',c=>{c.denominator=0;},'denominator 非 null 或正整数'],
  ['denominator 非整数',c=>{c.denominator=2.5;},'denominator 非 null 或正整数'],
  ['completeness 枚举伪造',c=>{c.completeness='complete';},'completeness 非原三值枚举'],
  ['traceable 非安全整数',c=>{c.traceable='1';},'traceable/notTraceable/invalidEvidenceRows 非负安全整数不符'],
  ['invalidEvidenceRows 为负',c=>{c.invalidEvidenceRows=-1;},'traceable/notTraceable/invalidEvidenceRows 非负安全整数不符'],
  ['计数与逐行数不一致',c=>{c.notTraceable=23;},'可追溯/未可追溯计数与逐行数不一致'],
  ['分母与逐行数不一致',c=>{c.denominator=24;},'声明分母与逐行数不一致'],
  ['completeness 与分母矛盾',c=>{c.completeness='unknown-denominator-not-declared';},'已声明分母但 completeness 为 unknown-denominator-not-declared'],
  ['completeness 与计数矛盾',c=>{c.completeness='all-declared-traceable-descriptive';},'completeness 与声明分母/可追溯计数不一致'],
  ['undeclaredEvidence 非字符串数组',c=>{c.undeclaredEvidence=[1];},'undeclaredEvidence 字符串数组不符'],
  ['limitations 被改',c=>{c.limitations[0]='已验收通过';},'limitations 固定数组不符'],
  ['limitations 缺项',c=>{c.limitations=['只有报告'];},'limitations 固定数组不符'],
  ['顶层多余键',c=>{c.accepted=true;},'顶层键集合不符（缺键或多余键）'],
  ['顶层缺键',c=>{delete c.autoModified;},'顶层键集合不符（缺键或多余键）'],
  ['rows 类型不符',c=>{c.rows={};},'rows 缺失或类型不符'],
  ['逐行存在多余键',c=>{c.rows[0].extra=true;},'rows[0] 存在多余键'],
  ['逐行状态枚举伪造',c=>{c.rows[1].status='traceable';},'rows[1].status 非原四值枚举'],
  ['逐行 conditionId 缺失',c=>{delete c.rows[1].conditionId;},'rows[1].conditionId 缺失或类型不符'],
  ['逐行 missing 类型不符',c=>{c.rows[1].missing=[7];},'rows[1].missing 类型不符'],
  ['evidenceHash 非 64hex',c=>{c.rows[0].evidenceHash='abc';},'rows[0].evidenceHash 不是 64 位十六进制指纹'],
  ['伪造 artifactVerified:false',c=>{c.rows[0].artifactVerified=false;},'rows[0].artifactVerified 未核验或伪造'],
  ['非可追溯行伪造 artifactVerified',c=>{c.rows[1].artifactVerified=true;},'rows[1].artifactVerified 非可追溯状态不得携带'],
  ['非可追溯行伪造 runId',c=>{c.rows[1].runId='fake';},'rows[1].runId 非可追溯状态不得携带'],
  ['缺 entryPoint',c=>{delete c.rows[0].entryPoint;},'rows[0] runId/scope/entryPoint 缺失或类型不符'],
  ['可追溯计数与逐条状态不一致',c=>{c.traceable=2;c.notTraceable=23;},'可追溯计数与逐条状态不一致'],
  ['状态与可追溯计数不一致',c=>{c.status='unknown';},'状态与可追溯计数不一致']
 ];
 for(const [name,poison,why] of cases){
  const copy=structuredClone(sample);poison(copy);
  const {section,all}=await display(copy);
  assert.ok(section,name);
  assert.match(all,/80\.p 运行证据状态 未知｜逐行可追溯证据 未知｜未知 · 可核原因：/,name);
  assert.match(all,new RegExp(escape(why)),name);
  assert.match(all,/门不符一律未知 · 未知不等于零或未通过；不补零、不认证验收或交易资格，不生成晋级、交易或通知入口。/,name);
  assert.equal(tags(section,'details').length,0,name);
  for(const tag of ['button','a','select','input'])assert.equal(tags(section,tag).length,0,name+' '+tag);
  assert.doesNotMatch(all,/逐行 1 ·|有界展示前|声明分母 25/ ,name);
  assert.doesNotMatch(all,/已验收通过|全部条件可追溯|可交易结论|提交订单|立即交易|发送通知|可晋级/,name);
  assert.match(all,new RegExp(escape(annotation)),name);
 }
});

test('既有六个 render 与 completeOutput / completeStatus 文案不变',async()=>{
 const calls=['renderSelection(result.selectionEvidence);','renderForwardAudit(result.publicRuleForwardAudit);',
  'renderEightPointFlow(result.eightPointFlow);','renderMultiWindowValidation(result.multiWindowValidation);',
  'renderEightCoreOpportunityReview(result.eightCoreOpportunityReview);',
  'renderPatternEnvironmentQuality(result.patternEnvironmentQuality);',
  'renderRunEvidence80p(result.finalEvaluation80?.runEvidence80p);',
  'renderCostStress(result.costStress);'];
 const positions=calls.map(c=>script.indexOf(c));
 for(const [i,p] of positions.entries())assert.ok(p>=0,calls[i]);
 assert.deepEqual([...positions].sort((a,b)=>a-b),positions);
 assert.match(script,/el\('completeOutput'\)\.textContent=JSON\.stringify\(result,null,2\);/);
 assert.match(script,/'研究完成；外部数据与实盘成交未验收'/);
 const {h}=await display(sample);
 assert.equal(h.ids.completeOutput.textContent,
  JSON.stringify({...existing,finalEvaluation80:{runEvidence80p:sample}},null,2));
 assert.equal(h.ids.completeStatus.textContent,'研究完成；外部数据与实盘成交未验收');
 assert.equal(h.calls.length,1);
 const cleanup=script.match(/for\(const id of \[([^\]]*)\]\)/)[1];
 assert.deepEqual(cleanup.split(',').map(s=>s.trim().replace(/^'|'$/g,'')),cleanupIds);
 assert.match(script,/const runEvidence=el\('runEvidence80pSummary'\);if\(runEvidence\)runEvidence\.remove\(\);/);
});

test('纯展示源码门：无新增请求/定时器/控件/innerHTML',async()=>{
 assert.equal((script.match(/await fetch\(/g)||[]).length,1);
 assert.ok(!script.includes('innerHTML'));
 assert.ok(!script.includes('setTimeout')&&!script.includes('setInterval'));
 const body=script.slice(script.indexOf('function renderRunEvidence80p(readout)'),script.indexOf('async function run(action)'));
 assert.ok(!body.includes('fetch(')&&!body.includes('addEventListener')&&!body.includes('innerHTML'));
 assert.ok(!/createElement\('(?:button|a|select|input)'\)/.test(body));
 assert.match(body,/rpKeys\.some\(k=>!keys\.includes\(k\)\)/);
 assert.match(body,/rows\.slice\(0,rpBound\)/);
 const {h,section}=await display(sample);
 assert.equal(h.calls.length,1);
 for(const tag of ['button','a','select','input'])assert.equal(tags(section,tag).length,0,tag);
});

test('回执缺席时不新增段落/请求，paper 动作按既有 remove 风格清理',async()=>{
 const h=harness({...existing});
 await h.ids.completeRun.trigger('click');
 assert.equal(h.document.getElementById('runEvidence80pSummary'),null);
 assert.deepEqual(h.afterLog,shown);
 for(const id of shown)assert.ok(h.document.getElementById(id),id);
 assert.equal(h.calls.length,1);
 assert.equal(h.calls[0].url,'/api/research/complete-run');
 const h2=harness({...existing,finalEvaluation80:{runEvidence80p:sample}});
 await h2.ids.completeRun.trigger('click');
 assert.ok(h2.document.getElementById('runEvidence80pSummary'));
 await h2.ids.paperRead.trigger('click');
 assert.equal(h2.document.getElementById('runEvidence80pSummary'),null);
 assert.equal(h2.calls[1].url,'/api/research/paper-account');
 assert.equal(h2.calls.length,2);
});

test('456 文件诊断闭包、冻结指纹与四份名单保持不变',()=>{
 const m=diagnosticImplementationManifest({root:ROOT});
 versions.verifyCurrent(m);
 {
   const m = versions.historical().diagnostic;
   assert.equal(m.files.length,456);
   assert.equal(m.fingerprint,FINGERPRINT);
 }
 assert.match(m.fingerprint,/^[a-f0-9]{64}$/);
 assert.equal(m.files.some(f=>f.path==='src/core/complete-workbench.js'),false,'workbench 在闭包外');
 const count=(file,pattern)=>{
  const match=read(file).match(pattern);assert.ok(match,file);
  return match[1].split(',').filter(x=>x.trim()).length;
 };
 assert.equal(count('src/core/factor-candidate-prereg.js',/const policyFiles=\[([\s\S]*?)\];/),16);
 assert.equal(count('src/core/evolution-diagnostic-version.js',/const SEEDS=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),26);
 assert.equal(count('src/core/research-workspace.js',/const files=\[([\s\S]*?)\];/),24);
 assert.equal(count('src/core/signal-rule-manifest.js',/const FILES=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),25);
});
