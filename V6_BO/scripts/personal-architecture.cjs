'use strict';
// Use the existing dev-only TypeScript parser. The installer consumes exactly
// the same reachable local dependency graph, never a copy of the work tree.
const ts=require('typescript'),fs=require('node:fs'),path=require('node:path');
const {isBuiltin}=require('node:module');
const root=path.resolve(__dirname,'..');
// Never pull a retired subsystem into the installer simply by importing
// it from a shared quote, identity or strategy helper.
const retired=/^(?:src\/core\/(?:paper-|research-workspace-|research-job-|research-curl-|public-stock-financials\.|stock-measurements\.)|src\/strategy\/rule-comparison\.|public\/nova\/(?:terminal-workbench|linked-stock-chart|stock-chart-periods)\.)/;
const layer={
 'personal-pools':['personal-review','personal-evidence'],
 'personal-market':['personal-evidence'],'personal-evidence':[],
 'personal-daily-route':['personal-market','personal-delivery','personal-pools','personal-inbox','personal-daily-store','personal-daily-scheduler','personal-daily'],
 'personal-daily':['personal-daily-store','personal-steady','personal-risk','personal-review'],
 'personal-steady':['personal-daily-store','personal-risk'],
 'personal-risk':[], 'personal-review':['personal-daily-store'],
 'personal-daily-scheduler':['personal-daily-store'],
 'personal-inbox':['personal-daily-store'],
 'personal-daily-store':[], 'personal-delivery':['personal-daily-store','personal-risk'], 'personal-log':[], 'personal-news':[],
 'personal-quota':[], 'personal-shell':[]
};
function analyze(entries,base=root){
 const visited=new Set(),stack=[],errors=[],functions=new Map();
 function load(file){
  if(stack.includes(file)){errors.push('cycle '+[...stack.slice(stack.indexOf(file)),file].join(' -> '));return;}
  if(visited.has(file))return;
  visited.add(file);
  if(retired.test(file))errors.push('retired '+file);
  if(file.endsWith('.json'))return;
  const full=path.join(base,file),text=fs.readFileSync(full,'utf8');
  const ast=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
  if(ast.parseDiagnostics.length)errors.push('parse '+file);
  const name=path.basename(file,'.js'),personal=file.startsWith('src/server/personal-');
  const ui=file.startsWith('public/'),selection=file.startsWith('src/selection/'),owned=personal||selection||ui||file==='server.js';
  if(personal&&!Object.hasOwn(layer,name))errors.push('unclassified '+file);
  const max=file==='server.js'?1850:ui?600:450;
  if(owned&&(text.split('\n').length>max||Buffer.byteLength(text)>max*126))errors.push('size '+file);
  stack.push(file);
  function edge(spec){
   if(isBuiltin(spec)){
    if(ui||(selection||personal)&&/^(node:)?(net|tls|https?|http2|dgram)$/.test(spec))errors.push('transport '+file);
    return;
   }
   if(!spec.startsWith('.')){errors.push('external '+file+' '+spec);return;}
   let next;
   try{next=path.relative(base,require.resolve(path.resolve(path.dirname(full),spec)));}
   catch{errors.push('unresolved '+file+' '+spec);return;}
   if(next.startsWith('..')||ui!==next.startsWith('public/')){errors.push('boundary '+file+' '+next);return;}
   if(selection&&next.startsWith('src/server/')&&
      !['personal-news','personal-review','personal-risk','personal-steady','personal-daily-store','market-snapshot-runtime'].includes(path.basename(next,'.js')))
    errors.push('selection boundary '+file+' '+next);
   if(personal&&next.startsWith('src/server/personal-')&&!layer[name]?.includes(path.basename(next,'.js')))
    errors.push('layer '+file+' '+next);
   if(personal&&name!=='personal-risk'&&/risk-filter/.test(next))errors.push('risk '+file);
   if(personal&&name!=='personal-daily'&&
      /universe-scanner|scan-with-rationale|historical-indicators/.test(next))errors.push('evaluation '+file);
   load(next);
  }
  function visit(n){
   if(ts.isImportDeclaration(n)||ts.isExportDeclaration(n)&&n.moduleSpecifier)edge(n.moduleSpecifier.text);
   if(ts.isCallExpression(n)){
    const callee=n.expression.getText(ast);
    if(callee==='require'||callee==='import'){
     if(n.arguments.length===1&&ts.isStringLiteralLike(n.arguments[0]))edge(n.arguments[0].text);
     else errors.push('dynamic '+file+':'+n.getText(ast).slice(0,80));
    }
    if((selection||personal)&&(callee==='fetch'||callee==='setInterval'&&name!=='personal-daily-scheduler'))
     errors.push('side effect '+file+' '+callee);
   }
   if(owned&&ts.isFunctionLike(n)&&n.body){
    const body=n.body.getText(ast).replace(/\s+/g,' ');
    if(body.length>=280){
     const place=file+':'+(1+ast.getLineAndCharacterOfPosition(n.getStart()).line);
     if(functions.has(body))errors.push('duplicate '+functions.get(body)+' '+place);
     functions.set(body,place);
    }
   }
   ts.forEachChild(n,visit);
  }
  visit(ast);stack.pop();
 }
 entries.forEach(load);
 return {files:[...visited].sort(),errors};
}
function check(){
 const shell=require('../src/server/personal-shell');
 const result=analyze(['server.js','scripts/issue-owner-recovery.js','scripts/personal-opening.cjs','public/nova/home-layout.js','public/nova/app.js','public/sw.js']);
 for(const name of shell.files.filter(x=>/\.m?js$/.test(x)))
  if(!result.files.includes('public/'+name))result.errors.push('unused shell '+name);
 for(const file of result.files.filter(x=>x.startsWith('public/')))
  if(!shell.files.includes(file.slice(7)))result.errors.push('asset missing '+file);
 if(result.errors.length)throw Error(result.errors.join('\n'));
 return result.files;
}
module.exports={analyze,check};
if(require.main===module){
 const files=check();
 if(process.argv[2]==='--payload'){
  const assets=require('../src/server/personal-shell').files.map(f=>'public/'+f);
  const pinned=['scripts/exchange-roster.py','package.json','package-lock.json','strategies/a-share-strategy-pack.json',
   'strategies/PUBLIC_FACTOR_SOURCES_NOTICE.txt','config/personal-names-20261229.json.gz',
   'config/personal-archive-20261225.json.gz','config/research-calendar-2026.json',
   'config/research-calendar-2027.json','config/data-source-catalog.json','config/data-source-registry-2026.json'];
  process.stdout.write(JSON.stringify([...new Set([...files,...assets,...pinned])].sort()));
 }else console.log('FAYO · '+files.length+' reachable dependencies');
}
