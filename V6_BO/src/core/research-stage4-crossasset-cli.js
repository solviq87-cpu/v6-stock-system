#!/usr/bin/env node
'use strict';
// Explicit local maintenance invocation, not a remote API or a scheduler.
// Reuses the original private research journal and bounded file reader.
const path=require('node:path');
const {readBoundedJsonEvidence}=require('./bounded-evidence-json');
const store=require('./research-workspace-store');
const R=require('./research-stage4-crossasset');
function main(args){
 const verb=args.shift(),values={};
 const supported={import:['--workspace','--input','--request-id'],review:['--workspace','--as-of'],'import-etf-monthly':['--workspace','--background-archive','--symbol','--earlier-month','--earlier-document','--later-month','--later-document','--request-id']};
 while(args.length){const key=args.shift(),value=args.shift();if(!supported[verb]?.includes(key)||values[key]!==undefined||typeof value!=='string')throw Error('研究导入或查看参数无效');values[key]=value;}
 const root=values['--workspace'];if(!root||!path.isAbsolute(root))throw Error('需要原私有研究工作区绝对路径');
 if(verb==='import'){
  if(values['--as-of']!==undefined||!values['--input']||!values['--request-id'])throw Error('import需要--input与--request-id；保存时间取实际服务端时间');
  const {data}=readBoundedJsonEvidence(values['--input'],{maxBytes:1024*1024,rejectPublic:true,localOnly:true});
  return R.importCrossAssetEvidence({workspaceRoot:root,input:data,requestId:values['--request-id'],now:Date.now(),beforeCommit:()=>true});
 }
 if(verb==='review'){
  if(values['--input']||values['--request-id'])throw Error('review只读，不接收导入文件');
  const asOf=values['--as-of']===undefined?Date.now():Number(values['--as-of']);
  return R.buildCrossAssetResearch({events:store.readEvents(root,{asOf}),asOf});
 }
 if(verb==='import-etf-monthly'){
  const input=R.etfMonthlyEvidenceFromArchive({backgroundRoot:values['--background-archive'],symbol:values['--symbol'],earlier:{month:values['--earlier-month'],documentId:values['--earlier-document']},later:{month:values['--later-month'],documentId:values['--later-document']},asOf:Date.now()});
  return R.importCrossAssetEvidence({workspaceRoot:root,input,requestId:values['--request-id'],now:Date.now(),beforeCommit:()=>true});
 }
 throw Error('需要import或review子命令；仅供有本机维护权限的显式调用');
}
if(require.main===module){try{process.stdout.write(JSON.stringify(main(process.argv.slice(2)))+'\n');}catch{process.stderr.write('跨资产研究导入/查看失败：请核对私有路径、证据合同、授权及只读回执。\n');process.exitCode=1;}}
module.exports={main};
