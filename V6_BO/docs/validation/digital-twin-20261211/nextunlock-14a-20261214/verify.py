#!/usr/bin/env python3
"""Independent recomputation for nextunlock A-group (no Node, no shared code)."""
import json, math, pathlib
WT = pathlib.Path('/home/hatch/workspace/goals/fayo-dtl/hidden_files/wt-integration369')
res = json.load(open(pathlib.Path(__file__).parent / 'result.json'))
readout = json.load(open(WT/'V6_BO/docs/validation/digital-twin-20261211/chronic-underwater-20261213/readout.json'))
idx = json.load(open(WT/'V6_BO/docs/validation/digital-twin-20261211/index-divergence-result.json'))
pairs = idx['computed']['derivedPairs']
errs = []
def chk(name, a, b, tol=1e-9):
    if a is None or b is None or abs(a-b) > tol: errs.append(f'{name}: {a} vs {b}')

# 14.a pooled underwater-up-volume-below H5
for gname in ['underwater-up-volume-below','underwater-down-volume-below','at-window-peak-volume-above']:
    n=up=down=flat=0; wm=0.0
    for c in readout['cases']:
        for h in c['horizons']:
            if h['horizon']!=5: continue
            s=h['byGroup'][gname]; n+=s['n']; up+=s['up']; down+=s['down']; flat+=s['flat']
            if s['meanPct'] is not None: wm+=s['meanPct']*s['n']
    p=[x for x in res['chronic14a']['pooledKeyGroups'] if x['group']==gname and x['horizon']==5][0]
    assert (p['n'],p['up'],p['down'],p['flat'])==(n,up,down,flat), gname
    chk(gname+' mean', p['meanPct'], wm/n)
    chk(gname+' upShare', p['upShare'], up/n)
# episodes ongoing bars
for c,e in zip(readout['cases'], res['chronic14a']['episodes']):
    assert e['symbol']==c['symbol']
    assert e['pathSummary']['ongoingUnderwaterObservedBars']==c['pathSummary']['ongoingUnderwaterObservedBars']
# 23.a event windows
def cum(rows,k):
    a=1.0
    for r in rows: a*=1+r[k]['priceChangePct']/100
    return 100*(a-1)
ev=[i for i,p in enumerate(pairs) if p['date']=='2026-11-30'][0]
for name,rows in [('eventDay',pairs[ev:ev+1]),('pre5',pairs[ev-5:ev]),('pre20',pairs[ev-20:ev])]:
    w=res['event23a'][name]
    chk(name+' stock', w['stock600000Pct'], cum(rows,'stock'))
    chk(name+' sh', w['shanghaiPct'], cum(rows,'shanghai'))
    chk(name+' sz', w['shenzhenPct'], cum(rows,'shenzhen'))
# 22.b measurements: equal-weight index level path
level=peak=trough=100.0; peakd=troughd=pairs[0]['date']
for p in pairs:
    level*=1+((p['shanghai']['priceChangePct']+p['shenzhen']['priceChangePct'])/2)/100
    if level>peak: peak,peakd=level,p['date']
    if level<trough: trough,troughd=level,p['date']
chk('22b declineFromPeak', res['rebound22b']['declineFromPeakPct'], 100*(level/peak-1))
chk('22b reboundFromTrough', res['rebound22b']['reboundFromTroughPct'], 100*(level/trough-1))
assert res['rebound22b']['peakDate']==peakd and res['rebound22b']['troughDate']==troughd
assert res['rebound22b']['classification']=='unknown'
assert res['event23a']['consumerWindows']['observedWindows']==0
assert res['gate09']['classify']['usable'] is False and res['gate09']['classify']['regime'] is None
assert res['gate09']['breadthSingleStock']['coverage']==0.0003
print('VERIFY', 'FAIL '+str(errs) if errs else 'OK')
raise SystemExit(1 if errs else 0)
