"""Resolve REVIEW04 predecessor coverage at a suspension. All inputs are already local."""
from pathlib import Path
from decimal import Decimal as D,ROUND_HALF_UP
import json,hashlib,sys,subprocess
import openpyxl
assert __debug__
root,web,venue=(Path(x).resolve()for x in sys.argv[1:4])
base=Path(__file__).resolve().parent
pin='aa526144453b477752f72deb06c00f3418e3e3d7'
assert subprocess.check_output(['git','-C',root,'rev-parse','HEAD']).decode().strip()==pin
H=lambda b:hashlib.sha256(b).hexdigest()
j=lambda f:json.loads(f.read_bytes())
streak=j(base/'streak.json');prior,mid,last=streak['groups']
assert last['day']=='2026-12-25'and last['counts']['streakIncludingPredecessor']==64
assert {x['code']for x in last['partialOrConflict']}=={'002689','605255'}
receipts=[]
def rows(path,meta,k,s):
 assert meta['status']==200 and meta['sha256']==H(path.read_bytes())
 book=openpyxl.load_workbook(path,read_only=True,data_only=True);sheet=book.active;sheet.reset_dimensions()
 result=[(index,r)for index,r in enumerate(sheet.values,1)if r[k]==s]
 book.close()
 receipts.append(dict(file=path.name,sha256=meta['sha256'],at=meta.get('knownAt')or meta['receivedAt'],rows=[index for index,r in result]))
 return [r for _,r in result]
num=lambda v:D(str(v).replace(',',''))
def down(px):
 return (px*D('.90')).quantize(D('.01'),rounding=ROUND_HALF_UP)
sx='002689'
stop=rows(web/'halts.xlsx',j(base.parent/'raw/venue.json')['memos']['halts']['xlsx'],0,sx)
assert len(stop)==1 and stop[0][2:6]==('2026-12-24 开市','2026-12-25 开市','1天','撤销其他风险警示')
daily=venue/'quotes2026-12-212026-12-25.xlsx'
records=rows(daily,j(Path(str(daily)+'.meta')),1,sx);d={r[0]:r for r in records}
assert len(d)==len(records)==5
before,off,after=[d['2026-12-'+n]for n in ['23','24','25']]
assert num(before[9])>0 and num(off[9])==0 and num(after[9])>0
assert num(before[7])==num(off[7])==num(after[3])
assert num(before[7])>down(num(before[3])) and num(after[7])==down(num(after[3]))
assert before[2]==off[2]!=after[2]
pool=web/'emlimit.json';poolhash=H(pool.read_bytes())
assert poolhash==streak['localReceipts'][0]['sha256']
rows25={q['c']:q for q in j(pool)['data']['pool']}
assert rows25[sx]['days']==1 and rows25[sx]['n']==after[2] and D(rows25[sx]['p'])==num(after[7])*1000
missing='605255'
names=['docs/validation/fayo-1149-closing-continuation.json','docs/validation/fayo-1149-down-archive.json']
a=j(root/names[0])['supplement']['down'];b=j(root/names[1])
sources={n:H((root/n).read_bytes())for n in names}
assert all(sources[n]==streak['sources'][n]for n in names)
assert a['total']==a['count']==len(a['items'])==12 and a['complete']and all(r['code']!=missing for r in a['items'])
assert [r['source']['days'] for r in b['rows']if r['source']['c']==missing]==[1]
assert rows25[missing]['days']==5
entry=next(v for v in last['partialOrConflict']if v['code']==missing)
assert entry['confirmedLimitDays']==5 and entry['missing']==['2026-12-18']
print(json.dumps(dict(sha=pin,sources=sources,local=receipts,poolHash=poolhash,day=last['day'],
 scope='A halt explains the absent prior print only. The notice supplies a halt reason and effective dates only. Non-membership in a prior complete pool is indirect evidence, not a direct daily bar.',
 observedPrecedingSessionNonlimit=64,afterHalt=dict(code=sx,lastTradingDay=before[0],lastActiveLimit=False,suspension=off[0],noVolume=True,reopened=after[0],nameChange=True,referenceAgrees=True,reportedDays=1,atLimit=True,cause=None),
 priorNonMemberOnly=dict(code=missing,previousPoolDay=a['day'],previousPoolCount=a['count'],directPreviousCloseOnFile=False,subsequentConfirmed=5,firstDay=b['day'],cause=None)),indent=2))
