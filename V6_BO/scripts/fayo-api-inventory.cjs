'use strict';
// Offline, source-bound candidate inventory. No network, account, config or
// provider reads. This is not an authorization or runtime call-graph proof.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process'),ts=require('typescript');
const ROOT=path.resolve(__dirname,'../..');
const scopes=['V6_BO/server.js','V6_BO/src/server','V6_BO/src/core','V6_BO/public/nova','V6_BO/public/assets/app.js','V6_WEB/src'];
const git=(root,args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8',maxBuffer:16*1024*1024,timeout:30000});
const hash=b=>crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const route=value=>typeof value==='string'?(value.match(/^\/api\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*(?=$|[?#/&])/ )?.[0]||null):null;
const literal=n=>n&&(ts.isStringLiteral(n)||ts.isNoSubstitutionTemplateLiteral(n))?n.text:undefined;
const callName=n=>ts.isIdentifier(n)?n.text:ts.isPropertyAccessExpression(n)?n.name.text:'';
const methodNames=new Set(['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS']);
function scan(file,source){
 const ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true),rows=[],dynamic=[];
 const at=n=>ast.getLineAndCharacterOfPosition(n.getStart(ast)).line+1;
 const pathname=n=>ts.isIdentifier(n)&&['p','pathname'].includes(n.text)||ts.isPropertyAccessExpression(n)&&n.name.text==='pathname';
 const kind=n=>ts.isTemplateExpression(n)?'template-prefix':'literal';
 function visit(n){
  if(ts.isBinaryExpression(n)&&[ts.SyntaxKind.EqualsEqualsEqualsToken,ts.SyntaxKind.EqualsEqualsToken].includes(n.operatorToken.kind)){
   const value=pathname(n.left)?literal(n.right):pathname(n.right)?literal(n.left):null;
   const p=route(value);if(p)rows.push({path:p,file,line:at(n),kind:'handler-condition-candidate',method:null});
  }
  if(ts.isCallExpression(n)&&['api','fetch','request'].includes(callName(n.expression))){
   const name=callName(n.expression),args=n.arguments;
   const direct=args.find(a=>route(literal(a)??(ts.isTemplateExpression(a)?a.head.text:null)));
   if(direct){
    const p=route(literal(direct)??direct.head.text);
    const options=args[args.indexOf(direct)+1];
    let method=null;
    if(options&&ts.isObjectLiteralExpression(options)){
     for(const prop of options.properties)if(ts.isPropertyAssignment(prop)&&prop.name.getText(ast).replace(/['"]/g,'')==='method'){
      const value=literal(prop.initializer);if(methodNames.has(value))method=value;
     }
    }else if(!options&&name!=='request')method='GET';
    rows.push({path:p,file,line:at(n),kind:'caller-'+kind(direct),method});
   }else if(args.length&&literal(args[0])===undefined)dynamic.push({file,line:at(n),call:name});
  }
  if(ts.isStringLiteral(n)||ts.isNoSubstitutionTemplateLiteral(n)||ts.isTemplateExpression(n)){
   const p=route(literal(n)??(ts.isTemplateExpression(n)?n.head.text:null));
   if(p)rows.push({path:p,file,line:at(n),kind:'reference-'+kind(n),method:null});
  }
  ts.forEachChild(n,visit);
 }
 visit(ast);return {rows,dynamic,parseErrors:ast.parseDiagnostics.length};
}
function inventory(root=ROOT){
 const sourceSha=git(root,['rev-parse','--verify','HEAD']).trim();
 if(!/^[a-f0-9]{40}$/.test(sourceSha))throw Error('source-sha-unavailable');
 const records=git(root,['ls-tree','-r','-z',sourceSha,'--',...scopes]).split('\0').filter(Boolean);
 const files=[],issues=[],refs=[],dynamic=[];
 for(const line of records){
  const m=/^(100644|100755) blob ([a-f0-9]{40})\t(.+)$/.exec(line);
  if(!m||!/\.(?:js|mjs|cjs|jsx|ts|tsx)$/.test(m[3]))continue;
  const [,mode,expected,file]=m;
  try{
   const full=path.resolve(root,file);
   if(!full.startsWith(path.resolve(root)+path.sep)||fs.realpathSync(full)!==full)throw Error('unsafe-path');
   const stat=fs.statSync(full);if(!stat.isFile()||stat.size>8*1024*1024)throw Error('invalid-file');
   const data=fs.readFileSync(full);if(hash(data)!==expected)throw Error('git-blob-mismatch');
   const result=scan(file,data.toString('utf8'));
   files.push({file,blob:expected,bytes:data.length,parseErrors:result.parseErrors});
   if(result.parseErrors)issues.push({file,reason:'parse-diagnostics'});
   refs.push(...result.rows);dynamic.push(...result.dynamic);
  }catch(e){issues.push({file,reason:['unsafe-path','invalid-file','git-blob-mismatch'].includes(e.message)?e.message:'unreadable'});}
 }
 const endpoints=new Map();
 for(const row of refs){let group=endpoints.get(row.path);if(!group){group={path:row.path,handlers:[],callers:[],references:[]};endpoints.set(row.path,group);}
  const {path:p,...entry}=row;group[row.kind.startsWith('handler')?'handlers':row.kind.startsWith('caller')?'callers':'references'].push(entry);
 }
 const routes=[...endpoints.values()].sort((a,b)=>a.path.localeCompare(b.path));
 return {schemaVersion:1,sourceSha,scope:scopes,verifiedFiles:files,issues,
  status:issues.length?'incomplete':'source-inventory-only',routes,dynamicCallSites:dynamic,
  unresolvedCallers:routes.filter(x=>x.callers.length&&!x.handlers.length).map(x=>x.path),
  coverage:{runtime:false,authorization:false,responseSchema:false,dynamicRouting:false},
  limitations:['literal and template-prefix candidates only','dynamic calls may be internal or external','handler comparison is not proof of route reachability','methods unknown unless explicit or direct default','no request query values, bodies, credentials, or runtime payloads collected']};
}
if(require.main===module){try{const r=inventory();console.log(JSON.stringify(r,null,2));if(r.issues.length)process.exitCode=1;}catch{console.error('API inventory unavailable; check the committed checkout and pinned dependencies.');process.exitCode=1;}}
module.exports={scan,inventory};
