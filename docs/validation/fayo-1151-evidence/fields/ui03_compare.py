"""Compare the approved historical structure and active view behavior. No system-wide release claim."""
from pathlib import Path
import json,hashlib
D=Path('docs/validation')
out=Path(__file__).parent/'evidence'
read=lambda f:json.loads(f.read_bytes())
digest=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
catalog=D/'fayo-1151-browser/catalog.json'
control=D/'fayo-1149-chart-controls.json'
retry=D/'fayo-1149-chart-retry.json'
layout=D/'fayo-1149-layout253.json'
screens=read(out/'screens.json')
charts=read(out/'ui03-chart.json')
before=read(out/'ui03-chart-before.json')
panels=read(out/'ui03-layout.json')
assert screens['sha']==charts['sha']==panels['sha']
assert screens['source']==panels['source'] and all(charts['files'][k]==v for k,v in panels['source'].items())
assert before['sourceSha256']==charts['sourceSha256']
for a,b in zip(before['views'],charts['views']):
 assert '来源时点 null' in a.pop('meta') and '不作为盘中报价' in b.pop('meta') and a==b
 assert b['selectedBarMatches'] and b['dailyRowsReconciled']==100 and b['quoteLabel']=='未知'
 assert [x['bars'] for x in b['tabs']]==[60,22,6,1,0,0,0,0,60]
 assert all(not x['rootOverflow'] and (x['bars'] or '缺少完整' in x['emptyMessage']) for x in b['tabs'])
assert len(charts['views'])==len(before['views'])==2
for x in read(control)['views']:
 assert x['readouts'] and x['closed'] and x['escape']
for x in read(retry)['results']:
 assert x['wrongChartRejected'] and x['stayedAway'] and x['lateSearchIgnored']
for x in read(layout)['views']:
 assert x['samePanel'] and x['reads']==1 and x['status']==200 and not x['errors']
assert {x['width'] for x in screens['views']}=={390,1440}
prior=read(catalog)['views']
verified=[]
for w in screens['views']:
 width=w['width']
 assert not w['blocked']
 assert len(w['pages'])==12 and all(x['visible'] and x['mode']=='live' and not x['flags'] and not x['hiddenFocusable'] and x['rootOverflow']==0 for x in w['pages'].values())
 assert len({x['key'] for x in w['pools']})==22 and all(not x['overflow'] and not x['flags'] for x in w['pools'])
 back=sum(x.get('returnHome',False) for x in w['pages'].values())
 if width==390:assert back==7
 old,=[x for x in prior if x['role']=='edit' and x['width']==width]
 assert set(old['cards'])==set(w['cards'])=={f'C{i:02d}' for i in range(1,41)}
 for k,n in w['cards'].items():
  p=old['cards'][k]
  assert p['target']==n['target'] and p.get('anchor')==n.get('anchor') and not n.get('flags'),(k,p,n)
 verified.append(dict(width=width,entry=old['entry'],pages=len(w['pages']),stableDestinations=len(w['cards']),pools=len(w['pools']),drawerReturns=back))
assert [p['key'] for p in screens['views'][0]['pools']]==[p['key'] for p in screens['views'][1]['pools']]
widths=[]
for d in panels['devices']:
 assert d['fold']['persistedAcrossReload'] and d['fold']['restored']
 for w in d['viewports']:
  widths.append(w['width'])
  assert w['cap'][3]-w['cap'][2]>=44 and not w['rootOverflow'] and w['drawerStateRestored']
  assert any(x['id']=='capMarketState' for x in w['statuses']) and all(x['inside'] and not x['clip'] for x in w['statuses'])
  if w['mode']=='mobile':
   assert len(w['bottomActions'])==6 and all(b['height']>=44 and b['reachable'] for b in w['bottomActions'])
   assert w['bottomGap']==10 and w['shellBottom']>=w['bottomHeight']+w['bottomGap']+16
   assert w['inset34']['gap']==44 and w['inset34']['padding']==w['shellBottom']+34
assert sorted(widths)==[375,390,402,430,1024,1280,1440]
result={'id':'UI03','sha':screens['sha'],'scope':'UI structure, destination, owner desktop/mobile gesture, current historical chart and viewport only. Not a physical-device, live-quote or per-field receipt.','entries':verified,'noClippedRefreshTextAt':widths,'foldSurvivesReloadBoth':True,'insetCheckPx':34,'ohlcAndPeriodParityAfterFix':True,'sources':{str(x):digest(x) for x in [control,retry,layout,catalog]},'evidence':{n:digest(out/n) for n in ['screens.json','ui03-layout.json','ui03-chart-before.json','ui03-chart.json']}}
(out/'ui03-compare.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
