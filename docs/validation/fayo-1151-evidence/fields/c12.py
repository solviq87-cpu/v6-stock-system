"""C12 authenticated native page and same-response check, no live-source calls."""
from boot import *
from datetime import datetime,timezone
from urllib.parse import urlsplit
def iso(ms):
 return datetime.fromtimestamp(ms/1000,timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z') if ms else '未记录'
paths=['/api/diag','/api/system/readiness','/api/research/capabilities','/api/research/agent-status','/api/research/learning-runtime']
result={'base':sha,'hashes':instrument(['public/nova/tianshu.html','server.js']),'scope':'isolated-local-owner-interfaces-no-external-traffic','records':[]}
arch=os.getenv('ARCHIVE_REPLAY')=='1'
if arch:
 result.update(scope='controlled-weekend-clock-25-Dec-original-archive-no-notifications',archiveSha=json.loads((ROOT/'config/close-membership-receipts.json').read_text())['2026-12-25']['archiveSha256'],pushLogInput='empty list')
for width in [1440,390]:
 with owner(width,sys.argv[1] if len(sys.argv)>1 else None) as (p,w):
  p.goto(base+('/' if width==1440 else '/m'),wait_until='domcontentloaded')
  expect(p.locator('#identityName')).to_contain_text('所有者',timeout=24000)
  if width==390:
   p.locator('#bottomMore').tap()
   p.locator('#sideDrawer .dgroup-head').filter(has_text='检测中心').first.tap()
   p.locator('#sideDrawer .dgroup.open button[data-go=detect]').first.tap()
  else:p.locator('#deskDash button[data-go=detect]').first.click()
  panel=p.locator('#detectList')
  run=p.locator('#runAllDetect')
  expect(run).to_be_enabled(timeout=20000)
  calls=[]
  p.on('request',lambda r:calls.append(urlsplit(r.url).path) if urlsplit(r.url).path in paths else None)
  row={'width':width,'role':'owner','readings':[]}
  result['records'].append(row)
  for phase in ['first','disconnect','recovery']:
   calls.clear()
   if phase=='disconnect':
    p.route('**/api/diag*',lambda r:r.abort('connectionreset'),times=1)
    run.click()
    expect(run).to_be_enabled(timeout=30000)
    expect(panel).to_contain_text('快照读取失败')
    assert not '行情源退避 · ' in panel.inner_text()
    assert not '通知归档' in panel.inner_text()
    expect(p.locator('[data-diag-field]')).to_have_count(0)
    row['disconnect']={'panel':panel.inner_text().splitlines()[:4],'oldFields':0}
    continue
   with p.expect_response(lambda r:urlsplit(r.url).path=='/api/diag',timeout=20000) as resp:
    run.click()
   expect(run).to_be_enabled(timeout=30000)
   r=resp.value;assert r.status==200
   assert sorted(calls)==sorted(paths),calls
   d=r.json()
   assert d['ts']==iso(d['at'])
   coverage=d.get('closeCoverage')
   a=d['notificationArchive']
   assert not a['receiverDeliveryCertified']
   block=panel.locator('.detect-item')
   archive=block.filter(has_text='通知归档').inner_text()
   assert '上次成功 UTC '+iso(a['lastSuccessAt']) in archive,archive
   assert '上次失败 UTC '+iso(a['lastFailureAt']) in archive,archive
   assert '就绪 '+('是' if a['ready'] else '否' if a['ready']==False else '未知') in archive,archive
   assert '不证明用户实收' in archive
   if arch:
    assert a['ready'] and 0<a['lastSuccessAt']<=d['at']
    assert coverage and coverage['day']=='2026-12-25' and coverage['total']==5584 and coverage['observed']==5575
   if coverage:
    v=block.filter(has_text='收盘行情覆盖').inner_text()
    assert f"已观察 {coverage['observed']}/{coverage['total']} · 未判定 {coverage['total']-coverage['observed']}" in v
    assert coverage['day'] in v and '仅历史' in v
    assert iso(coverage['quoteAt']) in v and iso(coverage['knownAt']) in v
   else:assert '收盘行情覆盖' not in panel.inner_text()
   providers=[]
   for x in d['backoff']['marketRequests']:
    name=x['provider']
    t=block.filter(has_text='行情源退避 · '+name).inner_text()
    assert '冷却 '+str(x['cooldownLeftMs'])+' 毫秒 · 排队 '+str(x['queued']) in t,t
    rec=x['measurement']['recent']
    assert f"近期传输完成 {rec['completed']}/{rec['count']} · 连续失败 {rec['consecutiveFailures']}" in t,t
    providers.append({'provider':name,'cooldownLeftMs':x['cooldownLeftMs'],'queued':x['queued'],'completed':rec['completed'],'count':rec['count'],'consecutiveFailures':rec['consecutiveFailures'],'text':t})
   assert {x['provider'] for x in providers}=={'eastmoney','tencent','sina','ths'}
   box=p.locator('[data-diag-card="C12"]')
   expect(box).to_be_visible()
   if not box.evaluate('el=>el.open'):box.locator(':scope > summary').click()
   backoff=box.locator('[data-diag-field="backoff"]')
   backoff.locator('summary').click()
   assert json.loads(backoff.locator('[data-diag-value]').inner_text())==d['backoff']
   entry={'phase':phase,'requests':list(calls),'ts':d['ts'],'status':r.status,'responseSha256':hashlib.sha256(r.body()).hexdigest(),'backoffJSONEqual':True,'providers':providers,'coverage':coverage,'archive':a,'archiveText':archive}
   if coverage: entry['closeText']=v
   row['readings'].append(entry)
   print(width,phase,d['ts'],a['ready'],coverage)
   record('c12-weekend.json' if arch else 'c12.json',result)
  assert row['readings'][0]['ts']<row['readings'][1]['ts']
