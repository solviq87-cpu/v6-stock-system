// Rebuild the exact-route TSV from the original catalogue, readiness audit and
// the two one-shot receipt files in this directory. No network or credentials.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const registry=require(path.join(root,'V6_BO/config/data-source-registry-2026.json'));
const legacy=require(path.join(root,'V6_BO/config/data-source-catalog.json'));
const {auditRegisteredSourceReadiness}=require(path.join(root,'V6_BO/src/core/data-source-readiness-audit'));
const general=require('./provider-checks.json'),manual=require('./provider-market-checks.json');
const monthly=require('./provider-szse-check.json');
const asOf=Math.max(...[general,manual,monthly].map(r=>Date.parse(r.finishedAt)));
const audited=auditRegisteredSourceReadiness({asOf}).routes;
assert.equal(audited.length,122);assert.equal(new Set(audited.map(r=>r.id)).size,122);
const receipts=new Map([...general.routes,...manual.routes,...monthly.routes].map(r=>[r.id,r]));
const group=id=>registry.sources.find(r=>r.id===id);
const fields={
 'eastmoney':'code,price,previousClose,volume,quoteAt',
 'tencent':'code,price,previousClose,volume,quoteAt',
 'sina':'code,price,previousClose,volume,quoteAt',
 'eastmoney-public-history':'symbol,date,open,high,low,close,shares,amount',
 'baostock':'code,date,OHLC,volume,amount,adjustflag,tradestatus',
 'mootdx':'symbol,period,OHLC,provider-native-volume',
 'ashare':'symbol,period,OHLC,volume',
 'efinance':'symbol,date,unadjusted-OHLC,volume,flow',
 'akshare-em-daily':'symbol,tradeDate,OHLC,volume,amount',
 'akshare-em-minute':'symbol,tradeTime,OHLC,volume,amount',
 'akshare-sina-minute':'symbol,tradeTime,OHLC,volume',
 'easyquotation-sina':'code,price,volume,sourceTime','efinance-fund':'fund-code,provider-fields',
 'cninfo':'secCode,announcementId,title,attachmentURL,publicationTime',
 'sec-edgar':'CIK,taxonomy,concept,unit,fiscalPeriod,value,filingDate,accession',
 'worldbank':'country,indicator,year,value,unit','us-eia':'series,observationDay,spotPrice,unit',
 'us-treasury-yield-curve':'date,10Y-percent,2Y-percent,spread-bps',
 'ecb':'observationDay,baseEUR,currency,unitsPerEuro','szse-fund':'fundCode,month,monthlyTurnoverWanCny',
 'sse-calendar':'date,session,evidence','szse-calendar':'date,session,evidence','bse-calendar':'date,session,evidence',
};
const access={
 'credentials-required':'institution/plan credentials and dataset entitlement',
 'client-required':'installed authorized local client and corresponding account',
 'permission-review':'publisher terms/permission and compatible endpoint',
 'guarded-research':'private research gate, installed supported SDK and endpoint',
 'registered-only':'review exact field contract, licensing and implement/verify intake'
};
const special={
 'worldbank':'one public Indicators v2 query; dataset-specific attribution, no original vintage',
 'ecb':'public daily SDMX reference series; no tick or commercial execution proof',
 'us-treasury-yield-curve':'one official annual nominal curve CSV; attribution, no publication vintage',
 'sec-edgar':'SEC-declared real contact User-Agent and fair access; no contact identity supplied',
 'nbs':'official release parser/receipt is distinct from the registered data.stats.gov.cn series',
 'sse-calendar':'operator must supply dated official calendar and source receipt',
 'szse-calendar':'operator must supply dated official calendar and source receipt',
 'bse-calendar':'operator must supply dated official calendar and source receipt',
 'szse-fund':'manual official monthly file with date/units and private archive',
 'ecb-fx-daily':'same ECB service class; no second independent exact-route run',
};
function cell(value){return String(value??'unknown').replace(/[\t\r\n]/g,' ');}
const columns=['route','market','class','upstream','registered','implemented','authorized','requested_this_integration','valid_rows_this_integration',
 'consumed_this_integration','sustained_verified','intended_fields_or_scope','verified_return_fields','access_prerequisites','static_consumer','source_code','upstream_reference','request_url','request_started_ms','http_status','outcome','evidence_file'];
console.log(columns.join('\t'));
for(const r of audited){
 const source=group(r.id),seen=receipts.get(r.id),attempt=seen?.requests?.at(-1);
 const oldGate=legacy.sources.find(x=>x.id===r.id)?.access;
 const typed=seen?.consumer,success=seen?.qualifiedRows>0;
 const relevant=fields[r.id];
 const paths=r.integration.sourcePaths.slice();
 if(r.id==='cninfo')paths.push('V6_BO/src/core/fayo-e3-cninfo-intake.js');
 for(const p of paths)assert.ok(fs.existsSync(path.join(root,p)),p);
 const consumer= r.id==='cninfo'?'executed:parsePdfDocument; retained original previously downloaded, no new wire request':typed?.method==='readBackgroundOverview'&&typed.status==='verified-latest-receipt'?
  'executed:private-archive-overview':typed?.method==='compareArchivedMonths'&&typed.status==='observed'?'executed:two-month-ETF-comparison':typed?.method==='reviewRecommendationEvidence'?'executed:recommendation-review; refused':'not-observed';
 const dataColumns=r.id==='szse-fund'?'symbol,month,trackingIndex,monthlyTurnoverWanCny':r.id==='worldbank'?'country,indicator,year,value':r.id==='us-treasury-yield-curve'?'date,10Y-percent,2Y-percent,spread-bps':
  r.id==='ecb'?'observationDay,baseEUR,currency,unitsPerEuro':(seen?.verifiedFields||[]).join(',');
 const file=r.id==='cninfo'?'providers.md, issuer-PDF SHA256 and root validation':attempt?(manual.routes.includes(seen)?'provider-market-checks.json':monthly.routes.includes(seen)?'provider-szse-check.json':'provider-checks.json'):'none';
 const state=attempt?(seen.health||seen.error||typed?.status||'response'):'not-attempted';
 const rows=success?seen.qualifiedRows:attempt?(seen.qualifiedRows??(attempt.status>=400?0:'unknown')):'unknown';
 console.log([r.id,r.market,r.dataClass,r.upstreamGroup,'yes',r.integration.adapterStage,
  [r.access,oldGate,'production-entitlement-unverified'].filter(Boolean).join('/'),attempt?'yes':'no',rows,consumer,'no-longitudinal-proof',
  relevant||('registered class '+r.dataClass+'; exact fields unverified'),success?dataColumns:'none-established',special[r.id]||access[r.access],
  r.integration.staticWiringScope,paths.join(',')||'no-reviewed-route-adapter',source.evidenceUrl,
  seen?.requests.map(a=>a.url).join(' | ')||'none',seen?.requests.map(a=>a.startedAt).join(',')||'none',seen?.requests.map(a=>a.status??'unknown').join(',')||'none',state,file].map(cell).join('\t'));
}
