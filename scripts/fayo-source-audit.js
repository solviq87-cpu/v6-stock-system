'use strict';
// Offline metadata-only inventory of a checked-out Git tree. Never executes tracked code.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync,spawnSync}=require('node:child_process');
const jsExt=/\.(?:[cm]?js|jsx|[cm]?ts|tsx)$/i,pyExt=/\.pyw?$/i;
const git=(root,args)=>execFileSync('git',['-C',root,...args],{maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']});
const safeRel=(root,full)=>{const rel=path.relative(root,full);return !!rel&&!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep);};
function parseTree(raw){
 const entries=[],seen=new Set();
 for(const item of raw.toString('utf8').split('\0').filter(Boolean)){
  const tab=item.indexOf('\t'),file=item.slice(tab+1),m=/^([0-7]{6}) (blob|commit) ([0-9a-f]{40,64})\s+(\d+|-)$/.exec(item.slice(0,tab));
  if(tab<0||!m||!file||file.includes('\uFFFD')||path.posix.isAbsolute(file)||file.split('/').some(x=>!x||x==='.'||x==='..')||seen.has(file))throw Error('invalid Git tree entry');
  seen.add(file);entries.push({path:file,mode:m[1],type:m[2],blobSha:m[3],gitBytes:m[4]==='-'?null:Number(m[4])});
 }
 return entries;
}
function blobId(bytes,format='sha1'){
 return crypto.createHash(format).update('blob '+bytes.length+'\0').update(bytes).digest('hex');
}
function classify(file){
 if(/^(archive\/)|(?:^|\/)(?:docs|integration|legacy_sources|third_party|fixtures|dist)(?:\/|$)/.test(file))return 'historical-generated-or-fixture';
 if(/(?:^|\/)tests?(?:\/|$)|\.test\.[^.]+$/.test(file))return 'test';
 if(/^(?:V6_BO\/src\/|V6_BO\/server\.js$|V6_WEB\/src\/|V6_BO\/public\/nova\/)/.test(file))return 'active-core';
 return 'other-tracked';
}
function resolveLocal(from,spec,known){
 if(typeof spec!=='string'||!/^\.{1,2}\//.test(spec))return null;
 const base=path.posix.normalize(path.posix.join(path.posix.dirname(from),spec));
 if(base==='..'||base.startsWith('../')||path.posix.isAbsolute(base))return null;
 const alternatives=[base,...['.js','.mjs','.cjs','.ts','.tsx','.jsx','.json'].map(x=>base+x),...['index.js','index.mjs','index.cjs','index.ts','index.tsx','index.json'].map(x=>base+'/'+x)];
 return alternatives.find(x=>known.has(x))||null;
}
function scanJs(ts,file,source,known){
 const sf=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
 const diagnostics=sf.parseDiagnostics.map(d=>{const pos=sf.getLineAndCharacterOfPosition(d.start??0);return {code:d.code,line:pos.line+1,column:pos.character+1};});
 const deps=[],calls=[],aliases=new Map();let callCount=0,unresolvedRelative=0,dynamicModuleSites=0;
 const line=node=>sf.getLineAndCharacterOfPosition(node.getStart(sf)).line+1;
 const literal=n=>n&&(ts.isStringLiteral(n)||ts.isNoSubstitutionTemplateLiteral(n))?n.text:null;
 const alias=(id,target)=>{if(!id||!target)return;const old=aliases.get(id);aliases.set(id,old===undefined?target:old===target?target:null);};
 function edge(spec,node,kind){
  if(spec===null){dynamicModuleSites++;return null;}
  if(!/^\.{1,2}\//.test(spec))return null;
  const to=resolveLocal(file,spec,known);
  if(to)deps.push({from:file,to,line:line(node),kind});else unresolvedRelative++;
  return to;
 }
 const requireCall=n=>n&&ts.isCallExpression(n)&&ts.isIdentifier(n.expression)&&n.expression.text==='require';
 const stack=[sf];
 while(stack.length){
  const node=stack.pop();
  if(ts.isImportDeclaration(node)||ts.isExportDeclaration(node)){
   if(node.moduleSpecifier){
    const target=edge(literal(node.moduleSpecifier),node,ts.isImportDeclaration(node)?'import':'re-export');
    if(ts.isImportDeclaration(node)&&target&&node.importClause){
     const c=node.importClause;if(c.name)alias(c.name.text,target);
     if(c.namedBindings){if(ts.isNamespaceImport(c.namedBindings))alias(c.namedBindings.name.text,target);
      else for(const el of c.namedBindings.elements)alias(el.name.text,target);}
    }
   }
  }else if(ts.isImportEqualsDeclaration(node)&&ts.isExternalModuleReference(node.moduleReference)){
   alias(node.name.text,edge(literal(node.moduleReference.expression),node,'import-equals'));
  }
  if(ts.isVariableDeclaration(node)&&requireCall(node.initializer)){
   const target=resolveLocal(file,literal(node.initializer.arguments[0]),known);
   if(ts.isIdentifier(node.name))alias(node.name.text,target);
   else if(ts.isObjectBindingPattern(node.name))for(const el of node.name.elements)if(ts.isIdentifier(el.name))alias(el.name.text,target);
  }
  if(ts.isCallExpression(node)){
   callCount++;
   if(requireCall(node)||node.expression.kind===ts.SyntaxKind.ImportKeyword)edge(literal(node.arguments[0]),node,requireCall(node)?'require':'dynamic-import-literal');
   else calls.push(node);
  }
  ts.forEachChild(node,child=>{stack.push(child);});
 }
 // Binding-based candidates only: lexical shadowing, indirect dispatch and runtime
 // reachability are NOT certified by this syntax index.
 for(const node of calls){
  const expr=node.expression;
  const name=ts.isIdentifier(expr)?expr.text:ts.isPropertyAccessExpression(expr)&&ts.isIdentifier(expr.expression)?expr.expression.text:null;
  const to=name&&aliases.get(name);
  if(to)deps.push({from:file,to,line:line(node),kind:'binding-call-candidate'});
 }
 return {status:diagnostics.length?'syntax-findings':'parsed',diagnostics,deps,callCount,unresolvedRelative,dynamicModuleSites};
}
const pythonSource=[
 'import ast,json,sys,tokenize,pathlib',
 'files=json.load(sys.stdin); result=[]',
 'for file in files:',
 '    try:',
 '        with tokenize.open(file) as stream: tree=ast.parse(stream.read(),filename=file)',
 '        rows=[]; calls=0',
 '        for node in ast.walk(tree):',
 '            if isinstance(node,ast.Call): calls+=1',
 '            elif isinstance(node,ast.Import):',
 '                rows.extend({"module":x.name,"level":0,"line":node.lineno} for x in node.names)',
 '            elif isinstance(node,ast.ImportFrom):',
 '                if node.module: rows.append({"module":node.module,"level":node.level,"line":node.lineno})',
 '                else: rows.extend({"module":x.name,"level":node.level,"line":node.lineno} for x in node.names)',
 '        result.append({"path":file,"status":"parsed","imports":rows,"callCount":calls})',
 '    except (SyntaxError,UnicodeError) as exc:',
 '        result.append({"path":file,"status":"syntax-findings","diagnostics":[{"code":type(exc).__name__,"line":getattr(exc,"lineno",None),"column":getattr(exc,"offset",None)}]})',
 '    except Exception as exc:',
 '        result.append({"path":file,"status":"tool-error","diagnostics":[{"code":type(exc).__name__}]})',
 'json.dump(result,sys.stdout,ensure_ascii=True)'
].join('\n');
function scanPython(root,files,known,python){
 if(!files.length)return new Map();
 const proc=spawnSync(python,['-I','-c',pythonSource],{cwd:root,input:JSON.stringify(files),encoding:'utf8',maxBuffer:32*1024*1024,timeout:120000});
 if(proc.error||proc.status!==0)throw Error('Python AST scan failed');
 const rows=JSON.parse(proc.stdout),out=new Map();
 for(const row of rows){
  const deps=[];let unresolvedRelative=0;
  for(const i of row.imports||[]){
   const parts=i.module.split('.').join('/');
   const base=i.level?path.posix.normalize(path.posix.join(path.posix.dirname(row.path),...Array(i.level-1).fill('..'),parts)):parts;
   const candidates=[base+'.py',base+'/__init__.py'];
   if(!i.level){const project=row.path.split('/')[0];candidates.push(project+'/'+base+'.py',project+'/'+base+'/__init__.py');}
   const to=candidates.find(x=>known.has(x));if(to)deps.push({from:row.path,to,line:i.line,kind:'python-import-candidate'});else if(i.level)unresolvedRelative++;
  }
  out.set(row.path,{status:row.status,diagnostics:row.diagnostics||[],deps,callCount:row.callCount??null,unresolvedRelative,dynamicModuleSites:null});
 }
 if(out.size!==files.length||files.some(f=>!out.has(f)))throw Error('incomplete Python AST receipt');
 return out;
}
function readReviews(root,file,known){
 const result=new Map();if(!known.has(file))return result;
 const rows=JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
 if(!Array.isArray(rows))throw Error('invalid review register');
 for(const row of rows){
  if(!known.has(row.path)||result.has(row.path)||!/^[a-f0-9]{40,64}$/.test(row.blobSha)||row.status!=='targeted-logic-review'||!Array.isArray(row.findingIds)||row.findingIds.some(x=>typeof x!=='string'||!/^[A-Z0-9-]{1,80}$/.test(x)))throw Error('invalid review row');
  result.set(row.path,row);
 }
 return result;
}
function audit({root,out,expectedSha,ts,python='python3',reviewFile='V6_BO/docs/validation/fayo-deep-audit-20261201/SOURCE_REVIEW_INDEX.json'}){
 root=fs.realpathSync(root);out=path.resolve(out);
 if(out===root||safeRel(root,out))throw Error('audit reports must be outside the checkout');
 const commit=git(root,['rev-parse','HEAD']).toString().trim();
 if(expectedSha!==commit)throw Error('checkout SHA does not match expected SHA');
 const treeSha=git(root,['rev-parse','HEAD^{tree}']).toString().trim(),format=git(root,['rev-parse','--show-object-format']).toString().trim();
 if(!['sha1','sha256'].includes(format))throw Error('unsupported Git object format');
 const entries=parseTree(git(root,['ls-tree','-r','-z','-l','--full-tree',commit])),known=new Set(entries.filter(x=>x.type==='blob').map(x=>x.path));
 if(!entries.length)throw Error('empty Git tree');
 fs.mkdirSync(out,{mode:0o700});
 const manifest=[],deps=[],findings=[],pyFiles=[];
 for(const row of entries){
  const rec={...row,scope:classify(row.path),integrity:'unverified',staticStatus:'not-checked-file-type',logicStatus:'unrecorded',findingIds:[],callCount:null,unresolvedRelative:null,dynamicModuleSites:null};
  manifest.push(rec);
  try{
   const full=path.resolve(root,row.path);
   if(!safeRel(root,full)||row.type!=='blob')throw Error('unsupported-entry');
   const parent=fs.realpathSync(path.dirname(full));
   if(parent!==root&&!safeRel(root,parent)||parent!==path.dirname(full))throw Error('unexpected-parent');
   const stat=fs.lstatSync(full);
   const bytes=row.mode==='120000'&&stat.isSymbolicLink()?fs.readlinkSync(full,{encoding:'buffer'}):row.mode!=='120000'&&stat.isFile()?fs.readFileSync(full):null;
   if(!bytes||bytes.length!==row.gitBytes||blobId(bytes,format)!==row.blobSha)throw Error('blob-mismatch');
   if(row.mode!=='120000'&&process.platform!=='win32'&&Boolean(stat.mode&0o111)!==(row.mode==='100755'))throw Error('mode-mismatch');
   rec.integrity='matched';
   if(row.mode==='120000'){rec.staticStatus='not-checked-symlink';continue;}
   if(jsExt.test(row.path)){
    const s=scanJs(ts,row.path,bytes.toString('utf8'),known);apply(rec,s);
   }else if(pyExt.test(row.path)){pyFiles.push(row.path);rec.staticStatus='pending-python';}
   else if(/\.json$/i.test(row.path)){
    try{JSON.parse(bytes.toString('utf8'));rec.staticStatus='parsed-json';}
    catch{rec.staticStatus='syntax-findings';findings.push({path:row.path,blobSha:row.blobSha,kind:'json-syntax'});}
   }
  }catch{
   if(rec.integrity==='matched'){rec.staticStatus='tool-error';findings.push({path:row.path,blobSha:row.blobSha,kind:'static-tool-error'});}
   else{rec.integrity='mismatch-or-unreadable';findings.push({path:row.path,blobSha:row.blobSha,kind:'checkout-integrity'});}
  }
 }
 function apply(rec,s){
  rec.staticStatus=s.status;rec.callCount=s.callCount??null;rec.unresolvedRelative=s.unresolvedRelative??null;rec.dynamicModuleSites=s.dynamicModuleSites??null;
  deps.push(...s.deps);
  for(const d of s.diagnostics)findings.push({path:rec.path,blobSha:rec.blobSha,kind:s.status,code:d.code,line:d.line??null,column:d.column??null});
 }
 try{
  const results=scanPython(root,pyFiles,known,python);
  for(const rec of manifest)if(results.has(rec.path))apply(rec,results.get(rec.path));
 }catch{
  for(const rec of manifest)if(rec.staticStatus==='pending-python'){rec.staticStatus='tool-error';findings.push({path:rec.path,blobSha:rec.blobSha,kind:'python-tool-error'});}
 }
 const reviewRow=manifest.find(r=>r.path===reviewFile);
 if(reviewRow&&reviewRow.integrity!=='matched')throw Error('review register checkout mismatch');
 const reviews=readReviews(root,reviewFile,known);
 for(const rec of manifest){
  const prior=reviews.get(rec.path);
  if(prior){rec.logicStatus=rec.integrity==='matched'&&prior.blobSha===rec.blobSha?'targeted-logic-review':'review-stale';rec.findingIds=prior.findingIds;}
 }
 const counts=(key)=>Object.fromEntries([...new Set(manifest.map(r=>r[key]))].map(k=>[k,manifest.filter(r=>r[key]===k).length]));
 const summary={schemaVersion:1,commit,treeSha,entries:manifest.length,gitBytes:manifest.reduce((n,r)=>n+(r.gitBytes||0),0),integrity:counts('integrity'),staticStatus:counts('staticStatus'),scope:counts('scope'),logicStatus:counts('logicStatus'),dependencyEdges:deps.length,findings:findings.length,
  hardFailures:manifest.filter(r=>r.integrity!=='matched'||r.staticStatus==='tool-error'||r.scope==='active-core'&&r.staticStatus==='syntax-findings').length,
  staticFindingsNeedReview:manifest.filter(r=>r.staticStatus==='syntax-findings').length,
  fullLogicAuditCertified:false,runtimeCallGraphCertified:false,productionCertified:false,
  limitations:['All tracked Git entries are inventoried; JS/TS syntax via TypeScript parser, Python via AST, JSON via JSON.parse. Other types remain explicitly unparsed.','Static local dependency and binding-call candidates are not a runtime call graph. Dynamic dispatch, HTML inline scripts, shell, external modules and actual business behavior require independent checks.','Historical/generated/fixture syntax findings are visible; only active-core syntax findings, integrity failures or tool errors fail this added check. Original CI is unchanged.','Targeted logic reviews are exact-blob records only, not proof of complete file review. No source bytes, credentials, environment values or private runtime data are exported.']};
 const write=(name,rows)=>fs.writeFileSync(path.join(out,name),rows.map(r=>JSON.stringify(r)).join('\n')+'\n',{flag:'wx',mode:0o600});
 write('inventory.jsonl',manifest);write('dependencies.jsonl',deps);write('findings.jsonl',findings);
 fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify(summary,null,2)+'\n',{flag:'wx',mode:0o600});
 return summary;
}
if(require.main===module){
 try{const [root,out,expectedSha]=process.argv.slice(2);if(!root||!out||!expectedSha)throw Error('usage: node scripts/fayo-source-audit.js ROOT OUTPUT EXPECTED_SHA');
  const summary=audit({root,out,expectedSha,ts:require('../V6_WEB/node_modules/typescript')});
  console.log(JSON.stringify(summary));if(summary.hardFailures)process.exitCode=1;
 }catch{console.error('FAYO source inventory could not complete; inspect exact workflow receipt');process.exitCode=1;}
}
module.exports={parseTree,blobId,classify,resolveLocal,scanJs,audit};
