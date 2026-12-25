'use strict';
// Regression: GET /api/state (and /api/diag) crashed with HTTP 500 when no
// market acquisition had been published yet. The guard compared
// `acquisition?.snapshotVersion===S.stocksVersion`; with acquisition null
// and S.stocksVersion still undefined both sides are undefined, the
// comparison held, and the next operand dereferenced
// `acquisition.stockSnapshotAt` on null. The conditions below are extracted
// verbatim from server.js so reverting the null guard reintroduces the throw.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../server.js'),'utf8');

function extractCondition(pattern,label){
  const match=source.match(pattern);
  assert.ok(match,`server.js must contain the ${label} marketQuoteGovernance guard`);
  return match[1];
}
// sharedMarketRead: attaches state.marketQuoteGovernance for kind==='state'.
const stateCondition=extractCondition(
  /if\((kind==='state'&&[^\n]*\n[^\n]*quoteGovernance)\)\s*\n\s*state\.marketQuoteGovernance=acquisition\.quoteGovernance;/,
  '/api/state');
// /api/diag: attaches diag.marketQuoteGovernance under the same receipt.
const diagCondition=extractCondition(
  /if\((acquisition[^\n]*quoteGovernance)\)\s*\n\s*diag\.marketQuoteGovernance=acquisition\.quoteGovernance;/,
  '/api/diag');

const evalState=new Function('kind','acquisition','S',`return (${stateCondition});`);
const evalDiag=new Function('acquisition','S',`return (${diagCondition});`);
const governance={status:'governed'};
const fresh={snapshotVersion:'v1',stockSnapshotAt:123,quoteGovernance:governance};
const current={stocksVersion:'v1',stocksAt:123};

test('empty acquisition with undefined stocksVersion does not crash (original /api/state 500)',()=>{
  for(const acquisition of [null,undefined]){
    const S={stocksVersion:undefined,stocksAt:undefined};
    assert.ok(!evalState('state',acquisition,S));
    assert.ok(!evalDiag(acquisition,S));
  }
});

test('empty acquisition never attaches governance, whatever the snapshot state',()=>{
  for(const acquisition of [null,undefined])
    for(const S of [current,{stocksVersion:undefined,stocksAt:123},{stocksVersion:'v1',stocksAt:undefined}])
      assert.ok(!evalState('state',acquisition,S));
});

test('matching acquisition still attaches governance (fresh receipt unchanged)',()=>{
  assert.equal(evalState('state',fresh,current),governance);
  assert.equal(evalDiag(fresh,current),governance);
});

test('stale acquisition still does not attach governance',()=>{
  // Version moved on: receipt belongs to an older snapshot.
  assert.equal(evalState('state',{...fresh,snapshotVersion:'v0'},current),false);
  assert.equal(evalDiag({...fresh,snapshotVersion:'v0'},current),false);
  // Same version but a different stock snapshot time.
  assert.equal(evalState('state',{...fresh,stockSnapshotAt:122},current),false);
  assert.equal(evalDiag({...fresh,stockSnapshotAt:122},current),false);
  // Receipt without governance payload attaches nothing.
  assert.ok(!evalState('state',{snapshotVersion:'v1',stockSnapshotAt:123},current));
  assert.ok(!evalDiag({snapshotVersion:'v1',stockSnapshotAt:123},current));
});

test('state guard still only applies to kind=state',()=>{
  assert.equal(evalState('mobile',fresh,current),false);
});

test('no unguarded optional-chain snapshotVersion equality remains in server.js',()=>{
  // `x?.snapshotVersion===S.stocksVersion` is true when both sides are
  // undefined; any following bare `x.` dereference then crashes. Every such
  // read point must establish non-null acquisition first.
  assert.equal(source.includes('?.snapshotVersion===S.stocksVersion'),false);
});
