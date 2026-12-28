'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),os=require('node:os'),path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-atomic-'));
const {writePrivateSettings}=require(path.resolve('V6_BO/src/server/settings-paths'));
const testFiles=['access.json','config.json','holdings.json','news.json','paper.json','pushlog.json','.holdings_ops.json'];
const examples=[];
try {
 for(const name of testFiles){
  const dir=fs.mkdtempSync(root+'/node-'),file=path.join(dir,name);
  fs.writeFileSync(file,'{}',{mode:0o600});
  const beforeRename=()=>{
   const names=fs.readdirSync(dir).filter(x=>x.endsWith('.tmp')||x.endsWith('.bak'));
   assert.equal(names.length,2);for(const n of names)examples.push('V6_BO/'+n);
   throw Error('interrupted before commit');
  };
  assert.throws(()=>writePrivateSettings(file,'{"attempt":1}',{beforeRename}),/interrupted before commit/);
  assert.equal(fs.readFileSync(file,'utf8'),'{}');
  assert.equal(fs.readdirSync(dir).filter(x=>x.endsWith('.tmp')||x.endsWith('.bak')).length,0);
 }
 console.log(JSON.stringify(examples));
}finally{fs.rmSync(root,{force:true,recursive:true});}
