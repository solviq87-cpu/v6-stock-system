"""Only scope, identity and clock coverage. No monetary fields."""
import json, sys
from hashlib import sha256
from datetime import datetime
from pathlib import Path

if not __debug__:
    raise RuntimeError('enable assertions')
here = Path(__file__).parent
index = (here.parent/'index-10-inputs.json').read_bytes()
assert sha256(index).hexdigest()=='644f1b2e0e8127c14cecdd49af77d25aa917bc9b04d0ded0318c2fe562c70bf7'
facts = []
previous = set()
for pin in json.loads(index):
    day = pin['day']
    stamp = day if day!='2026-12-07' else '20261207'
    raw = (Path(sys.argv[1])/('dabanke-'+stamp+'.json')).read_bytes()
    assert sha256(raw).hexdigest()==pin['sha256']
    doc = json.loads(raw)
    channel = doc['disclosures']
    assert channel['day']==doc['day']==day
    assert doc['revision']==pin['revision']
    assert channel['source']=='打板客 · 交易所龙虎榜披露'
    assert channel['url']=='https://www.dabanke.com/lhb-'+day.replace('-','')+'.html'
    rows = channel['rows']
    singles = [x for x in rows if x['span']['multi'] is False]
    multis = [x for x in rows if x['span']['multi'] is True]
    assert len(rows)==channel['single']+channel['multi']
    assert len(set(x['code'] for x in rows))==channel['stocks']
    assert len(singles)==channel['single'] and len(multis)==channel['multi']
    assert all(r['span']['start']==day==r['span']['end'] for r in singles)
    assert all(r['span']['start']<day==r['span']['end'] for r in multis)
    assert all(r['reason'] and len(r['code'])==6 and r['code'].isdigit() for r in rows)
    codes = {r['code'] for r in singles}
    close = int(datetime.fromisoformat(day+'T15:00:00+08:00').timestamp()*1000)
    assert close<=channel['publishedAt']<close+9*3600000 and channel['publishedAt']<=channel['knownAt']<=doc['knownAt']
    facts.append(dict(day=day,revision=doc['revision'],bytes=len(raw),sha256=pin['sha256'],source=channel['source'],version=doc['version'],
        publishedAt=channel['publishedAt'],knownAt=channel['knownAt'],allChannelsAt=doc['knownAt'],single=len(singles),
        multiExcluded=len(multis),uniqueSingle=len(codes),priorSessionOverlap=len(previous&codes) if facts else None))
    previous = codes
print(json.dumps(facts,ensure_ascii=False,indent=2))
