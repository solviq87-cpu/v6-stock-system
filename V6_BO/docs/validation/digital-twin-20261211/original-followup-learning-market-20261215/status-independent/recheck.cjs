'use strict';
const {load,head,reg,due,row,git,src}=require('./status-source.cjs');
const assert=require('node:assert/strict'),vm=require('node:vm');
const rev=git('rev-parse',process.argv[2]||head).toString().trim();
const I=load(rev),server=src('server.js',rev).toString(),fn=server.match(/function uniqueMaturedLearning\(\) \{[^]*?\n\}/)[0];
const ordinary=load(head);for(const n of Object.keys(ordinary))if(n!=='statusCategory')assert.equal(I[n].toString(),ordinary[n].toString());
assert.equal(server,src('server.js',head).toString());assert(src('public/assets/learning-workbench.js',rev).equals(src('public/assets/learning-workbench.js',head)));
const controls=[];
for(const [name,patch] of [['eventTarget',{eventTarget:{toString:'ztToday'}}],['frozenTarget',{_fz:{target:{toString:'up3Next'}}}],['nestedArray',{eventTarget:[{toString:0}]}],['valid',{eventTarget:'ztNext'}],['alias',{_fz:{target:'zt'}}],['absent',{}]]){
 const rs=[row,JSON.parse(JSON.stringify({...row,code:'600001',...patch}))],saved=JSON.stringify(rs);
 const expect=['valid','alias','absent'].includes(name)?2:1;
 const x={name};
 try{x.counts=I.status(rs,{},due).counts;assert.equal(x.counts.matured,expect);assert.equal(x.counts.invalid,2-expect)}catch(e){x.error=e.name+' '+e.message}
 try{x.op=vm.runInNewContext(fn+'\nuniqueMaturedLearning()',{Date:{now:()=>due},S:{learn:{signals:rs}},LearningIntegrity:I});assert.equal(x.op,expect)}catch(e){x.opError=e.name+' '+e.message}
 assert.equal(saved,JSON.stringify(rs));controls.push(x);
}
const failures=controls.filter(x=>x.error||x.opError).length;
console.log(JSON.stringify({rev,tree:git('rev-parse',rev+'^{tree}').toString().trim(),failures,controls},null,2));
if(failures)process.exitCode=1;
