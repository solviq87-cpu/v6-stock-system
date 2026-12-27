const test=require('node:test'),assert=require('node:assert/strict');
const {boardOf}=require('../src/core/a-share-price-limit');
const {securityOf}=require('../src/core/confirmed-position-projection');
test('MD02 exact Shenzhen listing across Phoenix, board limits and manual ledger',async()=>{
 const {quoteKeyForCode}=await import('../public/nova/muse-code-normalize.mjs');
 assert.equal(quoteKeyForCode('302132'),'sz302132');
 assert.equal(boardOf('302132'),'chinext');
 assert.equal(securityOf('302132').exchange,'SZSE');
 assert.equal(securityOf('302132',{type:'stock',exchange:'SSE'}).settlement,'unknown');
 for(const code of ['302131','302133','3021320']){
  assert.equal(boardOf(code),null);
  assert.equal(securityOf(code).settlement,'unknown');
  assert.ok(!quoteKeyForCode(code));
 }
 assert.equal(securityOf('689009').settlement,'unknown');
});
