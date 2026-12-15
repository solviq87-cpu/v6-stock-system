"""Independent arithmetic and identity checks, no source or symbol export."""
from decimal import Decimal as D, ROUND_HALF_UP
from fractions import Fraction
from hashlib import sha256
from pathlib import Path
import json
import sys

root = Path(sys.argv[1])
paired = json.loads(Path('result.json').read_text())
sector = json.loads(Path('sector.json').read_text())

def original(name, expected):
    raw = (root / name).read_bytes()
    assert sha256(raw).hexdigest() == expected
    return json.loads(raw, parse_float=D)

state = original('market-recovery-public.json', paired['sourceHash'])['state']
watch = state['closeWatch']
theme = original('dabanke-20261207.json', sector['sourceSha256'])['index']
em = original('original-factor/sealed.raw', paired['targetHash'])['data']
assert str(em['qdate']) == '20261215'
codes = {x['c'] for x in em['pool']}
prior = {x['code'] for x in watch['items']}
assert len(codes) == em['tc'] == len(em['pool']) == 40
assert watch['complete'] and len(prior) == len(watch['items']) == 50
assert len(prior & codes) == paired['retained']
assert watch['knownAt'] == paired['cutoff'] < paired['outcomeKnownAt']
assert all(max(x['barKnownAt'],x['detailKnownAt']) <= watch['knownAt'] for x in watch['items'])

# Hundredths of log-odds for integer-valued terms. Decimal arithmetic for
# amount ratios, sigmoid and final half-up rounding.
def logistic(z):
    return int((100/(1+(-z/100).exp())).quantize(1, rounding=ROUND_HALF_UP))

matrix = []
for x in watch['items']:
    part = sum(y['sector']==x['sector'] for y in watch['items'])
    amount, cap, lock = map(D,[x['amount'],x['floatCap'],x['sealAmount']])
    rate = min(lock / cap * 100,D('.6')).quantize(D('.01'), rounding=ROUND_HALF_UP)
    first = x['firstSeal'][:5]
    to = x['turnover']
    quote = (min(x['level']-1,4)*55 + min(lock / amount,1)*200 + rate*220
             - (100 if cap >= 50000000000 else 50 if cap >= 10000000000 else 0)
             - x['breakCount'] * 30 + (10 if first <= '10:00' else -20 if '13:00' <= first < '14:00' else 0)
             + (30 if 5 <= to <= 20 else 15 if to < 1 else -40 if to > 35 else 0))
    components = [quote, 16*min(8,part), 20*int(x['aboveMa5'])]
    z = sum(components)-225  # 14 December is Monday
    matrix.append([x['code'],int(x['code'] in codes),logistic(z),*[logistic(z-v) for v in components]])

vector = sha256(json.dumps(matrix,separators=(',',':')).encode()).hexdigest()
assert vector == paired['vectorHash']
checks = {}
for i, result in enumerate(paired['comparisons']):
    delta = [(row[3+i]-100*row[1])**2-(row[2]-100*row[1])**2 for row in matrix]
    signs = [sum(d>0 for d in delta),sum(d<0 for d in delta),delta.count(0)]
    assert signs == [result[k] for k in ('positivePairs','negativePairs','flatPairs')]
    exact = Fraction(sum(delta),100*len(delta))
    checks[result['originalCondition']] = {'qualityDeltaPctExact':str(exact),'signs':signs,
        'jsMeanMinusExact':str(D(str(result['meanPairedDifferencePct']))-D(exact.numerator)/D(exact.denominator))}

features, outcomes, queries = {}, {}, {}
observed = {r['code'] for t in theme['tiers'] for r in t['members'] if r['status']=='封住'}
for index, t in enumerate(theme['themes']):
    group = {x['code'] for x in t['members']}
    assert len(group)==t['active'] and len(group & observed)==t['sealed']
    label = 'theme-%02d' % (index+1)
    features[label] = Fraction(len(group & observed),len(group))
    outcomes[label] = Fraction(len(group & prior),len(group))
    queries[label] = Fraction(len(group & codes),len(group))
assert len(sector['rows']) == len(queries) == 12
all_mean = sum(outcomes.values()) / len(outcomes)
neighbour_means = set()
for row in sector['rows']:
    query = queries[row['id']]
    nearest = sorted(features, key=lambda k:(abs(query-features[k]),k))[:10]
    assert nearest == row['neighbours']
    m = sum(outcomes[k] for k in nearest) / len(nearest)
    neighbour_means.add(str(m))
    assert row['meanH5'] == float(m)
    assert row['allH5'] == float(all_mean)
print(json.dumps({'vectorHash':vector,'probabilitiesChecked':4*len(matrix),
 'pairedComparisons':len(matrix)*3,'checks':checks,'queries':len(queries),
 'uniqueQueryValues':len(set(queries.values())),'nearestCompared':10*len(queries),
 'neighbourH5':sorted(neighbour_means),'allH5':str(all_mean)},indent=2))
