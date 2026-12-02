'use strict';
// Original controller in the repository's disposable, zero-egress service fixture.
// Output contains response shapes and classified outcomes. Do not retain private response values.
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const root = path.resolve(process.argv[2] || process.cwd());
const fixture = require(path.join(root, 'V6_BO/tests/helpers/v6-studio-fixture'));
const source = require(path.join(root, 'V6_BO/docs/FAYO_FUNCTION_MIGRATION_20261115.json')).capabilities;
const queries = {
  auctionReview:'?code=600000&date=20261201',captureRead:'?symbol=600000&provider=tencent',
  search:'?q=600000', analyze:'?code=600000', kline:'?code=600000', marks:'?code=600000',
  source:'?file=server.js', stockMemory:'?symbol=600000', captureStatus:'?symbol=600000',
  pendingStatus:'?req=missing-audit-request', backtestRead:'?id=missing-audit-job',
};
function describe(response) {
  const b = response.body;
  const isObject = b !== null && typeof b === 'object';
  return { http:response.status, contentType:(response.headers['content-type']||'').split(';')[0],
    keys:isObject?Object.keys(b).slice(0,45):[], ok:b?.ok??null,
    locked:b?.locked===true,hidden:b?.hidden===true,readOnly:b?.readOnly===true,
    explicitError:typeof b?.error==='string'&&!!b.error,
    reasonCode:typeof b?.code==='string'&&/^[A-Z_]{3,60}$/.test(b.code)?b.code:null,
    fieldTypes:isObject&&!Array.isArray(b)?Object.fromEntries(Object.keys(b).slice(0,45).map(k=>[k,b[k]===null?'null':Array.isArray(b[k])?'array':typeof b[k]])):{},
  };
}
function scope(result) {
  if(result.locked||result.hidden||result.readOnly||result.http===401||result.http===403)return 'permission-denied';
  if(result.ok===false||result.explicitError)return 'business-rejection';
  return result.http===200&&result.keys.length?'structured-response-only':'unclassified';
}
const publicBodies = {
  unlock:{role:'edit',password:''},trust:{role:'edit',password:''},setup:{role:'edit',password:''},
  redeem:{code:''},forgot:{phone:''},verifyCode:{ticket:'',code:''},resetPassword:{resetToken:'',newPassword:''},
};
(async()=>{
 // A previously observed missing-flow receipt is input, not a zero estimate.
 // Keep handlers/admission intact; do not make this contract census depend on
 // live provider retries. The uncached timeout probe is retained separately.
 const server=fs.readFileSync(path.join(root,'V6_BO/server.js'),'utf8');
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 if(server.split(anchor).length!==2)throw Error('contract fixture anchor missing');
 const seeded=server.replace(anchor,anchor+`for(const stock of S.stocks)_klFlowCache.set(stock.code,{at:Date.now(),data:null,why:'合成验收输入：已有资金流不可用回执，未认证真实上游'});`);
 const f=await fixture.createFixture({count:2,serverSource:seeded});
 const results=[];
 try {
  for(const c of source) {
   const row={id:c.id,method:c.method,endpoint:c.endpoint,declaredRole:c.role};
   const url=c.endpoint+(queries[c.id]||'');
   try{
    if(c.method==='GET'){
      const token=c.role==='edit'?f.deviceToken:c.role==='view'?f.viewerToken:'';
      row.authorizedRead=describe(await f.request(url,'GET',null,token));
      row.observed=scope(row.authorizedRead);
      if(c.role==='edit'){
        row.viewerRead=describe(await f.request(url,'GET',null,f.viewerToken));
        row.viewerResult=scope(row.viewerRead);
      }
    }else if(c.role==='edit'){
      // Mutations are presented with the declared native discriminator while using a view identity.
      // No private account, external target, release file or notification channel is supplied.
      const body={...(c.payload?.action?{action:c.payload.action}:{}),...(c.endpoint==='/api/paper'?{account:'pool'}:{}),
        ...(c.endpoint==='/api/research/order-account'?{accountId:'audit-private'}:{}),
        ...(c.endpoint==='/api/holdings'?{_noSync:true}:{}),...(c.id==='viewPassword'?{role:'view'}:{})};
      row.testedAction=body.action||null;
      row.viewerWrite=describe(await f.request(url,'POST',body,f.viewerToken));
      row.observed=scope(row.viewerWrite);
    }else{
      row.publicInvalid=describe(await f.request(url,'POST',publicBodies[c.id],''));
      row.observed=scope(row.publicInvalid);
    }
   }catch(error){row.observed='incomplete';row.errorClass=error.name;row.fixtureTimeout=/studio fixture timeout/.test(error.message);}
   results.push(row);
  }
 }finally{await f.close();}
 console.log(JSON.stringify({head:cp.execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),
    at:new Date().toISOString(),context:'isolated original HTTP; synthetic cached missing-flow input; no accepted mutations inferred from permission checks',rows:results},null,2));
})().catch(e=>{console.error(e.message);process.exitCode=1;});
