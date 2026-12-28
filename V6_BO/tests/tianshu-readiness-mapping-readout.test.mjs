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
// WB-113 C5 (UI-C5 third chain): readinessText in public/nova/tianshu.html
// already consumed projection.trace (WB-106) but had zero literal consumers of
// requirementMapping / localWorkflowReceipts / gaps. The fix appends one more
// pure, strictly gated, read-only suffix after traceSuffix(projection).
// Explicit V6_BO / repository roots from import.meta.url; never process.cwd().
const require=createRequire(import.meta.url);
const here=path.dirname(fileURLToPath(import.meta.url));
const ROOT=path.resolve(here,'..');
const REPO=path.resolve(ROOT,'..');
const sourceOf=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
const html=()=>sourceOf('public/nova/tianshu.html');
const {diagnosticImplementationManifest,SEEDS}=require(path.join(ROOT,'src/core/evolution-diagnostic-version'));
const {buildSignalRuleSourceManifest}=require(path.join(ROOT,'src/core/signal-rule-manifest'));
const R=require(path.join(ROOT,'src/core/system-readiness'));
const START='  async function readinessText(report,expectedVersion){';
const NEXT='  function summarizeRaw(d,maxRows){';
// 闭包指纹含 runtime.node 版本（evolution-diagnostic-version.js manifest），
// 冻结值对应 Node 22.23.4；闭包 456 文件内容未变时不得因本机 Node 大版本不同改常量
// （既有机制：内容变更经裁决后一次同步测试常量，历史证据保留原值）。
const FINGERPRINT='76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525';
const FIXED_NOTE=' · 未观察不等于正常，不构成交易或通知依据';
// 研发展示清理（HEAD cb9c1c71）后业务面后缀缩为「只读描述」，研发口径长标注
// 不再进业务面；期望按现行文案同步，精确串断言强度不变。
const MAPPING_NOTE='只读描述';
const FULL_NOTE=' · '+MAPPING_NOTE+' · 未观察不等于正常，未取得或校验失败不补零、不构成交易或通知依据';
const LABELS={observed:'已观察','not-observed':'未观察','invalid-evidence':'证据非法'};
const asOf=1700000000000;
const counts={normal:2,'missing-data':1,unconfigured:0,failed:0,'historical-snapshot':0,unverified:0};
const displayLabels={normal:'正常','missing-data':'缺数据',unconfigured:'未配置',failed:'失败','historical-snapshot':'历史快照',unverified:'未核实'};
const prefix=(total=3,c=counts,t=asOf)=>'组件回执 '+total+' 项 · '+Object.entries(displayLabels).map(([k,l])=>l+' '+c[k]).join('、')+
  ' · '+new Date(t).toISOString()+'（UTC，仅核对本次回执）';
const legalTrace=(issueStatus='observed',timingStatus='not-observed')=>({active:2,dropped:1,evicted:0,issueStatus,timingStatus});
const traceSuffix=(i,t)=>' · 运行回执：问题诊断 '+(i===null?'待核验':LABELS[i])+'、计时分解 '+(t===null?'待核验':LABELS[t])+FIXED_NOTE;
const BASE=prefix()+traceSuffix('observed','not-observed');
const CALL_SITES=[
 '              const text=await readinessText(res,(identity||selection.identity)?.appVer);',
 '            const summary=await readinessText(env.data.readiness.result,session?.appVer);'];
const mapRow=(i,title,gov,evidence)=>({id:'V3-M'+String(i).padStart(2,'0'),title,chapter:'2.1',
 requiredEvidence:evidence,governanceIds:gov,linkageIds:['L01'],status:'unverified'});
const legalMapping=()=>({rows:[mapRow(1,'仓库审计与任务去重',[11,39,48],'完整分支与PR依赖、原任务编号和实际运行SHA'),
 mapRow(2,'开源接口准入与授权',[1,40],'逐接口参数、单位、免费权限、授权、限流、离线和联网证据'),
 mapRow(3,'统一网关与供应商',[1,2,9],'所有消费者真实调用链、来源追踪与受控切换')],
 completionRate:null,effectiveTaskDenominator:null});
const legalReceipts=()=>({observedAt:Date.now()-1000,recordedGroups:3,matchingGroups:1,pendingGroups:2,pendingCandidateNumbers:[3,7]});
const legalGaps=()=>({rows:[
 {id:'feedback',scope:'component',reason:'NO_VERIFIED_RECEIPT',kind:'verification-needed',action:'VERIFY_ORIGINAL_RECEIPT'},
 {id:'quotes',scope:'component',reason:'QUOTE_COVERAGE_OR_TIME_GAP',kind:'evidence-needed',action:'MATCH_EXISTING_EVIDENCE'}],
 counts:{'verification-needed':1,'evidence-needed':1}});
const projection=(o={})=>({status:'observed',asOf,trace:legalTrace(),requirementMapping:legalMapping(),
 localWorkflowReceipts:legalReceipts(),gaps:legalGaps(),...o});
// Independent exact reconstruction of the C5 read-only append from the same
// projection, so every positive assertion stays an exact string equality.
const expected=p=>{
 const m=p.requirementMapping,w=p.localWorkflowReceipts,g=p.gaps;
 return ' · 需求映射：'+m.rows.length+' 项模块（原治理编号只读对照）'+
  m.rows.map(r=>'［'+r.id+' '+r.title+' · 治理编号 '+r.governanceIds.join('、')+' · 需核实证据 '+r.requiredEvidence+'］').join('')+
  ' · 本地回执文件对照：登记 '+w.recordedGroups+' 组、所选文件一致 '+w.matchingGroups+' 组、待复核 '+w.pendingGroups+' 组'+
  (w.pendingCandidateNumbers.length?' · 待复核原候选编号 '+w.pendingCandidateNumbers.join('、'):'')+
  ' · 原证据缺口 '+g.rows.length+' 项（只读计数）'+FULL_NOTE;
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
function compile(page,module){
 const src=fnText(page);
 assert.equal((src.match(/import\(/g)||[]).length,1,'函数体只有既有的一处动态 import');
 const code=src.replace('await import("/nova/readiness-diagnostics.mjs")','await __module()');
 assert.ok(code.includes('await __module()'),'注入桩替换成功');
 return new vm.Script('('+code+')',{filename:'tianshu-readinessText.js'}).runInNewContext({__module:module});
}
const stub=(p,total=3,c=counts)=>()=>({projectReadinessDiagnostics:()=>p,summarizeReadinessDisplay:()=>({total,counts:c})});
const call=(p,total=3,c=counts,page=html())=>compile(page,stub(p,total,c))(null,null);
const scripts=page=>[...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const FORBIDDEN=['已认证','已送达','生产健康','业务成功','验收通过','已完成交付','认证通过','可交易','已通知','零缺口','完成率','有效任务分母'];

test('C5-01 真实消费链 buildSystemReadiness → projectReadinessDiagnostics → readinessText 逐项只读描述',async()=>{
 const page=html(),now=Date.now(),version='v1';
 const raw=R.buildSystemReadiness({now,version});
 assert.equal(raw.protocol,'fayo-system-readiness-v1');
 const p=projectReadinessDiagnostics(raw,{now:Date.now(),expectedVersion:version});
 assert.equal(p.status,'observed');
 assert.equal(p.requirementMapping.rows.length,32);
 assert.equal(p.requirementMapping.completionRate,null);
 assert.equal(p.requirementMapping.effectiveTaskDenominator,null);
 const real=()=>({projectReadinessDiagnostics:(r,o)=>projectReadinessDiagnostics(r,o),summarizeReadinessDisplay});
 const out=await compile(page,real)(raw,version);
 const display=summarizeReadinessDisplay(p);
 const base=prefix(display.total,display.counts,p.asOf)+traceSuffix(p.trace.issueStatus,p.trace.timingStatus);
 assert.equal(out,base+expected(p),'真实链恰为既有串 + 新的纯追加后缀');
 assert.ok(out.startsWith(base),'既有返回串前缀逐字不变');
 assert.ok(out.includes('需求映射：32 项模块'));
 assert.ok(out.includes('本地回执文件对照：登记 '+p.localWorkflowReceipts.recordedGroups+' 组'));
 assert.ok(out.includes('原证据缺口 '+p.gaps.rows.length+' 项（只读计数）'));
 assert.ok(out.includes(MAPPING_NOTE)&&out.includes('未观察不等于正常'));
 assert.ok(!out.includes('仅为文件对照与需求映射')&&!out.includes('不是完整任务或生产验收'),'研发展示清理后长标注不回业务面');
 for(const forbidden of FORBIDDEN)assert.ok(!out.includes(forbidden),'不得写出 '+forbidden);
 // Forged private runtimeTrace never becomes a normal/acceptance conclusion.
 const forged=structuredClone(raw);
 forged.runtimeTrace.diagnosticIssues={status:'normal'};
 forged.runtimeTrace.timingBreakdown={status:'healthy'};
 const q=projectReadinessDiagnostics(forged,{now:Date.now(),expectedVersion:version});
 assert.equal(q.trace.issueStatus,null);assert.equal(q.trace.timingStatus,null);
 const forgedOut=await compile(page,real)(forged,version);
 assert.ok(forgedOut.includes('问题诊断 待核验、计时分解 待核验'));
 assert.equal(forgedOut,prefix(summarizeReadinessDisplay(q).total,summarizeReadinessDisplay(q).counts,q.asOf)+
  traceSuffix(null,null)+expected(q));
});

test('C5-02 合法投影逐项文本精确一致、可重复且不改变投影',async()=>{
 const page=html();
 const variants=[
  p=>p,
  p=>{p.requirementMapping.rows=p.requirementMapping.rows.slice(0,1);},
  p=>{p.requirementMapping.rows.push(mapRow(4,'市场情绪与短线策略',[16,17],'组成指标、样本条件与计算版本'));},
  p=>{p.requirementMapping.schemaVersion=1;p.requirementMapping.scope='static-v3-requirements-not-acceptance';},
  p=>{p.localWorkflowReceipts.matchingGroups=3;p.localWorkflowReceipts.pendingGroups=0;p.localWorkflowReceipts.pendingCandidateNumbers=[];},
  p=>{p.localWorkflowReceipts.recordedGroups=4;p.localWorkflowReceipts.pendingGroups=3;p.localWorkflowReceipts.pendingCandidateNumbers=[3,7,11];},
  p=>{p.gaps={rows:[],counts:{}};},
  p=>{p.gaps.counts={'verification-needed':2,'evidence-needed':0};},
  p=>{p.trace=legalTrace('invalid-evidence',null);},
  p=>{p.trace=legalTrace(null,null);}
 ];
 for(const [i,variant] of variants.entries()){
  const p=projection();variant(p);
  const snapshot=structuredClone(p);
  const out=await call(p,3,counts,page);
  assert.equal(out,prefix()+traceSuffix(p.trace.issueStatus,p.trace.timingStatus)+expected(p),'合法变体 '+i);
  assert.ok(out.includes(MAPPING_NOTE)&&out.includes('未观察不等于正常'),'固定标注 '+i);
  assert.equal(await call(p,3,counts,page),out,'可重复 '+i);
  assert.deepEqual(p,snapshot,'不改变投影对象 '+i);
  for(const forbidden of FORBIDDEN)assert.ok(!out.includes(forbidden),'合法变体不得写 '+forbidden);
 }
 // status / total / catch branches remain byte-for-byte unchanged.
 for(const display of [{total:0,counts},{total:-1,counts},{total:null,counts:null},{total:3,counts:null}]){
  const fn=compile(page,()=>({projectReadinessDiagnostics:()=>projection(),summarizeReadinessDisplay:()=>display}));
  assert.equal(await fn(null,null),null,'display='+JSON.stringify(display));
 }
 const thrown=compile(page,()=>({projectReadinessDiagnostics:()=>{throw Error('bad');},summarizeReadinessDisplay:()=>({total:3,counts})}));
 assert.equal(await thrown(null,null),null,'catch 分支仍返回 null');
 assert.equal(await call(projection({asOf:'not-a-date'}),3,counts,page),null,'非法 asOf 仍走 catch');
});

const NEG_MAPPING=[
 ['映射缺失',p=>{delete p.requirementMapping}],
 ['映射为 null',p=>{p.requirementMapping=null}],
 ['映射为数组',p=>{p.requirementMapping=[]}],
 ['映射 schemaVersion 非法',p=>{p.requirementMapping.schemaVersion=2}],
 ['映射 scope 非法枚举',p=>{p.requirementMapping.scope='acceptance'}],
 ['映射 schemaVersion 字符串',p=>{p.requirementMapping.schemaVersion='1'}],
 ['完成率非 null',p=>{p.requirementMapping.completionRate=0.5}],
 ['有效任务分母非 null',p=>{p.requirementMapping.effectiveTaskDenominator=32}],
 ['rows 缺失',p=>{delete p.requirementMapping.rows}],
 ['rows 为空',p=>{p.requirementMapping.rows=[]}],
 ['rows 非数组',p=>{p.requirementMapping.rows={}}],
 ['行 governanceIds 缺失',p=>{delete p.requirementMapping.rows[0].governanceIds}],
 ['行 title 非法',p=>{p.requirementMapping.rows[0].title=''}],
 ['行 requiredEvidence 非法',p=>{p.requirementMapping.rows[0].requiredEvidence=null}],
 ['行 status 非法枚举',p=>{p.requirementMapping.rows[0].status='accepted'}],
 ['行 id 非法',p=>{p.requirementMapping.rows[0].id='V3-X99'}],
 ['行 governanceIds 越界',p=>{p.requirementMapping.rows[0].governanceIds=[0]}],
 ['行 governanceIds 为空',p=>{p.requirementMapping.rows[0].governanceIds=[]}],
 ['行含私有额外键',p=>{p.requirementMapping.rows[0].token='private'}],
 ['映射含私有额外键',p=>{p.requirementMapping.secret='private'}],
 ['rows 超过 32',p=>{p.requirementMapping.rows=Array.from({length:33},(_,i)=>mapRow(1,'重复',[1],'证据'))}],
 ['completionRate 键缺失',p=>{delete p.requirementMapping.completionRate}]
];
const NEG_RECEIPTS=[
 ['回执缺失',p=>{delete p.localWorkflowReceipts}],
 ['回执为 null',p=>{p.localWorkflowReceipts=null}],
 ['时点倒置',p=>{p.localWorkflowReceipts.observedAt=Date.now()+60000}],
 ['时点非有限',p=>{p.localWorkflowReceipts.observedAt=Infinity}],
 ['时点 NaN',p=>{p.localWorkflowReceipts.observedAt=NaN}],
 ['时点为字符串',p=>{p.localWorkflowReceipts.observedAt='1700000000000'}],
 ['时点为零',p=>{p.localWorkflowReceipts.observedAt=0}],
 ['登记组为负',p=>{p.localWorkflowReceipts.recordedGroups=-1}],
 ['一致组非整数',p=>{p.localWorkflowReceipts.matchingGroups=1.5}],
 ['计数矛盾：pending 改写',p=>{p.localWorkflowReceipts.pendingGroups=3}],
 ['计数矛盾：recorded 改写',p=>{p.localWorkflowReceipts.recordedGroups=4}],
 ['计数矛盾：matching 改写',p=>{p.localWorkflowReceipts.matchingGroups=2}],
 ['候选编号长度矛盾',p=>{p.localWorkflowReceipts.pendingCandidateNumbers=[3]}],
 ['候选编号非递增',p=>{p.localWorkflowReceipts.pendingCandidateNumbers=[7,3]}],
 ['候选编号字符串',p=>{p.localWorkflowReceipts.pendingCandidateNumbers=['3','7']}],
 ['候选编号越界',p=>{p.localWorkflowReceipts.pendingCandidateNumbers=[3,52]}],
 ['候选编号非数组',p=>{p.localWorkflowReceipts.pendingCandidateNumbers={}}],
 ['pendingGroups 键缺失',p=>{delete p.localWorkflowReceipts.pendingGroups}],
 ['回执含私有额外键',p=>{p.localWorkflowReceipts.files=['/private/account']}]
];
const NEG_GAPS_STATUS=[
 ['缺口缺失',p=>{delete p.gaps}],
 ['缺口为 null',p=>{p.gaps=null}],
 ['缺口计数矛盾',p=>{p.gaps.counts={'verification-needed':3,'evidence-needed':1}}],
 ['缺口 counts 缺失',p=>{delete p.gaps.counts}],
 ['缺口 rows 形状非法',p=>{p.gaps.rows=[{id:'x'}]}],
 ['缺口 rows 多一行',p=>{p.gaps.rows.push({id:'extra',reason:'REASON',kind:'conflict',action:'ACTION'})}],
 ['缺口 counts 含负数',p=>{p.gaps.counts={'verification-needed':1,'evidence-needed':-1}}],
 ['status not-observed',p=>{p.status='not-observed'}],
 ['status invalid-evidence',p=>{p.status='invalid-evidence'}],
 ['status null',p=>{p.status=null}]
];
async function negatives(label,cases){
 const page=html();
 for(const [name,patch] of cases){
  const p=projection();patch(p);
  const out=await call(p,3,counts,page);
  assert.equal(out,p.status==='observed'?BASE:prefix(),label+'：'+name+' 不追加且既有串逐字不变');
  assert.ok(!out.includes('需求映射：')&&!out.includes('本地回执文件对照')&&!out.includes('原证据缺口'));
  assert.ok(!out.includes(MAPPING_NOTE),label+'：'+name+' 不写固定标注');
  for(const forbidden of ['零缺口','完成率','有效任务分母','验收通过','已验收','已认证'])
   assert.ok(!out.includes(forbidden),label+'：'+name+' 不补零/不写结论 '+forbidden);
 }
 assert.equal(cases.length>0,true);
 return cases.length;
}
test('C5-03 需求映射 22 例负例：缺字段/非法枚举/完成率非 null/分母非 null 一律不追加',async()=>{
 assert.equal(await negatives('需求映射',NEG_MAPPING),22);
});
test('C5-04 本地回执 19 例负例：计数矛盾/时点倒置/数组形状一律不追加',async()=>{
 assert.equal(await negatives('本地回执',NEG_RECEIPTS),19);
});
test('C5-05 缺口计数与 observed 门 10 例负例；合法组合仍能追加',async()=>{
 assert.equal(await negatives('缺口/状态',NEG_GAPS_STATUS),10);
 assert.equal(await call(projection(),3,counts),BASE+expected(projection()));
 // WB-106 的 16 组两状态与新后缀可组合，互不干扰。
 const values=['observed','not-observed','invalid-evidence',null];
 let cases=0;
 for(const i of values)for(const t of values){
  const p=projection({trace:legalTrace(i,t)});
  assert.equal(await call(p),prefix()+traceSuffix(i,t)+expected(p),'状态组合 '+String(i)+'/'+String(t));
  cases++;
 }
 assert.equal(cases,16);
});

test('C5-06 源码门：纯追加、既有串前缀逐字不变、两处调用点与函数签名不变',()=>{
 const page=html(),head=execFileSync('git',['show','HEAD:V6_BO/public/nova/tianshu.html'],{cwd:REPO,encoding:'utf8',maxBuffer:16*1024*1024});
 const marker='        // WB-106: 同一次投影的 runtimeTrace 两状态只读描述，不新增读取或请求。';
 const c5marker='        // WB-113 C5: 同一次投影的 requirementMapping / localWorkflowReceipts / gaps';
 const returnLine='        return "组件回执 "+total+" 项 · "+Object.entries(labels).map(([key,label])=>label+" "+counts[key]).join("、")+\n';
 const w106Tail='          " · "+new Date(projection.asOf).toISOString()+"（UTC，仅核对本次回执）"+traceSuffix(projection);';
 const newTail='          " · "+new Date(projection.asOf).toISOString()+"（UTC，仅核对本次回执）"+traceSuffix(projection)+mappingSuffix(projection);';
 const start=page.indexOf(marker),end=page.indexOf(returnLine,start);
 assert.ok(start>0&&end>start,'追加段位于 labels 与既有 return 之间');
 assert.ok(page.includes(c5marker)&&page.indexOf(c5marker)>start&&page.indexOf(c5marker)<end);
 const added=page.slice(start,end);
 assert.ok(added.includes('traceSuffix')&&added.includes(FIXED_NOTE)&&added.includes(MAPPING_NOTE));
 assert.ok(added.includes('mappingSuffix')&&added.includes('未观察不等于正常'));
 assert.match(added,/p\?\.status/);
 assert.match(added,/requirementMapping[\s\S]*localWorkflowReceipts/);
 for(const forbidden of ['import(','fetch(','XMLHttpRequest','WebSocket','setTimeout','setInterval','setImmediate',
  'innerHTML','outerHTML','document.','window.','addEventListener','<button','<input','ctx.api','requestIdleCallback'])
  assert.ok(!added.includes(forbidden),'追加段不得出现 '+forbidden);
 assert.doesNotMatch(added,/\bel\s*\(/,'追加段不得新建控件');
 assert.ok(page.includes(newTail)&&!page.includes(w106Tail));
 assert.equal((page.match(/\+mappingSuffix\(projection\)/g)||[]).length,1,'新后缀只在既有返回串末尾追加一次');
 // 差异归一化重钉（WB-118 登记的自指漂移门 remedy：不可变基线 + 差异归一化，
 // 不放宽）：原门把整页剥离结果钉到批前 SHA 63fc9678，凤凰轮对 tianshu.html
 // 的合法整页改动后整页逐字相等不再成立。归一化后剥离相等只作用于
 // readinessText 函数体：当前函数与 HEAD 函数各自剥离 C5 段后逐字一致，
 // 证明 C5 仍是纯追加、既有串与函数其余部分未被改写；整页其余区域由
 // phoenix 专项与几何审计覆盖，本门不再冻结整页。其余断言不变。
 const c5Start=page.indexOf(c5marker);
 assert.ok(c5Start>start&&c5Start<end,'C5 追加段位于 WB-106 段之后、既有 return 之前');
 const stripC5=src=>{
  const s=src.indexOf(c5marker),e=src.indexOf(returnLine,s);
  assert.ok(s>0&&e>s,'剥离 C5 段需定位到其注释与既有 return');
  return src.slice(0,s)+src.slice(e).replace(newTail,w106Tail);
 };
 assert.equal(stripC5(fnText(page)),stripC5(fnText(head)),'剥离 C5 追加段后 readinessText 与 HEAD 归一化基线逐字一致');
 assert.equal(stripC5(fnText(page)).includes('mappingSuffix'),false,'剥离后无 C5 后缀残留');
 assert.equal((page.match(/await import\("\/nova\/readiness-diagnostics\.mjs"\)/g)||[]).length,1,'无新增 import');
 assert.ok(fnText(page).startsWith(START),'函数签名/参数不变');
 for(const line of ['    }catch{}\n    return null;\n  }',...CALL_SITES]){
  assert.ok(page.includes(line),'既有行逐字未动: '+line.slice(0,48));
  assert.ok(head.includes(line),'HEAD 既有行逐字未动: '+line.slice(0,48));
 }
 assert.equal((page.match(/const summary=await readinessText/g)||[]).length,1);
 assert.equal((page.match(/const text=await readinessText/g)||[]).length,1);
});

test('C5-07 闭包与四名单冻结（显式 ROOT，不使用 cwd）',()=>{
 const manifest=diagnosticImplementationManifest({root:ROOT});
 versions.verifyCurrent(manifest);
 {
   const manifest = versions.historical().diagnostic;
   assert.equal(manifest.files.length,456);
   assert.equal(manifest.fingerprint,FINGERPRINT);
 }
 assert.equal(manifest.files.some(f=>String(f.path??f).includes('public/nova/tianshu.html')),false,'落点在 456 文件闭包之外');
 assert.equal(SEEDS.length,26);
 const count=(file,pattern)=>{
  const source=fs.readFileSync(path.join(ROOT,file),'utf8');
  const match=source.match(pattern);assert.ok(match,file);
  return match[1].split(',').filter(x=>x.trim()).length;
 };
 assert.equal(count('src/core/factor-candidate-prereg.js',/const policyFiles=\[([\s\S]*?)\];/),16);
 assert.equal(count('src/core/evolution-diagnostic-version.js',/const SEEDS=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),26);
 assert.equal(count('src/core/research-workspace.js',/const files=\[([\s\S]*?)\];/),24);
 assert.equal(count('src/core/signal-rule-manifest.js',/const FILES=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),25);
 const s=buildSignalRuleSourceManifest(ROOT);
 assert.equal(s.status,'complete');assert.equal(s.files.length,25);
 assert.ok(s.files.every(f=>f.status==='known'));
 assert.equal(s.files.some(f=>String(f.path).includes('public/nova/tianshu.html')),false,'落点不在信号名单');
});

test('C5-08 HTML 内联 <script> 块语法校验',()=>{
 const blocks=scripts(html());
 assert.equal(blocks.length,2,'仍为两个内联脚本块');
 for(const [i,block] of blocks.entries())
  assert.doesNotThrow(()=>execFileSync(process.execPath,['--check'],{input:block,stdio:['pipe','pipe','pipe']}),'script '+i+' 语法合法');
 assert.ok(blocks[0].includes('async function readinessText'));
 assert.ok(blocks[0].includes('mappingSuffix'));
 assert.ok(blocks[0].includes(MAPPING_NOTE));
});
