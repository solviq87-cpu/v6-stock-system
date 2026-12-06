'use strict';
// One explicitly invoked public-source audit. Never imported by the application.
// Raw response files stay private and are deleted; no production calendar writes.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
if(require.main===module){
if(process.argv.length!==3||process.argv[2]!=='--live'){
 console.log(JSON.stringify({scope:'candidate-audit-only',status:'LIVE_FLAG_REQUIRED',attempts:0}));process.exitCode=2;
}else{
 const {privateRoot}=require('../../V6_BO/src/core/research-workspace-store');
 const {createMarketRequestGovernor}=require('../../V6_BO/src/core/market-request-governor');
 const root=privateRoot('/workspace/fayo-audit-private/szse-calendar',true);
 const month='2026-12',url='https://www.szse.cn/api/report/exchange/onepersistenthour/monthList?month='+month;
 const marker=path.join(root,month+'.once'),report={scope:'one-shot-anonymous-candidate-audit-not-production',sourceId:'szse-calendar',sourceImplementationSha:'0121f1ed0fa44025c13f96cb8b03062b31fc3938',month,observedAt:new Date().toISOString(),maxAttempts:1,attempts:0,productionEnabled:false,productionNetworkVerified:false,dataEntitlementVerified:false,publicationTime:null};
 let dir;
 (async()=>{try{
  const fd=fs.openSync(marker,'wx',0o600);fs.writeFileSync(fd,report.observedAt);fs.closeSync(fd);
  dir=fs.mkdtempSync(path.join(root,'response-'));const headersFile=path.join(dir,'headers'),bodyFile=path.join(dir,'body');
  for(const file of [headersFile,bodyFile])fs.closeSync(fs.openSync(file,'wx',0o600));
  const governor=createMarketRequestGovernor({stateFile:path.join(root,'cooldown.json')});
  await governor.run(url,()=>{
   const start=performance.now();report.attempts++;
   const result=cp.spawnSync('curl',['--silent','--show-error','--retry','0','--max-redirs','0','--connect-timeout','5','--max-time','15','--max-filesize','262144','--user-agent','FAYO-Source-Audit/1.0','--referer','https://www.szse.cn/','--dump-header',headersFile,'--output',bodyFile,'--write-out','%{http_code}',url],{encoding:'utf8',timeout:18000,maxBuffer:32768});
   report.elapsedMs=Math.round(performance.now()-start);report.transportExitCode=result.status;const status=Number(result.stdout);report.httpStatus=Number.isInteger(status)&&status>=100&&status<=599?status:null;
   const headers={};for(const line of fs.readFileSync(headersFile,'utf8').split(/\r?\n/)){const i=line.indexOf(':');if(i>0)headers[line.slice(0,i).toLowerCase()]=line.slice(i+1).trim();}
   report.contentType=headers['content-type']||null;report.retryAfter=headers['retry-after']||null;
   governor.checkResponse(url,report.httpStatus,headers);
   if(result.status!==0||report.httpStatus!==200){report.status='TRANSPORT_OR_HTTP_UNAVAILABLE';return;}
   const size=fs.statSync(bodyFile).size;report.bytes=size;if(size>262144){report.status='RESPONSE_OVER_BUDGET';return;}
   const raw=fs.readFileSync(bodyFile);report.responseSha256=crypto.createHash('sha256').update(raw).digest('hex');
   let data;try{data=JSON.parse(raw.toString('utf8'));}catch{report.status='INVALID_JSON';return;}
   report.responseKeys=Object.keys(data).filter(k=>!/(token|secret|password|credential|cookie)/i.test(k)).slice(0,20);
   report.businessCode=['string','number'].includes(typeof data.code)?String(data.code).slice(0,40):null;
   if(!Array.isArray(data.data)){report.status='CALENDAR_DATA_UNAVAILABLE';return;}
   const dates=new Set();let invalid=0,open=0;
   for(const row of data.data){let date=String(row?.jyrq||'');if(/^\d{8}$/.test(date))date=date.slice(0,4)+'-'+date.slice(4,6)+'-'+date.slice(6);else date=date.slice(0,10);
    const flag=String(row?.jybz);if(!/^2026-12-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||!['0','1'].includes(flag)||dates.has(date)){invalid++;continue;}
    dates.add(date);if(flag==='1')open++;
   }
   report.rows=data.data.length;report.uniqueValidDates=dates.size;report.invalidOrDuplicateRows=invalid;report.openDates=open;report.expectedCalendarDays=31;
   report.status=dates.size===31&&invalid===0?'MONTH_FIELDS_OBSERVED_NOT_ADMITTED':'PARTIAL_OR_INVALID_MONTH';
  });
 }catch(error){report.status=error.code==='EEXIST'?'ONE_SHOT_BUDGET_ALREADY_USED':error.code==='MARKET_RESTRICTED'?'SUPPLIER_RESTRICTED':'AUDIT_UNAVAILABLE';report.errorCode=typeof error.code==='string'?error.code:null;}
 finally{if(dir)fs.rmSync(dir,{recursive:true,force:true});console.log(JSON.stringify(report,null,2));}})();
}

}
