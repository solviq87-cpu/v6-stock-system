"""Offline consistency checks of published browser and diagnostic observations."""
from pathlib import Path
import json,csv,sys
if not __debug__: raise RuntimeError("Use assertions")
base=Path(__file__).resolve().parent.parent/'proof/fourth'
read=lambda n:json.loads((base/(n+'.json')).read_text(encoding='utf8'))
for bad in (False,True):
 rows=read('integration-swipe'+('-mismatch' if bad else ''))['views']
 assert {(v['role'],v['width']) for v in rows}=={('view',390),('edit',1440)}
 for v in rows:
  assert v['status']==200 and v['api']=='GET /api/state'
  assert not v['pageErrors'] and not v['external'] and not v['writes']
  assert [r['mktcap'] for r in v['rows']]==([None]*8 if bad else [29e8,150e8,300e8,None,None,50e8,200e8,350.5e8])
  assert len(v['swipes'])==3 and len(v['capCards'])==(0 if bad else 3)
  for idx,s in enumerate(v['swipes']):
   assert s['toEvidence']=='1' and s['backToQuote']=='0'
   g=s['geometry']
   assert ('成交额 2.00 亿元' in g['foot']['text'] and '换手 2.00%' in g['foot']['text'])
   if bad:assert g['cap'] is None and '总市值' not in g['foot']['text']
   else:
    assert ('偏好区间外 · 不排除' if idx==0 else '在偏好区间内 · 仅标注') in g['cap']['text']
   for box in [g['foot']]+([] if bad else [g['cap']]):
    assert box['boxes'] and all(x['withinTrack'] and x['inViewport'] and not x['covered'] for x in box['boxes'])
cases=read('fixed-anomalies')['cases']
assert len(cases)==14 and all(x['met'] for x in cases)
rr=list(csv.DictReader((base/'fixed-days.csv').open()))
assert len(rr)==109 and rr[-1]['labels']=='608' and rr[-1]['securityDays']=='364'
for r in read('refresh_clock'):
 assert '时点异常' in r['rollback']['pulseStamp']
 assert '异动观察' in r['boundary']['radarList'] and '历史观察' in r['expired']['radarList']
for r in read('revision')['views']:
 assert len(r['calls'])==2 and '首次接收 需查首版' not in r['after'] and '003025' not in r['after'] and '600000' in r['after']
print('PASS: local evidence consistency only, no signoff')
