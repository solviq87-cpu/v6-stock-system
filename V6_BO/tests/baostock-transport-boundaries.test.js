'use strict';
// Actual Python/socket contracts, with synthetic bytes and loopback only.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{spawnSync}=require('node:child_process');
const script=path.join(__dirname,'helpers/baostock_transport_checks.py');
for(const name of ['scope_and_idempotence','public_only_peer','complete_write_and_read_budget','deadline_and_clock','eof_is_not_empty_market_data','compressed_response_is_bounded_and_preserves_bytes']){
 test('A23 original optional SDK transport '+name,()=>{
  const result=spawnSync(process.env.V6_NATIVE_PYTHON||'python3',[script,'Boundaries.test_'+name],{encoding:'utf8',timeout:10000});
  assert.equal(result.status,0,result.stderr||result.error?.message);assert.match(result.stderr,/\bOK\b/);
 });
}
