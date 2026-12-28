import test from 'node:test';
import assert from 'node:assert/strict';
import {preferencesCardCheck} from '../public/nova/preferences-card-check.mjs';
import {defaultLayout} from '../public/nova/workbench-layout.mjs';

function install(t,key,descriptor){
 const old=Object.getOwnPropertyDescriptor(globalThis,key);
 Object.defineProperty(globalThis,key,{configurable:true,...descriptor});
 t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key];});
}
test('C36 reads only live preference keys and reports actual overflow and mismatches',t=>{
 const reads=[];
 install(t,'localStorage',{value:{getItem(key){
  reads.push(key);
  return key==='fayo-ui-theme-v2'?'dark':JSON.stringify(defaultLayout());
 }}});
 install(t,'document',{value:{documentElement:{clientWidth:390,scrollWidth:404},
  querySelector:q=>q==='.fy-theme-select'?{value:'light'}:{dataset:{readingMode:'professional'}}}});
 const rows=preferencesCardCheck();
 assert.deepEqual(reads,['fayo-ui-theme-v2','fayo-live-research-workbench-v1']);
 assert.ok(rows.every(x=>typeof x==='string'));
 const text=rows.join('\n');
 assert.match(text,/已回读深色，与当前选择不一致/);
 assert.match(text,/8 张卡片，含风险哨兵/);
 assert.match(text,/专业模式/);
 assert.match(text,/横向溢出 14 像素/);
});
test('C36 distinguishes missing and invalid local values without printing them',t=>{
 let value=null;
 install(t,'localStorage',{value:{getItem:()=>value}});
 const rows=preferencesCardCheck();
 assert.equal(rows.filter(x=>x.includes('未保存')).length,2);
 value='SECRET';
 const text=preferencesCardCheck().join('\n');
 assert.match(text,/无效/);assert.match(text,/校验失败/);assert.doesNotMatch(text,/SECRET/);
});
test('C36 storage denial is not reported as a saved preference',t=>{
 install(t,'localStorage',{get(){throw Error('SECRET');}});
 const rows=preferencesCardCheck();
 assert.equal(rows.filter(x=>x.includes('无法读取')).length,2);
 assert.doesNotMatch(rows.join('\n'),/SECRET|已回读/);
});
