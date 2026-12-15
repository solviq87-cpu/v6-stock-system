"""Independent verification by integer interval signs, no application imports."""
import datetime as dt
import hashlib
import json
from fractions import Fraction
from pathlib import Path

def pinned(f,h):
    raw=f.read_bytes()
    assert hashlib.sha256(raw).hexdigest()==h
    return json.loads(raw)

root=Path(__file__).resolve().parents[1]
plan=pinned(root/'dat-breadth-review/RECOVERY_30B_PLAN.json','a2b92d1cb94fb86daea37a096de39cee4b73880ada3994bfbc47d36e18e63bf7')
manifest=pinned(root/'dabanke-existing-originals-readout.json','da490e208e7c5c74fa36c7b573ea24750dcf6e4e17edc383ffd7f786a988d063')
dates=plan['sourceWindow']['tradeDates']
calendar=json.loads(Path('/workspace/next-market/V6_BO/config/research-calendar-2026.json').read_text())['sessions']
assert [x['date'] for x in calendar if x['open'] and dates[0]<=x['date']<=dates[-1]]==dates
assert len(manifest)==len(dates)==12 and sum(x['size'] for x in manifest)==1375576
zone=dt.timezone(dt.timedelta(hours=8))
def china(ts):return dt.datetime.fromtimestamp(ts/1000,zone).isoformat(timespec='milliseconds')
observations=[]
themes=[]
codes=[]
for date,spec in zip(dates,manifest):
    p=Path(spec['path'])
    assert p.parent==Path('/workspace/private-prod-evidence') and p.name in [f'dabanke-{date}.json',f'dabanke-{date.replace("-","")}.json']
    report=pinned(p,spec['sha256'])
    index=report['index']
    rec=index['distribution']
    assert report['day']==index['day']==rec['day']==date and index['mode']==report['mode']=='收盘'
    assert rec['source']==plan['sourceIdentity']['source'] and rec['scope']==plan['sourceIdentity']['expectedScope'] and rec['kind']=='market-distribution'
    assert china(rec['quoteAt']).startswith(date) and china(rec['quoteAt'])[11:19]>='15:00:00'
    assert rec['quoteAt']<=rec['knownAt']<=index['knownAt']<=report['knownAt']
    up,down,flat,n,total=[rec[k] for k in ('adv','dec','flat','observed','total')]
    assert all(type(x) is int and x>=0 for x in (up,down,flat,n,total))
    assert up+down+flat==n and 0<n<=total
    bins=rec['buckets']
    assert len(bins)==11 and bins['flat']==flat and all(type(x) is int and x>=0 for x in bins.values())
    assert sum(bins[k] for k in ['limit_up','over_7','up_5_7','up_3_5','up_0_3'])==up
    assert sum(bins[k] for k in ['limit_down','below_7','down_5_7','down_3_5','down_0_3'])==down
    assert (bins['limit_up'],bins['limit_down'])==(rec['upLimit'],rec['downLimit'])
    gap=total-n
    low=up-down-gap
    high=up-down+gap
    assert (low>=0)==(high>=0)
    observations.append(dict(day=date,net=up-down,observed=n,total=total,ratio=str(Fraction(up-down,n)),
        lower=str(Fraction(low,total)),upper=str(Fraction(high,total)),
        quoteAt=china(rec['quoteAt']),knownAt=china(rec['knownAt']),topKnownAt=china(report['knownAt'])))
    themes.append(set(x['name'] for x in index['themes']))
    if date==dates[0]:
        topTier=index['tiers'][0]
        assert topTier['name']=='3进4' and topTier['total']==len(topTier['members'])
        locked={m['code'] for m in topTier['members']}
    def traverse(x):
        if isinstance(x,dict):
            if x.get('code') in locked and type(x.get('change')) in (int,float):yield x['code']
            for v in x.values():yield from traverse(v)
        elif isinstance(x,list):
            for y in x:yield from traverse(y)
    codes.append(len(set(traverse(report))))
signs=''.join('+' if x['net']>=0 else '-' for x in observations)
anchor=signs.index('-')
start=signs.index('++',anchor+1)
assert plan['30h']['budget']['maxTrials']==1 and signs[start+2]=='-'
print(json.dumps(dict(source='archived-derived',observations=observations,signs=signs,anchor=dates[anchor],firstKept=dates[start],
    confirmedBy=dates[start+1],refutedBy=dates[start+2],sessionsFromAnchor=start-anchor,
    firstThemeCount=len(themes[0]),persistingThemeLabels=len(set.intersection(*themes)),
    highestTierCodes=len(locked),dailyCountsWithAnyChangeField=codes),indent=2))
