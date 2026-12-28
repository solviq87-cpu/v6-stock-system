import test from 'node:test';
import assert from 'node:assert/strict';
import {writeAccount} from '../public/nova/account-write.mjs';

test('holding mute requires a matching boolean in the body, acknowledgment and independent current book',async()=>{
 const code='600276',expectedDeclaration='a'.repeat(64);
 for(const muted of [true,false]){
  const input={code,action:'mute',muted};
  let posts=0,reads=0;
  const run=(intent,ack,seen)=>writeAccount({role:'edit',declarationRevision:expectedDeclaration,
   api:async(path,{body})=>{
    posts++;
    assert.equal(path,'/api/holdings');
    assert.deepEqual(body,{...input,expectedDeclaration});
    return {ok:true,muted:ack};
   }},'/api/holdings',{...input,muted:intent},async(ctx,path)=>{
    reads++;
    assert.equal(path,'/api/holdings?view=declared');
    return {ok:true,items:[{code,muted:seen}],summary:{count:1}};
   });
  await assert.rejects(run(String(muted),muted,muted),/布尔/);
  assert.equal(posts,0);
  for(const bad of [undefined,null,String(muted),!muted]){
   await assert.rejects(run(muted,bad,muted),/静音回执/);
   await assert.rejects(run(muted,muted,bad),/回读与提交/);
  }
  assert.equal((await run(muted,muted,muted)).muted,muted);
  assert.equal(posts,9);
  assert.equal(reads,5);
 }
});
