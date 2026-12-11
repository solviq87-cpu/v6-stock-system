'use strict';
// Offline research projection. Reuses the existing auditor, never loads business
// modules or reads production archives. stdout is the only output destination.
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {audit}=require('../../scripts/audit-evidence-call-sites');
const catalog=require('./catalog.json');
const root=path.resolve(__dirname,'../../..');
const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024});
const head=git(['rev-parse','HEAD']).trim();
const assets=git(['ls-tree','-r','-l','-z','HEAD']).split('\0').filter(Boolean).map(x=>{
 const i=x.indexOf('\t'),[mode,type,blob,bytes]=x.slice(0,i).trim().split(/\s+/);
 return {file:x.slice(i+1),mode,type,blob,bytes:bytes==='-'?null:Number(bytes)};
});
const modules=assets.filter(a=>a.type==='blob'&&/^V6_BO\/src\/.*\.(?:js|cjs|mjs)$/.test(a.file));
const result=audit(root,{categories:{all:modules.map(a=>a.file.slice('V6_BO/src/'.length))}});
if(result.revision!==head||git(['rev-parse','HEAD']).trim()!==head)throw Error('HEAD changed');
const rows=result.categories[0].modules;
const byFile=new Map(rows.map(r=>[r.file,r]));
const category=file=>/\/(?:tests|fixtures)\//.test(file)?'verification':/\.github\/workflows\//.test(file)?'automation':/\/(?:config|strategies)\//.test(file)?'registry-or-config':/\/(?:data|archives|history)\//.test(file)?'tracked-data-or-history':/\/(?:docs|integration)\//.test(file)||/\.md$/.test(file)?'knowledge-or-skill':/\/public\//.test(file)?'ui-or-card':/\/scripts\//.test(file)?'tool-or-task':/\/src\//.test(file)?'source-capability':'other';
const candidates=catalog.map((c,i)=>{
 if(c.length!==11)throw Error('candidate fields missing');
 const [title,a,b,input,output,scenario,consumer,value,required,optional,validation]=c;
 const producers=[a,b].map(p=>{
  const row=byFile.get('V6_BO/src/'+p);if(!row)throw Error('Missing capability '+p);return row;
 });
 return {id:'CAP-FUSION-01.C'+String(i+1).padStart(2,'0'),title,input,output,scenario,consumer,value,required,optional,validation,producers,
 disposition:'复用原能力，候选组合待逐项验证',status:'执行中',runtime:'unknown',realizedValue:'unknown',formalIntegrationOwner:'C',canNotify:false,canTrade:false};
});
const mode=process.argv[2]||'summary';
if(mode==='assets'){
 console.log('file\tcategory\tgitBlob\tbytes\texistsInHead\truntime\trealizedValue');
 for(const a of assets)console.log([a.file,category(a.file),a.blob,a.bytes??'unknown',a.type==='blob', 'unknown','unknown'].join('\t'));
}else if(mode==='consumers'){
 console.log('producer\tblob\tstaticStatus\tserverReachable\tsourceConsumers\ttoolConsumers\ttestConsumers\truntime');
 for(const r of rows)console.log([r.file,r.blob,r.status,r.staticallyReachableFromServer,...['source','tool','test'].map(k=>r.references[k].join(';')),'unknown'].join('\t'));
}else if(mode==='candidates')console.log(JSON.stringify({revision:head,candidates},null,2));
else if(mode==='summary')console.log(JSON.stringify({revision:head,trackedAssets:assets.length,sourceModules:rows.length,
 categories:assets.reduce((o,a)=>(o[category(a.file)]=(o[category(a.file)]||0)+1,o),{}),
 auditor:{...result,categories:undefined},
 staticStatusCounts:rows.reduce((o,r)=>(o[r.status]=(o[r.status]||0)+1,o),{}),
 candidateCount:candidates.length,runtimeCertified:0,valueCertified:0,
 limitations:['文件级资产清单并非语义能力数量；未清点私有生产档案正文。','引用可能来自注释或条件分支；零字面消费者只作为复核候选，不证明闲置。','动态加载、HTTP、SSE、Python、DOM及跨文件数据消费不能从字面引用判全。','每项因子/指标/策略/模型的运行与实际价值仍需其原注册表及真实回执核签。']},null,2));
else throw Error('Use summary|assets|consumers|candidates');
