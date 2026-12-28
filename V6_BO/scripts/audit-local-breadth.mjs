import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {fetchSinaHsARoster} from '../public/nova/muse-sina-roster.mjs';
import em from '../em.js';
import {isAShareCalendarDate} from '../src/core/a-share-calendar.js';

import {auditClose} from '../src/core/local-close-breadth.js';
export {auditClose};

export async function capture(roster, day, destination) {
  if (!roster.rosterComplete || roster.entries.length > 6000) throw Error('新浪名册不完整或超过采集上限');
  const quotes = await em.fetchBatchSnapshotTx(roster.entries.map(x => x.code),{incremental:true});
  const report = auditClose(roster, quotes, day);
  writeFileSync(destination, JSON.stringify({...report,roster,excludedQuotes:quotes.filter(q => report.omitted[q.code])}), {mode:0o600,flag:'wx'});
  return report.summary;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, ,day, destination] = process.argv;
  if (!isAShareCalendarDate(day) || !destination) throw Error('用法 node --use-env-proxy scripts/audit-local-breadth.mjs YYYY-MM-DD 新文件.json');
  const roster = await fetchSinaHsARoster({fetchImpl:url => fetch(url,{redirect:'error',signal:AbortSignal.timeout(9000)})});
  console.log(await capture(roster,day,destination));
}
