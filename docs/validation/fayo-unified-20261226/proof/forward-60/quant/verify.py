"""Independent assertions over the local browser and original scanner evidence. No reads outside this folder."""
from pathlib import Path
import json,sys
from datetime import datetime,timezone,timedelta
if not __debug__:raise RuntimeError('assertions required')
D=Path(__file__).parent
mode=sys.argv[1]
baseline=sys.argv[2:]==['--baseline']
expected={
 'nonempty':(3,3,False,'ok'),
 'verified':(3,0,True,'empty'),
 'late-zero':(3,0,True,'empty'),
 'partial':(2,2,False,'stale'),
 'not-verified':(2,0,False,'stale'),
 'older':(3,3,False,'ok'),
}
def bj(t):
 return datetime.fromtimestamp(t/1000,timezone(timedelta(hours=8))).strftime('%Y-%m-%d %H:%M:%S')
sha=set()
for name,(scanned,hits,zero,status) in expected.items():
 d=json.loads((D/(mode+'-'+name+'.json')).read_text())
 sha.add(d['pageSHA'])
 assert d['fixture'] and d['scenario']==name and sorted(d['roles'])==['edit','view']
 a=d['api']; c=a['scanCoverage']
 assert a['asOf']==d['now'] and a['totalScanned']==c['evaluated']==scanned
 assert a['count']==len(a['items'])==hits and c['zeroHitsVerified'] is zero
 assert c['completeForScope']==a['completeForScope']==(scanned==3)
 assert c['fullMarketCertified'] is False and c['canTrade'] is c['canNotify'] is False
 assert c['receivedRows']==c['expectedListed']==3 and c['missingHistory']==3-scanned
 assert c['rule5']==('available' if scanned==3 else 'not-evaluated')
 age={'older':16000,'late-zero':596000}.get(name,1000)
 assert c['baseResearchUntil']==d['now']+600000-age
 assert [s['code'] for s in a['items']]==(['600000','600001','600002'] if hits==3 else ['600000','600002'] if hits==2 else [])
 for who,r in d['roles'].items():
  assert not r['errors'] and r['width']==(390 if who=='view' else 1280)
  ui,card=r['ui'],r['card']
  assert ui['stamp']==r['boundary']==('零命中' if zero else '研究快照' if hits else '未判定')
  assert a['snapshotId'] in ui['receipt']
  assert ('条件5未参与判定' in ui['label'])==(scanned<3)
  assert len(ui['rows'])==hits
  for displayed,original in zip(ui['rows'],a['items']):
   assert original['quoteUse']=='base-research-only' and original['canTrade'] is original['canNotify'] is False
   assert original['quoteAt']==d['now']-age
   assert displayed['code']==original['code'] and float(displayed['price'])==original['price']
   assert '非即时确认' in displayed['foot'] and bj(original['quoteAt']) in displayed['foot']
   assert '正式信号' not in displayed['foot']
   if not baseline:
    found=[l for l in card['rows'] if l[0].startswith(original['code'])]
    assert len(found)==1,(name,who,original['code'],'expected one candidate row')
    row=found[0]
    assert displayed['price']+' 元' in row[1] and bj(original['quoteAt']) in row[1]
  assert r['expiry']['stamp']=='已过期' and not r['expiry']['rows']
  if name in ('nonempty','verified'):
   assert r['matches']['stamp']==ui['stamp']
   assert [(v['code'],v['price']) for v in r['matches']['rows']]==[(v['code'],v['price']) for v in ui['rows']]
   rollback='研究快照' if hits else '零命中'
   for stamp in [r['rollbackExisting']['stamp'],r['rollback']['stamp'],r['matchesFuture']['stamp'],r['rollbackMatches']]:
    assert stamp==(rollback if baseline else '未判定')
   if not baseline:
    assert all(not r[k]['rows'] for k in ['rollbackExisting','rollback','matchesFuture'])
    assert r['rollbackCard']['status']=='error' and r['rollbackCard']['err']=='NOT_READY'
    assert r['matchesLate']['stamp']=='历史快照'
  if baseline:
   assert card['rows'][0][0]=='pools'
   if zero:
    assert card['verified'] is False and card['count'] is None
    assert r['reread']['stamp']=='零命中'
   assert r['rereadCard']['status']==('ok' if hits else 'empty')
  else:
   assert card['rows'][0][0]=='量化候选' and card['status']==status
   assert card['count']==(hits if hits or zero else None)
   assert bool(card.get('verified')) is zero
   assert '非即时确认' in card['rows'][2][1] and bj(a['asOf']) in card['rows'][2][1]
   assert r['rereadCard']['status']=='stale'
   assert r['reread']['stamp']==('历史快照' if hits or zero else '未判定')
   assert all('归档记录不叠加当前行情' in row['foot'] for row in r['reread']['rows'])
 assert d['roles']['edit']['card']['rows']==d['roles']['view']['card']['rows']
 print(name,'scope',scanned,'hits',hits,'verified zero',zero,'old behavior' if baseline else 'checked')
assert len(sha)==1,sha
print('pageSHA',sha.pop())
