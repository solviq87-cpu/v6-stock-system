'use strict';

// Transport fixture only. This verifies request scope and archive preservation,
// without contacting Eastmoney or representing fixture members as market facts.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {fetchEastmoneyCurrentBoards} = require('../src/core/eastmoney-current-board-members');
const {capturePublicSectorResearch, readPublicSectorResearch} = require('../src/core/public-sector-research');

async function verify(root) {
  const day = '2026-11-16';
  const start = Date.parse(day + 'T16:05:00+08:00');
  const boards = [{category:'industry',code:'BK1034'},{category:'concept',code:'BK1234'}];
  const selectors = [];
  const raw = data => ({raw:JSON.stringify({rc:0,data})});
  const page = diff => raw({total:diff.length,diff});
  const market = (options, deps) => fetchEastmoneyCurrentBoards(options, {
    ...deps,
    requestJson: async target => {
      const url = new URL(target);
      const selector = url.searchParams.get('fs');
      if (url.pathname.includes('daykline')) {
        selectors.push('flow');
        return raw({code:url.searchParams.get('secid').slice(3),market:90,klines:[]});
      }
      if (selector.startsWith('b:')) {
        selectors.push('member');
        return page([{f12:'600001',f13:1},{f12:'600002',f13:1}]);
      }
      selectors.push('directory');
      const industry = selector.includes('t:2');
      return page([{f12:industry?'BK1034':'BK1234',f14:industry?'行业夹具':'概念夹具',
        f3:1,f62:100,f6:10000,f124:Date.parse(day+'T15:00:00+08:00')/1000}]);
    }
  });
  const prior = await capturePublicSectorResearch(root,{boards},{fetchBoards:market,now:start});
  assert.equal(prior.current.boards.length,2);
  assert.ok(selectors.includes('flow') && selectors.includes('member'));
  const previous = fs.readFileSync(path.join(root,'snapshots','000001.json'));
  selectors.length = 0;
  const report = await capturePublicSectorResearch(root,{directoryOnly:true},{fetchBoards:market,now:start+1000});
  assert.deepEqual(selectors,['directory','directory']);
  assert.equal(report.directoryObservation.retrievedAt,start+1000);
  assert.equal(report.catalogue.records.length,2);
  assert.deepEqual(report.selection,prior.selection);
  assert.deepEqual(report.current,prior.current);
  assert.deepEqual(report.historyCoverage.dailyEvidence,prior.historyCoverage.dailyEvidence);
  assert.deepEqual(fs.readFileSync(path.join(root,'snapshots','000001.json')),previous);
  assert.deepEqual(readPublicSectorResearch(root,{now:start+1000}).current,prior.current);
  const calls = selectors.length;
  await assert.rejects(capturePublicSectorResearch(root,{directoryOnly:true,boards},{fetchBoards:market,now:start+2000}));
  await assert.rejects(capturePublicSectorResearch(root,{directoryOnly:true},{
    fetchBoards:market,now:start+2000,assertCurrent(){throw Error('denied');}
  }),/denied/);
  assert.equal(selectors.length,calls);
  return {fixtureOnly:true,wireRequests:selectors,retainedSelected:report.selection.length,
    retainedDaily:report.historyCoverage.frozenDailyCount,archiveUnchanged:true,
    deniedWithoutRequest:['mixed-scope','revoked-authority']};
}

const root = fs.mkdtempSync(path.join(os.tmpdir(),'sector-directory53-'));
verify(root).then(result=>process.stdout.write(JSON.stringify(result)+'\n'))
 .catch(error=>{console.error(error);process.exitCode=1;})
 .finally(()=>fs.rmSync(root,{recursive:true,force:true}));
