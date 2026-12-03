'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const helper=path.resolve(__dirname,'../../../../V6_BO/tests/helpers/stock-observation-authority-wire.cjs');
if(process.argv.length!==4)throw Error('Pass the baseline and candidate checkout directories');
const output={node:process.version,fixture:'isolated public response bytes, original Node worker, private research filesystem; no original credentials, provider traffic, account or notifications',runs:[]};
for(const checkout of process.argv.slice(2).map(value=>path.resolve(value))){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-wire-evidence-')),mirror=path.join(dir,'source'),tempHelper=path.join(mirror,'tests/helpers/wire.cjs');
 try{
  fs.mkdirSync(path.dirname(tempHelper),{recursive:true});fs.copyFileSync(helper,tempHelper);fs.symlinkSync(path.join(checkout,'V6_BO/src'),path.join(mirror,'src'),'dir');
  const script=`
   const fs=require('node:fs'),path=require('node:path'),file=process.argv[3],job=require(file),real=job.runStockObservationJob;
   job.runStockObservationJob=async (payload,options,...rest)=>{
    const result=await real(payload,options,...rest);
    const root=path.dirname(options.observationRoot),files=fs.existsSync(root)?fs.readdirSync(root,{recursive:true}):[];
    const published=files.filter(x=>/\\.(?:json|bin)$/.test(x));
    console.log(JSON.stringify({scenario:path.basename(root),ok:result.ok,code:result.code??null,status:result.httpStatus??null,
     acknowledgedWorkspace:result.result?.workspace?.status??null,observationFiles:published.filter(x=>x.startsWith('observation'+path.sep)).length,
     workspaceFiles:published.filter(x=>x.startsWith('workspace'+path.sep)).length,sectorFiles:published.filter(x=>x.startsWith('sectors'+path.sep)).length,totalPrivateFiles:published.length}));
    return result;
   };
   require(process.argv[1]).exercise(process.argv[2]).catch(e=>{console.error(e.message);process.exitCode=1;});
  `;
  const run=spawnSync(process.execPath,['--require',tempHelper,'-e',script,tempHelper,dir,path.join(checkout,'V6_BO/src/server/stock-observation-job.js')],{env:{...process.env,FAYO_TEST_STOCK_WIRE:path.join(dir,'transport')},timeout:30000,encoding:'utf8'});
  const sha=spawnSync('git',['-C',checkout,'rev-parse','HEAD'],{encoding:'utf8'}).stdout.trim();
  output.runs.push({sha,exitCode:run.status,scenarios:run.stdout.trim().split('\n').filter(Boolean).map(JSON.parse)});
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
console.log(JSON.stringify(output,null,2));
