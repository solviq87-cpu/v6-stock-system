import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dualViewportSimulation as check} from '../public/nova/muse-closure-batch5.mjs';

test('候选页静态布局允许宽表局部滚动，不能用全页裁切或取消折行替代',()=>{
 const html=readFileSync(new URL('../public/nova/muse-candidate.html',import.meta.url),'utf8');
 assert.equal(check(html).pass,true);
 assert.equal(check(html).realDeviceVerified,false);
 for(const [from,to] of [
  ['html,body{max-width:100%}','html,body{max-width:100%;overflow-x:hidden}'],
  ['html,body{max-width:100%}','html,body{overflow-x:hidden}'],
  ['min-width:0;overflow-wrap:anywhere','min-width:0;overflow-wrap:normal'],
  ['.twrap{overflow-x:auto;','.twrap{overflow-x:hidden;'],
  ['.fy-table-wrap{overflow-x:auto;','.fy-table-wrap{overflow-x:clip;']
 ]){
  const changed=html.replace(from,to);
  assert.notEqual(changed,html);
  assert.equal(check(changed).pass,false,to);
 }
});
