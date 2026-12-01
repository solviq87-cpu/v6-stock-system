// Offline replay of the original public archive. No selection is created from later prices.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),zlib=require('node:zlib'),assert=require('node:assert/strict');
const store=require('../../../V6_BO/src/core/research-workspace-store');
const {expectationGapReplay}=require('../../../V6_BO/src/core/expectation-gap-replay');
const {readResearchCalendar}=require('../../../V6_BO/src/core/research-calendar-source');
const archive=path.resolve(__dirname,'../fayo-intelligence-quality-20261130/live-intake');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'public-pick-check-'));
try{
 for(const f of fs.readdirSync(path.join(archive,'archive')))fs.writeFileSync(path.join(tmp,f.replace(/\.gz$/,'')),zlib.gunzipSync(fs.readFileSync(path.join(archive,'archive',f))),{mode:0o600});
 const events=store.readEvents(tmp),e=events.find(r=>r.kind==='analysis'),d=e.data;
 const expected=JSON.parse(fs.readFileSync(path.join(archive,'consumer-receipt.json')));assert.equal(e.hash,expected.runId);
 const original=JSON.parse(fs.readFileSync(path.join(archive,'receipt.json')));
 const rawHash=require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(archive,'history-response.json'))).digest('hex');
 assert.equal(e.hash,original.workspace.runId);assert.equal(d.observationHash,original.observationHash);
 assert.equal(d.symbol,original.symbol);assert.equal(d.provider,original.history.provider);
 assert.equal(d.priceBasis,original.history.priceBasis);assert.equal(rawHash,original.history.rawHash);
 const days=['2026-07-16','2026-07-17','2026-07-20','2026-07-21'],later=days.map(day=>d.bars.find(b=>b.date===day));
 assert.ok(later.every(Boolean));const [,friday,monday,tuesday]=later;
 const calendar=readResearchCalendar({symbol:d.symbol,asOf:e.recordedAt});
 const sessions=calendar.tradeDates.filter(s=>s>friday.date);
 const stages=expectationGapReplay({code:d.symbol,source:d.provider},friday.date,sessions,events,e.recordedAt,null,calendar.tradeDates[calendar.tradeDates.indexOf(friday.date)-1]);
 assert.ok(stages.stages.every(s=>s.status==='unavailable-at-cutoff'));
 console.log(JSON.stringify({kind:'retrospective-public-stock-observation',symbol:d.symbol,source:d.provider,priceBasis:d.priceBasis,
  input:'../fayo-intelligence-quality-20261130/live-intake/archive/000001.json.gz',archiveHash:e.hash,
  observationHash:d.observationHash,rawSourceHash:rawHash,archiveReceivedAt:e.recordedAt,archiveAt:new Date(e.recordedAt).toISOString(),
  originalResearchDay:d.tradeDate,originalDecision:d.decisionAssessment.status,originalEffectSamples:0,originalSelectedList:'unavailable',
  dates:later.map(b=>({date:b.date,open:b.open,high:b.high,low:b.low,close:b.close,volume:b.volume,knownAt:b.knownAt})),
  mondayPriceChangePct:(monday.close/friday.close-1)*100,tuesdayGapPct:(tuesday.open/monday.close-1)*100,
  tuesdayCloseChangePct:(tuesday.close/monday.close-1)*100,tradeCalendarHash:calendar.metadata.sha256,
  stages,executableReturn:null,selectionOutcome:null},null,2));
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
