'use strict';
const fs = require('node:fs/promises');
const {constants} = require('node:fs');
const path = require('node:path');
const {paperReadEvidence} = require('./paper-read-evidence');

async function readPrivateJson(root, file) {
  const fd = await fs.open(path.join(root,file), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await fd.stat();
    if (!stat.isFile() || stat.size > 32*1024*1024) throw Error('invalid-export');
    return JSON.parse(await fd.readFile('utf8'));
  } finally { await fd.close(); }
}

// Only the server operator selects the private directory and threshold policy.
// A browser cannot supply an export, calendar, decision clock, or sample threshold.
async function researchReadback(requested, authorized) {
  const {normalizeReconHealthId,createReconHealthReadbackHandler} =
    await import('../../public/nova/muse-p1b-recon-health-readback.mjs');
  const id = normalizeReconHealthId(requested);
  if (!id) return {ok:false,state:'rejected',reason:'unknown-recon-health-id'};
  const root = process.env.V6_RECON_HEALTH_DIR;
  if (!root || !path.isAbsolute(root)) return {id,ok:false,state:'unknown',reason:'sample-export-missing'};
  let policy;
  try {
    policy = await readPrivateJson(root,'thresholds.json');
    if (policy?.configVersion==null || !policy.byId?.[id] || typeof policy.byId[id] !== 'object')
      throw Error('missing-policy');
  } catch {
    return {id,ok:false,state:'unknown',reason:'threshold-config-unavailable'};
  }
  const load = async () => {
    if (!authorized()) return null;
    const data = await readPrivateJson(root,id+'.json');
    const m = data?.manifest;
    if (!Array.isArray(data?.rows) || !data.rows.length || data.rows.length>50000 ||
        m?.datasetId !== id || typeof m.source !== 'string' || !m.source.trim() ||
        !Number.isSafeInteger(m.exportRevision) || m.excludedCount!==0 ||
        !Number.isSafeInteger(m.asOf) || m.asOf<=0 || m.asOf>Date.now() ||
        data.rows.some(r=>!(r?.decisionAt>0 && r.decisionAt<=m.asOf && r.firstKnownAt>0))) return null;
    return data;
  };
  const run = createReconHealthReadbackHandler(load,{
    manifestOpts:{requireStrictManifest:true,expected:{datasetId:id}},
    thresholdOpts:{...policy,requireThresholdConfig:true}
  });
  const result = await run({query:{id}});
  // No raw rows, failed calculations, sample identifiers or diagnostic payloads.
  if (!result.ok) return {id,ok:false,state:result.state,
    reason:result.reason ?? result.manifestStrict?.reason ?? result.status,computed:null};
  return {id,ok:true,state:result.state,computed:result.computed,
    manifestStrict:result.manifestStrict,thresholdConfig:result.thresholdConfig,
    readback:result.readback, sampleSpan:result.sampleSpan};
}

async function paperReadback(key, read, authorized) {
  const {createLedgerReconReadbackHandler} = await import('../../public/nova/muse-p1b-recon2.mjs');
  const run = createLedgerReconReadbackHandler(side => {
    if (!authorized()) return null;
    const data = read(key);
    if (!data || data.replica || !data.book) return null;
    const {snapshot,book} = data;
    const view = paperReadEvidence({...data,key,ledger:side==='b'});
    const {cashEvidence:ce,availableCash,reservedCash} = view.accounting;
    if (ce.status!=='reconciled') return null;
    // Never promote a cost fallback, undated or stale mark to a verified valuation.
    const marks = new Map();
    for (const p of snapshot.positions) {
      const q = p.valuationQuote;
      if (q?.valuationKind!=='observed-price' || q.tradeDate!==ce.day ||
          q.missingReason || !q.quoteSource || !(q.quoteAt>0) || !(p.lastPrice>0)) return null;
      marks.set(p.code,p.lastPrice);
    }
    const positions = side==='a'
      ? snapshot.positions.map(p=>({code:p.code,shares:p.shares,cost:p.basis/p.shares,price:p.lastPrice}))
      : Object.entries(book.account.positions).filter(([,p])=>p.quantity>0)
        .map(([code,p])=>({code,shares:p.quantity,price:marks.get(code),
          cost:p.lots.reduce((sum,lot)=>sum+lot.cost,0)/p.quantity}));
    if (positions.some(p=>!Number.isFinite(p.price))) return null;
    const cash = side==='a' ? snapshot.cash : book.account.cash;
    const marketValue = side==='a' ? snapshot.marketValue
      : positions.reduce((sum,p)=>sum+Math.round(p.price*p.shares*100),0)/100;
    return {account:key,date:ce.day,revision:ce.revision,status:ce.status,
      fingerprint:ce.fingerprint,kind:'paper',currency:'CNY',unit:'yuan',asOf:ce.checkedAt,
      positions,cash,availableCash,reservedCash,marketValue,
      equity:side==='a'?snapshot.equity:Math.round((cash+marketValue)*100)/100};
  },{expected:{account:key,kind:'paper',currency:'CNY',unit:'yuan'}});
  return {...await run(),paperOnly:true,brokerConnected:false,canTrade:false};
}

async function handleReadback({req,res,url,authorized,read}) {
  const reply = (status,payload) => {
    if (res.destroyed) return;
    const body = JSON.stringify({...payload,acceptance:'not-formally-accepted'});
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store'});
    res.end(body);
  };
  const denied = () => reply(403,{ok:false,state:'rejected',reason:'edit-session-required'});
  if (!authorized()) return denied();
  if (req.method!=='GET') return reply(405,{ok:false,reason:'GET-only'});
  const ledger = url.pathname==='/api/paper/ledger-recon-readback';
  const param = ledger?'account':'id';
  const value = url.searchParams.get(param) ?? (ledger?'pool':null);
  if ([...url.searchParams.keys()].some(k=>k!==param) || url.searchParams.getAll(param).length>1 ||
      (ledger && !['pool','pre'].includes(value))) return reply(400,{ok:false,reason:'invalid-query'});
  try {
    const result = ledger ? await paperReadback(value,read,authorized) : await researchReadback(value,authorized);
    if (!authorized()) return denied();
    return reply(result.ok?200:422,result);
  } catch {
    return reply(422,{ok:false,state:'unknown',reason:'readback-unavailable',amounts:null});
  }
}
module.exports = {handleReadback};
