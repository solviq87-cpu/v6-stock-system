"""Compare original issuer publication, operator receipt and local recording clocks in owner UI."""
from owner import *
import datetime as dt,re
repo=Path(sys.argv[1]).resolve()
raw=Path(sys.argv[2]).resolve()
audit={'sha':subprocess.check_output(['git','rev-parse','HEAD'],cwd=repo,text=True).strip(),
       'scope':'Local owner. Source-declared analyst observations are not automatic verification. Shanghai event clock and operator receipt differ.',
       'network':socket.if_nameindex(),'documents':[],'probes':[],'pages':[]}
def meta(name):
 m=json.loads((raw/(name+'.meta')).read_text())
 b=(raw/name).read_bytes()
 assert m['sha256']==sha(b) and m['status']==200
 return m,b
def epoch(t):return int(dt.datetime.fromisoformat(t).timestamp()*1000)
docs=[('300497',1225478276,'每10股派发现金红利0.5元','原文摘核，每 10 股派发现金红利 0.5 元，8 月 24 日除权除息。'),
      ('300824',1225476527,'0.0844873元','原文摘核，按总股本折算每股现金红利 0.0844873 元，8 月 24 日除权除息。')]
rows=[]
for code,i,check,summary in docs:
 cm,cb=meta('refaug.json')
 entry=next(x for x in json.loads(cb)['data'] if x['annId']==i)
 assert entry['secCode']==[code] and not entry['publishTime'].endswith('00:00:00')
 sm,sb=meta('ref'+str(i)+'.pdf');nm,nb=meta('cn'+str(i)+'.pdf')
 assert sb==nb and sb.startswith(b'%PDF') and sm['url'].endswith(entry['attachPath'])
 assert nm['url'].endswith('/'+str(i)+'.PDF') and entry['publishTime'][:10] in nm['url']
 text=subprocess.check_output(['pdftotext','-layout',str(raw/('ref'+str(i)+'.pdf')),'-'],timeout=20)
 plain=re.sub(r'\s','',text.decode())
 assert code in plain and check in plain and '2026年8月24日' in plain,(code,check)
 release=entry['publishTime']
 declaredAt=epoch(release.replace(' ','T')+'+08:00')
 seen=epoch(cm['knownAt'])
 received=max(epoch(x['knownAt']) for x in (cm,sm,nm))
 assert declaredAt<seen<=received
 audit['documents'].append(dict(symbol=code,id=i,title=entry['title'],operatorNote=summary,
     venuePublicationShanghai=release,publishedAt=declaredAt,firstCatalogueReceipt=cm['knownAt'],
     exchangeReceipt=sm['knownAt'],mirrorReceipt=nm['knownAt'],pairKnownAt=received,
     catalogueSha=cm['sha256'],bodySha=sm['sha256'],excerptSourceSha=sha(text),issuer=sm['url'],mirror=nm['url']))
 rows.append(dict(schemaVersion=1,source='operator-szse-excerpts',kind='original',supersedes=None,
    eventId=str(i),sourceRevisionId=sm['sha256'],url=sm['url'],title=entry['title'],
    body='核对人本地声明，未经自动认证。'+summary,bodyScope='declared-body',
    publishedAt=declaredAt,revisedAt=None,receivedAt=received,securities=[code]))

with native(repo/'V6_BO') as (root,base,env,get,page):
 read='/api/research/news-evidence'
 initial,b=get(read);assert initial['code']==200 and b['result']['total']==0
 script="""
const j=require('./src/core/news-evidence-journal'),rows=JSON.parse(require('fs').readFileSync(0));
const first=j.appendBatch(j.ROOT,rows),again=j.appendBatch(j.ROOT,rows);
const stored=j.readJournal(j.ROOT);
console.log(JSON.stringify({first,again,at:stored[0].recordedAt,entries:stored.length}));
"""
 v=json.loads(subprocess.check_output(['node','-e',script],input=json.dumps(rows).encode(),env=env,cwd=root))
 assert v['entries']==len(rows) and all(x['reused'] for x in v['again']['results'])
 audit['retained']=dict(first=v['at'],inserted=v['entries'],repeatReused=len(v['again']['results']))
 earlier=sorted(set([d['publishedAt'] for d in audit['documents']]+[x['receivedAt'] for x in rows]+[v['at']-1]))
 assert max(earlier)<v['at']
 for end in earlier+[v['at']]:
  r,b=get(read+'?asOf='+str(end));x=b['result']
  assert r['code']==200 and x['total']==(len(rows) if end==v['at'] else 0)
  assert not x['canTrade'] and not x['canNotify'] and not x['canTrain']
  audit['probes'].append(dict(**r,asOf=end,total=x['total'],summary=x['summary']))
 for row in rows:
  code=row['securities'][0]
  r,b=get(read+'?symbol='+code);x=b['result'];assert x['total']==1
  item=x['rows'][0]
  for key in ('publishedAt','receivedAt','bodyScope','securities','sourceRevisionId'):
   assert item['evidence'][key]==row[key]
  assert item['supportStatus']=='source-declared-unverified'
  assert 'SOURCE_NOT_INDEPENDENTLY_VERIFIED' in item['evidence']['uncertainty']
  audit['probes'].append(dict(**r,codeMatch=code,status=item['supportStatus'],
     publication=item['evidence']['publishedAt'],received=item['evidence']['receivedAt'],
     stored=item['recordedAt'],flags=item['evidence']['uncertainty']))
 for width in (390,1440):
  p=page(width);errors=[];p.on('pageerror',lambda e:errors.append(e.name))
  path='/m' if width<500 else '/'
  p.goto(base+path,wait_until='domcontentloaded')
  expect(p.locator('#bootStatus')).to_have_count(0,timeout=35000)
  p.locator('[data-go=opp]:visible').first.click()
  digest=p.locator('#newsDigest')
  expect(digest).to_contain_text('已读 2/2',timeout=22000)
  digest.locator('summary').first.click()
  selector=digest.get_by_label('证券代码',exact=True);selector.fill('300497')
  expect(digest).to_contain_text('匹配当前事件 1 条')
  expect(digest).to_contain_text(audit['documents'][0]['title'])
  reload=p.locator('#card-C19').get_by_role('button',name='重读政策与新闻证据')
  marker=digest.element_handle()
  with p.expect_response(lambda r:r.url.split('?')[0]==base+read) as response:reload.click()
  assert response.value.status==200
  p.wait_for_function('(e)=>!e.isConnected',arg=marker,timeout=12000)
  expect(selector).to_have_value('300497')
  datePicker=digest.get_by_label('全部入档日',exact=True)
  dates=datePicker.locator('option').all_text_contents()
  assert '2026-12-26' in dates and '2026-08-17' not in dates,dates
  datePicker.select_option(label='2026-12-26')
  observed=[]
  for d in audit['documents']:
   selector.fill(d['symbol'])
   expect(digest).to_contain_text('匹配当前事件 1 条')
   expect(digest).to_contain_text(d['title'])
   nested=digest.locator('summary').filter(has_text=d['title']).first
   if nested.evaluate('(s)=>!s.parentElement.open'):nested.click()
   shown=digest.inner_text()
   assert all(x['title'] not in shown for x in audit['documents'] if x!=d)
   def shown_time(ms):
    return dt.datetime.fromtimestamp(ms/1000,dt.timezone(dt.timedelta(hours=8))).strftime('%Y-%m-%d %H:%M:%S')
   assert '发布 '+d['venuePublicationShanghai'] in shown
   assert '首次接收 '+shown_time(d['pairKnownAt']) in shown
   assert '入档 '+shown_time(v['at']) in shown and '来源声明 · 未独立核验' in shown
   observed.append({'symbol':d['symbol'],'display':shown[:840],'digestSHA':sha(shown.encode()),
      'showsReleaseSecond':d['venuePublicationShanghai'] in shown,
      'showsArchiveDate':'2026-12-26' in shown})
  assert not errors
  audit['pages'].append(dict(width=width,role='owner',route=path,readCode=response.value.status,
       archiveDayOptions=dates,archiveDate='2026-12-26',filterRetained='300497',codeSwitch='300824',firstTitleCleared=True,errorCount=0,observed=observed))
  p.close()
 print(json.dumps(audit,ensure_ascii=False,indent=2))
