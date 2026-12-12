'use strict';
/** Immutable, verifiable offline research runs. Never an order-routing interface. */
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {runUnifiedStrategyProject}=require('./unified-strategy-project');
const {executePythonNative}=require('./python-native-bridge');
const {readBoundedJsonEvidence}=require('./bounded-evidence-json');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const json=x=>JSON.stringify(x,null,2)+'\n';
function safeDirectory(directory){
 if(typeof directory!=='string'||!path.isAbsolute(directory))throw Error('运行输出目录必须是绝对路径');
 const full=path.resolve(directory);
 let part=path.parse(full).root;
 for(const segment of full.slice(part.length).split(path.sep).filter(Boolean)){
  part=path.join(part,segment);
  if(fs.existsSync(part)&&fs.lstatSync(part).isSymbolicLink())throw Error('运行输出路径不允许符号链接');
 }
 return full;
}
function assertFile(file,{maxBytes=256*1024*1024}={}){
 if(typeof file!=='string'||!path.isAbsolute(file))throw Error('输入文件必须使用绝对路径');
 const p=safeDirectory(file);
 const info=fs.statSync(p);if(!info.isFile()||info.size>maxBytes)throw Error('输入必须是大小受限的普通文件');
 return p;
}
// Preserve the original archive's 256MiB per-JSON contract by opting in only
// here. Other shared-reader callers retain their default 64MiB ceiling.
function readArchiveJson(file){
 return readBoundedJsonEvidence(file,{maxBytes:256*1024*1024,allocationBudgetBytes:256*1024*1024,limitName:'256MiB'});
}
// Run inputs keep their original, separate 30MiB limit.
function readRunInput(file){
 if(typeof file!=='string'||!path.isAbsolute(file))throw Error('输入文件必须使用绝对路径');
 return readBoundedJsonEvidence(file,{maxBytes:30*1024*1024,limitName:'30MiB'}).data;
}
function makeBundle({historyPath,snapshotsPath,evidencePath,pythonScript,outputRoot,reuseExisting=false}={}){
 if(pythonScript&&evidencePath)throw Error('原生Python与导入证据不可混用');
 const root=safeDirectory(outputRoot);
 const history=readRunInput(historyPath);
 const snapshots=snapshotsPath?readRunInput(snapshotsPath):{};
 const supplied=evidencePath?readRunInput(evidencePath):{};
 const executed=pythonScript?executePythonNative(history,{script:assertFile(pythonScript,{maxBytes:10*1024*1024})}):null;
 const evidence=executed?executed.evidence:supplied;
 const options={snapshots,pythonEvidence:evidence,pythonExecution:executed?.execution,splitDay:history.splitDay};
 // Compute and validate everything before creating the output directory.
 const report=runUnifiedStrategyProject(history,options);
 const files={'history.json':json(history),'snapshots.json':json(snapshots),'python-evidence.json':json(evidence),'report.json':json(report)};
 const inputs=Object.fromEntries(Object.entries(files).map(([name,content])=>[name,{sha256:sha(content),bytes:Buffer.byteLength(content)}]));
 const id=sha(json({schemaVersion:1,inputs,pythonScriptSha256:executed?.execution?.scriptSha256||null})).slice(0,24);
 const finalDir=path.join(root,id);
 if(fs.existsSync(finalDir)){
  if(reuseExisting){const checked=verifyArchive(finalDir,{replay:true});return {runId:id,directory:finalDir,manifest:checked.manifest,gate:report.gate,reused:true};}
  throw Error('运行结果已存在，禁止覆盖: '+id);
 }
 fs.mkdirSync(root,{recursive:true});
 const staging=fs.mkdtempSync(path.join(root,'.run-'));
 const manifest={schemaVersion:1,runId:id,mode:'immutable-offline-research',canTrade:false,verifiedLive:false,pythonExecution:executed?.execution||null,files:inputs};
 try{
  for(const [name,content] of Object.entries(files))fs.writeFileSync(path.join(staging,name),content,{flag:'wx',mode:0o600});
  fs.writeFileSync(path.join(staging,'manifest.json'),json(manifest),{flag:'wx',mode:0o600});
  for(const name of [...Object.keys(files),'manifest.json']){
   const fd=fs.openSync(path.join(staging,name),'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  }
  fs.renameSync(staging,finalDir);
  const fd=fs.openSync(root,'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 }catch(err){fs.rmSync(staging,{recursive:true,force:true});throw err;}
 return {runId:id,directory:finalDir,manifest,gate:report.gate};
}
// Internal capture keeps the exact verified manifest/report available to the
// original writer without adding private report data to the default CLI/API.
function verifyArchive(directory,{replay=false}={}){
 const dir=safeDirectory(directory);
 if(!fs.statSync(dir).isDirectory())throw Error('运行目录无效');
 const manifest=readArchiveJson(path.join(dir,'manifest.json')).data;
 if(manifest.schemaVersion!==1||manifest.canTrade!==false||manifest.verifiedLive!==false||!/^[0-9a-f]{24}$/.test(manifest.runId))throw Error('运行清单无效');
 const expected=['history.json','snapshots.json','python-evidence.json','report.json'];
 if(!manifest.files||Object.keys(manifest.files).sort().join('|')!==expected.sort().join('|'))throw Error('运行文件清单不完整');
 const captured={};
 for(const name of expected){
  const f=path.join(dir,name);if(!fs.existsSync(f)||fs.lstatSync(f).isSymbolicLink()||!fs.statSync(f).isFile())throw Error('运行文件缺失或不是普通文件: '+name);
  const evidence=readArchiveJson(f),record=manifest.files[name];
  if(!record||record.bytes!==evidence.raw.length||record.sha256!==sha(evidence.raw))throw Error('运行文件校验失败: '+name);
  captured[name]=evidence.data;
 }
 const id=sha(json({schemaVersion:1,inputs:manifest.files,pythonScriptSha256:manifest.pythonExecution?.scriptSha256||null})).slice(0,24);
 if(id!==manifest.runId||path.basename(dir)!==id)throw Error('运行标识不匹配');
 const report=captured['report.json'],history=captured['history.json'];
 if(report.canTrade!==false||report.verifiedLive!==false||report.datasetFingerprint!==sha(JSON.stringify(history)))throw Error('报告与历史数据不一致');
 if(replay){
  const snapshots=captured['snapshots.json'],pythonEvidence=captured['python-evidence.json'];
  const regenerated=runUnifiedStrategyProject(history,{snapshots,pythonEvidence,pythonExecution:manifest.pythonExecution||undefined,splitDay:history.splitDay});
  if(json(regenerated)!==json(report))throw Error('报告无法从已归档输入确定性重放');
 }
 return {manifest,report,result:{verified:true,replayed:replay,runId:id,gate:report.gate,
  inputIdentity:{files:structuredClone(manifest.files),pythonExecutionPresent:manifest.pythonExecution!=null,pythonScriptSha256:manifest.pythonExecution?.scriptSha256??null}}};
}
function verifyBundle(directory,{replay=false,includeReport=false}={}){
 if(typeof includeReport!=='boolean')throw Error('完整归档报告读取选项必须为布尔值');
 const checked=verifyArchive(directory,{replay});
 return {...checked.result,...(includeReport?{report:checked.report}:{})};
}
module.exports={makeBundle,verifyBundle};
