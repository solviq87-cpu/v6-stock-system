'use strict';
// Only these two documents and their literal dependencies can leave public/.
// Installer, HTTP server and service worker all share this inventory.
const path=require('node:path'),fs=require('node:fs');
const root=path.resolve(__dirname,'../../public');
const entries=new Set(['/','/m','/index.html','/mobile.html','/nova/']);
const files=['manifest.json','sw.js',...[
 'index.html','app.js','tianshu.html','tianshu-session.mjs','client.js','ui.js','access-receipts.mjs',
 'access-state.mjs','mobile-viewport.mjs','pool-receipt.mjs','market.js','home-layout.js',
 'mark.svg','fayo.css','personal.css'
].map(name=>'nova/'+name)];
const allowed=new Set(files.map(f=>'/'+f));
const types={'.json':'application/json','.html':'text/html','.js':'text/javascript',
 '.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
const has=p=>entries.has(p)||allowed.has(p);
function serve(p,res){
 const asset=entries.has(p)?'/nova/tianshu.html':p;
 res.setHeader('Cache-Control','no-cache, no-store, must-revalidate');
 if(!allowed.has(asset)){res.writeHead(404);return res.end();}
 const full=path.join(root,asset);
 fs.realpath(full,(err,real)=>{
  if(err||real!==full){res.writeHead(404);return res.end();}
  fs.readFile(full,(error,data)=>{
   if(error){res.writeHead(404);return res.end();}
   res.writeHead(200,{'Content-Type':types[path.extname(asset)]+'; charset=utf-8'});
   res.end(data);
  });
 });
}
module.exports={has,serve,files:Object.freeze(files)};
