'use strict';
// Inspect Git blobs without executing the files being scanned. Reports contain locations
// and categories only, including when a raw credential is detected.
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const {isBuiltin} = require('node:module');
const ts = require('../../V6_BO/node_modules/typescript');
const {git,hash,resolve} = require('./impact.cjs');

const runtime = /^(?:V6_BO\/(?:server|em|cloud)\.js|(?:V6_BO\/(?:src|public|server|strategies)|V6_WEB\/src|ashare-strategy-lab\/src)\/.*\.(?:[cm]?[jt]sx?|html))$/;
const manifest = /(?:^|\/)(?:package\.json|requirements[^/]*\.txt)$/;
function tree(root, ref) {
  const files = new Map();
  for (const entry of git(root,'ls-tree','-rz',ref).split('\0')) {
    if (!entry) continue;
    const tab = entry.indexOf('\t');
    const [mode,,id] = entry.slice(0,tab).split(' ');
    files.set(entry.slice(tab+1),mode.startsWith('100') ? id : null);
  }
  return files;
}

// Bound peak memory to a small group of changed files, even for large PRs.
function blobs(root, ids) {
  const bytes = cp.execFileSync('git',['cat-file','--batch'],{
    cwd:root,input:ids.join('\n')+'\n',maxBuffer:64*1024*1024,stdio:['pipe','pipe','pipe']
  });
  let offset=0;
  return ids.map(id=>{
    const end=bytes.indexOf(10,offset);
    const [actual,kind,size]=bytes.toString('ascii',offset,end).split(' ');
    if(actual!==id||kind!=='blob'||!/^\d+$/.test(size)) throw Error('missing debt input');
    offset=end+1+Number(size);
    if(bytes[offset]!==10) throw Error('incomplete debt input');
    const text=bytes.toString('utf8',end+1,offset);
    offset++;
    return text;
  });
}

function inspect(file,text,files,retired) {
  const findings=[];
  if(file.endsWith('.html')){
    // Inline script locations refer to the original page, not a rebuilt bundle.
    for(const match of text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)){
      if(!match[1].trim())continue;
      const start=match.index+match[0].indexOf('>')+1;
      const offset=text.slice(0,start).split('\n').length-1;
      const inline=inspect(file+'.js',match[1],files,retired);
      for(const f of inline.findings)findings.push({...f,line:f.line+offset});
    }
    return {lines:text.split('\n').length,findings};
  }
  const sf=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true);
  const add=(rule,node,key)=>findings.push({
    rule,line:sf.getLineAndCharacterOfPosition(node.getStart(sf)).line+1,key:hash(key)
  });
  const bodies=new Set();
  function dependency(node) {
    if(!node||!ts.isStringLiteralLike(node))return;
    const spec=node.text;
    if(spec.startsWith('/')&&file.startsWith('V6_BO/public/')){
      if(!files.has('V6_BO/public'+spec.split(/[?#]/)[0]))add('unresolved-public-import',node,spec);
    }else if(spec.startsWith('.')){
      if(!resolve(file,spec,files))add('unresolved-relative-import',node,spec);
    }else if(!isBuiltin(spec))add('external-import',node,spec);
  }
  function visit(n){
    if(ts.isImportDeclaration(n)||ts.isExportDeclaration(n))dependency(n.moduleSpecifier);
    if(ts.isFunctionLike(n)&&n.body&&ts.isBlock(n.body)&&n.body.end-n.body.pos>=200){
      const key=hash(n.body.getText(sf));
      if(bodies.has(key))add('duplicate-function-body',n,key);
      bodies.add(key);
    }
    if(ts.isCallExpression(n)){
      const callee=n.expression.getText(sf);
      if(callee==='require'||callee==='import')dependency(n.arguments[0]);
      if(/^console\.(?:log|info|warn|error|debug|trace)$/.test(callee)){
        for(const arg of n.arguments){
          if((ts.isIdentifier(arg)||ts.isPropertyAccessExpression(arg)||
              ts.isElementAccessExpression(arg)&&ts.isStringLiteralLike(arg.argumentExpression))&&
             /(?:^|\.|\[['"])(?:password|passwd|authorization|cookie|token|accessToken|refreshToken|secret|sharecode|apiKey)(?:['"]\])?$/i.test(arg.getText(sf)))
            add('raw-credential-log',arg,arg.getText(sf));
        }
      }
      // Contract lists and explicit rejection checks are legitimate consumers.
      if(/(?:^|\.)(?:fetch|request|api|get|post|put|send|callApi)$/i.test(callee))for(const arg of n.arguments){
        if(ts.isStringLiteralLike(arg)&&retired(arg.text.split(/[?#]/)[0]))add('retired-route-call',arg,arg.text);
      }
    }
    ts.forEachChild(n,visit);
  }
  visit(sf);
  return {lines:sf.getLineStarts().length,findings};
}

function delta(file,before,after) {
  const prior=new Map(),result=[];
  for(const {rule,key} of before.findings){
    const id=rule+key;
    prior.set(id,(prior.get(id)||0)+1);
  }
  for(const {rule,line,key} of after.findings){
    const id=rule+key;
    if(prior.get(id))prior.set(id,prior.get(id)-1);
    else result.push({file,rule,line});
  }
  if(after.lines>1000&&after.lines>before.lines)
    result.push({file,rule:'large-module-growth',growth:after.lines-before.lines});
  return result;
}

function audit(root,base,head,retired) {
  if(![base,head].every(s=>/^[a-f0-9]{40}$/.test(s)))throw Error('explicit debt revisions required');
  const prior=tree(root,base),current=tree(root,head);
  const changed=[...current.keys()].filter(f=>current.get(f)&&prior.get(f)!==current.get(f));
  const review=changed.filter(f=>manifest.test(f)).map(file=>({file,rule:'dependency-manifest'}));
  const sources=changed.filter(f=>runtime.test(f));
  const empty={lines:0,findings:[]};
  for(let i=0;i<sources.length;i+=12){
    const batch=sources.slice(i,i+12);
    const ids=[...new Set(batch.flatMap(f=>[prior.get(f),current.get(f)]).filter(Boolean))];
    const texts=blobs(root,ids);
    for(const f of batch){
      const scan=tree=>inspect(f,texts[ids.indexOf(tree.get(f))],tree,retired);
      review.push(...delta(f,prior.get(f)?scan(prior):empty,scan(current)));
    }
  }
  return {base,head,scanned:sources.length,review,blocked:review.some(r=>r.rule==='raw-credential-log')};
}

async function main(){
  const root=path.resolve(__dirname,'../..');
  const head=git(root,'rev-parse','HEAD').trim();
  const base=process.argv[2]||JSON.parse(fs.readFileSync(path.join(process.env.RUNNER_TEMP,'fayo-smart-ci/plan.json'))).baseSha;
  const {retiredOwnerRoute}=await import('../../V6_BO/public/nova/muse-wiring-permissions.mjs');
  const report=audit(root,base,head,retiredOwnerRoute);
  const output=JSON.stringify(report,null,2)+'\n';
  if(process.env.RUNNER_TEMP)fs.writeFileSync(path.join(process.env.RUNNER_TEMP,'fayo-smart-ci/debt.json'),output);
  else process.stdout.write(output);
  console.error('Incremental debt review: %d sources, %d findings',report.scanned,report.review.length);
  if(report.blocked){
    for(const r of report.review)if(r.rule==='raw-credential-log')console.error('%s:%d raw-credential-log',JSON.stringify(r.file),r.line);
    throw Error('raw-credential-log');
  }
}
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={audit,inspect,delta};
