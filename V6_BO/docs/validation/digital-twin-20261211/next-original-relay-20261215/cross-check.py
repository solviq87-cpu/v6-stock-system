"""Independent aggregate check, comparing provider records only on their declared days."""
from collections import Counter, defaultdict
from hashlib import sha256
import json
from pathlib import Path
from statistics import median
import sys

base=Path(__file__).resolve().parent
result=json.loads((base/'result.json').read_bytes())
reference={
 'dabanke-2026-12-02.json':'1b769a810ce9b7035d3b9aa6d49f45d41143fb27283e0a06bfc7d314058097c0',
 'dabanke-2026-12-04.json':'f31b5e8333f1c6305882e8e7e403777bc8b7b97da017f80d6ae8e8b7c639e076',
 'dabanke-20261207.json':'c4d140e08058027661c6f753493c6d1009766f11e7f85f1fad4560940115f415',
 'close-review-2026-12-10.json':'b56337a58c8b4928887dea4a9301900586c12aca5ecf33a523db00d2f873130e'
}
def read(name,h):
    data=(Path(sys.argv[1])/name).read_bytes()
    assert sha256(data).hexdigest()==h
    return json.loads(data)

study,proof=(read(k,h) for k,h in result['hashes'].items())
rows=study['rows']
assert len(rows)==len(proof['rows'])==len({p['originalSignalIdHash'] for p in proof['rows']})
assert study['sourceFileSha256']==proof['sourceFileSha256']==result['sourceFileSha256']
assert all(p['index']==i and all(p[k]==rows[i][k] for k in ('type','code','date','ts')) for i,p in enumerate(proof['rows']))
dates=json.loads((base.parents[3]/'config/research-calendar-2026.json').read_bytes())
opens=[x['date'].replace('-','') for x in dates['sessions'] if x['open']]
sessions={d:opens[i+1] for i,d in enumerate(opens[:-1])}

def label(r):
    if r['originalIntegrity']['validSameDay']:
        assert r['resolved']['date'].replace('-','')==r['date']
        return 'sealed' if r['resolved']['limitUp'] else 'notSealed'
    if r.get('resolved'):
        assert r['resolved']['date'].replace('-','')==sessions[r['date']]
        return 'wrongDate'
    return 'missing'

for r in rows:
    if r['originalIntegrity']['validNext']:
        assert r['nd']['date']==sessions[r['date']]
    else:
        assert not r.get('nd') and sessions[r['date']]=='20261216'
def verify(rs,out):
    nd=[r['nd'] for r in rs if r['originalIntegrity']['validNext']]
    assert (len(rs),len(nd),len(set(r['code'] for r in rs)))==(out['registered'],out['nextValid'],out['symbols'])
    assert sum(q['closeGain']>0 for q in nd)==out['nextUp']
    assert sum(q['closeGain']<0 for q in nd)==out['nextDown']
    assert sum(q['limitUp'] for q in nd)==out['nextSealed']
    assert sum(q['hit'] for q in nd)==out['highHit']
    assert sum(q['oneLine'] for q in nd)==out['oneLine']
    if nd:
        assert median(q['closeGain'] for q in nd)==out['changeRange'][1]
verify(rows,result['all'])
for kind,counts in result['byBase'].items():
    verify([r for r in rows if label(r)==kind],counts)
for kind,t in result['byType'].items():
    rs=[r for r in rows if r['type']==kind]
    verify(rs,t['all'])
    groups=defaultdict(list)
    for r in sorted(rs,key=lambda r:r['ts']):
        groups[r['code']].append(r)
    verify([g[0] for g in groups.values()],t['first'])
    assert Counter(str(len(g)) for g in groups.values())==t['repeats']['byLength']
    assert all(g[0]['originalStrategyVersionHash']!=row['originalStrategyVersionHash'] for g in groups.values() for row in g[1:])
    assert all(sessions[a['date']]<=b['date'] for g in groups.values() for a,b in zip(g,g[1:]))
    for date,versions in t['daily'].items():
        for version,o in versions.items():
            ds=[r for r in rs if r['date']==date.replace('-','') and r['originalStrategyVersionHash']==version]
            assert len(ds)==o['registered']
            assert sum(label(r)=='sealed' and r['nd']['limitUp'] for r in ds)==o['confirmedNextSealed']
    for key,out in t['sealedFeatures'].items():
        sample=[r for r in rs if label(r)=='sealed' and r['nd']['limitUp']==(key=='nextSealed')]
        assert len(sample)==out['rows'] and median(r['sealRatio'] for r in sample)==out['sealRatio'][1]
        assert median(r['prob'] for r in sample)==out['model'][1]
print('Verified retained identities, time windows, labels, type counts, versions and repeats')
prior={}
for file,h in reference.items():
    obj=read(file,h)
    d=obj['day']
    matches=[r for r in rows if r['date']==d.replace('-','')]
    if file.startswith('dabanke'):
        assert obj['index']['day']==d
        members=[(t['name'],v) for t in obj['index']['tiers'] for v in t['members']]
        lookup={v['code']:(tier,v) for tier,v in members}
        assert len(lookup)==len(members)
        counter=Counter()
        for r in matches:
            entry=lookup.get(r['code'])
            counter[(r['type'],label(r),entry[0] if entry else None,entry[1]['status'] if entry else None)]+=1
            if d=='2026-12-04':
                prior[r['code']]=(r,entry[1])
            if d=='2026-12-07':
                first,old=prior[r['code']]
                assert first['type']==r['type'] and first['price']==r['price']
                assert entry[1]['name']==old['name'] and 'ST' not in old['name'].upper()
                assert entry[1]['change']==first['nd']['nextPct']
                if r['originalIntegrity']['validSameDay']:
                    assert entry[1]['change']==r['resolved']['nextPct']
                assert (entry[1]['status']=='封住')==first['nd']['limitUp']
        print(d,dict(counter))
    else:
        assert d=='2026-12-10' and obj['broken']['tradeDate']==obj['sealed']['tradeDate']==d
        assert obj['broken']['complete'] and obj['sealed']['complete']
        conflict=[r for r in matches if label(r)=='notSealed']
        assert len(conflict)==1
        r=conflict[0]
        assert not any(v['symbol']==r['code'] for v in obj['sealed']['records'])
        found=[v for v in obj['broken']['records'] if v['symbol']==r['code']]
        assert len(found)==1 and found[0]['price']!=r['price']
        assert round(found[0]['changePct'],2)==r['resolved']['nextPct']
        print(d,'same-day negative label matched broken, not sealed; price differs, change agrees to two decimals')
