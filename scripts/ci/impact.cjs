'use strict';
// TypeScript 5.9.3 is already a locked development dependency; no production package.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const ts=require('../../V6_BO/node_modules/typescript');
const hash=x=>crypto.createHash('sha256').update(typeof x==='string'||Buffer.isBuffer(x)?x:JSON.stringify(x)).digest('hex');
const git=(root,...args)=>cp.execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:64*1024*1024});
const code=/\.(?:[cm]?js|tsx?)$/;
const testFile=f=>/(?:^|\/)(?:tests|__tests__)\/.*\.(?:test\.[cm]?js|test\.ts)$|\.test\.[cm]?js$/.test(f);
const browserFile=f=>/browser.*\.[cm]?js$|\/scripts\/ui-.*check\.js$/.test(f);
const protectedPath=f=>/(?:^|\/)(?:\.github|config|migrations|integration)\//.test(f)||/(?:^|\/)(?:AGENTS\.md|Dockerfile|.*(?:lock|requirements).*(?:json|txt)|.*\.ya?ml)$/.test(f)||/\b(?:auth|access|password|credential|secret|permission|account|paper|ledger|cash|fee|settlement|backup|deploy|rollback|updat|gateway|mcp|persist|transaction|worker|risk|guard|shortline-notice|notification|push|feishu|storage|store)\b/i.test(f)||/^scripts\/ci\//.test(f);
const corePath=f=>/^V6_BO\/(?:server\.js|src\/(?:core|server|strategy|data|research)\/)|^V6_WEB\/src\//.test(f);
const sensitiveText=/\b(?:authorize|canTrade|canNotify|quoteAt|receivedAt|limitUpStreak|limitUpCount|accessToken|initialCash|cashCents|pushRole|eval|Function)\b/;
function parse(file,text,fingerprint=true){
 const sf=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true,file.endsWith('ts')?ts.ScriptKind.TS:ts.ScriptKind.JS);
 const imports=[],refs=[],dynamic=[];let tokens=[],liveClock=false;
 function visit(n){
  if(ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)&&n.expression.getText(sf)==='Date.now'||ts.isNewExpression(n)&&n.expression.getText(sf)==='Date'&&!(n.arguments?.length))liveClock=true;
  if(ts.isImportDeclaration(n)||ts.isExportDeclaration(n)){if(n.moduleSpecifier&&ts.isStringLiteralLike(n.moduleSpecifier))imports.push(n.moduleSpecifier.text);}
  if(ts.isCallExpression(n)&&((ts.isIdentifier(n.expression)&&n.expression.text==='require')||n.expression.kind===ts.SyntaxKind.ImportKeyword)){
   if(n.arguments.length===1&&ts.isStringLiteralLike(n.arguments[0]))imports.push(n.arguments[0].text);else dynamic.push(n.pos);
  }
  if(ts.isStringLiteralLike(n))refs.push(n.text);
  ts.forEachChild(n,visit);
 }
 visit(sf);
 // Leaf tokens alone lose automatic semicolon insertion (return + newline).
 // Include tree shape, while ignoring positions and ordinary comment trivia.
 function record(n){
  const children=n.getChildren(sf);
  tokens.push(n.kind,children.length);
  if(!children.length&&n.kind!==ts.SyntaxKind.EndOfFileToken)tokens.push(n.getText(sf));
  children.forEach(record);
 }
 if(fingerprint)record(sf);
 return {imports,refs,dynamic,syntaxErrors:sf.parseDiagnostics.length,tokens:fingerprint?hash(tokens):null,liveClock};
}
function resolve(from,spec,files){
 if(!spec.startsWith('.'))return null;
 const base=path.posix.normalize(path.posix.join(path.posix.dirname(from),spec));
 if(base.startsWith('../')||path.posix.isAbsolute(base))return null;
 return [base,...['.js','.cjs','.mjs','.ts','.json','/index.js','/index.mjs'].map(x=>base+x)].find(f=>files.has(f))||null;
}
function graph(files,read,sources=files){
 const reverse=new Map(),meta=new Map();
 const edge=(dep,consumer)=>{if(!reverse.has(dep))reverse.set(dep,new Set());reverse.get(dep).add(consumer);};
 for(const f of sources){
  if(!code.test(f)||/^(?:docs|history|ashare-strategy-lab\/data)\//.test(f)||f.includes('/dist/'))continue;
  const text=read(f);
  if(typeof text!=='string')continue;const p=parse(f,text,false);meta.set(f,p);
  for(const spec of p.imports){const dep=resolve(f,spec,files);if(dep)edge(dep,f);else if(spec.startsWith('.'))p.dynamic.push(spec);}
  // VM/static-read tests and native page controllers often read paths instead of import.
  for(const spec of p.refs){if(spec.length>300)continue;const dep=resolve(f,spec,files);if(dep)edge(dep,f);else if(files.has(spec))edge(spec,f);}
 }
 return {reverse,meta};
}
function impact({changed,before,after,files,readBefore,readAfter,forceFull=false}){
 let level=0,reasons=[],effective=[];
 const raise=(n,r)=>{level=Math.max(level,n);reasons.push(r);};
 for(const f of changed){
  const old=before(f),next=after(f);
  if(protectedPath(f)){effective.push(f);raise(4,'protected-or-CI-contract:'+f);continue;}
  if(/^(?:(?:docs|V6_BO\/docs)\/.*|(?:README|HANDOFF|DEPLOYMENT|CHANGELOG)[^/]*)\.md$/.test(f)){continue;}
  if(code.test(f)&&old!==null&&next!==null){const a=parse(f,old),b=parse(f,next);if(!a.syntaxErrors&&!b.syntaxErrors&&a.tokens===b.tokens)continue;}
  effective.push(f);
  if(testFile(f)){raise(next===null?4:2,(next===null?'removed-test-contract:':'test-assertion-change:')+f);continue;}
  if(/\.css$/.test(f)&&/^V6_BO\/public\/nova\//.test(f)&&next!==null&&!/@import|url\s*\(|expression\s*\(/i.test(next)){raise(1,'native-layout:'+f);continue;}
  if(sensitiveText.test((old||'')+'\n'+(next||''))){raise(4,'sensitive-code-or-evidence-contract:'+f);continue;}
  if(corePath(f)){raise(3,'core-business:'+f);continue;}
  if(/^V6_BO\/public\//.test(f)&&code.test(f)){raise(2,'native-view-code:'+f);continue;}
  raise(4,'unclassified-change:'+f);
 }
 if(forceFull)raise(4,'explicit-full-validation');
 // Both revisions resolve against the same union of paths. Only changed
 // consumers can contribute an additional edge from the previous revision.
 const trace=level>0&&level<4;
 const current=trace?graph(files,readAfter):{reverse:new Map(),meta:new Map()};
 const previous=trace?graph(files,readBefore,changed):{reverse:new Map()};
 for(const [dep,consumers]of previous.reverse){if(!current.reverse.has(dep))current.reverse.set(dep,new Set());for(const c of consumers)current.reverse.get(dep).add(c);}
 const affected=new Set(effective),queue=[...effective];
 while(queue.length){const f=queue.shift();for(const c of current.reverse.get(f)||[]){if(!affected.has(c)){affected.add(c);queue.push(c);}}}
 if(level>0&&level<4&&effective.some(f=>!testFile(f)&&code.test(f))){
  for(const f of effective){const m=current.meta.get(f);if(m?.syntaxErrors)raise(4,'unparsed-changed-source:'+f);for(const spec of m?.imports||[]){const dep=resolve(f,spec,files);if(dep&&protectedPath(dep))raise(4,'new-or-existing-protected-input:'+dep);}}
  for(const f of affected){if(!testFile(f)&&protectedPath(f))raise(4,'protected-consumer:'+f);if(current.meta.get(f)?.dynamic.length)raise(4,'unresolved-dynamic-consumer:'+f);}
  for(const f of effective){if(code.test(f)&&!testFile(f)&&!current.reverse.has(f))raise(4,'no-proven-business-consumer:'+f);}
 }
 let clockSensitive=false,tests=[...affected].filter(testFile).sort(),browsers=[...affected].filter(browserFile).sort();
 if(level>0&&level<4){
  const seen=new Set(),pending=[...tests];
  while(pending.length){const f=pending.shift();if(seen.has(f))continue;seen.add(f);const m=current.meta.get(f);
   if(m?.liveClock)clockSensitive=true;
   if(m?.dynamic.length)raise(4,'unresolved-test-input:'+f);
   if(m?.imports.some(x=>/child_process|worker_threads|playwright/.test(x))||m?.refs.some(x=>/^(?:python[23]?|bwrap)$/.test(x)))raise(4,'native-or-worker-test-environment:'+f);
   for(const spec of m?.imports||[]){const dep=resolve(f,spec,files);if(dep&&!seen.has(dep))pending.push(dep);}
   if(seen.size>200){raise(4,'test-input-closure-budget');break;}
  }
 }
 const pages=[...affected].filter(f=>f.startsWith('V6_BO/public/')).sort();
 if(effective.some(f=>/\.css$/.test(f)||/V6_BO\/server\.js|V6_BO\/src\/server\//.test(f)))browsers=['*'];
 // Legacy browser tests embed HTTP paths dynamically. Native view changes use
 // all browser suites until their consumers can be proven by the graph.
 if(pages.some(f=>code.test(f)))browsers=['*'];
 if(level>=2&&level<4&&!tests.length)raise(4,'no-proven-test-consumer');
 if(tests.length>120)raise(4,'bounded-target-set-exceeded');
 if(level===4){tests=['*'];browsers=['*'];}
 return {schemaVersion:1,level:'L'+level,clockSensitive,changed, effective,affected:[...affected].sort(),pages,tests,browsers,reasons:[...new Set(reasons)].sort(),layoutViewports:9,
  unexecutedReason:level===4?null:'Only proven impacted consumers selected; unresolved impact escalates to L4.',productionAcceptance:['live-market','physical-phone','actual-delivery','independent-host'],deployAllowed:false};
}
function plan(root,{base,head='HEAD',forceFull=false}={}){
 if(!/^[a-f0-9]{40}$/.test(base||''))throw Error('explicit-full-base-SHA-required');
 git(root,'diff','--exit-code','HEAD','--');
 const sourceSha=git(root,'rev-parse',head).trim();if(sourceSha!==git(root,'rev-parse','HEAD').trim())throw Error('planner-requires-exact-checkout');
 const tree=git(root,'rev-parse',head+'^{tree}').trim();
 const changed=git(root,'diff','--name-only','-z','--no-renames',base,head,'--').split('\0').filter(Boolean);
 const pathsAt=ref=>new Set(git(root,'ls-tree','-r','--name-only','-z',ref).split('\0').filter(Boolean));
 const prior=pathsAt(base),current=pathsAt(head),names=new Set([...prior,...current]);
 // Only absence in the Git tree means "missing". I/O errors must not
 // erase dependency edges, and an untracked replacement is not a source.
 const read=(ref,f)=>prior.has(f)?git(root,'show',ref+':'+f):null;
 const latest=f=>current.has(f)?fs.readFileSync(path.join(root,f),'utf8'):null;
 const changedSet=new Set(changed),old=f=>changedSet.has(f)?read(base,f):latest(f);
 const unsafeMode=git(root,'diff','--raw','--no-renames',base,head).split('\n').some(line=>/^:[0-7]{6} [0-7]{6}/.test(line)&&line.slice(1,7)!==line.slice(8,14)&&!line.startsWith(':000000 100644')&&!line.startsWith(':100644 000000'));
 const p=impact({changed,before:old,after:latest,files:names,readBefore:old,readAfter:latest,forceFull:forceFull||unsafeMode});
 return {...p,baseSha:base,sourceSha,sourceTree:tree,policyHash:hash(fs.readFileSync(__filename)),dependencyLockHash:hash(['package-lock.json','V6_BO/package-lock.json','V6_WEB/package-lock.json','V6_BO/tools/requirements-models.txt','V6_BO/tools/requirements-models-optional.txt'].map(f=>[f,latest(f)])),
  productionDelta:changed.filter(f=>/^V6_BO\/(?:server\.js|src\/|public\/)|^V6_WEB\/dist\//.test(f)).map(f=>({path:f,deleted:latest(f)===null,sha256:latest(f)===null?null:(()=>{const file=path.join(root,f),st=fs.lstatSync(file);if(st.isSymbolicLink()||!st.isFile())throw Error('unsupported-production-file-kind');return hash(fs.readFileSync(file));})()})),
  testConfigHash:hash(['.github/workflows/v6-ci.yml','.github/workflows/v6-ui-browser.yml','V6_BO/package.json'].map(f=>[f,latest(f)]))};
}
module.exports={impact,plan,parse,hash,git,protectedPath,resolve};
