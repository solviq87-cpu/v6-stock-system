#!/usr/bin/env node
'use strict';
// Static evidence inventory only. No module is loaded, no data source is
// contacted, and no literal reference is accepted as proof of execution.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const MAX_FILE=8*1024*1024,MAX_TOTAL=256*1024*1024,MAX_FILES=20000;
const CATEGORY_MODULES=Object.freeze({
 dataAuthenticity:['core/market-data-evidence.js','core/market-evidence-quality.js','core/data-source-readiness-audit.js','core/multi-source-price-consensus.js'],
 quoteIntegrity:['core/quote-observation-view.js','core/quote-source-window-quality.js'],
 strategyEffect:['strategy/research36.js','core/research-validation-suite.js','core/strategy-evidence-replay.js'],
 marketSector:['core/market-sector-stock-linkage.js','strategy/market-sector-pattern-linkage.js'],
 selection:['strategy/candidate-rationale.js','core/research-decision-review.js','core/recommendation-evidence-review.js'],
 patternRepair:['strategy/a-share-patterns.js','strategy/pattern-outcome-study.js'],
 participationRisk:['core/participation-plan.js','core/participation-plan-replay.js'],
 pushEffect:['core/production-signal-journal.js','core/investment-assistant-message.js','core/pushed-outcome-review.js'],
 learning:['core/fayo-model-evidence-audit.js','core/model-forward-evaluation.js','core/factor-model-comparison.js'],
 engineering:['core/research-evidence-bundle.js','core/unified-run-audit.js','core/runtime-acceptance.js']
});
const codeFile=p=>/^V6_BO\/(?:src\/|scripts\/|tests\/|[^/]+$)/.test(p)&&/\.(?:js|cjs|mjs|ts|tsx|jsx)$/.test(p)&&!p.includes('/node_modules/');
// E1 lexical gap inventory. Never emit source snippets or archive contents.
const GAP_PATTERNS=Object.freeze({
 pending:/待核验|待验证|待确认|pending[-_]?(?:verification|evidence)|not[-_]verified|verification[-_]pending/i,
 missing:/证据不足|缺少证据|数据缺失|证据缺失|缺乏证据|missing[-_]?(?:evidence|data)|insufficient[-_](?:evidence|data|independent[-_]groups)|no[-_]admissible[-_]evidence/i,
 unknown:/未知|\bunknown\b|无法确认|不可核验|unverified|not[-_]attested/i,
 stale:/过期|失效|撤回|\bstale\b|\bexpired\b|\binvalidated\b|\bretracted\b|\bsuperseded\b/i,
 conflict:/冲突|矛盾|伪多源|同源|\bconflict(?:ing)?\b|contradictory[-_]values|upstream[-_]mismatch/i
});
const MAX_GAP_ROWS=20000;
const gapFile=p=>p.startsWith('V6_BO/')&&!/(?:^|\/)(?:node_modules|\.git|dist|build|coverage|vendor|data|archives|fixtures|\.venv)(?:\/|$)/.test(p)&&
 /\.(?:js|cjs|mjs|ts|tsx|jsx|py|html|htm|vue|svelte|json|yaml|yml)$/.test(p);
function gapMarkers(source,{limit=MAX_GAP_ROWS}={}){
 if(typeof source!=='string'||!Number.isSafeInteger(limit)||limit<0||limit>MAX_GAP_ROWS)throw Error('invalid gap inventory input');
 const counts=Object.fromEntries(Object.keys(GAP_PATTERNS).map(k=>[k,0])),rows=[];
 let omitted=0,line=0;
 for(const value of source.split(/\r?\n/)){
  line++;
  const categories=Object.entries(GAP_PATTERNS).filter(([,p])=>p.test(value)).map(([k])=>k);
  for(const category of categories)counts[category]++;
  if(categories.length){
   if(rows.length<limit)rows.push({line,categories});
   else omitted++;
  }
 }
 return {rows,counts,omitted};
}
const kind=p=>p.startsWith('V6_BO/tests/')?'test':p.startsWith('V6_BO/scripts/')?'tool':'source';
const git=(root,args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:8*1024*1024,timeout:15000});
function literalRefs(source){
 const refs=new Set();
 const pattern=/(?:\brequire(?:\.resolve)?\s*\(\s*|\bimport\s*\(\s*|\bfrom\s+|\bimport\s+)(['"])(\.{1,2}\/[^'"\r\n\\]+)\1/g;
 for(const match of source.matchAll(pattern))refs.add(match[2]);
 return [...refs];
}
function audit(root,{categories=CATEGORY_MODULES,includeGapInventory=false}={}){
 const base=fs.realpathSync(root),revision=git(base,['rev-parse','HEAD']).trim(),format=git(base,['rev-parse','--show-object-format']).trim();
 if(!/^[a-f0-9]{40,64}$/.test(revision)||!['sha1','sha256'].includes(format))throw Error('无法绑定Git版本');
 const records=git(base,['ls-tree','-r','-z','HEAD','--','V6_BO']).split('\0').filter(Boolean).map(line=>{
  const i=line.indexOf('\t'),[mode,type,sha]=line.slice(0,i).split(' ');return {mode,type,sha,file:line.slice(i+1)};
 }).filter(r=>r.type==='blob'&&(includeGapInventory?(codeFile(r.file)||gapFile(r.file)):codeFile(r.file)));
 if(records.length>MAX_FILES)throw Error('源码数量超过审计上限');
 const tracked=new Map(records.map(r=>[r.file,r])),edges=new Map(),skips=[];let bytes=0,scanned=0,unresolved=0;
 const gapRows=[],gapFiles=[],gapCounts=Object.fromEntries(Object.keys(GAP_PATTERNS).map(k=>[k,0]));let omittedGapRows=0;
 for(const r of records){
  try{
   const file=path.resolve(base,r.file),real=fs.realpathSync(file),st=fs.lstatSync(file);
   if(!['100644','100755'].includes(r.mode)||real!==file||!real.startsWith(base+path.sep)||!st.isFile()||st.size>MAX_FILE)throw Error('unsupported-file');
   if(bytes+st.size>MAX_TOTAL)throw Error('byte-budget');
   const raw=fs.readFileSync(file);bytes+=raw.length;
   const hash=crypto.createHash(format).update('blob '+raw.length+'\0').update(raw).digest('hex');
   if(hash!==r.sha)throw Error('working-tree-does-not-match-head');
   const source=raw.toString('utf8');if(!Buffer.from(source).equals(raw))throw Error('invalid-utf8');
   if(includeGapInventory){
    const result=gapMarkers(source,{limit:MAX_GAP_ROWS-gapRows.length});
    for(const [k,n] of Object.entries(result.counts))gapCounts[k]+=n;
    omittedGapRows+=result.omitted;
    gapFiles.push({file:r.file,blob:r.sha,kind:kind(r.file),bytes:raw.length,counts:result.counts,omitted:result.omitted});
    gapRows.push(...result.rows.map(row=>({file:r.file,blob:r.sha,kind:kind(r.file),...row})));
   }
   const targets=new Set();
   for(const ref of literalRefs(source)){
    const stem=path.posix.normalize(path.posix.join(path.posix.dirname(r.file),ref));
    const target=[stem,...['.js','.cjs','.mjs','.ts','.tsx','.jsx'].map(ext=>stem+ext),...['.js','.cjs','.mjs','.ts'].map(ext=>stem+'/index'+ext)].find(p=>tracked.has(p));
    if(target)targets.add(target);else unresolved++;
   }
   edges.set(r.file,[...targets]);scanned++;
  }catch(error){skips.push({file:r.file,reason:['unsupported-file','byte-budget','working-tree-does-not-match-head','invalid-utf8'].includes(error.message)?error.message:'file-unreadable'});}
 }
 const reachable=new Set(),todo=edges.has('V6_BO/server.js')?['V6_BO/server.js']:[];
 while(todo.length){const f=todo.pop();if(reachable.has(f)||!edges.has(f))continue;reachable.add(f);for(const target of edges.get(f))if(!reachable.has(target))todo.push(target);}
 const reverse=new Map();for(const [from,targets] of edges)for(const to of targets){if(!reverse.has(to))reverse.set(to,[]);reverse.get(to).push(from);}
 const rows=Object.entries(categories).map(([id,modules])=>({id,modules:modules.map(module=>{
  const file='V6_BO/src/'+module,refs=(reverse.get(file)||[]).filter(p=>p!==file).sort();
  const references=Object.fromEntries(['source','tool','test'].map(k=>[k,refs.filter(p=>kind(p)===k)]));
  const status=!tracked.has(file)?'not-in-head':!edges.has(file)?'not-scanned':references.source.length||references.tool.length?'literal-source-or-tool-reference':references.test.length?'test-reference-only':'no-literal-reference-found';
  return {file,blob:tracked.get(file)?.sha??null,status,staticallyReachableFromServer:reachable.has(file),references};
 })}));
 const current=git(base,['rev-parse','HEAD']).trim();if(current!==revision)throw Error('扫描中Git HEAD变化');
 return {schemaVersion:1,mode:'static-evidence-call-site-audit',revision,trackedCodeFiles:records.length,scannedCodeFiles:scanned,skippedCodeFiles:skips.length,skips,bytesScanned:bytes,unresolvedLiteralRefs:unresolved,serverReachableFiles:reachable.size,categories:rows,
  ...(includeGapInventory?{gapInventory:{mode:'lexical-candidates-not-semantic-findings',revision,files:gapFiles,rows:gapRows,counts:gapCounts,omittedRows:omittedGapRows,skippedFiles:skips,complete:skips.length===0&&omittedGapRows===0,actualRuntimeCoverage:null}}:{}),
  staticCoverageComplete:skips.length===0,actualRuntimeCoverage:null,unusedModulesCertified:false,independentStrategyEffectVerified:false,canTrade:false,canNotify:false,
  limitations:['仅统计源码中的相对路径字面引用，可能匹配注释、示例或不可达分支；不解释动态加载、条件执行、别名、浏览器资源或Python调用。','无字面引用不等于未使用，存在路径不等于已运行；真实服务调用回执另验。']};
}
if(require.main===module){try{if(process.argv.length>3||process.argv[2]!==undefined&&process.argv[2]!=='--e1-gaps')throw Error('本命令仅使用当前工程Git目录，可选 --e1-gaps');console.log(JSON.stringify(audit(path.resolve(__dirname,'../..'),{includeGapInventory:process.argv[2]==='--e1-gaps'}),null,2));}catch(e){console.error('静态证据核查失败：'+e.message);process.exitCode=1;}}
module.exports={audit,literalRefs,CATEGORY_MODULES,gapMarkers};
