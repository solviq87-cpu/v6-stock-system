'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {readOfficialObservations,securityObservationAt,bseTradingDisclosures}=require('../src/core/official-security-observations');
const {readResearchCalendar}=require('../src/core/research-calendar-source');
const {inspect}=require('../scripts/inspect-official-research-inputs');
const directory=path.resolve(__dirname,'../../docs/validation/fayo-data-capability-20261211/real-intake-20261212');
function copy(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'official-data-'));
 fs.cpSync(directory,root,{recursive:true});t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 return root;
}
test('held current and delisted official records do not become past decision membership',()=>{
 const input=readOfficialObservations({directory});
 assert.deepEqual(input.bundle.counts,{bseCurrent:359,szseCurrent:2906,szseDelisted:213,szseDelistedA:190,szseDelistedB:23});
 const query=(symbol,exchange,studyDate='2026-12-11',data=input)=>securityObservationAt(data,{symbol,exchange,studyDate});
 assert.equal(query('000001','SZSE').candidates[0].nameAtObservation,'平安银行');
 assert.equal(query('000003','SZSE','2001-01-01').candidates[0].declaredDelistingDate,'2002-06-14');
 assert.equal(query('000003','SZSE').status,'outside-declared-listing');
 assert.equal(query('920092','BSE').observations[0].historicalMembershipCertified,false);
 assert.equal(query('600000','SSE').status,'observed-name-lifecycle-unknown');
 assert.equal(query('600000','SSE').observations[0].nameAtObservation,'浦发银行');
 const old=readOfficialObservations({directory,asOf:input.bundle.knownAt-1});
 assert.equal(query('000003','SZSE','2001-01-01',old).status,'not-known-at-cutoff');
 assert.equal(query('000003','SZSE','2001-01-01').historicalEligible,null);
});
test('raw page damage and modified normalized lifecycle fail original replay',t=>{
 const root=copy(t),file=path.join(root,'securities.json'),saved=fs.readFileSync(file);
 const edit=JSON.parse(saved);edit.rows[0].declaredListingDate='1990-01-01';fs.writeFileSync(file,JSON.stringify(edit));
 assert.throws(()=>readOfficialObservations({directory:root}),/重放失败/);
 fs.writeFileSync(file,saved);
 fs.unlinkSync(path.join(root,'sources','bse-list-17.raw.gz'));
 assert.throws(()=>readOfficialObservations({directory:root}),/重放失败/);
});
test('BSE holiday evidence is available only after actual acquisition and matches its printed reopening dates',()=>{
 const input=readOfficialObservations({directory});
 const options={symbol:'920092',calendarFile:path.join(directory,'BSE-calendar.json')};
 const cal=readResearchCalendar(options);
 assert.equal(cal.status,'available');assert.equal(cal.tradeDates.length,242);
 for(const day of ['2026-01-05','2026-02-24','2026-10-08'])assert.ok(cal.tradeDates.includes(day));
 for(const day of ['2026-01-04','2026-02-14','2026-02-23','2026-10-07'])assert.ok(!cal.tradeDates.includes(day));
 assert.equal(input.calendar.sourcePrintedYear,null);
 assert.equal(readResearchCalendar({...options,asOf:input.bundle.knownAt-1}).status,'unavailable');
});
test('actual BSE disclosed seats use original grouping without inventing anonymous institution identities or broad net flow',()=>{
 const r=bseTradingDisclosures({directory});
 assert.equal(r.rawSeatRecords,40);assert.equal(r.rows.length,4);
 const one=r.rows.find(x=>x.symbol==='920092');
 assert.equal(one.selectedSeatNetCents,18786914);assert.equal(one.depts.length,8);
 assert.equal(one.depts.find(d=>d.name==='东莞证券股份有限公司常熟东南大道证券营业部').sell,0);
 for(const code of ['920196','920298','920309']){
  const row=r.rows.find(x=>x.symbol===code);assert.equal(row.netBuy,null);assert.equal(row.selectedSeatNetCents,null);
  assert.equal(row.ambiguousAnonymousSeats,true);
 }
 assert.deepEqual(r.summaries.map(x=>x.turnoverAmountCNY),[378344900,177271500,355807300,242348100]);
 assert.equal(r.allMarketNetInflow,null);assert.equal(r.completeDailyDisclosures,false);
 assert.equal(bseTradingDisclosures({directory,asOf:r.knownAt-1}).rows.length,0);
});
test('disclosure hash or units page contradiction cannot be hidden by a parsed row',t=>{
 const root=copy(t),file=path.join(root,'disclosures.json'),source=JSON.parse(fs.readFileSync(file));
 for(const change of [m=>m.documents[0].sha256='0'.repeat(64),m=>m.unitsPageSha256='0'.repeat(64),m=>m.knownAt=Date.now()+1e6]){
  const modified=structuredClone(source);change(modified);fs.writeFileSync(file,JSON.stringify(modified));
  assert.throws(()=>bseTradingDisclosures({directory:root}));
 }
});
test('original research calendar and grouped-seat consumers run on the real held evidence',()=>{
 const result=inspect(directory);
 assert.equal(result.calendar.status,'available');assert.equal(result.disclosures.rows.length,4);
 assert.equal(result.researchOnly,true);assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);
});
test('a different year cannot reuse a yearless holiday table and a truncated page cannot claim complete scope',t=>{
 const root=copy(t),file=path.join(root,'securities.json'),saved=JSON.parse(fs.readFileSync(file));
 const z=require('node:zlib'),crypto=require('node:crypto');
 const target=path.join(root,'sources','bse-list-17.raw.gz');
 const page=JSON.parse(/^\s*null\(([\s\S]*)\);?\s*$/.exec(z.gunzipSync(fs.readFileSync(target)).toString())[1]);
 page[0].numberOfElements--;
 const raw=Buffer.from('null('+JSON.stringify(page)+');');
 fs.writeFileSync(target,z.gzipSync(raw));
 const metaFile=path.join(root,'sources','bse-list-17.meta.json'),meta=JSON.parse(fs.readFileSync(metaFile));
 meta.sha256=crypto.createHash('sha256').update(raw).digest('hex');meta.bytes=raw.length;fs.writeFileSync(metaFile,JSON.stringify(meta));
 assert.throws(()=>readOfficialObservations({directory:root}),/重放失败/);
 const {spawnSync}=require('node:child_process');
 const script=path.resolve(__dirname,'../scripts/import-official-security-observations.py');
 const python=['import importlib.util,pathlib',
  's=importlib.util.spec_from_file_location("x",'+JSON.stringify(script)+')',
  'm=importlib.util.module_from_spec(s);s.loader.exec_module(m)',
  'import gzip',
  'raw=gzip.decompress(pathlib.Path('+JSON.stringify(path.join(directory,'sources','bse-holidays.raw.gz'))+').read_bytes())',
  'm.bse_calendar(raw,1765497600000,{"url":"https://www.bse.cn/disclosure/Rest_arrangement.html","sha256":"test","bytes":len(raw)})'].join('\n');
 const result=spawnSync('python3',['-c',python],{encoding:'utf8'});
 assert.notEqual(result.status,0);assert.match(result.stderr,/年份与星期不符/);
});

test('a changed calendar cannot escape raw-table replay by keeping its first-known time',t=>{
 const root=copy(t),file=path.join(root,'BSE-calendar.json');
 const cal=JSON.parse(fs.readFileSync(file));
 cal.sessions.find(r=>r.date==='2026-10-07').open=true;fs.writeFileSync(file,JSON.stringify(cal));
 assert.throws(()=>readOfficialObservations({directory:root}),/日历与原始休市表/);
});

test('Shanghai official names preserve ordinary, B, preferred and DR classes without inventing listing dates',()=>{
 const x=readOfficialObservations({directory});
 assert.deepEqual(x.shanghai.counts,{ordinaryA:2317,B:41,preferred:14,DR:1});
 assert.equal(x.shanghai.rows.length,2373);
 const prior=readOfficialObservations({directory,asOf:x.shanghai.knownAt-1});
 assert.equal(securityObservationAt(prior,{symbol:'600000',exchange:'SSE',studyDate:'2026-12-11'}).status,'not-known-at-cutoff');
});

test('an original listing field in a current BSE row cannot bind the current code to a past BSE admission',()=>{
 const x=readOfficialObservations({directory});
 const q=securityObservationAt(x,{symbol:'920000',exchange:'BSE',studyDate:'2020-12-24'});
 assert.equal(q.observations[0].declaredListingDate,'2020-12-23');
 assert.deepEqual(q.candidates,[]);
 assert.equal(q.status,'observed-name-lifecycle-unknown');
});
