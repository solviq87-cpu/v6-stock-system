"""Check the new study against the restricted projections. No row-level output."""
from collections import Counter
from datetime import datetime, timezone, timedelta
from hashlib import sha256
import json
from pathlib import Path
from statistics import median
import sys

base = Path(__file__).resolve().parent
result = json.loads((base / 'result.json').read_bytes())
calendar = (base.parents[3] / 'config/research-calendar-2026.json').read_bytes()
assert sha256(calendar).hexdigest() == result['calendar']
sessions = [v['date'].replace('-', '') for v in json.loads(calendar)['sessions'] if v['open']]

def load(name):
    body = (Path(sys.argv[1]) / name).read_bytes()
    assert sha256(body).hexdigest() == result['files'][name]
    return json.loads(body)

source = load('legacy-auction-learning-research-projection.json')
proof = load('legacy-auction-cal-presence.json')
rows = source['rows']
assert source['originalDenominator'] == 584 == sum(source['rejected'].values()) + len(rows)
assert proof['sourceFileSha256'] == source['sourceFileSha256'] == result['sourceFileSha256']
assert proof['parentProjectionSha256'] == result['files']['legacy-auction-learning-research-projection.json']
assert len({(r['date'],r['code']) for r in rows}) == len(rows) == len(proof['rows']) == 28
local = timezone(timedelta(hours=8))
for i, (r, c) in enumerate(zip(rows, proof['rows'])):
    assert c['index'] == i and c['originalHasCal'] is True
    assert all(r[k] == c[k] for k in ('type','date','code','ts'))
    t = datetime.fromtimestamp(r['ts']/1000, local)
    assert r['date'] == t.strftime('%Y%m%d') == r['resolved']['date'].replace('-','') and r['type']=='auczt'
    assert (9,30) <= (t.hour,t.minute) < (15,0)
    assert r['originalIntegrity']['validSameDay'] and not r['void'] and r['price']>0
    assert r['resolved']['mode']=='当日'
    nd = r.get('nd')
    assert r['originalIntegrity']['validNext'] == bool(nd)
    if nd:
        assert nd['date'] == sessions[sessions.index(r['date']) + 1]
        assert nd['integrity']['targetDate'].replace('-','') == nd['date']
        assert nd['integrity']['version'] == 'calendar-final-ohlcv-v1'
        assert nd['hit'] == (nd['maxGain']>=3)

def verify(group, data):
    assert len(group)==data['rows'] and len({r['code'] for r in group})==data['symbols']
    for name,field in [('score','score'),('modelEstimate','prob')]:
        v = [r[field] for r in group]
        assert data[name] == dict(min=min(v),median=median(v),max=max(v))
    day = [r['resolved']['nextPct'] for r in group]
    assert data['dayChange'] == dict(min=min(day),median=median(day),max=max(day))
    assert sum(v<0 for v in day)==data['down'] and sum(v>0 for v in day)==data['up']
    next_check(group,data['next'])

def next_check(group,data):
    nd=[r['nd'] for r in group if r.get('nd')]
    assert len(nd)==data['mature'] and len(group)-len(nd)==data['missing']
    assert sum(n['hit'] for n in nd)==data['highHit'] and sum(n['limitUp'] for n in nd)==data['limitUp']
    assert sum(n['oneLine'] for n in nd)==data['oneLine']
    close=[n['closeGain'] for n in nd]
    assert data['closeGain']==dict(min=min(close),median=median(close),max=max(close))
    assert sum(v<0 for v in close)==data['down'] and sum(v>0 for v in close)==data['up']

def compare(group,data):
    sealed=[r for r in group if r['resolved']['limitUp']]
    missed=[r for r in group if not r['resolved']['limitUp']]
    verify(sealed,data['sealed'])
    verify(missed,data['notSealed'])
    # How often do failed rows also have the observed successful rows' features?
    def within(r,field):
        values=[s[field] for s in sealed]
        return min(values)<=r[field]<=max(values)
    return dict(success=len(sealed),failure=len(missed),
                failureInBothRanges=sum(within(r,'prob') and within(r,'score') for r in missed))

excluded=[r for r in rows if r['resolved']['limitUp'] and r['resolved']['maxGain']<=.5]
live=[r for r in rows if r not in excluded]
assert len(excluded)==result['status']['posthoc']==7
verify(excluded,result['posthoc'])
next_check(rows,result['allLabelsNext'])
next_check(live,result['beforeClose']['next'])
for d in result['dates']:
    subset=[r for r in rows if r['date']==d['date'].replace('-','')]
    assert set(r['originalStrategyVersionHash'] for r in subset)=={d['versionDigest']}
    assert Counter(datetime.fromtimestamp(r['ts']/1000,local).strftime('%H:%M') for r in subset)==d['registrationMinutes']
    print(d['date'],compare([r for r in subset if r in live],d['eligible']))
first={}
for r in sorted(rows,key=lambda x:x['ts']):
    first.setdefault(r['code'],r)
print('beforeClose',compare(live,result['beforeClose']))
print('firstOnly',compare([r for r in first.values() if r in live],result['firstOnly']))
print('verified restricted chronology, same and next outcomes, group denominators and feature ranges')

# T+1 sign cohorts use the same predeclared baseline for both days.
# Reuse the retained labels; the mandatory original validity bit was checked above.
for label, rs in [('live',live), ('firstOnly',[r for r in first.values() if r in live])]:
    for sign in ('up','down','flat','unknown'):
        def t1(r):
            n=r.get('nd')
            return 'unknown' if not n else 'up' if n['closeGain']>0 else 'down' if n['closeGain']<0 else 'flat'
        subset=[r for r in rs if t1(r)==sign]
        if not subset:
            print(label,sign,'n=0')
            continue
        gains=[r['nd']['closeGain'] for r in subset if r.get('nd')]
        print(label,sign,dict(n=len(subset),symbols=len({r['code'] for r in subset}),
             byDate=dict(Counter(r['date'] for r in subset)),
             sameDaySealed=sum(r['resolved']['limitUp'] for r in subset),
             nextHighHit=sum(r['nd']['hit'] for r in subset if r.get('nd')) if gains else None,
             closeRange=(min(gains),round(median(gains),3),max(gains)) if gains else None))
