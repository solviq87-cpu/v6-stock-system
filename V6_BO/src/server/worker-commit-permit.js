'use strict';
// Worker-only synchronous checkpoint. No positive answer carries over to the next commit.
function requestCommit(permit,parentPort){
 if(!(permit instanceof SharedArrayBuffer))return false;
 const control=new Int32Array(permit);
 Atomics.store(control,0,0);
 parentPort.postMessage({__v6CenterCommitAuthorization:true});
 Atomics.wait(control,0,0,5000);
 return Atomics.load(control,0)===1;
}
function answerCommit(permit,allow){
 const control=new Int32Array(permit);
 Atomics.store(control,0,allow===true?1:-1);
 Atomics.notify(control,0);
}
module.exports={requestCommit,answerCommit};
