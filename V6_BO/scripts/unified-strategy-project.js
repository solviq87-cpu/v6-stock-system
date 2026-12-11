'use strict';
const {readBoundedJsonEvidence}=require('../src/core/bounded-evidence-json');
// Reject oversized or changed evidence before JSON parsing and registration.
const readPayload=file=>readBoundedJsonEvidence(file,{maxBytes:30*1024*1024,limitName:'30MiB'}).data;
function parseArgs(argv){
 const positional=[];let script=null,experimentPath=null,readOnly=false;
 for(let i=0;i<argv.length;i++){
  const arg=argv[i];
  if(arg==='--python-native-script'){
   if(script!==null||!argv[i+1]||argv[i+1].startsWith('--'))throw Error('Python原生脚本参数无效');
   script=argv[++i];
  }else if(arg==='--experiment-config'){
   if(experimentPath!==null||!argv[i+1]||argv[i+1].startsWith('--'))throw Error('实验配置参数无效');
   experimentPath=argv[++i];
  }else if(arg==='--read-experiment'){
   if(readOnly)throw Error('重复只读实验选项');readOnly=true;
  }else if(arg.startsWith('--'))throw Error('未知参数: '+arg);
  else positional.push(arg);
 }
 if(readOnly){
  if(!experimentPath||script||positional.length)throw Error('只读实验仅接受 --read-experiment --experiment-config private-experiment.json，不运行历史或脚本');
  return {script:null,experimentPath,readOnly:true};
 }
 if(positional.length<1||positional.length>3)throw Error('用法: node scripts/unified-strategy-project.js history.json [snapshots.json] [python-evidence.json] [--python-native-script /absolute/trusted.py] [--experiment-config private-experiment.json]；只读使用 --read-experiment --experiment-config private-experiment.json');
 if(script&&positional.length===3)throw Error('Python原生脚本与外部证据文件不能混用');
 if(script&&experimentPath)throw Error('登记实验仅接受已冻结的Python证据；外部脚本须先完成实验预算与登记接线');
 return {historyPath:positional[0],snapshotsPath:positional[1],evidencePath:positional[2],script,...(experimentPath?{experimentPath}:{})};
}
if(require.main===module){
 try{
  const args=parseArgs(process.argv.slice(2));
  const experiment=args.experimentPath?readBoundedJsonEvidence(args.experimentPath,{maxBytes:65536}).data:undefined;
  let result;
  if(args.readOnly){
   result=require('../src/core/native-strategy-experiment-view').readExperimentConfig(experiment);
  }else{
  const history=readPayload(args.historyPath);
  const snapshots=args.snapshotsPath?readPayload(args.snapshotsPath):{};
  const executed=args.script?require('../src/core/python-native-bridge').executePythonNative(history,{script:args.script}):null;
  const pythonEvidence=executed?executed.evidence:(args.evidencePath?readPayload(args.evidencePath):{});
  result=require('../src/core/unified-strategy-project').runUnifiedStrategyProject(history,{snapshots,pythonEvidence,pythonExecution:executed?.execution,splitDay:history.splitDay,...(args.experimentPath?{experiment}:{})});
  }
  process.stdout.write(JSON.stringify(result,null,2)+'\n');
 }catch(err){console.error(err.stack||err.message);process.exitCode=1;}
}
module.exports={parseArgs};
