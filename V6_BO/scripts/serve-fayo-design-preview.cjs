'use strict';
// Owner-only Cloud preview. No backend, API proxy, credentials or private files.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const repo=path.resolve(__dirname,'../..'),preview=path.join(repo,'docs/design/fayo-terminal-20261210/preview');
const modules=new Set(['ui.js','card-system.mjs','workbench-layout.mjs','workbench-editor.mjs','workbench-context.mjs']);
const port=Number(process.env.PORT||3000);
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');let name;
 if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);return res.end();}
 try{const route=decodeURIComponent(url.pathname);if(route.startsWith('/nova/')&&modules.has(route.slice(6)))name=path.join(repo,'V6_BO/public',route);
 else if(route==='/')name=fs.existsSync(path.join(preview,'index.html'))?path.join(preview,'index.html'):path.join(repo,'docs/design/fayo-terminal-20261210/directions.html');
 else{name=path.resolve(preview,'.'+route);if(!name.startsWith(preview+path.sep))throw Error('path');}
 const data=fs.readFileSync(name);res.writeHead(200,{'Content-Type':({'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.json':'application/json; charset=utf-8','.zip':'application/zip'})[path.extname(name)]||'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'"});res.end(req.method==='HEAD'?undefined:data);
 }catch{res.writeHead(404);res.end('Not found');}
});
server.listen(port,'0.0.0.0',()=>console.log('FAYO isolated design preview listening on '+server.address().port));
