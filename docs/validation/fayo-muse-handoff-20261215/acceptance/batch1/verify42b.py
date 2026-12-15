"""Check the additional 42.b comparison via the earlier DAT result and Fraction arithmetic."""
import hashlib
import itertools
import json
import sys
from fractions import Fraction as F
from math import sqrt, isclose
from pathlib import Path
from statistics import mean

bo = Path(sys.argv[1])
base = bo / 'docs/validation/digital-twin-20261211'
result = json.loads(Path(__file__).with_name('42b.json').read_bytes())

def get(file, pin):
    raw = file.read_bytes()
    assert hashlib.sha256(raw).hexdigest() == pin
    return json.loads(raw)

def check(x, y):
    assert isclose(x, float(y), abs_tol=1e-14, rel_tol=1e-14), (x,y)

dat = get(base/'original-scope-acceptance-20261215/recovery-current/recovery30b-held-originals-result.json',
          'f54d783f8c56df01f51484710c394b7e6aedeae05e803183ebc315dbdd76ea5d')
m = {r['day']:r['distribution'] for r in dat['records'] if r['valid']}
relay = get(base/'next-original-relay-20261215/result.json',
            '25b59644c1c76852d7a8e170fd5288b54826d30fa1deed7b3daf4a14b4207378')
cal = get(bo/'config/research-calendar-2026.json', relay['calendar'])
trading = sorted(r['date'] for r in cal['sessions'] if r['open'])
assert len(m)==12 and len(set(trading))==len(trading)
daily = relay['byType']['yier']['daily']
records, missing, excluded, immature = [], [], 0, 0
for day, v in daily.items():
    t = min(d for d in trading if d>day)
    for version, r in v.items():
        n, k = r['confirmedBase'], r['confirmedNextSealed']
        excluded += r['registered']-n
        immature += r['registered']-r['maturity']
        if not n: continue
        row = (day,t,version,n,k)
        if day not in m or t not in m: missing.append(row)
        else: records.append(row)

fmt=lambda x:(x['date'],x['next'],x['version'],x['n'],x['k'])
assert sorted(records)==sorted(map(fmt,result['rows']))
assert sorted(missing)==sorted(map(fmt,result['unpaired']))
assert excluded==sum(x['count'] for x in result['excluded'])==17
assert immature==sum(x['immature'] for x in result['excluded'])==3
assert sum(r[3] for r in records+missing)==56 and sum(r[4] for r in records+missing)==19

def assess(rows, expected):
    rates, benchmarks, maxes, lower = [], [], [], []
    for t in sorted({r[1] for r in rows}):
        subset = [r for r in rows if r[1]==t]
        p = F(sum(r[4] for r in subset),sum(r[3] for r in subset))
        d = m[t]
        num, obs, tot = d['buckets']['limit_up'], d['adv']+d['dec']+d['flat'], d['total']
        assert num == d['upLimit'] and obs==d['observed']
        rates.append(p)
        benchmarks.append(F(num,obs))
        maxes.append(F(num+tot-obs,tot))
        earlier = m[subset[0][0]]
        lower.append(p-min(1,F(num+tot-obs,earlier['upLimit'])))
    assert expected['n']==sum(x[3] for x in rows)
    assert expected['k']==sum(x[4] for x in rows)
    assert expected['clusters']==len(rates)
    check(expected['meanRate'],mean(rates))
    check(expected['meanMarket'],mean(benchmarks))
    check(expected['meanDelta'],mean(rates)-mean(benchmarks))
    check(expected['meanDeltaAtMarketMax'],mean(rates)-mean(maxes))
    check(expected['conservativeConsecutiveDeltaBounds'][0],mean(lower))
    check(expected['conservativeConsecutiveDeltaBounds'][1],mean(rates))
    diffs = [x-y for x,y in zip(rates,benchmarks)]
    if len(rates)<5:
        assert expected['F05']=={'status':'unknown','reason':'insufficient-clusters','clusters':len(rates)}
    else:
        assert len(rates)==5
        se = sqrt((mean([x*x for x in diffs])-mean(diffs)**2)/4)
        check(expected['F05']['se'],se)
        for k,s in enumerate((-1,1)):
            check(expected['F05']['ci'][k],mean(diffs)+s*2.7764451051977987*se)
    return diffs

diffs=assess(records,result['combined'])
for version in {r[2] for r in records}:
    assess([r for r in records if r[2]==version],result['byVersion'][version])
for side,key in [('up','adv'),('down','dec')]:
    assess([r for r in records if 2*m[r[1]][key]>m[r[1]]['total']],result['byMarketMajority'][side])
tally=sum(abs(sum(a*b for a,b in zip(signs,diffs)))>=abs(sum(diffs))
          for signs in itertools.product((1,-1),repeat=len(diffs)))
assert tally == result['signFlip']['tails']
check(result['signFlip']['twoSided'],F(tally,2**len(diffs)))
assert result['statisticalEdge']=='unknown' and result['acceptanceChanged'] is False
print('42.b matched DAT independently, exact daily deltas', list(map(str,diffs)))
print('two-sided sign flips',tally,'of',2**len(diffs),'with no claim of cross-day independence')
