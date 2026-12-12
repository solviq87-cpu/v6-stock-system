'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {validateSourceCommit,main}=require('../docs/validation/digital-twin-20261211/daily-archive-study.cjs');
test('daily study rejects a well-formed nonexistent Git identity before reading data or creating output',()=>{
 assert.throws(()=>main(['/nonexistent/intake','/nonexistent/output','0'.repeat(40)]),/源码commit不存在/);
});
test('daily study accepts the actual checked-out driver identity without replay or data access',()=>{
 const sha=execFileSync('git',['rev-parse','HEAD'],{cwd:path.resolve(__dirname,'../..'),encoding:'utf8'}).trim();
 assert.equal(validateSourceCommit(sha),sha);
});
