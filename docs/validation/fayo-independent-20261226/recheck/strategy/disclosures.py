"""Read original exchange catalogues and matching SZSE notices. Keep source bytes and extracted text private."""
from pathlib import Path
from decimal import Decimal
from hashlib import sha256
from datetime import date
import sys,os,subprocess,re,json
if not __debug__:raise RuntimeError('Enable assertions')
D=Path(os.environ['FAYO_PRIVATE']);O=Path(sys.argv[1])
read=lambda p:json.loads(p.read_bytes())
digest=lambda p:sha256(p.read_bytes()).hexdigest()
src=read(O/'action-source.json')
def openfile(name):
 p=D/name;m=read(D/(name+'.meta'))
 if m['http']=='200':assert p.stat().st_size==m['bytes']and digest(p)==m['sha256']
 return m,p
def cn(d):
 t=date.fromisoformat(d);return f'{t.year}年{t.month}月{t.day}日'
reference={('000001','2026-09-24'):('2.49','.249'),('000001','2026-06-12'):('3.6','.36'),('000858','2026-07-16'):('25.796852','2.5779999'),('002594','2026-07-31'):('3.58','.358'),('300750','2026-08-10'):('14.11','1.4019358'),('300750','2026-04-22'):('69.57','6.9065252')}
diff={(r['symbol'],r['day']):r for r in read(D/'action-diff.json')}
summaries=[];fail=[];sse=[]
for e in src['events']:
 c,d,b=e['symbol'],e['day'],e['bookDay'];stem=('prior-' if e['beforeReporting'] else 'notice-')+c
 m,p=openfile(stem+'.json')
 if m['http']!='200'and (D/('retry-'+c+'.json.meta')).exists()and not e['beforeReporting']:
  fail.append({'symbol':c,'exDayBeingChecked':d,'attempt':m})
  m,p=openfile('retry-'+c+'.json')
 if m['http']!='200':
  fail.append({'symbol':c,'exDayBeingChecked':d,'attempt':m});continue
 r=read(p)
 if c.startswith('6'):
  hits=[q for q in r['pageHelp']['data'] if q['SECURITY_CODE']==c and '实施公告'in q['TITLE']and any(a in q['TITLE'] for a in ['权益分派','分红','股息','派息','利润分配'])]
  sse.append(dict(symbol=c,exDayBeingChecked=d,receipt=m,catalogueTitlesOnly=len(hits),dates=[q['SSEDATE']for q in hits],bodyVerified=False))
  continue
 pdf,doc=openfile(stem+'.pdf');assert doc.read_bytes().startswith(b'%PDF')
 item=next(q for q in r['data'] if pdf['url'].endswith(q['attachPath']) and c in q['secCode'])
 plain=subprocess.check_output(['pdftotext','-layout',str(doc),'-'])
 text=re.sub(r'\s','',plain.decode())
 assert c in text and cn(b) in text and cn(d) in text and '除权除息日'in text
 assert re.search('除权除息日.{0,16}'+cn(d),text),(c,d)
 amount,basis=reference[c,d]
 assert amount in text
 if basis not in ['.358','.36','.249']:assert basis in text
 z=diff[c,d];assert abs(Decimal(basis)*100+z['referenceChangeFen'])<=Decimal('.5')
 gap=Decimal(amount)-Decimal(z['cashPerShare'])*10
 summaries.append(dict(symbol=c,recordDate=b,exDate=d,directoryDay=item['publishTime'][:10],announcementId=item['annId'],directory=m,attachment=pdf,documentTextSha256=sha256(plain).hexdigest(),checks=['code','record date','ex date','distribution declaration','reconciled reference change to nearest fen'],releaseMinute=None,
   providerVsFiling='material difference, use official filing only' if abs(gap)>Decimal('.01')else 'minor rounding' if gap else 'aligned',cashPerTenDifferenceOfficialMinusTencent=str(gap)))
assert len(summaries)==6
res=dict(verified=len(summaries),szse=summaries,sseDirectories=sse,unavailableReceipts=fail,
 caution='Tencent annotations flag dates only. Reference discontinuities from Sohu are independent corroboration. No complete action audit or exact release time inferred. SSE public archive directory where received is metadata only; its static filing URL probe did not return a PDF, no challenge handling or continued static-body requests. No provider files included.',
 keyCase='300750 on 2026-04-22 has a material cash discrepancy. The SZSE filing says 69.57 CNY per 10 and a reference deduction of 6.9065252 CNY per share. The supplementary quote annotation says 47.79 per 10. The 6.91 CNY observed basis break agrees with the filing to a tick. The 2026-08-10 deduction instead uses 1.4019358 CNY per share after the issuer denominator adjustment.')
(O/'disclosures.json').write_text(json.dumps(res,ensure_ascii=False,indent=2)+'\n')
print({k:len(v) for k,v in res.items()if isinstance(v,list)})
