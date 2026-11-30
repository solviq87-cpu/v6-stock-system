'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const rows=[];
for(const variant of ['before','after']){
  const file=path.join(__dirname,variant,'tests/access-change-persistence.test.js');
  const source=fs.readFileSync(file,'utf8');
  const prefix=source.slice(0,source.indexOf("\ntest('failed phone binding"));
  const fixture=new Function('require','__dirname',prefix+'\nreturn fixture;')(createRequire(file),path.dirname(file));
  const x=fixture();
  let resolution;
  try{resolution={type:typeof vm.runInContext('preparePrincipalIdentity',x)};}
  catch(error){resolution={name:error.name,message:error.message};}
  const result=x.change('edit');
  rows.push({variant,resolution,result:{ok:result.ok,code:result.code},saveCount:x.saveCount,
    issued:x.issued,identityPresent:Object.hasOwn(x.accessSecret,'identity')});
}
fs.writeFileSync(path.join(__dirname,'diagnostic.json'),JSON.stringify(rows,null,2)+'\n');
console.log(JSON.stringify(rows));
