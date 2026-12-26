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
def beijing(ms):
 return dt.datetime.fromtimestamp(ms/1000,dt.timezone(dt.timedelta(hours=8))).strftime('%Y-%m-%d %H:%M:%S')
docs=[('earlier300756',1225382978,'原回复','',10529514),('edits300756',1225450080,'一次修订','（修订稿）',10529514),
      ('edits300756',1225468872,'二次修订','（二次修订稿）',5612152)]
audit['clockBoundary']='Venue dissemination of each reply edition only. Earlier letters and related announcements have separate release times. No claim of the first market report of the capital change.'
rows=[]
for n,(source,i,revision,marker,wan100) in enumerate(docs):
 cm,cb=meta(source+'.json')
 entry=next(x for x in json.loads(cb)['data'] if x['annId']==i)
 assert entry['secCode']==['300756'] and not entry['publishTime'].endswith('00:00:00')
 sm,sb=meta('correct'+str(i)+'.pdf');nm,nb=meta('correct'+str(i)+'-mirror.pdf')
 assert sb==nb and sb.startswith(b'%PDF') and sm['url'].endswith(entry['attachPath'])
 assert nm['url'].endswith('/'+str(i)+'.PDF') and entry['publishTime'][:10] in nm['url']
 text=subprocess.check_output(['pdftotext','-layout',str(raw/('correct'+str(i)+'.pdf')),'-'],timeout=35)
 pages=[re.sub(r'\s','',p) for p in text.decode().split('\f') if p.strip()]
 assert '300756' in pages[0] and '审核问询函的回复'+marker in pages[0] and '〔2026〕020049号' in pages[1]
 assert ('修订稿' in pages[0])==bool(n)
 assert '拟募集资金总额不超过人民币105,295.14万元' in pages[45]
 assert ('调整为“不超过56,121.52万元' in pages[47])==(n==2)
 cap=wan100/100
 summary=f'{revision}。审核函 020049 号，拟募集上限 {cap:,.2f} 万元。'
 release=entry['publishTime']
 declaredAt=epoch(release.replace(' ','T')+'+08:00')
 seen=epoch(cm['knownAt'])
 received=max(epoch(x['knownAt']) for x in (cm,sm,nm))
 assert declaredAt<seen<=received and (not rows or rows[-1]['receivedAt']<received)
 if not n:publishedAt=declaredAt
 audit['documents'].append(dict(symbol='300756',id=i,title=entry['title'],operatorNote=summary,
     amountCeilingWanCny=cap,checkPages=[1,2,46,48] if n==2 else [1,2,46],pages=len(pages),
     venuePublicationShanghai=release,publishedAt=publishedAt,revisedAt=declaredAt if n else None,
     firstCatalogueReceipt=cm['knownAt'],exchangeReceipt=sm['knownAt'],mirrorReceipt=nm['knownAt'],pairKnownAt=received,
     catalogueSha=cm['sha256'],bodySha=sm['sha256'],excerptSourceSha=sha(text),issuer=sm['url'],mirror=nm['url']))
 rows.append(dict(schemaVersion=1,source='operator-szse-excerpts',kind='revised' if n else 'original',supersedes=None,
    eventId=str(docs[0][1]),sourceRevisionId=sm['sha256'],url=sm['url'],title=entry['title'],
    body='本地核对摘要。'+summary,bodyScope='declared-body',
    publishedAt=publishedAt,revisedAt=declaredAt if n else None,receivedAt=received,securities=['300756']))

with native(repo/'V6_BO') as (root,base,env,get,page):
 read='/api/research/news-evidence'
 initial,b=get(read);assert initial['code']==200 and b['result']['total']==0
 script="""
const j=require('./src/core/news-evidence-journal'),row=JSON.parse(require('fs').readFileSync(0));
const first=j.appendBatch(j.ROOT,[row]),again=j.appendBatch(j.ROOT,[row]);
const stored=j.readJournal(j.ROOT);
console.log(JSON.stringify({first,again,at:stored.at(-1).recordedAt,entries:stored.length}));
"""
 controls={};errors=[];previous=None;audit['retained']=[]
 for n,row in enumerate(rows):
  row['supersedes']=previous
  v=json.loads(subprocess.check_output(['node','-e',script],input=json.dumps(row).encode(),env=env,cwd=root))
  assert v['entries']==n+1 and all(x['reused'] for x in v['again']['results'])
  previous=v['first']['results'][0]['eventHash']
  audit['retained'].append(dict(recordedAt=v['at'],eventHash=previous,reused=True))
  for end,count in [(row['revisedAt'] or row['publishedAt'],0),(row['receivedAt'],0),(v['at']-1,n),(v['at'],n+1)]:
   response,b=get(read+'?asOf='+str(end)+'&symbol=300756')
   x=b['result'];assert response['code']==200 and x['total']==count
   assert not x['canTrade'] and not x['canNotify'] and not x['canTrain']
   states=[it['supportStatus'] for it in x['rows']]
   if count:
    assert states==['source-declared-unverified']+['superseded']*(count-1)
    for j,it in enumerate(reversed(x['rows'])):
     for k in ('body','publishedAt','revisedAt','receivedAt','supersedes','title','sourceRevisionId','url','securities'):
      assert it['evidence'][k]==rows[j][k],k
     assert it['current']==(j+1==count)
   audit['probes'].append(dict(**response,asOf=end,total=count,states=states,
     activeVersion=x['rows'][0]['evidence']['sourceRevisionId'] if count else None))
  for width in (390,1440):
   path='/m' if width<500 else '/'
   if not n:
    p=page(width);p.on('pageerror',lambda e:errors.append(e.name));controls[width]=p
    p.goto(base+path,wait_until='domcontentloaded')
    expect(p.locator('#bootStatus')).to_have_count(0,timeout=35000)
    p.locator('[data-go=opp]:visible').first.click()
   p=controls[width]
   digest=p.locator('#newsDigest')
   selector=digest.get_by_label('证券代码',exact=True)
   if not n:
    expect(digest).to_contain_text('已读 1/1',timeout=22000)
    digest.locator('summary').first.click()
    selector.fill('300756')
   reload=p.locator('#card-C19').get_by_role('button',name='重读政策与新闻证据')
   saved=digest.element_handle()
   with p.expect_response(lambda r:r.url.split('?')[0]==base+read) as response:reload.click()
   assert response.value.status==200
   p.wait_for_function('(e)=>!e.isConnected',arg=saved,timeout=12000)
   expect(selector).to_have_value('300756')
   datePicker=digest.get_by_label('全部入档日',exact=True)
   dates=datePicker.locator('option').all_text_contents()
   assert '2026-12-26' in dates and all(d['venuePublicationShanghai'][:10] not in dates for d in audit['documents'])
   datePicker.select_option(label='2026-12-26')
   expect(digest).to_contain_text('已读 '+str(n+1)+'/'+str(n+1))
   expect(digest).to_contain_text('匹配当前事件 1 条')
   nested=digest.locator('summary').filter(has_text=row['title'])
   expect(nested).to_have_count(1)
   nested.first.click()
   shown=digest.inner_text()
   link=digest.get_by_role('link',name='查看来源原文').get_attribute('href')
   assert link==row['url']
   assert '发布 '+beijing(row['publishedAt']) in shown
   assert '首次接收 '+beijing(rows[0]['receivedAt']) in shown
   assert '本版接收 '+beijing(row['receivedAt']) in shown
   assert '入档 '+beijing(v['at']) in shown and '来源声明 · 未独立核验' in shown
   if n:assert '修订 '+beijing(row['revisedAt']) in shown
   assert '请核对来源原文' in shown and not errors
   audit['pages'].append(dict(width=width,role='owner',route=path,readCode=response.value.status,
      archiveDayOptions=dates,selectedArchiveDate='2026-12-26',filterRetained='300756',errorCount=0,
      total=n+1,current=1,title=row['title'],digestSHA=sha(shown.encode()),sourceLinkVerified=link==row['url'],
      release=beijing(row['publishedAt']),revision=beijing(row['revisedAt']) if n else None,
      firstReceipt=beijing(rows[0]['receivedAt']),thisEditionReceipt=beijing(row['receivedAt']),stored=beijing(v['at']),
      summaryDisplay='请核对来源原文'))
 for p in controls.values():p.close()
 print(json.dumps(audit,ensure_ascii=False,indent=2))
