'use strict';
const {parentPort,workerData}=require('node:worker_threads');
require('./worker-admission-budget');
const {watchJournalOptions,commitHttpWatchJournal}=require('./http-watch-journal');
const {runCompleteWorkbench}=require('../core/complete-workbench');
try{
 const options=watchJournalOptions(workerData);
 let result=runCompleteWorkbench(workerData,options);
 // Same pattern as the original offline CLI: the committed journal is a
 // read-only receipt fed back through the same production chain, never a
 // post-hoc overwrite of a report field.
 const journal=commitHttpWatchJournal(workerData,result.eightPointFlow);
 if(journal)result=runCompleteWorkbench(workerData,{...options,watchJournal:journal});
 parentPort.postMessage({ok:true,result});
}
catch(e){parentPort.postMessage({ok:false,error:String(e.message).slice(0,240)});}
