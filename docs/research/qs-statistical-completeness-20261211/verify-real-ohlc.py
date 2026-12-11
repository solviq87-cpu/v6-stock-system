"""Independent stdlib arithmetic on the same archived rows, not external truth."""
import gzip, hashlib, json, math, statistics
from pathlib import Path

folder=Path(__file__).resolve().parent
root=folder.parents[2]
raw=gzip.decompress((root/'docs/validation/fayo-intelligence-quality-20261130/live-intake/archive/000001.json.gz').read_bytes())
assert hashlib.sha256(raw).hexdigest()=='2ce5cfad9814314fd90645e54a722dc262308bfabff2c734720a6702b1e40d67'
bars=json.loads(raw)['data']['bars']
result=json.loads((folder/'real-ohlc-result.json').read_text())
o,c,r,hl,rs=[],[],[],[],[]
for a,b in zip(bars,bars[1:]):
    o.append(math.log(b['open']/a['close']))
    c.append(math.log(b['close']/b['open']))
    r.append(math.log(b['close']/a['close']))
    hl.append(math.log(b['high']/b['low'])**2)
    rs.append(math.log(b['high']/b['open'])*math.log(b['high']/b['close'])+math.log(b['low']/b['open'])*math.log(b['low']/b['close']))
n=len(r)
k=.34/(1.34+(n+1)/(n-1))
values={'parkinson':statistics.mean(hl)/(4*math.log(2)),
        'garmanKlass':statistics.mean([.5*h-(2*math.log(2)-1)*x*x for h,x in zip(hl,c)]),
        'rogersSatchell':statistics.mean(rs),
        'yangZhang':statistics.variance(o)+k*statistics.variance(c)+(1-k)*statistics.mean(rs),
        'closeToClose':statistics.variance(r)}
deltas={key:abs(value-result['estimates'][key]['dailyVariance']) for key,value in values.items()}
assert all(delta<1e-12 for delta in deltas.values())
# Independent all-ordered-pairs definition; no production peak recurrence.
dd=max(100*(1-b['close']/a['close']) for i,a in enumerate(bars) for b in bars[i:])
assert abs(dd-result['pathRisk']['maxDrawdownPct'])<1e-10
assert n==119 and result['coverage']['independentMatureEffectSamples']==0
receipt={'researchId':'QS-REAL-OHLC-01','status':'arithmetic-reproduced-on-supplied-archive',
         'implementation':'Python stdlib statistics/math + all ordered close pairs',
         'inputSha256':hashlib.sha256(raw).hexdigest(),'returnObservations':n,
         'varianceAbsoluteDeltas':deltas,'drawdownAbsoluteDeltaPct':abs(dd-result['pathRisk']['maxDrawdownPct']),
         'sourceIndependentlyAuthenticated':False,'causalEffectVerified':False,'networkCalls':0}
(folder/'real-ohlc-independent.json').write_text(json.dumps(receipt,indent=2)+'\n')
print(json.dumps(receipt,indent=2))
