import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evidenceFactValue} from '../public/nova/card-system.mjs';
test('explicit false is a visible negative, never a missing DOM child',()=>{assert.equal(evidenceFactValue(false),'否');assert.equal(evidenceFactValue(true),'是');});
test('non-finite finance facts remain unknown while legitimate zero and negatives remain exact',()=>{
 for(const v of [NaN,Infinity,-Infinity,null,undefined,'','  ',{},[]])assert.equal(evidenceFactValue(v),'未知');
 for(const v of [0,-1,1.25,'原始证据'])assert.equal(evidenceFactValue(v),v);
});
