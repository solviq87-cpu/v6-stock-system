'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const http=require('node:http'),net=require('node:net'),{spawn}=require('node:child_process');
const source=path.resolve(__dirname,'..'),pause=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise((resolve,reject)=>{const s=net.createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
function request(port,url,token='',body,method=body?'POST':'GET'){
 return new Promise((resolve,reject)=>{const raw=body?JSON.stringify(body):'',req=http.request({method,hostname:'127.0.0.1',port,path:url,timeout:10000,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(raw)}:{})}},res=>{
  let text='';res.on('data',v=>text+=v);res.on('end',()=>{try{resolve({status:res.statusCode,headers:res.headers,body:JSON.parse(text)});}catch{reject(Error('non-JSON fixture response'));}});
 });req.on('error',reject);req.on('timeout',()=>req.destroy(Error('HTTP fixture timeout')));req.end(raw);});
}
test('real workspace HTTP enforces editor access, private CAS writes, restart/replay, read-only GET/export and zero egress',{timeout:45000},async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-workspace-http-'));let child,logs='';
 const stop=async()=>{if(child&&child.exitCode===null&&child.signalCode===null){const done=new Promise(r=>child.once('exit',r));child.kill('SIGKILL');await done;}};
 try{
  const copy=p=>fs.cpSync(path.join(source,p),path.join(dir,p),{recursive:true});for(const p of ['src','scripts','strategies','public','package.json'])copy(p);
  fs.mkdirSync(path.join(dir,'config'));for(const p of ['config/data-source-catalog.json','config/six-photo-sources.json','config/research-calendar-2026.json','config/public-model-comparison-20261114.json'])copy(p);
  for(const p of fs.readdirSync(source))if(p.endsWith('.js'))copy(p);
  const digest=x=>crypto.createHash('sha256').update(x).digest('hex'),editor=crypto.randomBytes(32).toString('hex'),viewer=crypto.randomBytes(32).toString('hex');
  const account=()=>{const salt=crypto.randomBytes(16).toString('hex');return {salt,hash:crypto.scryptSync('synthetic-http-password-only',salt,32).toString('hex'),devices:{}};};
  const access=account();access.view=account();access.devices[digest(editor)]={role:'edit',ts:Date.now()};access.view.devices[digest(viewer)]={role:'view',ts:Date.now()};fs.writeFileSync(path.join(dir,'access.json'),JSON.stringify(access));
  const root=path.join(dir,'private-workspace'),observations=path.join(dir,'private-observations'),guard=path.join(dir,'guard-readonly'),mutations=path.join(dir,'mutations'),egress=path.join(dir,'egress'),preload=path.join(dir,'deny.cjs'),slow=path.join(dir,'pause-workspace-worker');
  const jobFile=path.join(dir,'src/server/research-workspace-job.js'),jobCode=fs.readFileSync(jobFile,'utf8'),needle="if(p.action==='view'){";
  assert.ok(jobCode.includes(needle));fs.writeFileSync(jobFile,jobCode.replace(needle,needle+`if(require('node:fs').existsSync(${JSON.stringify(slow)})){process.stderr.write('WORKSPACE_WORKER_HELD\\n');while(require('node:fs').existsSync(${JSON.stringify(slow)}))Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,50);}`));
  fs.writeFileSync(preload,`const fs=require('node:fs'),exists=fs.existsSync.bind(fs),append=fs.appendFileSync.bind(fs);const guard=${JSON.stringify(guard)},mutations=${JSON.stringify(mutations)},egress=${JSON.stringify(egress)};
const deny=name=>{append(egress,name+'\\n');throw Error('egress forbidden');};for(const name of ['node:http','node:https']){const m=require(name);m.request=m.get=()=>deny(name);}const net=require('node:net');net.connect=net.createConnection=net.Socket.prototype.connect=()=>deny('socket');require('node:tls').connect=()=>deny('tls');global.fetch=()=>Promise.reject(deny('fetch'));
for(const name of ['writeFileSync','appendFileSync','renameSync','unlinkSync','mkdirSync','rmdirSync','rmSync','linkSync','symlinkSync','truncateSync','chmodSync','writeSync']){const old=fs[name];fs[name]=function(...args){if(exists(guard)){append(mutations,name+'\\n');throw Error('GET attempted mutation');}return old.apply(this,args);};}
const open=fs.openSync;fs.openSync=function(file,flags,...args){if(exists(guard)&&(typeof flags==='number'?(flags&(fs.constants.O_WRONLY|fs.constants.O_RDWR|fs.constants.O_CREAT|fs.constants.O_TRUNC|fs.constants.O_APPEND)):!/^rs?$/.test(flags))){append(mutations,'open-write\\n');throw Error('GET attempted write-open');}return open.call(this,file,flags,...args);};`);
  const boot=async(workspaceRoot=root)=>{const port=await freePort();child=spawn(process.execPath,['--require',preload,'server.js'],{cwd:dir,env:{...process.env,PORT:String(port),HOST:'127.0.0.1',QD_CLOUD:'1',V6_ISOLATED_BOOT_SMOKE:'1',V6_RESEARCH_WORKSPACE_DIR:workspaceRoot,V6_STOCK_OBSERVATIONS_DIR:observations},stdio:['ignore','pipe','pipe']});child.stdout.on('data',x=>logs+=x);child.stderr.on('data',x=>logs+=x);
   for(let i=0;i<140;i++){if(child.exitCode!==null)throw Error(logs.slice(-1000));try{if((await request(port,'/api/lock/status')).status===200)return port;}catch{}await pause(50);}throw Error('boot timeout '+logs.slice(-1000));};
  let port=await boot();fs.writeFileSync(guard,'GET only');
  for(const token of ['',viewer]){const r=await request(port,'/api/research/workspace',token);assert.notEqual(r.body.ok,true);assert.equal(r.body.result,undefined);}
  let r=await request(port,'/api/research/workspace',editor);assert.equal(r.body.ok,true);assert.equal(r.body.result.runs.total,0);assert.match(r.headers['cache-control'],/no-store/);assert.equal(fs.existsSync(root),false);
  for(const url of ['?root=/etc','?symbol=../../etc','?limit=101','?offset=-1','?asOf=NaN','?symbol=600000&symbol=600001','?export=9','?screenId='+'a'.repeat(64)])assert.equal((await request(port,'/api/research/workspace'+url,editor)).status,422);
  assert.equal((await request(port,'/api/research/workspace',editor,undefined,'DELETE')).status,405);assert.equal(fs.existsSync(mutations),false);
  const workbench='/api/research/evidence-workbench';
  for(const token of ['',viewer])assert.notEqual((await request(port,workbench+'?mode=templates',token)).body.ok,true);
  const sharedTemplates=await request(port,workbench+'?mode=templates',editor);assert.equal(sharedTemplates.body.ok,true);assert.deepEqual(sharedTemplates.body.result.templates,[]);assert.match(sharedTemplates.headers['cache-control'],/no-store/);assert.equal(fs.existsSync(mutations),false);fs.unlinkSync(guard);
  const template={action:'save-template',raw:'精选评分前5且股价低于20元',requestId:'http_template_001',expectedRevision:0};
  assert.notEqual((await request(port,workbench,viewer,template)).body.ok,true);
  const savedTemplate=await request(port,workbench,editor,template);assert.equal(savedTemplate.body.ok,true,JSON.stringify(savedTemplate.body));assert.equal(savedTemplate.body.result.revision,1);assert.equal(savedTemplate.body.result.canTrade,false);
  assert.notEqual((await request(port,workbench,editor,{...template,requestId:'http_template_002',order:{quantity:100}})).body.ok,true);
  const settings={action:'preferences',requestId:'http_settings_001',expectedRevision:0,value:{objective:'跨重启保留研究约束',horizonDays:20,excludedSymbols:['600001'],unresolved:['补公司行动时点']}};
  assert.notEqual((await request(port,'/api/research/workspace',viewer,settings)).body.ok,true);
  r=await request(port,'/api/research/workspace',editor,settings);assert.equal(r.status,200);assert.equal(r.body.revision,1);assert.equal((await request(port,'/api/research/workspace',editor,settings)).body.reused,true);
  assert.equal((await request(port,'/api/research/workspace',editor,{...settings,requestId:'http_settings_002'})).status,409);
  assert.equal((await request(port,'/api/research/workspace',editor,{...settings,requestId:'http_settings_003',value:{apiKey:'never-save'}})).status,409);
  const {fixture}=require('./helpers/research-workspace-fixtures'),f=fixture();f.stock.bars=f.stock.bars.map(b=>Object.fromEntries(['date','open','high','low','close','volume','amount'].map(k=>[k,b[k]])));
  const scan=await request(port,'/api/research/scan',editor,{stocks:[{symbol:'600000',name:'合成HTTP扫描',feed:{source:'imported',timestamp:Date.now()},bars:f.stock.bars.slice(-30)}]});
  assert.equal(scan.body.ok,true);assert.equal(scan.body.result.workspace.status,'saved');
  require('../src/core/stock-observation-store').retainStockObservation(observations,{stock:f.stock,observedAt:f.asOf});
  const review={action:'review',symbol:'600000',provider:'tencent',requestId:'http_review_0001'};r=await request(port,'/api/research/workspace',editor,review);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.ok,true);const runId=r.body.runId;
  assert.equal((await request(port,'/api/research/workspace',editor,review)).body.reused,true);
  await stop();port=await boot();fs.writeFileSync(guard,'read/export/replay');
  const persistedTemplates=await request(port,workbench+'?mode=templates',editor);assert.equal(persistedTemplates.body.result.templates[0].raw,template.raw);
  const evidenceReplay=await request(port,workbench+'?mode=replay&symbol=600000&asOf='+Date.now()+'&window=7',editor);assert.equal(evidenceReplay.body.ok,true,JSON.stringify(evidenceReplay.body));assert.equal(evidenceReplay.body.result.canTrade,false);assert.equal(evidenceReplay.body.result.rows.length,7);
  r=await request(port,'/api/research/workspace?symbol=600000&runId='+runId,editor);assert.equal(r.body.result.runs.total,1);assert.equal(r.body.result.screening.inputTotal,1);assert.equal(r.body.result.screening.rows[0].symbol,'600000');assert.equal(r.body.result.preferences.value.objective,settings.value.objective);assert.equal(r.body.result.preferences.revision,1);assert.equal(r.body.result.diagnostics.at(-1).stages.at(-1).stage,'封存研究结果');
  const ex=await request(port,'/api/research/workspace?symbol=600000&export=1',editor);assert.equal(ex.body.result.run.id,runId);for(const text of [editor,viewer,root,observations,'"positions"'])assert.ok(!JSON.stringify(ex.body).includes(text));
  fs.writeFileSync(slow,'hold archive worker');let completed=false;const pending=request(port,'/api/research/workspace',editor).then(r=>{completed=true;return r;});
  try{for(let i=0;i<300&&!logs.includes('WORKSPACE_WORKER_HELD');i++)await pause(10);assert.ok(logs.includes('WORKSPACE_WORKER_HELD'),'archive query runs in bounded worker');
   assert.equal((await request(port,'/api/lock/status')).status,200);assert.equal(completed,false,'server health remains responsive while archive computation is held');
  }finally{fs.unlinkSync(slow);}assert.equal((await pending).body.ok,true);
  assert.equal(fs.existsSync(mutations),false);assert.equal(fs.existsSync(egress),false);
  await stop();fs.unlinkSync(guard);
  // Actual original HTTP settings -> guarded worker -> private diagnostic
  // chain -> workspace/export. It never needs a second public endpoint/store.
  port=await boot(root);
  const beforeKnowledge=require('../src/core/research-workspace-store').readEvents(root),knowledge={action:'record-knowledge',requestId:'http_knowledge_001',expectedRevision:beforeKnowledge.filter(e=>e.kind==='diagnostic').length,value:{sourceId:runId,previousId:null,validUntil:Date.now()+86400000}};
  assert.equal((await request(port,'/api/research/workspace',viewer,knowledge)).status,403);
  const knowledgeSaved=await request(port,'/api/research/workspace',editor,knowledge);assert.equal(knowledgeSaved.status,200,JSON.stringify(knowledgeSaved.body));
  assert.equal((await request(port,'/api/research/workspace',editor,knowledge)).body.reused,true);
  let kv=(await request(port,'/api/research/workspace',editor)).body.result.knowledgeIndex;
  assert.equal(kv.current[0].recordId,knowledgeSaved.body.recordId);const knowledgeAt=kv.rows[0].recordedAt;
  const withdrawal={action:'withdraw-knowledge',requestId:'http_knowledge_withdraw_001',expectedRevision:kv.diagnosticRevision,value:{recordId:knowledgeSaved.body.recordId}};
  assert.equal((await request(port,'/api/research/workspace',viewer,withdrawal)).status,403);
  assert.equal((await request(port,'/api/research/workspace',editor,withdrawal)).status,200);
  await stop();port=await boot(root);fs.writeFileSync(guard,'knowledge current/replay/export only');
  kv=(await request(port,'/api/research/workspace',editor)).body.result.knowledgeIndex;assert.equal(kv.rows[0].status,'withdrawn');assert.deepEqual(kv.current,[]);
  assert.deepEqual((await request(port,'/api/research/workspace?export=1',editor)).body.result.knowledgeIndex.current,[]);
  assert.equal((await request(port,'/api/research/workspace?asOf='+knowledgeAt,editor)).body.result.knowledgeIndex.rows[0].status,'current-research');
  assert.deepEqual(require('../src/core/research-workspace-store').readEvents(root).slice(0,beforeKnowledge.length),beforeKnowledge);assert.equal(fs.existsSync(mutations),false);assert.equal(fs.existsSync(egress),false);
  fs.unlinkSync(guard);await stop();
  // Control time only in this disposable worker copy; production has no clock override.
  const forecastRoot=path.join(dir,'forecast-workspace'),clockFile=path.join(dir,'synthetic-clock'),F=require('../src/core/model-forward-evaluation'),S=require('../src/core/research-workspace-store'),D=require('../src/core/research-workspace-decision');
  const {at}=require('./helpers/research-workspace-fixtures'),data=D.buildWorkspaceDecision(fixture()),seed=S.appendEvent(forecastRoot,'analysis',data,{requestId:'http_model_origin_001',now:data.asOf});
  fs.writeFileSync(clockFile,String(data.asOf+2000));const clockNeedle="const p=workerData,parent=observation.take";const clockJob=fs.readFileSync(jobFile,'utf8');assert.ok(clockJob.includes(clockNeedle));
  fs.writeFileSync(jobFile,clockJob.replace(clockNeedle,`const p=workerData;const testNow=Number(require('node:fs').readFileSync(${JSON.stringify(clockFile)},'utf8'));Date.now=()=>testNow;if(p.action==='view')p.now=testNow;const parent=observation.take`));
  port=await boot(forecastRoot);fs.writeFileSync(guard,'read model input');r=await request(port,'/api/research/workspace?runId='+seed.hash,editor);
  const input=r.body.result.forecastEvaluation.input;assert.equal(input.inputFingerprint,F.prepareInput(seed).inputFingerprint);assert.equal(r.body.result.forecastEvaluation.freezeAllowed,true);assert.equal(fs.existsSync(F.rootFor(forecastRoot)),false);fs.unlinkSync(guard);
  const prediction={schemaVersion:1,inputFingerprint:input.inputFingerprint,symbol:input.symbol,provider:input.provider,originDate:input.originDate,generatedAt:data.asOf+1000,model:{id:'M05',revision:'synthetic-http-model-v1'},forecasts:[{...input.targets[0],point:11,quantiles:[{level:.1,value:10},{level:.9,value:12}]}]},body={action:'freeze-forecast',runId:seed.hash,requestId:'http_model_prediction_001',prediction};
  assert.equal((await request(port,'/api/research/workspace',viewer,body)).status,403);assert.equal(fs.existsSync(F.rootFor(forecastRoot)),false);
  assert.equal((await request(port,'/api/research/workspace',editor,{...body,requestId:'http_model_bad_001',prediction:{...prediction,inputFingerprint:'f'.repeat(64)}})).status,422);
  r=await request(port,'/api/research/workspace',editor,body);assert.equal(r.body.ok,true);assert.equal((await request(port,'/api/research/workspace',editor,body)).body.reused,true);
  const second={...body,requestId:'http_model_prediction_002',prediction:{...prediction,model:{...prediction.model,id:'M01'}}};assert.equal((await request(port,'/api/research/workspace',editor,second)).body.ok,true);
  await stop();port=await boot(forecastRoot);r=await request(port,'/api/research/workspace',editor);assert.equal(r.body.result.forecastEvaluation.total,2);assert.equal(r.body.result.forecastEvaluation.groups[0].pending,1);
  const future=D.buildWorkspaceDecision(fixture({index:71}));S.appendEvent(forecastRoot,'analysis',future,{requestId:'http_model_outcome_001',now:at(71)});fs.writeFileSync(clockFile,String(at(71)));fs.writeFileSync(guard,'read model outcomes');
  r=await request(port,'/api/research/workspace',editor);assert.equal(r.body.result.forecastEvaluation.groups[0].matured,1);assert.equal(r.body.result.forecastEvaluation.pairs.rows[0].samples,1);assert.equal(r.body.result.forecastEvaluation.rows[0].actual,future.bars.at(-1).close);
  const replay=await request(port,'/api/research/workspace?asOf='+(data.asOf+1000),editor);assert.equal(replay.body.result.forecastEvaluation.total,0);assert.equal(replay.body.result.forecastEvaluation.freezeAllowed,false);
  assert.equal(fs.existsSync(mutations),false);fs.unlinkSync(guard);
  const tooLate=await request(port,'/api/research/workspace',editor,{...body,requestId:'http_model_too_late_001'});assert.equal(tooLate.status,422);assert.match(tooLate.body.error,/开盘/);assert.equal(S.readEvents(F.rootFor(forecastRoot)).length,2);assert.equal(fs.existsSync(egress),false);
  await stop();fs.writeFileSync(jobFile,jobCode);
  fs.writeFileSync(path.join(dir,'config.json'),JSON.stringify({pushRole:'replica'}));port=await boot(root);
  const original=S.readEvents(root),templateRoot=path.join(path.dirname(root),path.basename(root)+'-interactions'),originalTemplates=S.readEvents(templateRoot);
  r=await request(port,'/api/research/workspace',editor);assert.equal(r.body.ok,true,'replica retains the original private editor read');
  for(const command of [settings,review,body])assert.equal((await request(port,'/api/research/workspace',editor,command)).status,409,'replica refuses every workspace mutation');
  assert.equal((await request(port,workbench,editor,{...template,expectedRevision:1,requestId:'replica_template_001'})).status,403);
  assert.deepEqual(S.readEvents(root),original);assert.deepEqual(S.readEvents(templateRoot),originalTemplates);

  // New archive pagination uses the same private, replica-readable GET boundary.
  const pageAt=Date.now(),archiveFlags={researchOnly:true,canTrade:false,canNotify:false,productionWeightsChanged:false};
  for(let i=0;i<24;i++)S.appendEvent(root,'diagnostic',{type:require('../src/core/native-strategy-experiment').REGISTER,experimentId:'http_page_'+i,
   scope:{symbols:['600001']},configuration:{initialCash:1000000},implementation:{fingerprint:'a'.repeat(64)},...archiveFlags},{requestId:'http_page_register_'+i,now:pageAt+i});
  fs.writeFileSync(clockFile,String(pageAt+10000));const archiveBefore=S.readEvents(root);fs.writeFileSync(guard,'readonly archive paging');
  const pageQuery='/api/research/workspace?symbol=600001&offset=2&asOf='+(pageAt+100);
  assert.equal((await request(port,pageQuery+'&experimentOffset=20',viewer)).status,403);
  const first=await request(port,pageQuery,editor),last=await request(port,pageQuery+'&experimentOffset=20',editor);
  assert.equal(first.status,200);assert.equal(last.status,200);assert.equal(last.body.result.runs.offset,2);
  assert.equal(first.body.result.nativeExperiments.rows.length,20);assert.equal(last.body.result.nativeExperiments.rows.length,4);
   assert.equal(first.body.result.nativeExperiments.storageAvailability,'verified');assert.equal(last.body.result.nativeExperiments.storageAvailability,'verified');
  assert.equal(last.body.result.nativeExperiments.offset,20);assert.equal(last.body.result.nativeExperiments.pagingSupported,true);
  assert.equal(new Set([...first.body.result.nativeExperiments.rows,...last.body.result.nativeExperiments.rows].map(x=>x.experimentId)).size,24);
  const earlier=await request(port,'/api/research/workspace?symbol=600001&asOf='+(pageAt+12)+'&experimentOffset=20',editor);
  assert.equal(earlier.body.result.nativeExperiments.total,13);assert.equal(earlier.body.result.nativeExperiments.rows.length,0);
  const archiveExport=await request(port,pageQuery+'&experimentOffset=20&export=1',editor);
  assert.equal(archiveExport.body.result.nativeExperiments.rows.length,4);assert.equal(archiveExport.body.result.nativeExperiments.report,null);assert.equal(archiveExport.body.result.nativeExperiments.storageAvailability,'verified');
  for(const raw of ['-1','1.5','2001','true','0&experimentOffset=20'])assert.equal((await request(port,pageQuery+'&experimentOffset='+raw,editor)).status,422);
  assert.deepEqual(S.readEvents(root),archiveBefore);fs.unlinkSync(guard);

 }finally{await stop();fs.rmSync(dir,{recursive:true,force:true});}
});
