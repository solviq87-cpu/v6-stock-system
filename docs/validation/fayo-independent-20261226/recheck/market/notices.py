"""Inspect matching official attachments, write short local declared summaries, observe the public candidate HTTP path."""
from owner import *
import datetime as dt,re
repo=Path(sys.argv[1]).resolve()
raw=Path(sys.argv[2]).resolve()
audit={'sha':subprocess.check_output(['git','rev-parse','HEAD'],cwd=repo,text=True).strip(),'scope':'owner-only, private temporary read-only browser session, local summaries after independent checks, explicit unknown publication minute','network':socket.if_nameindex(),'documents':[],'probes':[],'pages':[]}
def meta(name):
 m=json.loads((raw/(name+'.meta')).read_text())
 b=(raw/name).read_bytes()
 assert m['sha256']==sha(b) and m['status']==200
 return m,b
docs=[
 ('002689',1225741301,'2026年12月25日','政策状态核对。12 月 24 日停牌，25 日复牌，撤销其他风险警示并改名远大智能，日涨跌幅限制仍为 10%。'),
 ('000656',1225739698,'2026年12月23日','12 月 23 日起停牌，收到终止上市风险提示。停牌与正式摘牌分开记录。'),
 ('000610',1225744295,'2026年12月28日','12 月 25 日停牌一个交易日。公告写明计划于 28 日开市起复牌，尚未观察实际复牌。'),
 ('301639',1225736983,'2026年12月23日','12 月 23 日创业板上市。前五个交易日不设涨跌幅限制。'),
 ('002717',1225722896,'2026年12月14日','股票和可转换公司债券 12 月 14 日摘牌。')
]
rows=[]
for code,i,check,summary in docs:
 catalog='szdelist.json' if code=='002717' else 'szann.json'
 cm,cb=meta(catalog)
 entry=next(x for x in json.loads(cb)['data'] if x['annId']==i)
 assert code in entry['secCode']
 sm,sb=meta('sz'+code+'.pdf');nm,nb=meta('cn'+code+'.pdf')
 assert sb==nb and sb.startswith(b'%PDF') and sm['url'].endswith(entry['attachPath'])
 assert nm['url'].endswith('/'+str(i)+'.PDF') and entry['publishTime'][:10] in nm['url']
 t=subprocess.check_output(['pdftotext','-layout',str(raw/('sz'+code+'.pdf')),'-'],timeout=20)
 plain=re.sub(r'\s','',t.decode())
 assert code in plain and check in plain,(code,check)
 day=entry['publishTime'][:10]
 assert entry['publishTime'][10:]==' 00:00:00'
 known=max(m['knownAt'] for m in [cm,sm,nm])
 evidence={'symbol':code,'id':i,'title':entry['title'],'verifiedSummary':summary,'day':day,'firstReleaseMinute':None,'catalogueSha':cm['sha256'],'sha':sm['sha256'],'textSha':sha(t),'pairedKnownAt':known,'issuerSource':sm['url'],'matchingMirror':nm['url']}
 audit['documents'].append(evidence)
 rows.append(dict(schemaVersion=1,source='szse-operator-notes',kind='original',supersedes=None,eventId=str(i),sourceRevisionId=sm['sha256'],url=sm['url'],title=entry['title'],body='核对摘要，披露日期 '+day+'，发布分钟未知。'+summary,bodyScope='declared-body',publishedAt=None,revisedAt=None,receivedAt=int(dt.datetime.fromisoformat(known).timestamp()*1000),securities=[code]))
with native(repo/'V6_BO') as (root,base,env,get,page):
 read='/api/research/news-evidence'
 meta0,b=get(read);assert meta0['code']==200 and b['result']['total']==0
 script="""
const j=require('./src/core/news-evidence-journal'),rows=JSON.parse(require('fs').readFileSync(0));
const first=j.appendBatch(j.ROOT,rows),again=j.appendBatch(j.ROOT,rows);
const stored=j.readJournal(j.ROOT);
console.log(JSON.stringify({first,again,at:stored[0].recordedAt,entries:stored.length}));
"""
 v=json.loads(subprocess.check_output(['node','-e',script],input=json.dumps(rows).encode(),env=env,cwd=root))
 assert v['entries']==5 and all(x['reused'] for x in v['again']['results'])
 audit['retained']={'first':v['at'],'inserted':v['entries'],'repeatReused':len(v['again']['results'])}
 for end,number in [(v['at']-1,0),(v['at'],5)]:
  r,b=get(read+'?asOf='+str(end));x=b['result']
  assert r['code']==200 and x['total']==number and not x['canTrade'] and not x['canNotify'] and not x['canTrain']
  assert not x['summary']['eligibleForResearchSupport']
  audit['probes'].append(dict(**r,asOf=end,summary=x['summary']))
 for code,*_ in docs:
  r,b=get(read+'?symbol='+code)
  x=b['result'];assert x['total']==1 and x['rows'][0]['evidence']['securities']==[code]
  assert x['rows'][0]['evidence']['publishedAt'] is None and not x['rows'][0]['eligibleForResearchSupport']
  audit['probes'].append(dict(**r,codeMatch=code,status=x['rows'][0]['supportStatus']))
 for width in (390,1440):
  p=page(width);errors=[];p.on('pageerror',lambda e:errors.append(e.name))
  path='/m' if width<500 else '/'
  p.goto(base+path,wait_until='domcontentloaded')
  expect(p.locator('#bootStatus')).to_have_count(0,timeout=35000)
  p.locator('[data-go=opp]:visible').first.click()
  digest=p.locator('#newsDigest')
  expect(digest).to_contain_text('已读 5/5',timeout=22000)
  digest.locator('summary').first.click()
  selector=digest.get_by_label('证券代码',exact=True);selector.fill('002689')
  expect(digest).to_contain_text('匹配当前事件 1 条')
  expect(digest).to_contain_text(docs[0][0])
  expect(digest).to_contain_text(audit['documents'][0]['title'])
  reload=p.locator('#card-C19').get_by_role('button',name='重读政策与新闻证据')
  marker=digest.element_handle()
  with p.expect_response(lambda r:r.url.split('?')[0]==base+read) as response:reload.click()
  assert response.value.status==200
  p.wait_for_function('(e)=>!e.isConnected',arg=marker,timeout=12000)
  expect(selector).to_have_value('002689')
  expect(digest).to_contain_text('匹配当前事件 1 条')
  expect(digest).to_contain_text('未知 · 不作研究支持')
  shown=digest.inner_text()
  assert audit['documents'][1]['title'] not in shown and audit['documents'][0]['title'] in shown
  selector.fill('000656')
  expect(digest).to_contain_text(audit['documents'][1]['title'])
  expect(digest).not_to_contain_text(audit['documents'][0]['title'])
  assert not errors
  audit['pages'].append({'width':width,'role':'owner','route':path,'readCode':response.value.status,'filterRetained':'002689','codeSwitch':'000656','firstTitleCleared':True,'digestSHA':sha(shown.encode()),'errorCount':0,'display':shown[:540]})
  p.close()
 print(json.dumps(audit,ensure_ascii=False,indent=2))
