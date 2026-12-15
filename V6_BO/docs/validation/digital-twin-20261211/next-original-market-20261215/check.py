"""Independent arithmetic checks against four explicitly bound local inputs."""
import json
import sys
from collections import Counter, defaultdict
from decimal import Decimal as D
from hashlib import sha256
from pathlib import Path

if not __debug__:
    raise RuntimeError('assertions required')
root = Path(sys.argv[1])
observed = json.loads(Path(__file__).with_name('result.json').read_bytes(), parse_float=D)
inputs = []
for spec in observed['inputs']:
    raw = (root / spec['file']).read_bytes()
    assert sha256(raw).hexdigest() == spec['sha256'] and len(raw) == spec['bytes']
    inputs.append(json.loads(raw, parse_float=D))
saved, db, meta, sealed = inputs
state = saved['state']
for item in observed['indices']:
    records = next(x['bars'] for x in state['indexSeries'] if x['name'] == item['name'])
    prices = [D(price) for date, price in records if date >= '2026-11-30']
    assert len(prices) == 11
    changes = [round(100*(p/q-1), 6) for p,q in zip(prices[1:], prices)]
    assert list(item['returns'].values()) == changes
    assert round(100*(prices[-1]/prices[0]-1), 6) == item['windowChangePct']
for row in observed['sessionsByScope']:
    original = next(x for x in state['coverage'] if (x['day'],x['scope'])==(row['day'],row['scope']))
    assert original['adv']+original['dec']+original['flat']==original['observed']
    assert original['total']-original['observed']==row['missing']
    share = D(original['adv'])/original['observed']
    assert round(share,6)==row['extreme']['sessions'][0]['advShare']
    assert all(not x['weightSupportPattern'] and not x['divergence'] for x in row['divergence'])
    assert all((x['indexReturnPct']>0)==(share>D('.5')) for x in row['divergence'])
bins=db['index']['distribution']['buckets']
up=sum(bins[key] for key in ['limit_up','over_7','up_5_7','up_3_5','up_0_3'])
down=sum(bins[key] for key in ['limit_down','below_7','down_5_7','down_3_5','down_0_3'])
assert up==1556 and down==3887 and sum(bins.values())==5578
assert 100*(up+4)<35*5582 and observed['weather']['status']=='red'
tiers=Counter(x['status'] for t in db['index']['tiers'] for x in t['members'])
assert round(100*D(tiers['封住'])/(tiers['封住']+tiers['炸板']),2)==observed['weather']['metrics']['sealRate']
prior=state['closeWatch']['items']
net=[x['mainInflow'] for x in prior]
assert sum(net)*100==observed['flow']['netCents'] and sum(x>0 for x in net)==47 and sum(x<0 for x in net)==3
daily={(x['code'],x['net']) for x in db['disclosures']['rows'] if x['span']['start']==x['span']['end']}
assert len(daily)==57 and sum(round(x[1]*100) for x in daily)==observed['disclosure']['reportedNetCents']
themes={x['date']:x['metrics']['theme']['value'] for x in state['history'] if 'theme' in x['metrics']}
pairs=[(themes[x['previousDay']],themes[x['date']]) for x in state['history']
       if x['date']>='2026-12-01' and x['date'] in themes and x['previousDay'] in themes]
assert len(pairs)==6 and sum(l!=r for l,r in pairs)==observed['themes']['changed']
next_pool={x['c']:x['lbc'] for x in sealed['data']['pool']}
assert len(next_pool)==meta['fetched']==sealed['data']['tc']==40
assert max(next_pool.values())==3 and max(x['level'] for x in prior)==6
assert set(next_pool).intersection(x['code'] for x in prior)=={x['code'] for x in prior if next_pool.get(x['code'])==x['level']+1}
by_industry=defaultdict(list)
for item in prior:
    by_industry[item['sector']].append(item)
for g in observed['leaders']['priorLeaderGroups']:
    members=sorted(by_industry[g['industry']],key=lambda x:(-x['level'],x['firstSeal']))
    captain=members[0]
    assert (captain['level'],captain['firstSeal'])!=(members[1]['level'],members[1]['firstSeal'])
    assert (captain['code'] in next_pool)==g['leaderPromoted']
    assert len(members)-1==g['assists'] and sum(x['code'] in next_pool for x in members[1:])==g['assistsPromoted']
assert Counter(x['hybk'] for x in sealed['data']['pool']).most_common(1)==[('半导体',5)]
print('PASS: three index series, breadth by scope, risk band, flow, disclosures, themes and next-day board continuation')
