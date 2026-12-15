const acorn=require('internal/deps/acorn/acorn/dist/acorn'),walk=require('internal/deps/acorn/acorn-walk/dist/walk'),fs=require('fs'),p=require('path').posix;
const files=require('child_process').execFileSync('git',['ls-files','-z'],{maxBuffer:1024*1024*20}).toString().split('\0').filter(Boolean),all=new Set(files),mods=files.filter(x=>/\.(?:[cm]?js|tsx?)$/.test(x));
const imports=[],errs=[],dynamic=[],source='V6_BO/server.js',decls=[],refs={},calls=[];
for(const file of mods){
 let body=fs.readFileSync(file,'utf8'),ast;
 try{
 if(/\.ts$/.test(file))body=require('node:module').stripTypeScriptTypes(body,{mode:'transform'});
 let config={ecmaVersion:'latest',locations:true,allowHashBang:true};
 try{ast=acorn.parse(body,{...config,sourceType:'module'})}catch(e){ast=acorn.parse(body,{...config,sourceType:'script',allowReturnOutsideFunction:true})}
 }catch(e){errs.push([file,e.message]);continue}
 function visit(n){
 let unpack=n=>n?.type==='Literal'&&typeof n.value==='string'?n.value:n?.type==='TemplateLiteral'&&!n.expressions.length?n.quasis[0].value.cooked:null;
 let spec=unpack(n.source||n.arguments?.[0]);
 if(!spec){dynamic.push([file,n.loc.start.line,body.slice(n.start,n.end).slice(0,160)]);return}
 if(!spec.startsWith('.')&&!spec.startsWith('/'))return;
 let path=spec.startsWith('/')?'V6_BO/public'+spec:p.join(p.dirname(file),spec);
 path=path.split(/[?#]/)[0];
 let target=['','.js','.mjs','.cjs','.ts','.json','.jsx','/index.js','/index.ts','/index.mjs'].map(x=>path+x).find(x=>all.has(x))||null;
 imports.push([file,n.loc.start.line,spec,target]);
 }
 const visitors={ImportDeclaration:visit,ImportExpression:visit,ExportNamedDeclaration(n){if(n.source)visit(n)},ExportAllDeclaration:visit,CallExpression(n,stack){const c=n.callee;if(c?.name==='require'||(c.object?.name==='require'&&c.property?.name==='resolve'))visit(n);
 if(file===source){
 let owner=stack.slice(0,-1).reverse().find(v=>v.type==='FunctionDeclaration'||(v.type==='VariableDeclarator'&&['ArrowFunctionExpression','FunctionExpression'].includes(v.init?.type)));let key=c.name||(c.property?.name?(c.object?.name||'')+'.'+c.property.name:null);
 if(key)calls.push([owner?.id?.name||'module',key,n.loc.start.line]);
 }
 }};
 if(file===source){visitors.FunctionDeclaration=n=>{if(n.id)decls.push([n.id.name,n.loc.start.line,n.loc.end.line])};visitors.Identifier=n=>{(refs[n.name]??=[]).push(n.loc.start.line)}}
 walk.ancestor(ast,visitors);
}
let find=(starts)=>{let graph={};for(let [f,l,s,t] of imports)if(t)(graph[f]??=[]).push(t);let targets={};for(let start of starts)targets[start]=[start];for(let queue=Array.from(starts),i=0;i<queue.length;i++){let u=queue[i];for(let v of graph[u]||[])if(!targets[v]){targets[v]=targets[u].concat(v);queue.push(v)}}return targets};
let exec=find([source]),scripts=find(mods.filter(f=>/(^|\/)(scripts|tools)\//.test(f))),tests=find(mods.filter(f=>/\btests?\/|_test_|\.test\./.test(f))),allrefs=find(mods.filter(f=>!f.startsWith('V6_BO/src/')));
const stat=mods.map(f=>({file:f,role:exec[f]?'server':scripts[f]?'script/tool':tests[f]?'test':allrefs[f]?'other':'no external import',path:exec[f]||scripts[f]||tests[f]||allrefs[f]||null,inbound:imports.filter(x=>x[3]===f).map(x=>x[0]+':'+x[1])}));
let orphans=decls.filter(([n,a,b])=>!(refs[n]||[]).some(x=>x<a||x>b));
let result={sha:require('child_process').execFileSync('git',['rev-parse','HEAD']).toString().trim(),n:files.length,errors:errs,dynamic,imports,stat,orphans,decls,calls};
fs.writeFileSync(require('path').join(__dirname,'dependencies.json'),JSON.stringify(result));
console.log(errs.length,errs.slice(0,12),mods.length,imports.length,Object.keys(exec).length,orphans.length);
console.log(orphans.slice(0,60),dynamic.filter(([f])=>exec[f]),imports.filter(([f,l,a,t])=>exec[f]&&!t));
