'use strict';
const versions=require('./versioned-source.cjs');
// WB-104: createResearchTaskSchema (I03) lived in the same module as
// checkReverseEvidence (I05) but had zero production consumers while its sibling
// was already wired into this HTTP reply by WB-94. These tests drive the real
// handle() with the WB-94 in-memory req/res fixture and cross-check every
// readout against the original createResearchTaskSchema contract of the I03/I05
// stage-4 fixture. No files, network, workers, timers or cwd-relative roots.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {handle,reverseEvidenceContractFor,taskSchemaReceiptFor}=require('../src/server/research-interaction-http');
const {createResearchTaskSchema}=require('../src/core/research-task-contract');
const {diagnosticImplementationManifest,SEEDS}=require('../src/core/evolution-diagnostic-version');
const ROOT=path.resolve(__dirname,'..');
const HTTP_SOURCE=fs.readFileSync(path.join(ROOT,'src/server/research-interaction-http.js'),'utf8');
// The I03 schema fixture from tests/research-stage4-i03-i05.test.js:4-5, plus the
// declarative action enum that describes the four existing POST actions. The
// production adapter declares exactly this configuration in code; nothing here
// is read from a request body.
const NOW=Date.parse('2026-12-03T10:00:00+08:00');
const CONFIG={allowedFields:['action','strategyId','mode','budgetMs','asOf'],
 enums:{action:['save-template','delete-template','explain','save-feedback'],mode:['replay','shadow']},
 maxBudgetMs:30000,registeredStrategies:['fourteen-rules','eight-char']};
const reference=createResearchTaskSchema(CONFIG);
const NOTE='通过校验仅代表结构合法；研究结论仍须证据绑定（I01）与逐字段认证（I02）';
const REASONS=['task-not-object','unknown-fields','enum-violation','unregistered-strategy','budget-exceeded','invalid-time'];
const BASE_KEYS=['schemaVersion','kind','maxBudgetMs','allowedFields','registeredStrategies','enums','diagnosticOnly','canTrade','canNotify','status'];
const ALL_KEYS=[...BASE_KEYS,'reason','unknownFields','field','budgetMs','note'];
const ident=x=>typeof x==='string'&&/^[A-Za-z0-9_.:/-]{1,128}$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
// Strict read-only receipt gate: exact top-level key allowlist, no extra keys,
// per-status exact key set, no zero filling on unknown, no confidence/trade/
// notification certification and the original I01/I02 structural note.
function receiptGate(r){
 const bad=reason=>({status:'unknown',reason});
 if(!r||typeof r!=='object'||Array.isArray(r))return bad('task-schema-receipt-missing');
 const keys=Object.keys(r);
 if(keys.some(k=>!ALL_KEYS.includes(k)))return bad('task-schema-receipt-keys-invalid');
 if(r.schemaVersion!==1||r.kind!=='i03-research-task-schema-readout')return bad('task-schema-receipt-identity-invalid');
 if(!Number.isSafeInteger(r.maxBudgetMs)||r.maxBudgetMs<1000)return bad('task-schema-budget-cap-invalid');
 if(!Array.isArray(r.allowedFields)||!r.allowedFields.length||!r.allowedFields.every(ident))return bad('task-schema-fields-invalid');
 if(!Array.isArray(r.registeredStrategies)||!r.registeredStrategies.every(ident))return bad('task-schema-strategies-invalid');
 if(!r.enums||typeof r.enums!=='object'||Array.isArray(r.enums))return bad('task-schema-enums-invalid');
 for(const [k,v] of Object.entries(r.enums))
  if(!r.allowedFields.includes(k)||!Array.isArray(v)||!v.every(x=>typeof x==='string'))return bad('task-schema-enums-invalid');
 if(r.diagnosticOnly!==true||r.canTrade!==false||r.canNotify!==false)return bad('task-schema-certification-invalid');
 if(!['unknown','rejected','accepted'].includes(r.status))return bad('task-schema-receipt-status-invalid');
 const expected=new Set(BASE_KEYS);
 if(r.status==='unknown'){
  if(typeof r.reason!=='string'||!r.reason.length||r.reason.length>128)return bad('task-schema-receipt-reason-invalid');
  expected.add('reason');
  if(['budgetMs','note','unknownFields','field'].some(k=>k in r))return bad('task-schema-unknown-zero-fill');
 }else if(r.status==='rejected'){
  if(!REASONS.includes(r.reason))return bad('task-schema-reason-invalid');
  expected.add('reason');
  if(r.reason==='unknown-fields'){
   if(!Array.isArray(r.unknownFields)||!r.unknownFields.every(x=>typeof x==='string'))return bad('task-schema-unknown-fields-invalid');
   expected.add('unknownFields');
  }else if(r.reason==='enum-violation'){
   if(typeof r.field!=='string'||!Object.hasOwn(r.enums,r.field))return bad('task-schema-enum-field-invalid');
   expected.add('field');
  }
 }else{
  if(!Number.isSafeInteger(r.budgetMs)||r.budgetMs<0||r.budgetMs>r.maxBudgetMs)return bad('task-schema-budget-invalid');
  if(r.note!==NOTE)return bad('task-schema-note-invalid');
  expected.add('budgetMs');expected.add('note');
 }
 if(keys.length!==expected.size||keys.some(k=>!expected.has(k)))return bad('task-schema-receipt-keys-invalid');
 return {status:'ok'};
}
// Same fake req/res + handle() fixture as
// tests/research-interaction-reverse-evidence-wiring.test.js:45-50.
function callOn(handler,{job,method='GET',query='',body='',authorize=()=>true,primary=()=>true,sameOrigin=()=>true,roots={root:'in-memory'}}={}){
 let status,response;
 return handler({method},{writeHead:s=>status=s,end:x=>response=JSON.parse(x)},
  new URL('http://localhost/api/research/evidence-workbench'+query),body,
  {authorize,primary,sameOrigin,roots,job}).then(()=>({status,response}));
}
const call=opts=>callOn(handle,opts);
const jobWith=result=>async()=>({ok:true,result});
const wire=x=>JSON.parse(JSON.stringify(x));
const post=task=>call({method:'POST',body:JSON.stringify(task),job:jobWith({selected:'kept'})});
const ACCEPTED={action:'explain',strategyId:'fourteen-rules',mode:'replay',budgetMs:5000,asOf:NOW};
const REJECT_CASES=[
 ['task-not-object','run everything',undefined],
 ['unknown-fields',{action:'explain',hack:'rm -rf'},['hack']],
 ['enum-violation',{action:'explain',mode:'live-trade'},'mode'],
 ['unregistered-strategy',{action:'explain',strategyId:'my-own-strategy'},undefined],
 ['budget-exceeded',{action:'explain',budgetMs:999999},undefined],
 ['invalid-time',{action:'explain',asOf:-5},undefined]
];

test('WB104-01 合法 POST 任务 accepted：只投影 budgetMs 与固定 I01/I02 标注，与既有合同一致',async()=>{
 assert.ok(reference);
 const expected=reference.validate(ACCEPTED);
 assert.equal(expected.status,'accepted');
 const direct=taskSchemaReceiptFor(ACCEPTED);
 assert.equal(receiptGate(direct).status,'ok');
 assert.equal(direct.status,'accepted');
 assert.equal(direct.budgetMs,expected.normalized.budgetMs);
 assert.equal(direct.budgetMs,5000);
 assert.ok(Number.isSafeInteger(direct.budgetMs)&&direct.budgetMs<=direct.maxBudgetMs);
 assert.equal(direct.note,NOTE);
 assert.equal(direct.note,expected.note,'保留 I01 证据绑定与 I02 逐字段认证原串');
 assert.equal(direct.confidence,undefined);
 assert.equal(direct.canTrade,false);assert.equal(direct.canNotify,false);assert.equal(direct.diagnosticOnly,true);
 assert.equal('normalized' in direct,false,'不得把请求体原文投影进回执');
 const {status,response}=await call({method:'POST',body:JSON.stringify(ACCEPTED),job:jobWith({selected:'kept'})});
 assert.equal(status,200);
 assert.deepEqual(response.result.taskSchemaReceipt,wire(direct),'真实 HTTP 消费链与纯函数逐字一致');
 const noBudget=taskSchemaReceiptFor({action:'explain',strategyId:'fourteen-rules',mode:'shadow',asOf:NOW});
 assert.equal(noBudget.status,'accepted');
 assert.equal(noBudget.budgetMs,CONFIG.maxBudgetMs,'默认预算=maxBudgetMs，且不补造任务字段');
 assert.equal(receiptGate(noBudget).status,'ok');
});

test('WB104-02 I03 六类拒绝逐项复刻既有合同 reason/unknownFields/field，且不改 HTTP 判定',async()=>{
 for(const [reason,task,detail] of REJECT_CASES){
  const expected=reference.validate(task);
  assert.equal(expected.status,'rejected',reason);
  assert.equal(expected.reason,reason,'既有合同 reason 未变');
  const direct=taskSchemaReceiptFor(task);
  assert.equal(receiptGate(direct).status,'ok',reason);
  assert.equal(direct.status,'rejected',reason);
  assert.equal(direct.reason,expected.reason,reason);
  if(reason==='unknown-fields'){
   assert.deepEqual(direct.unknownFields,expected.unknownFields);
   assert.deepEqual(direct.unknownFields,detail);
  }else assert.equal(direct.unknownFields,undefined,reason);
  if(reason==='enum-violation'){
   assert.equal(direct.field,detail);assert.equal(direct.field,expected.field);
  }else assert.equal(direct.field,undefined,reason);
  assert.equal(direct.budgetMs,undefined,reason);assert.equal(direct.note,undefined,reason);
 }
 // All five POST-shaped rejections pass through the original endpoint unchanged:
 // the I03 readout is diagnostic only and never a second admission decision.
 for(const [reason,task] of REJECT_CASES.slice(1)){
  const {status,response}=await post(task);
  assert.equal(status,200,reason);
  assert.equal(response.result.taskSchemaReceipt.reason,reason,reason);
  assert.equal(response.result.taskSchemaReceipt.status,'rejected',reason);
  assert.equal(response.result.selected,'kept',reason);
 }
 assert.equal(taskSchemaReceiptFor(null).reason,'task-not-object');
 assert.equal(taskSchemaReceiptFor([]).reason,'task-not-object');
 assert.equal(receiptGate(taskSchemaReceiptFor(null)).status,'ok');
});

test('WB104-03 四个既有 POST 动作各得一份只读回执，回复其余字段逐字不变、不写回上游结果',async()=>{
 for(const action of CONFIG.enums.action){
  const detail={selected:{runId:'r-1'},canTrade:false,priorityMeaning:'原优先级不变'};
  const before=structuredClone(detail);
  const {status,response}=await call({method:'POST',body:JSON.stringify({action}),job:jobWith(detail)});
  assert.equal(status,200,action);
  const receipt=response.result.taskSchemaReceipt;
  assert.equal(receiptGate(receipt).status,'ok',action);
  assert.equal(receipt.status,'accepted',action);
  assert.equal(receipt.budgetMs,CONFIG.maxBudgetMs,action);
  const {reverseEvidenceContract,taskSchemaReceipt,...rest}=response.result;
  assert.deepEqual(rest,wire(before),'只新增两个只读字段，不改动其它字段');
  assert.deepEqual(detail,before,'不写回上游 job 的结果对象');
  assert.deepEqual(reverseEvidenceContract,{status:'unknown',reason:'counter-evidence-missing'},'WB-94 既有合同不受影响');
 }
});

test('WB104-04 GET 无 input → unknown 且不补零、不写 accepted 结论；原有权限/方法/容量门不变',async()=>{
 const {status,response}=await call({job:jobWith({selected:'kept'})});
 assert.equal(status,200);
 const receipt=response.result.taskSchemaReceipt;
 assert.equal(receiptGate(receipt).status,'ok');
 assert.equal(receipt.status,'unknown');
 assert.equal(receipt.reason,'read-only-get-no-task-input');
 assert.equal(receipt.budgetMs,undefined,'GET 不补零');
 assert.equal(receipt.note,undefined,'GET 不写结构合法结论');
 assert.equal(receipt.unknownFields,undefined);
 assert.equal(receipt.field,undefined);
 assert.deepEqual(Object.keys(receipt).sort(),[...BASE_KEYS,'reason'].sort(),'unknown 态顶层键精确，无补零/认证字段');
 assert.equal(response.result.selected,'kept');
 assert.equal((await call({authorize:()=>false,job:jobWith({})})).status,403);
 assert.equal((await call({method:'PUT',job:jobWith({})})).status,405);
 assert.equal((await call({method:'POST',body:JSON.stringify({action:'explain'}),primary:()=>false,job:jobWith({})})).status,403);
 assert.equal((await call({method:'POST',body:'x'.repeat(8193),job:jobWith({})})).status,413);
 const bad=await call({method:'POST',body:JSON.stringify({action:'not-in-allowlist'}),job:jobWith({})});
 assert.equal(bad.status,422);
 assert.equal(bad.response.result,undefined);
 const revoked=await call({job:async()=>({ok:true,result:{selected:'kept'}}),authorize:()=>false});
 assert.equal(revoked.status,403);
});

test('WB104-05 严格门：多余键/伪造状态/伪造预算/伪造 note/伪造 reason 一律退回未知',()=>{
 const good=taskSchemaReceiptFor(ACCEPTED),get=taskSchemaReceiptFor(undefined);
 assert.equal(receiptGate(good).status,'ok');
 assert.equal(receiptGate(get).status,'ok');
 const cases=[
  [{...good,extra:1},'task-schema-receipt-keys-invalid'],
  [{...good,confidence:'high'},'task-schema-receipt-keys-invalid'],
  [{...good,verdict:'certified'},'task-schema-receipt-keys-invalid'],
  [{...good,schemaVersion:2},'task-schema-receipt-identity-invalid'],
  [{...good,kind:'other'},'task-schema-receipt-identity-invalid'],
  [{...good,status:'ok'},'task-schema-receipt-status-invalid'],
  [{...good,reason:'fake-reason'},'task-schema-receipt-keys-invalid'],
  [{...get,note:NOTE},'task-schema-unknown-zero-fill'],
  [{...get,budgetMs:0},'task-schema-unknown-zero-fill'],
  [{...get,unknownFields:[]},'task-schema-unknown-zero-fill'],
  [{...good,budgetMs:30001},'task-schema-budget-invalid'],
  [{...good,budgetMs:1.5},'task-schema-budget-invalid'],
  [{...good,note:'结构合法＝研究结论已认证'},'task-schema-note-invalid'],
  [{...good,maxBudgetMs:999},'task-schema-budget-cap-invalid'],
  [{...good,diagnosticOnly:false},'task-schema-certification-invalid'],
  [{...good,canTrade:true},'task-schema-certification-invalid'],
  [{...good,canNotify:true},'task-schema-certification-invalid'],
  [{...good,allowedFields:['__proto__']},'task-schema-fields-invalid'],
  [{...good,registeredStrategies:['constructor']},'task-schema-strategies-invalid'],
  [{...good,enums:{...good.enums,rogue:['x']}},'task-schema-enums-invalid'],
  [{...taskSchemaReceiptFor({action:'explain',hack:'x'}),unknownFields:[1]},'task-schema-unknown-fields-invalid'],
  [{...taskSchemaReceiptFor({action:'explain',mode:'live-trade'}),field:'asOf'},'task-schema-enum-field-invalid'],
  [{status:'rejected',reason:'伪造原因'},'task-schema-receipt-identity-invalid'],
  [{...get,status:'rejected',reason:'伪造原因'},'task-schema-reason-invalid'],
  [{...get,status:'unknown',reason:''},'task-schema-receipt-reason-invalid'],
  [null,'task-schema-receipt-missing']
 ];
 for(const [receipt,reason] of cases)assert.equal(receiptGate(receipt).reason,reason,JSON.stringify(receipt).slice(0,120));
 assert.equal(good.status,'accepted','原始夹具未被投影改写');
});

test('WB104-06 createResearchTaskSchema 配置非法返回 null → fail-closed unknown，且不影响 200 判定',async()=>{
 assert.equal(createResearchTaskSchema({allowedFields:[],registeredStrategies:['x']}),null,'既有合同的非法配置门');
 const contractPath=require.resolve('../src/core/research-task-contract');
 const httpPath=require.resolve('../src/server/research-interaction-http');
 const originalContract=require.cache[contractPath],originalHttp=require.cache[httpPath];
 try{
  require.cache[contractPath]={id:contractPath,filename:contractPath,loaded:true,
   exports:{...require('../src/core/research-task-contract'),createResearchTaskSchema:()=>null}};
  delete require.cache[httpPath];
  const isolated=require('../src/server/research-interaction-http');
  const receipt=isolated.taskSchemaReceiptFor({action:'explain'});
  assert.equal(receipt.status,'unknown');
  assert.equal(receipt.reason,'task-schema-config-unavailable');
  assert.equal(receipt.budgetMs,undefined);
  assert.equal(receiptGate(receipt).status,'ok');
  const {status,response}=await callOn(isolated.handle,{method:'POST',body:JSON.stringify({action:'explain'}),job:jobWith({selected:'kept'})});
  assert.equal(status,200,'非法配置不得改变 HTTP 判定');
  assert.equal(response.result.taskSchemaReceipt.reason,'task-schema-config-unavailable');
  assert.equal(response.result.selected,'kept');
 }finally{
  if(originalContract)require.cache[contractPath]=originalContract;else delete require.cache[contractPath];
  if(originalHttp)require.cache[httpPath]=originalHttp;else delete require.cache[httpPath];
 }
 assert.equal(taskSchemaReceiptFor(ACCEPTED).status,'accepted','隔离测试后原模块未受污染');
});

test('WB104-07 纯函数：同输入同输出、不改入参、exports 只追加一个函数且不新增端点',()=>{
 const task=structuredClone(ACCEPTED),before=JSON.stringify(task);
 const a=taskSchemaReceiptFor(task),b=taskSchemaReceiptFor(task);
 assert.deepEqual(a,b);assert.equal(JSON.stringify(task),before);
 assert.equal(task.taskSchemaReceipt,undefined);
 assert.equal(task.reverseEvidenceContract,undefined);
 assert.deepEqual(Object.keys(require('../src/server/research-interaction-http')).sort(),
  ['handle','reverseEvidenceContractFor','taskSchemaReceiptFor']);
 assert.equal(typeof reverseEvidenceContractFor,'function');
 assert.equal(HTTP_SOURCE.includes('/api/'),false,'无新增端点');
 assert.match(HTTP_SOURCE,/taskSchemaReceipt:taskSchemaReceiptFor\(write\?input:undefined\)/);
});

test('WB104-08 源码门：硬编码声明式配置、无新请求/定时器/控件/innerHTML，正式门逐字未动',()=>{
 const start=HTTP_SOURCE.indexOf('const TASK_SCHEMA_CONFIG='),end=HTTP_SOURCE.indexOf('async function handle(');
 assert.ok(start>0&&end>start);
 const added=HTTP_SOURCE.slice(start,end);
 assert.ok(added.length>1000);
 assert.doesNotMatch(added,/innerHTML|fetch\(|XMLHttpRequest|setTimeout|setInterval|setImmediate|new Image|AbortController|Date\.now|process\.env|require\('http|innerHTML|button/);
 assert.match(added,/allowedFields:Object\.freeze/);
 assert.match(added,/enums:Object\.freeze/);
 assert.match(added,/maxBudgetMs:30000/);
 assert.match(added,/registeredStrategies:Object\.freeze/);
 assert.match(added,/if\(!schema\|\|typeof schema\.validate!=='function'\)return unknown\('task-schema-config-unavailable'\)/);
 assert.match(added,/NOTE='通过校验仅代表结构合法；研究结论仍须证据绑定（I01）与逐字段认证（I02）'/);
 for(const line of [
  "if(!authorize())return reply(403,{ok:false,error:'研究证据需要有效编辑设备权限'});",
  "if(req.method!=='GET'&&!write)return reply(405,{ok:false,error:'仅支持GET与明确的研究操作POST'});",
  "if(write&&(!primary()||!sameOrigin()))return reply(403,{ok:false,error:'需要原主实例及同源授权'});",
  "if(Buffer.byteLength(body||'','utf8')>8192||!write&&body)return reply(413,{ok:false,error:'研究请求过大或只读请求携带内容'});",
  "if(!input||typeof input!=='object'||Array.isArray(input)||!['save-template','delete-template','explain','save-feedback'].includes(input.action))throw Error();",
  "if(!authorize())return reply(403,{ok:false,error:'设备权限已变化，未返回私有资料'});",
  "if(write&&(!primary()||!sameOrigin()))return reply(403,{ok:false,error:'主实例角色或同源授权已变化，请重新核对原记录'});",
  "return reply(httpStatus||(result.ok?200:422),result);"
 ])assert.ok(HTTP_SOURCE.includes(line),'正式门逐字未动: '+line);
});

test('WB104-09 指纹与四份名单不变实测（显式 V6_BO 根，不使用 process.cwd()）',()=>{
 const manifest=diagnosticImplementationManifest({root:ROOT});
 versions.verifyCurrent(manifest);
 {
   const manifest = versions.historical().diagnostic;
   assert.equal(manifest.files.length,456);
   assert.equal(manifest.fingerprint,'76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525');
 }
 assert.equal(SEEDS.length,26);
 const count=(file,pattern)=>{
  const source=fs.readFileSync(path.join(ROOT,file),'utf8');
  const match=source.match(pattern);assert.ok(match,file);
  return match[1].split(',').filter(x=>x.trim()).length;
 };
 assert.equal(count('src/core/factor-candidate-prereg.js',/const policyFiles=\[([\s\S]*?)\];/),16);
 assert.equal(count('src/core/signal-rule-manifest.js',/const FILES=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),25);
 assert.equal(count('src/core/research-workspace.js',/const files=\[([\s\S]*?)\];/),24);
 assert.equal(HTTP_SOURCE.includes('process.cwd()'),false);
});
