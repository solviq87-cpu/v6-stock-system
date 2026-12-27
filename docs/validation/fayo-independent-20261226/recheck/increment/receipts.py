"""Offline digest and provenance checks. Keep provider responses in the private input path."""
from pathlib import Path
from datetime import datetime as dt
import csv,json,hashlib,sys,gzip,re,subprocess,urllib.parse as up
D=Path(sys.argv[1]); OUT=Path(sys.argv[2]);OUT.mkdir(exist_ok=True)
H=lambda b:hashlib.sha256(b).hexdigest()
ann={}
sse={}
records=[]
for group,limit,minGap in [('raw',12,15),('sh',6,16)]:
 m=sorted(((p,json.loads(p.read_bytes()))for p in (D/group).glob('*.meta')),key=lambda z:z[1]['startAt'])
 assert len(m)==limit
 prev=None
 for p,r in m:
  fname=r['name'];f=p.with_name(fname);status=str(r.get('status'))
  assert f.parent==p.parent and up.urlsplit(r['url']).hostname in ('www.szse.cn','disc.static.szse.cn','www.sse.com.cn','static.sse.com.cn','query.sse.com.cn')
  if prev:assert (dt.fromisoformat(r['startAt'])-prev).total_seconds()>=minGap
  prev=dt.fromisoformat(r['knownAt'])
  assert prev>=dt.fromisoformat(r['startAt'])
  b=f.read_bytes()if f.exists()else None
  if b:assert H(b)==r['sha256'] and len(b)==r['bytes']
  post=r.get('post');note='';use='unavailable'
  if group=='raw'and post:
   assert set(post)=={'pageSize','stock','seDate','pageNum','channelCode','plateCode'}
   if not b:
    assert fname=='recent.json' and status=='503'
    note='HTTP 503, metadata only. Same query succeeded as retry.json.'
   else:
    data=json.loads(b)
    assert data['announceCount']==len(data['data'])<=post['pageSize']
    for row in data['data']:
     assert set(row['secCode']).issubset(post['stock'])
     assert post['seDate'][0]<=row['publishTime'][:10]<=post['seDate'][1]
     ann[str(row['annId'])]=row
    note='rows='+str(len(data['data']))+'; date-only field, no intraday publication inference'
    use='SZSE issuer directory'
  elif group=='raw':
   row=ann[f.stem]
   assert r['url']=='https://disc.static.szse.cn/download'+row['attachPath']
   assert b.startswith(b'%PDF')
   use='SZSE issuer notice'
   note=row['secCode'][0]+' '+row['publishTime'][:10]+' '+f.stem
  elif fname.endswith('list.json'):
   data=json.loads(b);assert data['productId']=='600877' and data['beginDate']=='2026-08-01' and data['endDate']=='2026-08-31'
   chosen=[x for x in data['pageHelp']['data']if x['SECURITY_CODE']=='600877'and x['TITLE'].endswith('2026年半年度报告')]
   assert len(chosen)==1
   sse=chosen[0]
   use='SSE issuer directory'
   note='600877, SSEDATE '+sse['SSEDATE']+', directory only'
  elif fname.endswith('.pdf'):
   assert up.urlsplit(r['url']).path==sse['URL']
   if status=='301':note='301 to static site, not a PDF'
   else:
    assert status=='200' and b[:2]==b'\x1f\x8b' and b'<html' in gzip.decompress(b)[:24]
    note='gzip HTML returned instead of PDF. Not executed or counted.'
  elif fname.startswith('rank'):
   data=json.loads(b);z=up.parse_qs(up.urlsplit(r['url']).query);assert data['sqlId']==z['sqlId'][0]=='COMMON_SSE_SJ_GPSJ_GBJG_L'
   assert z['NEGO_VOL']==['1'] and z['TOP_TEN']==['1'] and len(data['result'])==10
   assert all(x['TRADE_DATE']==z['SEARCH_DATE'][0].replace('-','')for x in data['result'])
   use='SSE float ranking'
   note='10 securities; '+z['SEARCH_DATE'][0]
  else:raise AssertionError(fname)
  records.append(dict(file=group+'/'+fname,startUTC=r['startAt'],receivedUTC=r['knownAt'],http=status,bytes=r['bytes'],bodySHA256=r['sha256'],verified=bool(b),metadataSHA256=H(p.read_bytes()),use=use,scope=note,url=r['url'],referer=r['referer'],queryJSON=json.dumps(post,ensure_ascii=False,separators=(',',':'))if post else ''))
assert sum(r['use']!='unavailable' for r in records)==14
with (OUT/'receipts.csv').open('w',newline='') as f:
 w=csv.DictWriter(f,fieldnames=records[0],lineterminator='\n');w.writeheader();w.writerows(records)
# Verify manually transcribed holdings, totals and effective language on the PDF page itself.
values={
'1225526068':[(24,['74,923,0','50.75%','72,720,3','49.25%']),(25,['68,743,29','3,977,100'])],
'1225619200':[(3,['74,923,020','72,128,920','72,720,392','147,643,412','若回购股份未能实现出售','初步测算'])],
'1225531176':[(58,['182,362,010.0','260,392,378.0','78,030,368.00']),(59,['31,619,428','178,848','86,400','75,060','3,300','42,939,826','3,053,556','21,150','52,800','原任','半年'])],
'1225714621':[(1,['2026年12月7日生效','6,266,600']),(3,['1,071,089,847','1,064,823,247','1,246,834,988','1,240,568,388'])],
'1225740662':[(5,['1,064,823,247','1,050,537,533','预计']),(6,['1,057,680,390'])],
'1225732767':[(2,['2026年12月10日','81,865,014'])],
'1225692950':[(1,['2026-054','换届'])],
'1225728112':[(1,['2026年12月15日','换届']),(2,['2026-054'])]}
out={}
for annId,pages in values.items():
 pdf=D/'raw'/(annId+'.pdf')
 raw=subprocess.check_output(['pdftotext','-layout',pdf,'-'])
 v=raw.decode().split('\f')
 for i,patterns in pages:
  for token in patterns:assert token in re.sub(r'\s','',v[i-1]),(annId,i,token)
 out[annId]={'code':ann[annId]['secCode'][0],'publishDateOnly':ann[annId]['publishTime'][:10],'pdfSha256':H(pdf.read_bytes()),'pages':[i for i,_ in pages],'layoutSha256':H(raw)}
(OUT/'issuer-pages.json').write_text(json.dumps(out,indent=2)+'\n')
