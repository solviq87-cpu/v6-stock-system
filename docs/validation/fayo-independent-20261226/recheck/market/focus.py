"""Reconcile original C12 provider screens and earlier real windows. Offline."""
from pathlib import Path
from datetime import datetime,timedelta,timezone
import sys,json,re,hashlib
root=Path(sys.argv[1])/'docs/validation'
paths={}
def get(name):
 b=(root/name).read_bytes()
 paths[name]=hashlib.sha256(b).hexdigest()
 return json.loads(b)
live=get('fayo-1151-browser/review-79330c88/schedule/live.json')
gaps=get('fayo-1151-browser/focus-gaps.json')
order=get('fayo-1149-focus-order.json')
pm=get('fayo-1149-focus-afternoon.json')
def stamp(n):return datetime.fromtimestamp(n/1000,timezone(timedelta(hours=8))).strftime('%Y-%m-%d %H:%M:%S')
import ast
cp=Path(sys.argv[2])/'V6_BO/scripts/verify-1149-intraday.py'
src=cp.read_text()
blocks=[s for s in ast.parse(src).body if isinstance(s,ast.FunctionDef)]
which=next(i for i,s in enumerate(blocks) if s.name=='focus_screen')
first=blocks[which].lineno;stop=blocks[which+1].lineno
fn=''.join(src.splitlines(True)[first-1:stop-1])
digest=hashlib.sha256(fn.encode()).hexdigest()
assert all(w['collectorFunctionHash']==digest for w in live)
assert all(v in fn for v in ['response.value.json()', 'text=panel.inner_text()', "current=diag['backoff']['focusQuotes']", "diag['backoff']['marketRequests']"])
collector=dict(file='V6_BO/scripts/verify-1149-intraday.py',fromLine=first,toLine=stop-1,sha256=digest,fieldsFrom='same-session /api/diag backoff.focusQuotes and backoff.marketRequests, compared with Chromium panel.inner_text',sourceSnapshots=[w['source'] for w in live])
screens=[]
for w in live:
 comp=next(s for s in gaps['sessions'] if s['session']==w['session'])
 assert comp['endingScreens']==w['screens']
 for s in w['screens']:
  new={'day':gaps['day'],'session':w['session'],'width':s['width'],'snapshotTime':s['at'],'inputsEqual':True,'providers':{}}
  lastRoute=None
  for provider,p in s['providers'].items():
   text=p['display'].replace(',','')
   lines=text.splitlines()
   checks=[]
   def contains(label,val):
    assert re.search(re.escape(label+' '+str(val))+r'(?= ·|\n|$)',text),(label,val)
    checks.append(label)
   def number(label):
    return int(re.search(label+r' (\d+)(?= ·|\n)',text).group(1))
   assert s['at']==p['readAt']>=p['asOf']
   contains('核验时点',stamp(p['readAt']))
   contains('最后发布核对',stamp(p['asOf']))
   assert lastRoute in (None,lines[3])
   lastRoute=lines[3];new['decision']=lastRoute
   clocks=re.findall(r'累计熔断 (\d+) 次，拦截 (\d+) 次，恢复 (\d+) 次',text)
   assert len(clocks)==2
   for vals,key in zip(clocks,['circuit','historyCircuit']):
    h=p['health'][key]
    for field,n in zip(['openings','refused','recoveries'],vals):
     assert h[field]==int(n)
     checks.append(key+'.'+field)
   t=p['timing'];latest=p['latest'];n=t['receivedGapMs']['count']
   for label,num in [('最近一批请求',latest['requested']),('最近一批可核对',latest['auditable']),('读取时仍在 15 秒内',latest['eligible15s'] if latest['auditable'] else '未知'),('逻辑批次',p['batches']),('双源同名单批次',p['pairedBatches']),('其中两源均无时窗内报价',p['pairedEmpty']),('定向时段有效股次',t['eligible']),('时段未核或不符',t['outsideSession']),('其他时效证据未核',t['unverified']),('缺前一批同股同源样本',t['withoutPrevious']),('重用同一收件回执',t['reusedReceipt']),('时点逆序或矛盾',t['abnormalOrder']),('实收间隔样本',n)]:
    contains(label,num)
   assert t['sourceAdvanceMs']['count']+t['sourceRepeated']==n
   assert t['sourceAdvanceMs']['count']==t['receiveDelayMs']['count']
   assert t['eligible']==t['withoutPrevious']+n+t['abnormalOrder']+t['reusedReceipt']
   for label,num in [('实收间隔不足 5 秒',n-t['received5To10']-t['receivedOver10']),('实收间隔 5–10 秒',t['received5To10']),('实收间隔超过 10 秒',t['receivedOver10']),('源时间重复',t['sourceRepeated']),('源时间推进',t['sourceAdvanceMs']['count']),('5–10 秒内且源时间推进',t['advancedReceived5To10'])]:
    contains(label,num if n else '未知')
   for label,key in [('实收间隔','receivedGapMs'),('源时间推进间隔','sourceAdvanceMs'),('推进样本接收延迟','receiveDelayMs')]:
    val=t[key]
    contains(label,f"{val['min']}–{val['max']} 毫秒" if val['count'] else '未知')
   labels='逻辑请求股次 可核对股次 发布时窗内股次 到达已过期 汇总等待过期 因争议拦下股次 其他无效 缺行 请求不可用股次 未派发股次 已返回但受限撤下股次'.split()
   vals={key:number(key) for key in labels}
   # This partition is read from the text, not an independently recorded payload.
   assert vals['可核对股次']==sum(vals[k] for k in labels[2:8])
   assert vals['逻辑请求股次']==vals['可核对股次']+sum(vals[k] for k in labels[8:])
   assert vals['发布时窗内股次']==t['eligible']+t['outsideSession']+t['unverified']
   new['providers'][provider]={'checked':len(checks),'latest':latest,'health':p['health'],'source':t,'screenCountsOnly':vals,'digest':hashlib.sha256(p['display'].encode()).hexdigest(),'windowBatches':p['pairedBatches'],'bothEmpty':p['pairedEmpty']}
  a,b=new['providers'].values()
  for key in ['windowBatches','bothEmpty']:assert a[key]==b[key]
  assert a['screenCountsOnly']['逻辑请求股次']==b['screenCountsOnly']['逻辑请求股次']
  screens.append(new)
earlier=[]
for s in gaps['sessions']:
 earlier.append({k:s[k] for k in ('session','samples','emptyPairedWindow','overruns')})
historic=pm['fairStart']
for w in historic['windows']:
 a,b=w['providers'].values()
 for x in (a,b):
  if x['requested'] is None:continue
  assert x['requested']==sum(x[k] for k in ['inWindow','notDispatched','unavailable','noRow','staleAtReceipt','expiredWaiting'])
 assert a['pairedEmpty']==b['pairedEmpty']
 assert a['pairedBatches']==b['pairedBatches']
hcut=historic['windows'][-1];o=order['order'];stats=o['stats']
assert stats['eligible']==stats['verified']==stats['returned']
assert o['control']['tested']==o['control']['invalid']==o['control']['resumed']
example=o['example'];pairs=[]
for a,b in zip(example['received'],example['received'][1:]):
 for row in [a,b]:assert row[0]<=row[1]<=row[3]<=row[4] and row[2]<=row[3] and row[4]-row[2]<=15000
 pairs.append(dict(receivedDeltaMs=b[3]-a[3],publishedDeltaMs=b[4]-a[4],sourceDeltaMs=b[2]-a[2],delayMs=b[3]-b[2],within5To10=5000<=b[3]-a[3]<=10000))
print(json.dumps(dict(paths=paths,collector=collector,ids='C12 MD06 MD07 MD15 MD36',checked=sum(i['checked'] for s in screens for i in s['providers'].values()),screens=screens,earlier=earlier,earlier22={'revision':historic['revision'],'overlapping':len(historic['windows']),'last':hcut},naturalOrder=stats,controlledReverse=o['control'],ticker=example['code'],tickerPairs=pairs,scope='Stored browser aggregate and card text agree on tested fields. No individual quotes inferred from overlapping windows. Screen-only count identities are internal checks. No natural recovery, last-success or archive proof inferred.'),ensure_ascii=False,indent=2))
