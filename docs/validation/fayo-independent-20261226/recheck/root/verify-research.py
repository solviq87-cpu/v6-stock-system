"""Reconcile the three independent samples against the immutable open list. Read-only offline check."""
from pathlib import Path
from collections import Counter
from datetime import datetime
from decimal import Decimal
import csv, hashlib, json, sys

D=Path(__file__).resolve().parents[1]
C=Path(sys.argv[1]).resolve()
base=C/'docs/validation/fayo-unified-20261226/open.csv'
def sha(f):
    return hashlib.sha256(f.read_bytes()).hexdigest()
def rows(f):
    with f.open(encoding='utf-8-sig',newline='') as o:
        return list(csv.DictReader(o))

assert sha(base)=='6463b4424d9b4ef9462b50243e92c9d931d5b92851881f10359d497d07f16b6a'
with base.open(encoding='utf-8-sig',newline='') as f:
    columns,*original=csv.reader(f)
items={r[0]:r for r in original}
prior={k for k,r in items.items() if r[5]=='技术通过待签收'}
assert len(items)==len(original)==276 and len(prior)==29
def assigned(r):
    k=r[1][:2]
    if r[0]=='STR08' or k in '08 09 10 11 12 13 15 26'.split():
        return 'strategy'
    if r[0] in {'FN043','STR06','ACT14','SITE01'} or k in '14 16 18 21 22 29 31'.split():
        return 'business'
    return 'market' if k in '02 03 04 05 06 17 24'.split() else 'root'
answer={}
reviewed=set()
yes=set()
for team in ('market','business','strategy'):
    file=D/team/'rows.csv'
    data=rows(file)
    ids={r['id'] for r in data}
    assert ids=={k for k,r in items.items() if assigned(r)==team}
    assert len(ids)==len(data) and reviewed.isdisjoint(ids)
    reviewed.update(ids)
    assert all(r['decision'] in ('建议通过','保留') and r['evidence'].strip() and r['next'].strip() for r in data)
    rec={r['id'] for r in data if r['decision']=='建议通过'}
    yes.update(rec)
    answer[team]=dict(sha256=sha(file),reviewed=len(data),retained=len(ids-rec),
                      inherited=sorted(rec&prior),additional=sorted(rec-prior),heldPrior=sorted((ids&prior)-rec))
assert len(reviewed)==201 and len(set(items)-reviewed)==75
answer['subtotal']=dict(covered=len(reviewed),suggested=len(yes),overlapWithPrior=len(yes&prior),
                        outsidePrior=len(yes-prior),unreviewedInThisSubset=len(items)-len(reviewed),
                        signoffsByThisReview=0)

# The reported fields are compared to the original timestamp differences. AM lacks per-symbol receipts.
batches=rows(D/'market/intraday-batches.csv')
assert len({b['version'] for b in batches})==len(batches)==23
for key in ('am','pm'):
    z=[b for b in batches if b['session']==key]
    assert [int(b['number']) for b in z]==list(range(1,len(z)+1))
    gaps=[]
    for b in z:
        assert int(b['count'])==5584
        parse=datetime.fromisoformat
        assert parse(b['start'])<=parse(b['collected'])<=parse(b['save'])<=parse(b['publication'])
        if b['number']=='1':
            assert b['publishedGapMs']==''
            continue
        diff=parse(b['publication'])-parse(z[int(b['number'])-2]['publication'])
        elapsed=diff.days*86400000+diff.seconds*1000+diff.microseconds//1000
        assert int(b['publishedGapMs'])==elapsed
        gaps.append(elapsed)
    covered=[b for b in z if b['orderedWithin10mAtPublication']!='']
    assert len(covered)==(0 if key=='am' else 12)
    answer[key]=dict(batches=len(z),publicationGaps=len(gaps),overTenMinutes=sum(g>600000 for g in gaps),
                     longestMs=max(gaps),perStockBatches=len(covered),
                     within10Minutes=sum(int(b['orderedWithin10mAtPublication']) for b in covered) if covered else None,
                     speedRows=sum(int(b['nativeSpeed']) for b in covered) if covered else None)

r=rows(D/'strategy/dedup-health.csv')
assert len({(x['day'],x['factor']) for x in r})==len(r)==545
assert set(Counter(x['day'] for x in r).values())=={5} and len({x['factor'] for x in r})==5
assert all(int(x['used'])+int(x['remaining'])==6 for x in r)
change=lambda k:sum(x[k+'Original']!=x[k+'Unique'] for x in r)
n=dict(icReversed=sum(Decimal(x['icOriginal'])*Decimal(x['icUnique'])<0 for x in r
                      if x['icOriginal'] and x['icUnique']),
       effectChanged=change('status'),stateChanged=change('state'),warningChanged=change('reasons'),
       alertOnlyBefore=sum(x['decayOriginal']>x['decayUnique'] for x in r),
       alertOnlyAfter=sum(x['decayOriginal']<x['decayUnique'] for x in r))
d=json.loads((D/'strategy/dedup-health.json').read_bytes())
assert sha(D/'strategy/dedup-health.csv')==d['csv'] and d['n']==n
answer['learningSensitivity']=n
s,=[v for v in rows(D/'strategy/warm-technical.csv') if v['declaredKey']=='sameCoverage/six-multiple-vs-single'
    and v['environment']=='all' and v['support']=='as-shipped']
assert int(s['symbolDays'])==sum(int(s[f]) for f in ('passRows','failRows','unknownOrOutside'))==1167*60
assert Decimal(s['lower95Bp'])<0<Decimal(s['upper95Bp'])
answer['resonanceSummaryOnly']={k:s[k] for k in ('hitsWithPrice','controlsWithPrice','pairedDays','dailyDeltaBp','lower95Bp','upper95Bp')}
print(json.dumps(answer,ensure_ascii=False,indent=2))
