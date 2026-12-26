'use strict';
// Working directory is V6_BO in an isolated copy. The repository helper substitutes
// synthetic inputs, blocks outbound traffic and checks both cold restarts.
const path=require('node:path');
const {chromium}=require('playwright');
const {checkPaperMaintenance}=require(path.resolve('tests/helpers/paper-maintenance-browser-check.cjs'));
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||'/usr/bin/chromium',args:['--disable-background-networking']});
 try{const result=await checkPaperMaintenance({browser:b});
 console.log(JSON.stringify({node:process.version,browser:b.version(),...result},null,2));}
 finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
