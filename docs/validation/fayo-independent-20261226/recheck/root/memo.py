"""Compare the SZSE daily special notices and changes of price basis. No interpolation, issuance or prior-knowledge inference.
python memo.py PRIVATE_MEMO_DIR PRIVATE_STUDY OUT [LAST_N_SESSIONS]
"""
from pathlib import Path
import json,sys,re,hashlib,csv,openpyxl,warnings
from collections import Counter
from datetime import datetime
from urllib.parse import urlparse,parse_qs
raw,private,out=map(Path,sys.argv[1:4])
def read(path):return json.loads(path.read_bytes())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def stamp(x):
 d=datetime.fromisoformat(x);assert d.tzinfo
 return d.timestamp()
def valid(c):return re.fullmatch(r'(00[0123]|30[012])\d{3}',c) is not None
def checksum(rows):return hashlib.sha256('\n'.join(sorted(rows)).encode()).hexdigest()
def packet(day,suffix):
 p=raw/('ex'+day+'.'+suffix)
 receipt=read(Path(str(p)+'.json'))
 assert p.stat().st_size==receipt['size'] and receipt['status']==200 and sha(p)==receipt['sha256']
 u=urlparse(receipt['url'])
 assert u.scheme=='https' and u.hostname=='www.szse.cn' and u.path=='/api/report/ShowReport'+('/data' if suffix=='txt' else '')
 assert parse_qs(u.query)=={'SHOWTYPE':['JSON' if suffix=='txt' else 'xlsx'],'CATALOGID':['1799_xxpl_after'],'TABKEY':['tab1'],'txtFsrq':[day],'sjzlparent':['7']}
 assert stamp(receipt['requestAt'])<=stamp(receipt['receivedAt'])
 return p,{k:receipt[k] for k in ('url','requestAt','receivedAt','sha256','size')}
def records(day):
 f,j=packet(day,'txt')
 response=read(f);assert response
 table=response[0];m=table['metadata']
 assert (m['subname'],m['name'],m['catalogid'],m['tabkey'],m['pageno'])==(day,'交易特别提示','1799_xxpl_after','tab1',1)
 count=m['recordcount'];page=table['data']
 assert count>=0 and len(page)==min(count,m['pagesize'])
 if not count:return [],[j]
 f,x=packet(day,'xlsx')
 with warnings.catch_warnings():
  warnings.simplefilter('ignore',UserWarning)
  wb=openpyxl.load_workbook(f,read_only=True,data_only=True)
  try:
   sheet=wb.active;sheet.reset_dimensions();header,*rows=sheet.values
  finally:wb.close()
 assert header==('分类','证券代码','证券简称','提示信息')
 assert len(rows)==count,(day,count,len(rows))
 assert all(r[0]=='除权除息' and len(r)==4 for r in rows)
 cols=['sjzlparent','zqdm','zqjc','sjzl']
 norm=lambda line:tuple('' if x is None else x.replace('&nbsp;',' ').strip() for x in line)
 x['firstPageEncodedSpaces']=sum('&nbsp;' in (r.get('zqjc') or '') for r in page)
 assert [norm(y) for y in rows[:len(page)]]==[norm([r[k] for k in cols]) for r in page],day
 return rows,[j,x]
source=read(out/'cross-venue.json')
assert sha(private/'venue.json')==source['cacheSha256']
v=read(private/'venue.json');dlist=v['days'];n=int(sys.argv[4]) if len(sys.argv)>4 else len(dlist)
assert 0<n<=len(dlist)
days=dlist[-n:];quotes=v['quotes'];lines=[];counts=Counter();events={};papers=[];kinds=Counter()
anomalies=[];details={};unknowns=[]
for day in days:
 t=dlist.index(day)
 q=quotes[day]
 rec,meta=records(day)
 papers.append({'day':day,'sources':meta})
 tagged=[r for r in rec if valid(r[1])]
 kinds.update(r[3] for r in tagged)
 names={r[1] for r in tagged}
 prev=quotes[dlist[t-1]] if t>0 else {}
 compare=q.keys()&prev.keys()
 changed={c for c in compare if q[c][1]!=prev[c][5]}
 unknown=changed-names
 same=(names&compare)-changed
 outside=names-compare
 events[day]=sorted(names)
 for c in sorted(unknown):unknowns.append([day,c,q[c][0],prev[c][5],q[c][1]])
 for c in sorted(unknown|same|outside):
  anomalies.append((day,c,'reference-change-no-memo' if c in unknown else 'memo-same-reference' if c in same else 'not-comparable'))
 details[day]={'changed':sorted(changed),'unknown':sorted(unknown),'equal':sorted(same),'outside':sorted(outside)}
 data=dict(noticeRows=len(rec),identicalRows=len(rec)-len(set(rec)),aShareRows=len(tagged),aShareCodes=len(names),extraLines=len(tagged)-len(names),
    changed=len(changed),changedWithNotice=len(changed&names),changedWithoutNotice=len(unknown),unchangedWithNotice=len(same),
    noPreviousInWindow=len(outside),notInCurrent=len(names-q.keys()),haltedWithNotice=sum(q[c][7]==0 for c in names if c in q),
    notComparableName=sum(r[1] in q and r[2].replace(' ','')!=q[r[1]][0] for r in tagged))
 assert data['aShareCodes']==data['changedWithNotice']+data['unchangedWithNotice']+data['noPreviousInWindow']
 assert data['changed']==data['changedWithNotice']+data['changedWithoutNotice']
 counts.update(data);lines.append(dict(day=day,**data,allCodesSHA256=checksum(names),changeSHA256=checksum(changed)))
name='memo'+(str(n) if len(sys.argv)>4 else '')
f=private/(name+'.json')
f.write_text(json.dumps(dict(days=days,events=events,details=details,anomalies=anomalies),ensure_ascii=False,sort_keys=True))
result=dict(scope='Late SZSE A-share daily ex-right/ex-dividend notice comparison only. Not evidence of when any party first knew. A missing notice never by itself proves corporate-action absence.',calendar=source['calendar'],days=n,first=days[0],last=days[-1],totals=counts,events=sha(f),types=kinds,unexplained=unknowns[:8],receipts=papers)
(out/(name+'.json')).write_text(json.dumps(result,ensure_ascii=False,indent=1)+'\n')
with (out/(name+'.csv')).open('w',newline='') as csvfile:
 writer=csv.DictWriter(csvfile,fieldnames=list(lines[0]),lineterminator='\n');writer.writeheader();writer.writerows(lines)
print(counts,kinds,unknowns[:5])
