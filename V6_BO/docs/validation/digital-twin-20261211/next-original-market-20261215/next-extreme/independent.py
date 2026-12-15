"""Independent arithmetic for the two research rules, from the pinned local originals."""
from collections import Counter
from decimal import Decimal
from fractions import Fraction
from hashlib import sha256
import json
from pathlib import Path
import sys

if not __debug__:
    raise RuntimeError("assertions required")
here=Path(__file__).parent
result=json.loads((here/'result.json').read_bytes())
bindings=json.loads((here.parent/'index-10-inputs.json').read_bytes())
sources=[]
for pin in bindings:
    day=pin['day']
    file=Path(sys.argv[1])/('dabanke-'+('20261207' if day=='2026-12-07' else day)+'.json')
    raw=file.read_bytes()
    assert sha256(raw).hexdigest()==pin['sha256']
    src=json.loads(raw,parse_float=Decimal)['index']
    assert src['day']==day and src['signals']['quoteAt']<=src['knownAt']
    sources.append(src)

def codes(src,rule):
    hits=next(g for g in src['signals']['groups'] if g['name']==rule)
    assert not hits['negative']
    return {m['code'] for m in hits['members']}

def sealed(src):
    return {m['code'] for t in src['tiers'] for m in t['members'] if m['status']=='封住'}

def stocks(src):
    all_members={m['code']:(t['name'],m) for t in src['tiers'] for m in t['members']}
    assert len(all_members)==sum(len(t['members']) for t in src['tiers'])
    return all_members

rules=['放量突破','烂板回封']
assert len(sources)==len(result['days'])==12
evaluations=[]
for i,x in enumerate(sources):
    day=result['days'][i]
    assert day['date']==x['day']
    breadth=x['distribution']
    eco=next(t for t in x['ecology'] if t['label']=='当日封板')
    assert len(sealed(x))==eco['success']
    red=100*breadth['adv']<35*breadth['observed'] or breadth['downLimit']>breadth['upLimit'] or 2*eco['success']<eco['total']
    assert red==(day['weather']=='red')
    hits=[codes(x,rule)&sealed(x) for rule in rules]
    assert (len(hits[0]|hits[1]),len(hits[0]&hits[1]))==(day['unique'],day['overlap'])
    if i==len(sources)-1:
        assert [len(group) for group in hits]==result['terminalUnknown']
        break
    today=stocks(x)
    y=sources[i+1]
    following=stocks(y)
    one=codes(y,'一字板')
    down=y['distribution']['dec']*2>y['distribution']['total']
    at_risk=set()
    for j,group in enumerate(hits):
        for symbol in group:
            height=1 if today[symbol][0]=='首板' else int(today[symbol][0].split('进')[1])
            tier,row=following[symbol]
            assert tier==f'{height}进{height+1}'
            ret=row['change'] if row['name']==today[symbol][1]['name'] and row['status']!='停牌' else None
            evaluations.append((j,red,down,ret))
            if symbol in one and ret is not None:
                assert row['firstSeal'].startswith('09:25:') and row['status']=='封住'
                at_risk.add(symbol)
    assert len(at_risk)==result['daily'][i]['uniqueNextOneWord']
for key,direction in [('all',None),('majorityDown',True),('other',False)]:
    for i,rule in enumerate(rules):
        reported=next(x for x in result[key]['strategies'] if x['strategyId']==rule)
        for cohort,red in [('selected',False),('filteredOut',True),('unfiltered',None)]:
            expected=reported[cohort]
            selected=[v for j,r,d,v in evaluations if i==j and (red is None or r==red) and (direction is None or d==direction)]
            active=[Fraction(v) for v in selected if v is not None]
            assert len(selected)==expected['count']
            assert len(active)==expected.get('mature',expected.get('matured'))
            assert sum(v<0 for v in active)==expected.get('negative',expected.get('errorSelected'))
            assert abs(float(sum(active)/len(active))-expected.get('meanQuoteChangePct',expected.get('meanMaturedReturnPct')))<=0.00000051
print('PASS: 12 archived files, 12 same-day intersections, original red filter, 11 successor cohorts, 18 exposure groups')
print('Signals',len(evaluations),'known outcomes',sum(v is not None for *_,v in evaluations))
