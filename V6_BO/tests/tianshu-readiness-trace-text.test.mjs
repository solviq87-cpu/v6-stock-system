import versions from './versioned-source.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {projectReadinessDiagnostics,summarizeReadinessDisplay} from '../public/nova/readiness-diagnostics.mjs';
// WB-106 (UI-C5): public/nova/tianshu.html:2668-2680 readinessText is the third
// front-end chain of /api/system/readiness. The other two already show the two
// runtimeTrace status strings; this one used no trace at all. The fix appends a
// strictly read-only description of projection.trace.issueStatus / timingStatus.
// Explicit V6_BO / repository roots from import.meta.url; never process.cwd().
const require=createRequire(import.meta.url);
const here=path.dirname(fileURLToPath(import.meta.url));
const v6=path.resolve(here,'..');
const repo=path.resolve(here,'..','..');
const sourceOf=f=>fs.readFileSync(path.join(v6,f),'utf8');
const headOf=f=>execFileSync('git',['show','HEAD:V6_BO/'+f],{cwd:repo,encoding:'utf8',maxBuffer:16*1024*1024});
const html=()=>sourceOf('public/nova/tianshu.html');
// WB-113 C5: the independent git-show baseline may itself already contain the
// WB-106 and/or WB-113 C5 appended blocks once those batches are committed.
// Normalise it by stripping only those two exactly-identifiable appends, so the
// byte-for-byte append-only gates stay meaningful in every HEAD state instead
// of degrading into a stale self-referential baseline drift. This does NOT
// relax any gate: the normalised baselines still come from `git show HEAD`.
const WB106_MARKER='        // WB-106: 同一次投影的 runtimeTrace 两状态只读描述，不新增读取或请求。';
const C5_MARKER='        // WB-113 C5: 同一次投影的 requirementMapping / localWorkflowReceipts / gaps';
const RETURN_LINE='        return "组件回执 "+total+" 项 · "+Object.entries(labels).map(([key,label])=>label+" "+counts[key]).join("、")+\n';
const OLD_TAIL='          " · "+new Date(projection.asOf).toISOString()+"（UTC，仅核对本次回执）";';
const W106_TAIL='          " · "+new Date(projection.asOf).toISOString()+"（UTC，仅核对本次回执）"+traceSuffix(projection);';
const C5_TAIL='          " · "+new Date(projection.asOf).toISOString()+"（UTC，仅核对本次回执）"+traceSuffix(projection)+mappingSuffix(projection);';
const stripAppend=(src,marker,tail,previous)=>{
 if(!src.includes(tail))return src;
 const start=src.indexOf(marker),end=src.indexOf(RETURN_LINE,start);
 assert.ok(start>0&&end>start,'剥离追加段需定位到其注释与既有 return');
 return src.slice(0,start)+src.slice(end).replace(tail,previous);
};
const wb106Head=()=>stripAppend(headOf('public/nova/tianshu.html'),C5_MARKER,C5_TAIL,W106_TAIL);
const originHead=()=>stripAppend(wb106Head(),WB106_MARKER,W106_TAIL,OLD_TAIL);
const headHtml=()=>originHead();
const {diagnosticImplementationManifest}=require(path.join(v6,'src/core/evolution-diagnostic-version'));
const R=require(path.join(v6,'src/core/system-readiness'));
const START='  async function readinessText(report,expectedVersion){';
const NEXT='  function summarizeRaw(d,maxRows){';
// 闭包指纹含 runtime.node 版本，冻结值对应 Node 22.23.4；闭包内容未变时
// 不得因本机 Node 大版本不同改常量（内容变更经裁决后一次同步，历史证据保留原值）。
const FINGERPRINT='76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525';
const FIXED_NOTE=' · 未观察不等于正常，不构成交易或通知依据';
// WB-113 C5: the third chain now appends one more strictly gated read-only
// suffix. KEPT exact-gate: the pre-WB106 return string stays byte-identical.
// 研发展示清理（HEAD cb9c1c71）后后缀缩为「只读描述」，期望按现行文案同步。
const MAPPING_NOTE='只读描述';
const STATES=['observed','not-observed','invalid-evidence'];
const LABELS={observed:'已观察','not-observed':'未观察','invalid-evidence':'证据非法'};
const asOf=1700000000000;
const counts={normal:2,'missing-data':1,unconfigured:0,failed:0,'historical-snapshot':0,unverified:0};
const displayLabels={normal:'正常','missing-data':'缺数据',unconfigured:'未配置',failed:'失败','historical-snapshot':'历史快照',unverified:'未核实'};
const prefix=(total=3,c=counts,t=asOf)=>'组件回执 '+total+' 项 · '+Object.entries(displayLabels).map(([k,l])=>l+' '+c[k]).join('、')+
  ' · '+new Date(t).toISOString()+'（UTC，仅核对本次回执）';
const legalTrace=(issueStatus='observed',timingStatus='not-observed')=>({active:2,dropped:1,evicted:0,issueStatus,timingStatus});
const projection=(o={})=>({status:'observed',asOf,trace:legalTrace(),...o});
const suffix=(i,t)=>' · 运行回执：问题诊断 '+(i===null?'待核验':LABELS[i])+'、计时分解 '+(t===null?'待核验':LABELS[t])+FIXED_NOTE;
// Independent exact reconstruction of the WB-113 C5 read-only append from the
// projection itself; keeps the real-consumer-chain assertion strict.
const mappingReadout=p=>{
 const m=p.requirementMapping,w=p.localWorkflowReceipts,g=p.gaps;
 return ' · 需求映射：'+m.rows.length+' 项模块（原治理编号只读对照）'+
  m.rows.map(r=>'［'+r.id+' '+r.title+' · 治理编号 '+r.governanceIds.join('、')+' · 需核实证据 '+r.requiredEvidence+'］').join('')+
  ' · 本地回执文件对照：登记 '+w.recordedGroups+' 组、所选文件一致 '+w.matchingGroups+' 组、待复核 '+w.pendingGroups+' 组'+
  (w.pendingCandidateNumbers.length?' · 待复核原候选编号 '+w.pendingCandidateNumbers.join('、'):'')+
  ' · 原证据缺口 '+g.rows.length+' 项（只读计数）'+
  ' · '+MAPPING_NOTE+' · 未观察不等于正常，未取得或校验失败不补零、不构成交易或通知依据';
};
function fnText(page){
 const start=page.indexOf(START);
 assert.ok(start>=0,'readinessText 仍在 HTML 内联脚本中');
 const end=page.indexOf(NEXT,start);
 assert.ok(end>start,'readinessText 后仍为 summarizeRaw');
 const body=page.slice(start,end).trimEnd();
 assert.ok(body.endsWith('}'),'抽取到完整的函数体');
 return body;
}
// The dynamic import of the pre-existing projection module is the only
// external dependency of readinessText. Replace it with an injected stub so
// node:vm can compile the exact inline function text byte-for-byte.
function compile(page,module){
 const src=fnText(page);
 assert.equal((src.match(/import\(/g)||[]).length,1,'函数体只有既有的一处动态 import');
 const code=src.replace('await import("/nova/readiness-diagnostics.mjs")','await __module()');
 assert.ok(code.includes('await __module()'),'注入桩替换成功');
 return new vm.Script('('+code+')',{filename:'tianshu-readinessText.js'}).runInNewContext({__module:module});
}
const stub=(p,total=3,c=counts)=>()=>({projectReadinessDiagnostics:()=>p,summarizeReadinessDisplay:()=>({total,counts:c})});
const call=(p,total=3,c=counts,page=html())=>compile(page,stub(p,total,c))(null,null);
const headCall=(p,total=3,c=counts)=>compile(headHtml(),stub(p,total,c))(null,null);
const scripts=page=>[...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);

test('WB106-01 合法 observed 投影 + 两状态各三态/null 共 16 组，追加文本存在且状态正确',async()=>{
 const page=html();
 const values=[...STATES,null];
 let cases=0;
 for(const i of values)for(const t of values){
  const p=projection({trace:legalTrace(i,t)});
  const out=await call(p,3,counts,page);
  assert.equal(out,prefix()+suffix(i,t),'组合 '+String(i)+'/'+String(t));
  assert.ok(out.startsWith(prefix()),'既有前缀逐字位于开头');
  assert.ok(out.includes(FIXED_NOTE));
  cases++;
 }
 assert.equal(cases,16);
 // Repeatable pure projection, no mutation of the projection object.
 const p=projection();
 assert.equal(await call(p,3,counts,page),await call(p,3,counts,page));
 assert.deepEqual(p.trace,legalTrace(),'不改变投影对象');
});

test('WB106-02 既有返回串前缀逐字不变：HEAD 版同输入输出恰为前缀',async()=>{
 const page=html(),p=projection(),base=prefix();
 assert.equal(await headCall(p),base,'HEAD 原串逐字一致');
 assert.equal(await call(p,3,counts,page),base+suffix('observed','not-observed'));
 assert.ok((await call(p,3,counts,page)).startsWith(base),'前缀未被改写');
 // The two call sites and the untouched branches stay byte-identical to HEAD.
 for(const line of ['  async function readinessText(report,expectedVersion){',
  '    }catch{}\n    return null;\n  }',
  'const text=await readinessText(res,(identity||selection.identity)?.appVer);',
  'const summary=await readinessText(env.data.readiness.result,session?.appVer);'])
  assert.ok(page.includes(line)&&headHtml().includes(line),'既有行逐字未动: '+line.slice(0,48));
});

test('WB106-03 projection.status 非 observed 一律不追加',async()=>{
 const page=html();
 for(const status of ['not-observed','unsupported-contract','clock-unverified','version-mismatch','invalid-evidence','observed ',null,undefined,17]){
  const out=await call(projection({status}),3,counts,page);
  assert.equal(out,prefix(),'状态 '+String(status)+' 返回原串');
 }
});

test('WB106-04 trace 缺失 / 形状非法一律不追加，且不补零或写计数',async()=>{
 const page=html();
 const bad=[null,undefined,0,'trace',true,[],{},{issueStatus:'observed'},
  {timingStatus:'not-observed'},{issueStatus:undefined,timingStatus:undefined},
  {issueStatus:'observed',timingStatus:undefined},{issueStatus:undefined,timingStatus:'observed'},
  {issueStatus:'normal',timingStatus:'observed'},{issueStatus:'observed',timingStatus:'normal'},
  {issueStatus:'已认证',timingStatus:'observed'},{issueStatus:'observed',timingStatus:'已送达'},
  {issueStatus:'OBSERVED',timingStatus:'observed '},{issueStatus:'observed',timingStatus:0},
  {issueStatus:NaN,timingStatus:null},{issueStatus:{value:'observed'},timingStatus:null}];
 for(const [n,trace] of bad.entries()){
  const out=await call(projection({trace}),3,counts,page);
  assert.equal(out,prefix(),'非法形状 '+n+' 不追加');
  assert.ok(!out.includes('运行回执'));
 }
 const p=projection({trace:legalTrace()});
 assert.equal(await call(p,3,counts,page),prefix()+suffix('observed','not-observed'));
 const out=await call(p,3,counts,page);
 assert.ok(!/在途|active|dropped|evicted|端到端|延迟|送达/.test(out),'不写 active/dropped/evicted 与端到端推断');
});

test('WB106-05 total<=0 / 摘要为空 / 异常分支逐字不动返回 null',async()=>{
 const page=html();
 for(const display of [{total:0,counts},{total:-1,counts},{total:null,counts:null},{total:3,counts:null}]){
  const fn=compile(page,()=>({projectReadinessDiagnostics:()=>projection(),summarizeReadinessDisplay:()=>display}));
  assert.equal(await fn(null,null),null,'display='+JSON.stringify(display));
 }
 const thrown=compile(page,()=>({projectReadinessDiagnostics:()=>{throw Error('bad projection');},summarizeReadinessDisplay:()=>({total:3,counts})}));
 assert.equal(await thrown(null,null),null,'catch 分支仍返回 null');
 assert.equal(await call(projection({asOf:'not-a-date'}),3,counts,page),null,'非法 asOf 仍走 catch 返回 null');
});

test('WB106-06 伪造状态不写成正常、invalid-evidence 写证据非法、无认证/送达/健康/成功结论',async()=>{
 const page=html();
 const out=await call(projection({trace:legalTrace('invalid-evidence','invalid-evidence')}),3,counts,page);
 assert.equal(out,prefix()+suffix('invalid-evidence','invalid-evidence'));
 assert.ok(!out.includes('正常 0')&&!out.includes('待核验 0'),'不补零');
 for(const forbidden of ['已认证','已送达','生产健康','业务成功','验收通过','已完成交付','认证通过','可交易','已通知','排行榜','晋级'])
  assert.ok(!out.includes(forbidden),'不得写出结论 '+forbidden);
 assert.ok(out.includes('证据非法'),'invalid-evidence 绝不写成正常');
 const nullOut=await call(projection({trace:legalTrace(null,null)}),3,counts,page);
 assert.ok(nullOut.includes('问题诊断 待核验、计时分解 待核验'),'null 一律待核验');
 assert.ok(!nullOut.includes('正常')||nullOut.includes('未观察不等于正常'),'null 不冒充正常');
});

test('WB106-07 源码门：纯追加，无新 import/fetch/定时器/控件/innerHTML/DOM/请求/新参数',()=>{
 const page=html(),origin=originHead(),wb106=wb106Head();
 const marker=WB106_MARKER,returnLine=RETURN_LINE,oldTail=OLD_TAIL,w106Tail=W106_TAIL,newTail=C5_TAIL;
 const start=page.indexOf(marker),end=page.indexOf(returnLine,start);
 assert.ok(start>0&&end>start,'WB-106 追加段位于 labels 与既有 return 之间');
 assert.ok(origin.includes(oldTail)&&page.includes(newTail)&&!page.includes(oldTail),'既有返回串仅追加 +traceSuffix(projection)');
 const added=page.slice(start,end);
 assert.ok(added.includes('traceSuffix')&&added.includes(FIXED_NOTE));
 assert.ok(added.includes('mappingSuffix')&&added.includes(MAPPING_NOTE),'C5 独立纯函数与固定标注位于同一追加段');
 assert.equal((page.match(/\+mappingSuffix\(projection\)/g)||[]).length,1,'新后缀只在既有返回串末尾追加一次');
 for(const forbidden of ['import(','fetch(','XMLHttpRequest','WebSocket','setTimeout','setInterval','setImmediate',
  'innerHTML','outerHTML','document.','window.','addEventListener','<button','<input','ctx.api','requestIdleCallback'])
  assert.ok(!added.includes(forbidden),'追加段不得出现 '+forbidden);
 assert.doesNotMatch(added,/\bel\s*\(/,'追加段不得新建控件');
 assert.match(added,/p\?\.status/);
 assert.match(added,/issueStatus[\s\S]*timingStatus/);
 // Stripping ONLY the C5 appended block and its one appended expression
 // reproduces the WB-106 baseline byte-for-byte, from the normalised
 // independent git-show baseline (valid before and after this batch is committed).
 const c5Start=page.indexOf(C5_MARKER);
 assert.ok(c5Start>start&&c5Start<end,'C5 段落位于 WB-106 段与既有 return 之间');
 assert.equal(page.slice(0,c5Start)+page.slice(end).replace(newTail,w106Tail),wb106,'剥离 C5 追加段后与 WB-106 基线逐字一致');
 const hs=wb106.indexOf(marker),he=wb106.indexOf(returnLine,hs);
 assert.ok(hs>0&&he>hs,'WB-106 基线仍含其独立追加段');
 assert.equal(wb106.slice(0,hs)+wb106.slice(he).replace(w106Tail,oldTail),
  page.slice(0,start)+page.slice(end).replace(newTail,oldTail),'两级剥离后原返回串逐字一致');
 assert.equal(origin,wb106.slice(0,hs)+wb106.slice(he).replace(w106Tail,oldTail),'独立基线归一化与两级剥离一致');
 assert.equal((page.match(/await import\("\/nova\/readiness-diagnostics\.mjs"\)/g)||[]).length,
  (wb106.match(/await import\("\/nova\/readiness-diagnostics\.mjs"\)/g)||[]).length,'无新增 import');
 assert.equal(fnText(page).includes('async function readinessText(report,expectedVersion)'),true,'函数签名/参数不变');
});

test('WB106-08 HTML 内联脚本语法校验：两个 <script> 块均通过 node --check',()=>{
 for(const [source,label] of [[html(),'fixed'],[headHtml(),'HEAD']]){
  const blocks=scripts(source);
  assert.equal(blocks.length,2,label+' 仍为两个内联脚本块');
  for(const [i,block] of blocks.entries())
   assert.doesNotThrow(()=>execFileSync(process.execPath,['--check'],{input:block,stdio:['pipe','pipe','pipe']}),
    label+' script '+i+' 语法合法');
 }
 const blocks=scripts(html());
 assert.ok(blocks[0].includes('async function readinessText'),'改动位于首个内联脚本块');
 assert.ok(blocks[0].includes('traceSuffix'));
});

test('WB106-09 真实消费者链：buildSystemReadiness → projectReadinessDiagnostics → readinessText',async()=>{
 const page=html(),now=Date.now(),version='v1';
 const raw=R.buildSystemReadiness({now,version});
 assert.equal(raw.protocol,'fayo-system-readiness-v1');
 const p=projectReadinessDiagnostics(raw,{now:now+1,expectedVersion:version});
 assert.equal(p.status,'observed','合法私有回执投影为 observed');
 assert.ok(p.trace,'既有 trace 投影存在');
 const real=()=>({projectReadinessDiagnostics:(r,o)=>projectReadinessDiagnostics(r,o),summarizeReadinessDisplay});
 const out=await compile(page,real)(raw,version);
 const base='组件回执 '+summarizeReadinessDisplay(p).total+' 项 · '+
  Object.entries(displayLabels).map(([k,l])=>l+' '+summarizeReadinessDisplay(p).counts[k]).join('、')+
  ' · '+new Date(p.asOf).toISOString()+'（UTC，仅核对本次回执）';
 assert.ok(out.startsWith(base),'真实链前缀逐字不变');
 const validStatus=v=>v===null||STATES.includes(v);
 assert.equal(validStatus(p.trace.issueStatus)&&validStatus(p.trace.timingStatus),true);
 assert.equal(out,base+suffix(p.trace.issueStatus,p.trace.timingStatus)+mappingReadout(p),'真实链两状态与 C5 只读后缀按投影逐值展示');
 // A forged private runtimeTrace fails closed into null statuses, never '正常'.
 const forged=structuredClone(raw);
 forged.runtimeTrace.diagnosticIssues={status:'normal'};
 forged.runtimeTrace.timingBreakdown={status:'healthy'};
 const q=projectReadinessDiagnostics(forged,{now:now+1,expectedVersion:version});
 assert.equal(q.status,'observed');
 assert.equal(q.trace.issueStatus,null);assert.equal(q.trace.timingStatus,null);
 const forgedOut=await compile(page,real)(forged,version);
 assert.ok(forgedOut.includes('问题诊断 待核验、计时分解 待核验'),'伪造状态不写成正常');
 assert.ok(!forgedOut.includes('已认证')&&!forgedOut.includes('已送达'));
});

test('WB106-10 诊断实现指纹与 456 文件名单不变',()=>{
 const manifest=diagnosticImplementationManifest({root:v6});
 versions.verifyCurrent(manifest);
 {
   const manifest = versions.historical().diagnostic;
   assert.equal(manifest.files.length,456);
   assert.equal(manifest.fingerprint,FINGERPRINT);
 }
});
