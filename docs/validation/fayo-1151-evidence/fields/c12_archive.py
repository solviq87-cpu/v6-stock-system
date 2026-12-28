"""Recalculate historical C12 field comparisons from signed-in original evidence already in git."""
import json,hashlib,os
from datetime import datetime,timezone,timedelta
from pathlib import Path
if not __debug__:raise RuntimeError('assertions required')
D=Path(__file__).resolve().parent
P=Path('docs/validation')
hashes={}
def load(name):
 p=P/f'fayo-1149-{name}.json'
 b=p.read_bytes();hashes[str(p)]=hashlib.sha256(b).hexdigest()
 return json.loads(b)
def bj(ms,millis=False):
 return datetime.fromtimestamp(ms/1000,timezone(timedelta(hours=8))).strftime('%Y-%m-%d %H:%M:%S'+('.%f' if millis else ''))[:23]
d=load('diagnostics-batch')
assert d['notifications']==0
assert {x['width'] for x in d['rows']}=={390,1440}
for r in d['rows']:
 assert len(set(r['calls']))==len(r['calls'])==5
 assert len(r['providers'])==4
 c=r['coverage'];a=r['archive']
 assert c['historicalOnly'] and c['observed']==5577 and c['total']==5582
 assert c['quoteAt']<=c['knownAt']<=r['at']<r['recoveredAt']
 assert a['ready'] and a['lastSuccessAt']<=r['at'] and a['receiverDeliveryCertified'] is False
assert d['rows'][0]['archive']==d['rows'][1]['archive'] and d['rows'][0]['coverage']==d['rows'][1]['coverage']
t=load('transport-clocks')
assert {x['width'] for x in t['widths']}=={390,1440}
for r in t['widths']:
 x=r['checked'];m=r['measurement'];s=m['starts'];a=m['recent']
 assert m['provider']=='tencent' and not m['businessSuccessObserved']
 assert x=={'近期发起观察时长':f"{s['durationMs']} 毫秒",'窗口内实际发起':f"{s['count']} 次",'近期完成任务':str(a['completed']),'连续传输任务失败':str(a['consecutiveFailures']),'传输任务完成率':str(a['completionPct'])+'%','提交至发起 P95':f"{a['queueP95Ms']} 毫秒",'发起至传输回调 P95':f"{a['transferP95Ms']} 毫秒",'发起至结束 P95':f"{a['transportP95Ms']} 毫秒"}
q=load('focus-afternoon')['fairStart']
assert q['live'] is True and not q['errors']
assert q['session']==['2026-12-22','afternoon-continuous-window']
assert all({r['width'] for r in q[k]}=={390,1440} and len(q[k])==2 for k in ['batchScreens','focusScreens'])
scans=[]
for r in q['batchScreens']:
 s,=[x for x in q['scans'] if x['snapshotVersion']==r['version']]
 # The observer subscribed 1.35s after the worker started. Both were active before snapshot and publication.
 assert s['startedAt']<=q['start']<=s['stockSnapshotAt']<=s['publishedAt']<=s['at']<=r['at']<=q['end']
 assert q['start']-s['startedAt']==1350
 assert s['cadence']['instantMaxAgeMs']==15000 and s['cadence']['baseMs']==600000
 assert s['cadence']['elapsedMs']==s['publishedAt']-s['startedAt']
 assert f"快照 {bj(s['stockSnapshotAt'],True)} · 发布 {bj(s['publishedAt'],True)} 北京时间 · 整轮 {s['cadence']['elapsedMs']} 毫秒" in r['timing']
 l=s['listings'];b=s['base10m'];x=s['sourceComparison']
 assert l['expected']==l['covered']+l['missing']==b['expected']==b['eligible']==5582
 assert f"发布时名册 {l['expected']} · 覆盖 {l['covered']} · 缺失 {l['missing']}" in r['coverage']
 assert f"10分钟初筛有效 {b['eligible']} · 过期 {b['expired']} · 未核 {b['unverified']}" in r['coverage']
 assert f"主源缺报 {x['absent']} · 主源有效 {b['primaryEligible']} · 备源补回 {b['backupRecovered']}" in r['coverage']
 assert f"同时段有效 {x['primaryPublished']+x['backupPublished']}" in r['coverage']
 scans.append({'observationStartAfterWorkerMs':q['start']-s['startedAt'],'width':r['width'],'version':r['version'],'timing':r['timing'],'coverage':r['coverage']})
assert scans[0]['version']==scans[1]['version']
focus=[]
for r in q['focusScreens']:
 assert set(r['providers'])=={'eastmoney','tencent'}
 for provider,p in r['providers'].items():
  assert q['start']<=p['asOf']<=p['readAt']==r['at']<=q['end']
  display=p['display'].replace(',','')
  assert f"核验时点 {bj(p['readAt'])} · 最近一批请求 {p['latest']['requested']} · 最近一批可核对 {p['latest']['auditable']}" in display
  assert f"最后发布核对 {bj(p['asOf'])} · 逻辑批次 {p['batches']}" in display
  assert f"双源同名单批次 {p['pairedBatches']} · 其中两源均无时窗内报价 {p['pairedEmpty']}" in display
  assert p['batches']==128 and p['pairedEmpty']==19
  if provider=='tencent':
   for key,label in {'eligible':'定向时段有效股次','abnormalOrder':'时点逆序或矛盾','received5To10':'实收间隔 5–10 秒','sourceRepeated':'源时间重复','advancedReceived5To10':'5–10 秒内且源时间推进'}.items():assert f"{label} {p['timing'][key]}" in display
  else:assert '15 秒时窗覆盖 未知' in display
  focus.append({'width':r['width'],'provider':provider,'at':r['at'],'asOf':p['asOf'],'batches':p['batches'],'pairedEmpty':p['pairedEmpty'],'eligible':p['timing']['eligible']})
out={'id':'C12','scope':'Original field/display contracts only. No live-source admission or delivery finding. Windows overlap and must not be added.','evidence':hashes,'close':c,'archive':d['rows'][0]['archive'],'transportDesktopAndTouch':True,'revision':q['revision'],'screens':scans,'focus':focus}
(D/'evidence/c12-archive.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print('C12 archive verified',len(scans),len(focus))
