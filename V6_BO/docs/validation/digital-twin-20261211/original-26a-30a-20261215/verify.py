"""Independent arithmetic and input-identity check of this one new projection."""
from collections import Counter
from fractions import Fraction as F
from itertools import groupby, pairwise
from pathlib import Path
import hashlib
import json
import sys

here = Path(__file__).resolve().parent
bo = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else here.parents[3]
market = bo / 'docs/validation/digital-twin-20261211/next-original-market-20261215'
def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
def read(path):
    return json.loads(path.read_bytes())
def bytehash(value):
    data = json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode()
    return hashlib.sha256(data).hexdigest()
assert __debug__, "requires enabled assertions"
out = read(here/'RESULT.json')
assert sha(here/'RESULT.json')=='48e536228ef496e2c5b49aadfc7ab60a23e1b1735dd9c6863f32843725a790f4'
for file, digest in out['pins'].items():
    assert sha((here if file=='PLAN.md' else bo)/file)==digest
assert not any(out[k] for k in ('canTrade','canNotify','historicalKnowledgeCertified','acceptanceRegistered'))
src=read(market/'index-10-inputs.json')
wx=read(market/'next-extreme/result.json')['days']
funds=read(market/'next-capital/result.json')['days']
observations = read(bo/'docs/validation/digital-twin-20261211/original-followup-learning-market-20261215/regime-partial/NEXT_22_25_26_RESULT.json')['joined']
dates=[d['date'] for d in read(bo/'config/research-calendar-2026.json')['sessions']
       if d['open'] and '2026-11-20'<=d['date']<='2026-12-07']
assert len(dates)==len(src)==len(wx)==len(funds)==len(observations)==len(out['rows'])==12
states=[]
lower_bounds=[]
for i,date in enumerate(dates):
    a,s,f,j,r=src[i]['distribution'],wx[i],funds[i],observations[i]['marketOriginal'],out['rows'][i]
    assert a['day']==s['date']==f['day']==observations[i]['day']==r['date']==date
    assert j['sha256']==r['archiveSha256']==src[i]['sha256']
    assert r['revision']==src[i]['revision'] and j['declaredSource']==a['source'] and j['declaredScope']==out['scope']
    assert (j['declaredKnownAt'],j['quoteAt'],f['knownAt'])==(r['breadthKnownAt'],r['quoteAt'],r['disclosureKnownAt'])
    assert s['weather']==r['weather'] and (f['reportedNetCents'],f['buyLessSellCents'])==(r['reportedNetCents'],r['buyLessSellCents'])
    assert (s['limitUp'],s['limitDown'],s['sealed'],s['touched'])==(r['limitUp'],r['limitDown'],r['sealed'],r['touched'])
    assert (j['adv'],j['dec'],j['flat'],j['total'])==(r['up'],r['down'],r['flat'],r['total'])
    n=j['total']-j['observed']
    assert n==r['missing'] and n>=0
    bound=2*j['adv']+j['flat']-j['total']
    assert bound==r['netBreadthLower']
    lower_bounds.append(bound)
    states.append(s['weather'])
    # Independent exact ratios for adverse endpoints with fixed non-ST pool.
    for up, key in [(0,'allMissingLimitDown'),(n,'allMissingLimitUp')]:
        pos, down = s['limitUp']+up, s['limitDown']+n-up
        breadth,seal=F(j['adv']+up,j['total']),F(s['sealed'],s['touched'])
        if min(breadth-F(35,100),pos-down,seal-F(1,2))<0:
            expect='red'
        elif min(breadth-F(55,100),pos-1, pos-F(3,2)*down,seal-F(7,10))>=0:
            expect='green'
        else:
            expect='yellow'
        assert expect==r[key]==s['weather']
trans = out['research26a']
assert trans['unknownSessions']==0 and trans['fiveScoreModelObserved'] is None and trans['missingSensitivityDates']==[]
counts=Counter(pairwise(states))
assert trans['matrix']=={a:{b:counts[a,b] for b in set(states)} for a in set(states)}
assert trans['pairs']==[
    dict(fromDate=dates[i-1],date=dates[i],to=states[i],retainedNext=states[i+1]==states[i] if i<11 else None,
         **{'from':states[i-1]}) for i in range(1,12) if states[i]!=states[i-1]]
runs=[]
for key,g in groupby(enumerate(states),lambda pair:pair[1]):
    segment=[dates[i] for i,_ in g]
    runs.append(dict(weather=key,start=segment[0],end=segment[-1],sessions=len(segment),
                     leftCensored=segment[0]==dates[0],rightCensored=segment[-1]==dates[-1]))
assert trans['runs']==runs
review=[]
assert len(out['research30a'])==2
for scope,cut in zip(out['research30a'],[F(9,10),F(4,5)]):
    assert F(scope['numerator'],scope['denominator'])==cut
    extremes=[]
    for i,s in enumerate(wx):
        low=F(s['decliners'],s['total'])
        high=1-F(s['advancers']+s['flat'],s['total'])
        assert (low>=cut)==(high>=cut)
        if low>=cut:
            extremes.append(i)
    assert scope['states']==['extreme' if i in extremes else 'outside' for i in range(12)]
    assert len(extremes)==len(scope['episodes'])
    for e,(i,end) in zip(scope['episodes'],pairwise(extremes+[len(dates)])):
        assert end-i>1 and e['lastExtreme']==dates[i] and e['exit']==dates[i+1]
        assert e['nextBoundary']==(dates[end] if end<len(dates) else None)
        assert e['boundary']==('extreme' if end<len(dates) else 'end-of-observation')
        assert e['leftCensored']==(i==0)
        window=range(i+1,end)
        assert [row['date'] for row in e['daily']]==[dates[j] for j in window]
        assert [row['weather'] for row in e['daily']]==[states[j] for j in window]
        for series,field in [('breadth',None),('joint','reportedNetCents'),('jointSensitivity','buyLessSellCents')]:
            success={j for j in window if lower_bounds[j]>=0 and (field is None or funds[j][field]>=0)}
            assert [row[series] for row in e['daily']]==[j in success for j in window]
            doubles=sorted(success.intersection({j-1 for j in success}))
            first=doubles[0] if doubles else None
            assert e[series]==dict(firstHit=dates[min(success)] if success else None,
                crossing=dates[first] if doubles else None, confirmation=dates[first+1] if doubles else None,
                failedAfterConfirmation=[dates[j] for j in window if doubles and j>first+1 and j not in success],
                lastUnconfirmed=dates[end-1] if not doubles and end-1 in success else None)
        p=e['projection']
        assert p['recoveredDate']==e['breadth']['crossing']
        assert p['status']==('recovered-observed' if p['recoveredDate'] else 'not-recovered-in-window')
        if p['recoveredDate']:
            assert p['sessionsFromTrough']==dates.index(p['recoveredDate'])-i
        series=[[dates[j],out['asOf'],src[j]['distribution']['source'],src[j]['revision'],src[j]['distribution']['scope'],
                 'issues',lower_bounds[j],src[j]['sha256']] for j in range(i,end)]
        digest=bytehash(dict(dim='breadth',series=series,direction='at-or-above',value=0))
        assert digest==p['seriesFingerprint']
        review.append(dict(threshold=str(cut),anchor=dates[i],exit=dates[i+1],hash=digest))
print(json.dumps(dict(outcome='matched',scope='independent method, same workstream, derived data only',
    resultSHA256=sha(here/'RESULT.json'),studySHA256=sha(here/'run.cjs'),verifierSHA256=sha(Path(__file__)),
    joinedInputSHA256=sha(bo/'docs/validation/digital-twin-20261211/original-followup-learning-market-20261215/regime-partial/NEXT_22_25_26_RESULT.json'),
    sessions=len(dates),adverseEndpoints=2*len(dates),pairs=sum(counts.values()),changes=len(trans['pairs']),
    segments=len(runs),episodes=review,distinctSeries=len({row['hash'] for row in review})),indent=2))
