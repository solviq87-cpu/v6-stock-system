"""Independent Decimal sums of held original 11 sessions, plus inherited 09.h."""
from decimal import Decimal, ROUND_HALF_UP
from datetime import datetime
from pathlib import Path
from hashlib import sha256
from collections import defaultdict
from itertools import accumulate
import sys, json

if not __debug__:
    raise RuntimeError('assertions required')
here = Path(__file__).parent
main = json.loads((here/'result.json').read_bytes())
inputs = json.loads((here/'metadata.json').read_bytes())
prior = json.loads((here.parent/'result.json').read_bytes())['disclosure']
assert len(main['days']) == len(inputs) == 12
sign = lambda x: (x>0)-(x<0)
cents = lambda x: int((Decimal(x)*100).quantize(Decimal(1),rounding=ROUND_HALF_UP))
ms = lambda text: round(datetime.fromisoformat(text).timestamp()*1000)
unequal = []
all_days = []
for m, day in zip(inputs,main['days']):
    d = m['day']
    assert d == day['day']
    if d == '2026-12-07':
        assert day['inherited09h'] and all(day[k]==v for k,v in prior.items())
        all_days.append((prior['reportedNetCents'],prior['buyLessSellCents']))
        continue
    f = (Path(sys.argv[1])/('dabanke-'+d+'.json')).read_bytes()
    assert sha256(f).hexdigest()==m['sha256']
    dec = json.loads(f,parse_float=Decimal)['disclosures']
    assert dec['day']==d and dec['knownAt']==day['knownAt']==m['knownAt']
    groups = defaultdict(set)
    for r in dec['rows']:
        if r['span']['start']==d==r['span']['end']:
            groups[r['code']].add(tuple(cents(r[k]) for k in ('buy','sell','net')))
    assert len(groups)==m['uniqueSingle'] and all(len(s)==1 for s in groups.values())
    buys,sales,nets = zip(*(next(iter(s)) for s in groups.values()))
    arithmetic = [b-s for b,s in zip(buys,sales)]
    assert sum(nets)==day['reportedNetCents']
    assert sum(buys)-sum(sales)==day['buyLessSellCents']
    assert sum(a!=n for a,n in zip(arithmetic,nets))==day['notExact']
    diff = [(sign(n),sign(a)) for a,n in zip(arithmetic,nets) if sign(a)!=sign(n)]
    assert len(diff)==day['oppositeSigns']
    unequal.extend((d,n,a) for n,a in diff)
    assert [sum(sign(n)==s for n in nets) for s in (1,0,-1)]==[day[k] for k in ('positive','zero','negative')]
    all_days.append((sum(nets),sum(arithmetic)))
dates = [m['day'] for m in inputs]
assert dates==main['dates']
start = next(i for i,t in enumerate(all_days) if t[0]<0)
projection = main['originalProjection']
assert projection['troughDate']==dates[start]
assert 100*projection['cumulativeRecoveryThreshold']==-all_days[start][0]
assert len(projection['series'])==len(dates)-start-1
for i,item in enumerate(projection['series'],start+1):
    assert item['tradeDate']==dates[i]
    assert item['netFlow']*100==all_days[i][0]
    assert item['cumulativeNetFlow']*100==sum(r[0] for r in all_days[start+1:i+1])
for j,key in enumerate(['reported','arithmeticSensitivity']):
    result = main[key]
    cum = list(accumulate(t[j] for t in all_days[start:]))
    assert [v['cumulativeCents'] for v in result['path']]==cum
    crossed = [v>=0 for v in cum]
    assert not crossed[0]
    a = start+crossed.index(True)
    b = start+next(i for i,(l,r) in enumerate(zip(crossed,crossed[1:])) if l and r)
    assert dates[a]==result['firstCrossing']
    assert (dates[b],dates[b+1])==(result['firstConfirmedStart'],result['confirmation'])
    assert max(m['knownAt'] for m in inputs[:b+2])==ms(result['confirmationKnownByArchive'])
    if j==0:
        assert dates[a]==projection['recoveryDate']
        assert a-start==projection['sessionsToRecover']
    print(key,'PASS: first crossing',dates[a],'confirmation',dates[b+1],result['confirmationKnownByArchive'])
print('Day sign differences',sum(sign(x)!=sign(y) for x,y in all_days))
print('Security-day sign differences (day, reported, arithmetic)',unequal)
print('Inherited 2026-12-07 signs differing',prior['oppositeSigns'])
print({k:sum(d[k] for d in main['days']) for k in ('single','multiExcluded','uniqueSingle','repeatedReasons','notExact','oppositeSigns')})
