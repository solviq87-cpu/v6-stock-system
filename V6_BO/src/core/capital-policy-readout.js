'use strict';

// Project only the public-source fields of an already completed report. Account,
// decision, recipient and portfolio content never enters either workspace.
function capitalPolicyReadout(report, background, now) {
  const dated = time => Number.isSafeInteger(time) && time > 0 && time <= now;
  const rows = value => Array.isArray(value) ? value : [];
  const valid = report?.mode === 'fayo-deep-research' && report.replica === false &&
    report.researchOnly === true && report.canTrade === false && report.canNotify === false && dated(report.generatedAt);
  const modules = valid ? report.research?.modules : null;
  const transmission = modules?.[69]?.assetTransmission;
  const windowReport = transmission?.mode === 'existing-private-asset-transmission-v1' &&
    transmission.researchOnly === true && transmission.canTrade === false && transmission.canNotify === false ?
      transmission.reports?.F172 : null;
  const windows = windowReport?.status === 'observed-research' ? rows(windowReport.rows)
    .filter(r=>r && dated(r.startAt) && r.endAt === r.startAt + 300000 && r.endAt <= report.generatedAt && typeof r.source === 'string' &&
      [r.broadFunds,r.industryFunds].every(n=>Number.isSafeInteger(n) && n>0) &&
      [r.broadAmountCny,r.industryAmountCny].every(n=>Number.isFinite(n) && n>=0))
    .slice(0,30).map(r=>({startAt:r.startAt,endAt:r.endAt,source:r.source,broadFunds:r.broadFunds,industryFunds:r.industryFunds,
      broadAmountCny:r.broadAmountCny,industryAmountCny:r.industryAmountCny,
      shares:rows(r.shares).filter(x=>x && typeof x.fund==='string' && Number.isFinite(x.shareChange))
        .slice(0,30).map(x=>({fund:x.fund,change:x.shareChange}))})) : [];
  const localArchive = background || (valid ? report.background : null);
  const archiveReady = localArchive?.mode === 'official-background-archive-overview' && localArchive.canTrade === false &&
    localArchive.pointInTimeBacktestReady === false && dated(localArchive.asOf);
  const monthly = archiveReady ? rows(localArchive.rows).filter(r=>r?.provider==='szse-fund' && r.status==='verified-latest-receipt' &&
    r.sourcePublishedAt===null && r.sourceRevisedAt===null && dated(r.availableAt) && r.availableAt<=localArchive.asOf &&
    /^\d{4}-(?:0[1-9]|1[0-2])$/.test(r.scope?.month)).slice(0,12).map(r=>({
      month:r.scope.month,availableAt:r.availableAt,archiveHash:r.archiveHash,
      documentId:/^W\d{21}\.html$/.test(r.scope.documentId) ? r.scope.documentId : null,
      records:rows(r.records).slice(0,5).map(x=>({symbol:x.symbol,name:x.name,index:x.trackingIndex??null,
        turnoverWan:Number.isFinite(x.monthlyTurnoverWanCny) && x.monthlyTurnoverWanCny>=0 ? x.monthlyTurnoverWanCny : null}))
    })) : [];
  const study = modules?.[67]?.policyStudy;
  const declared = study?.researchOnly===true && study.canTrade===false && dated(study.asOf) && study.asOf<=report.generatedAt;
  const stages = declared ? rows(study.stages).filter(r=>r && dated(r.declaredAt) && r.declaredAt<=study.asOf)
    .slice(-100).reverse().map(r=>({
      policyId:r.policyId,status:r.status,stage:r.stage,declaredAt:r.declaredAt,effectiveDate:r.effectiveDate,
      source:r.evidence?.source || null,url:r.evidence?.url || null,publishedAt:r.evidence?.sourcePublishedAt || null,
      securities:rows(r.evidence?.securities).filter(code=>/^\d{6}$/.test(code)).slice(0,20)
    })) : [];
  return {mode:'capital-policy-readout-v1',asOf:now,reportAt:valid?report.generatedAt:null,
    archiveStatus:archiveReady ? localArchive.status : 'unavailable',monthly,windows,stages,
    researchOnly:true,canNotify:false,canTrade:false};
}
module.exports={capitalPolicyReadout};
