// Node 22 --expose-internals. Parse Git blobs without executing either server.
'use strict';
const {parse}=require('internal/deps/acorn/acorn/dist/acorn');
const {execFileSync}=require('node:child_process');
const {posix:path}=require('node:path');
const assert=require('node:assert/strict');
const git=(...args)=>execFileSync('git',args,{cwd:__dirname+'/../..',encoding:'utf8',maxBuffer:32*1024*1024}).trimEnd();
const current=git('rev-parse',process.argv[2]||'HEAD');
const merger='6ceda93d0739f6c7fca5789bb3528a0d6af97ae9';
const inv=JSON.parse(git('show',current+':docs/validation/fayo-1149-integration211.json'));
const original=inv.secondParent;
assert.equal(git('rev-parse',merger+'^2'),original);
git('merge-base','--is-ancestor',merger,current);
const paths=Object.values(inv.actions).flat().sort();
assert.equal(new Set(paths).size,141);
const modules=paths.filter(p=>p.startsWith('V6_BO/src/')&&p.endsWith('.js'));
function tree(ref){
 const index=new Map(git('ls-tree','-r',ref).split('\n').map(line=>{
  const [meta,p]=line.split('\t');return [p,meta.split(' ')[2]];
 }));
 for(const p of paths)assert.ok(index.has(p),p);
 return index;
}
const before=tree(original),integrated=tree(merger),after=tree(current);
const server='V6_BO/server.js';
function inspect(ref,index){
 const visited=new Set(),routes=new Set(),bindings={},incoming={};
 function visit(file){
  if(visited.has(file))return;
  visited.add(file);
  const ast=parse(git('show',ref+':'+file),{ecmaVersion:'latest',allowReturnOutsideFunction:true,sourceType:'commonjs'});
  function walk(node){
   if(!node||typeof node!=='object')return;
   if(node.type==='AssignmentExpression'&&node.left.object?.name==='module'&&node.left.property?.name==='exports'&&modules.includes(file)){
    assert.equal(node.right.type,'ObjectExpression',file);
    bindings[file]=node.right.properties.map(p=>p.key.name??p.key.value).sort();
   }
   if(file===server&&node.type==='BinaryExpression'&&node.operator==='==='&&node.left.name==='p'&&node.right.value?.startsWith?.('/api/'))routes.add(node.right.value);
   if(node.type==='CallExpression'&&node.callee.name==='require'){
    const arg=node.arguments[0]?.value;
    if(typeof arg==='string'&&arg.startsWith('.')){
     const stem=path.join(path.dirname(file),arg);
     const target=[stem,stem+'.js',stem+'/index.js'].find(p=>index.has(p)&&p.endsWith('.js'));
     if(target){
      if(modules.includes(target))(incoming[target]??=new Set()).add(file);
      visit(target);
     }
    }
   }
   for(const child of Object.values(node))walk(child);
  }
  walk(ast);
 }
 visit(server);
 const reachable=modules.filter(m=>visited.has(m));
 for(const m of modules)visit(m);
 for(const m of modules)assert.ok(bindings[m]?.length,m);
 return {routes:[...routes].sort(),bindings,reachable,incoming};
}
const old=inspect(original,before),now=inspect(current,after);
const missing=(a,b)=>a.filter(k=>!b.includes(k));
const rows=modules.map(file=>({file,original:old.bindings[file].length,missing:missing(old.bindings[file],now.bindings[file]),
 wasReachable:old.reachable.includes(file),reachable:now.reachable.includes(file),importers:[...(now.incoming[file]||[])].sort()}));
const result={original,merger,current,scope:'Static literal requires from server.js, module.exports keys and strict p route comparisons only. No runtime or signoff.',
 paths:paths.length,changedAfterIntegration:paths.filter(p=>integrated.get(p)!==after.get(p)),modules:rows,
 oldRoutes:old.routes.length,currentRoutes:now.routes.length,removedComparisons:missing(old.routes,now.routes)};
console.log(JSON.stringify(result,null,2));
if(rows.some(r=>r.missing.length||(r.wasReachable&&!r.reachable))||result.removedComparisons.length)process.exitCode=1;
