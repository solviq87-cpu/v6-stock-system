from pathlib import Path
from fractions import Fraction
from hashlib import sha256
import json,datetime
d=Path(__file__).resolve().parent
data=d.parent/'dat-breadth-review'
plan=json.loads((data/'RECOVERY_30B_PLAN.json').read_text())
raw=(data/'recovery30b-held-originals-result.json').read_bytes()
assert sha256(raw).hexdigest()=='f54d783f8c56df01f51484710c394b7e6aedeae05e803183ebc315dbdd76ea5d'
r=json.loads(raw)
assert sha256(Path('/workspace/next-market/V6_BO/src/core/observed-market-regime.js').read_bytes()).hexdigest()==r['source']['sha256']
a=json.loads((d/'independent.json').read_text())
rev=json.loads((d/'revisions.json').read_text())
rows=r['breadth']['rows']
assert len(rows)==len(rev)==len(r['records'])==12
for b,archive,dat,x in zip(a['observations'],rev,r['records'],rows):
    assert b['day']==archive['day']==dat['day']==x['date']
    assert archive['sha256']==dat['sha256']==x['receiptHash'] and archive['revision']==dat['collectorRevision']
    assert ['original-file-sha256:'+x['receiptHash'],b['knownAt'][:10]]==[x['version'],x['knownAt']]
    assert dat['distribution']['knownAt']==x['originalKnownAtMs']==dat['indexKnownAt']
    assert dat['valid'] and x['value']==float(Fraction(b['ratio']))
    assert list(map(lambda k:float(Fraction(b[k])),['lower','upper']))==dat['derived']['declaredFullNetInterval']
def hashjson(x):
    return sha256(json.dumps(x,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()
th=plan['30b']['threshold']
fp=hashjson(dict(dim='breadth',series=[[x[k] for k in ['date','knownAt','source','version','scope','unit','value','receiptHash']] for x in rows],direction=th['direction'],value=th['value']))
projected=r['breadth']['result']['dimensions']['breadth']
assert fp==projected['seriesFingerprint']
assert [a['anchor'],a['sessionsFromAnchor'],a['firstKept']]==[r['breadth']['anchor'],projected['sessionsFromTrough'],projected['recoveredDate']]
h=r['candidate30h'];actual=h['originalConsumerResult'];candidate=actual['candidate'];obs=h['oneHistoricalOutcome']
assert actual['status']=='pending-qs-ruling' and candidate['validated']==False
assert candidate['evidenceFingerprint']==hashjson(dict(troughDate=a['anchor'],dimensions=[['breadth',dict(status='recovered-observed',date=a['firstKept'],seriesFingerprint=fp)]]))
assert candidate['hypothesis']==plan['30h']['frozenHypothesis']
for k in ('target','refutation','budget'):assert candidate[k]==plan['30h'][k]
assert (obs['crossingDate'],obs['confirmationDate'],obs['evaluationDate'])==(a['firstKept'],a['confirmedBy'],a['refutedBy'])
assert obs['status']=='refuted-in-this-one-observation' and obs['nextSessionNetBreadth']==float(Fraction(-2371,5573))
print('PASS: DAT 12 records, versions, clocks, exact-fraction coverage bounds, series fingerprint, candidate fingerprint, frozen declaration and one historical refutation')
