"""Generate archive-safe summaries. Original workbooks and per-row payloads are never written here."""
from pathlib import Path
from hashlib import sha256
import sys,json
d=Path(sys.argv[1]);out=Path(sys.argv[2])
def digest(x):return sha256(json.dumps(x,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()
def write(name,x): (out/(name+'.json')).write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
v=json.loads((d/'venue.json').read_bytes());v.pop('comparison',None)
for label,m in v['memos'].items():
 if 'stockCodes' in m: m['distinctStocks']=len(m.pop('stockCodes'))
for code,security in v['securities'].items():
 bars=security.pop('rows')
 security.update(samples=len(bars),barDigest=digest(bars))
review=v['downPool'];szse=review.pop('szse')
assert len(szse)==review['denominator']==32 and not review['missing'] and not review['discrepancies']
review.update(successes=sum(r['agrees'] for r in szse),confirmationDigest=digest(szse),openedCount=sum(r['reopens']>0 for r in szse))
summary=v['summary'];breaks=summary.pop('referenceBreaks');codes=summary.pop('exReferenceChanges')
summary.update(pairs=sum(summary['comparablePairs'].values()),changed=len(breaks),matchedEx=len(codes),breaksDigest=digest(breaks),unexplained=sum(not item['officialEx'] for item in breaks))
assert summary['pairs']==11622 and summary['changed']==summary['matchedEx']==13
write('venue',v)
a=json.loads((d/'accounts.json').read_bytes())
for side in ['candidate','baseline']:
 rows=a[side].pop('rows')
 assert a[side]['summary']['closed']==len(rows)
 a[side]['closedDigest']=digest(rows)
write('accounts',a)
