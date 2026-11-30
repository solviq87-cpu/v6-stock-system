'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {queryAssistantHistory:query}=require('../src/server/assistant-history-query');
const {appendAssistantDeliveryHistory:append}=require('../src/server/assistant-delivery-history');
const {pathToFileURL}=require('node:url');
const {dataset,AT}=require('./helpers/assistant-history-fixture');

test('all saved transitions can be paged beyond the old 100-row display without claiming older completeness',()=>{
  const data=dataset(),before=JSON.stringify(data),first=query(data.history,{index:data.index});
  assert.equal(first.rows.length,100);assert.equal(first.matchedTransitions,120);assert.ok(first.nextCursor);
  const second=query(data.history,{index:data.index,query:{cursor:first.nextCursor}});
  assert.equal(second.rows.length,20);assert.equal(second.nextCursor,null);assert.equal(second.offset,100);
  const keys=[...first.rows,...second.rows].map(row=>row.eventId+':'+row.sequence);
  assert.equal(new Set(keys).size,120);assert.equal(first.wholeHistoryComplete,false);assert.equal(first.priorHistory,'unknown');
  assert.equal(JSON.stringify(data),before);
});
test('query searches the full validated archive and preserves unknown outcomes and original times',()=>{
  const data=dataset(),old=data.all[2],page=query(data.history,{index:data.index,query:{q:old.messageId,status:'unknown'}});
  assert.equal(page.rows.length,1);assert.equal(page.rows[0].messageId,old.messageId);assert.equal(page.rows[0].at,old.at);
  assert.equal(page.rows[0].gatewayAccepted,null);assert.equal(page.rows[0].receiverConfirmed,false);
  assert.equal(page.wholeHistoryComplete,false);
});
test('a cursor is bound to the exact archive and query so new records cannot silently skip or duplicate a page',()=>{
  const data=dataset(),first=query(data.history,{index:data.index,query:{limit:5}});
  assert.throws(()=>query(data.history,{index:data.index,query:{limit:5,q:'a',cursor:first.nextCursor}}),{code:'ASSISTANT_HISTORY_QUERY_CHANGED'});
  const next=append(data.history,{previousIndex:data.index,nextIndex:data.index,record:null,at:data.history.coverage.throughAt+1,
    expected:{revision:data.history.revision,digest:data.history.digest}});
  assert.equal(next.ok,true);
  assert.throws(()=>query(next.history,{index:data.index,query:{limit:5,cursor:first.nextCursor}}),{code:'ASSISTANT_HISTORY_QUERY_CHANGED'});
});
test('invalid archives or mismatched daily indices fail rather than looking like an empty history',()=>{
  const data=dataset(1),damaged=structuredClone(data.history);damaged.records[2].status='failed';
  for(const [history,index] of [[undefined,data.index],[damaged,data.index],[data.history,undefined],
    [data.history,{version:1,day:'2026-11-20',entries:{}}]])
    assert.throws(()=>query(history,{index}),{code:'ASSISTANT_HISTORY_QUERY_UNAVAILABLE'});
});
test('query budgets, filters and cursors reject malformed or unbounded inputs',()=>{
  const data=dataset(1);
  for(const input of [{limit:0},{limit:101},{limit:1.5},{limit:null},{q:'<secret>'},{q:'a'.repeat(65)},
    {status:'received'},{reportKey:'unknown'},{fromAt:0},{fromAt:AT+1,throughAt:AT},{cursor:'not json'},
    {cursor:Buffer.from('{}').toString('base64url')},{secret:'private'},[]])
    assert.throws(()=>query(data.history,{index:data.index,query:input}),{code:'ASSISTANT_HISTORY_QUERY_INVALID'});
});
test('a valid empty match describes only the selected saved range',()=>{
  const data=dataset(1),page=query(data.history,{index:data.index,query:{fromAt:AT+100,reportKey:'close'}});
  assert.deepEqual(page.rows,[]);assert.equal(page.matchedTransitions,0);assert.equal(page.capturedTransitions,3);
  assert.equal(page.wholeHistoryComplete,false);assert.deepEqual(page.coverage,data.history.coverage);
});
test('only metadata reaches the UI, retaining original version binding without owner IDs or private payloads',async()=>{
  const data=dataset(1),page=query(data.history,{index:data.index});
  assert.doesNotMatch(JSON.stringify(page),/PRIVATE_OWNER_SENTINEL|PRIVATE_ACCOUNT_SENTINEL|sourceRefs/);
  const {assistantHistoryRows}=await import(pathToFileURL(require.resolve('../public/nova/investment-assistant-view.mjs')).href);
  const shown=assistantHistoryRows({history:page.rows});
  assert.equal(shown.length,3);assert.equal(shown[0].eventVersion,1);assert.equal(shown[0].eventChange,'first');
  assert.equal(shown[0].receiverConfirmed,false);assert.equal(shown[0].status,'unknown');
});
