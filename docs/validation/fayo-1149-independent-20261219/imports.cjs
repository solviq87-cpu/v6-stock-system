const fs=require('fs'),p=require('path'),ts=require(require.resolve('typescript',{paths:[p.resolve('V6_BO'),__dirname]}));
const root=process.cwd()+'/', files=require('node:child_process').execFileSync('git',['diff','--name-only','e9815c2d85f4ea8dd964feb727359515181d9d35','HEAD'],{encoding:'utf8'}).split('\n').filter(f=>f.startsWith('V6_BO/')&&/\.(mjs|html)$/.test(f));
const nova='V6_BO/public/nova/',entry=['muse-live.html','muse-candidate.html','muse-wiring-preview.html'].map(x=>nova+x);
const imports=new Map(),declCount=new Map();
function parse(f){
 if(imports.has(f))return;
 const refs=new Set();imports.set(f,refs);
 if(!fs.existsSync(root+f))return;
 let src=fs.readFileSync(root+f,'utf8');
 function link(s){if(s.startsWith('.'))refs.add(p.join(p.dirname(f),s));if(s.startsWith('/nova/'))refs.add('V6_BO/public'+s)}
 if(f.endsWith('.html'))src=[...src.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)].map(m=>{const x=m[1].match(/src=["']([^"']+)/);if(x)link(x[1]);return m[2]}).join('\n');
 const sf=ts.createSourceFile(f,src,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);let n=0;
 function walk(node){if((ts.isImportDeclaration(node)||ts.isExportDeclaration(node))&&node.moduleSpecifier)link(node.moduleSpecifier.text);
 if(ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword&&ts.isStringLiteral(node.arguments[0]))link(node.arguments[0].text);
 if(node.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword))n++;
 ts.forEachChild(node,walk)}
 walk(sf);declCount.set(f,n);
}
function reach(entries){let seen=new Set(entries);for(const f of seen){parse(f);for(const x of imports.get(f))seen.add(x)}return seen}
const isTest=f=>f.startsWith('V6_BO/test/')||f.endsWith('.test.mjs');
let groups=[...entry.map(f=>reach([f])),reach(files.filter(f=>isTest(f))),reach(files.filter(f=>f.startsWith('V6_BO/server/')))];
files.forEach(parse);
let mods=files.filter(f=>!isTest(f)), rows=mods.map(f=>[f,...groups.map(g=>Number(g.has(f))),[...imports].filter(([x,r])=>r.has(f)&&!isTest(x)).length,declCount.get(f)]);
for(let i=1;i<=5;i++)console.error(i,rows.filter(r=>r[i]).length);
console.error('files',files.length,'mods',mods.length,'none',rows.filter(r=>!r[1]&&!r[2]&&!r[3]&&!r[5]).length,'test only',rows.filter(r=>!r[1]&&!r[2]&&!r[3]&&!r[5]&&r[4]).length);
process.stdout.write([['基线文件','正式页','候选页','预览页','测试','隔离服务端','非测试直接引用文件数','导出声明数'],...rows].map(r=>r.join('\t')).join('\n')+'\n');
