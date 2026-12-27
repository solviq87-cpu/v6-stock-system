"""Read-only source maps. Pass a fixed candidate with Python and openpyxl."""
from pathlib import Path
import csv,collections,hashlib,io,json,re,subprocess,sys,tempfile
assert __debug__
p=Path(__file__).resolve().parent
root=Path(sys.argv[1]).resolve()
d=root/'docs/validation'
ledger=d/'fayo-unified-20261226'
def C(f):return list(csv.DictReader(f.open(encoding='utf-8-sig',newline='')))
def H(f):return hashlib.sha256(f.read_bytes()).hexdigest()
def indexed(f,key):return {x['id']:x for x in json.loads((d/f).read_bytes())[key]}
def verify(path,s):
 if '--build' in sys.argv:(p/path).write_bytes(s)
 assert (p/path).read_bytes()==s,path
def table(name,columns,records):
 txt=io.StringIO()
 w=csv.writer(txt,lineterminator='\n')
 w.writerow(columns);w.writerows(records)
 verify(name,txt.getvalue().encode('utf-8-sig'))
def digest(name,obj):
 verify(name,(json.dumps(obj,ensure_ascii=False,indent=2)+'\n').encode())
old=p.parent/'scope.csv'
with tempfile.TemporaryDirectory() as tmp:
 f=Path(tmp)/'scope.csv'
 subprocess.run([sys.executable,'-B',str(p.parent/'tools/scope.py'),str(root),str(f)],check=True,stdout=subprocess.PIPE)
 assert f.read_bytes()==old.read_bytes()
scope={r['id']:r for r in C(old)}
ids={r['编号']:r for r in C(ledger/'ids.csv')}
opened={r['编号']:r for r in C(ledger/'open.csv')}
dev=indexed('fayo-1149-development.json','tasks')
actions=indexed('fayo-1149-external-review.json','rows')
a=indexed('fayo-wb129-remaining-106-corrected-20261226.json','items')
bfile=d/'fayo-wb129-technical-174-batch-submission-20261226.md'
b={m[2]:(m[1],i) for i,line in enumerate(bfile.read_text().splitlines(),1) if (m:=re.match(r'^(\d+)\. \*\*(.+?)\*\*',line))}
assert len(a)==106 and len(b)==174 and len(scope)==484 and set(dev)==set(ids)
assert len(opened)==276 and len(ids)==1229 and sum(x['互斥结论']=='正式签收' for x in ids.values())==953
assert not (a.keys()&b.keys()&opened.keys())
assert (a.keys()|b.keys())&opened.keys()==opened.keys()
assert b['FN093']==('049',227)
def source(n):
 if n not in opened:return 'ids.csv#'+n
 if n in a:return 'A L'+str(a[n]['appendixALine'])
 seq,line=b[n]
 return 'B '+seq+' L'+str(line)
def waive(v):return re.search('豁免|免[手机实测真]+机|仅缺手机实机',v)
historical={}
for f in sorted(d.glob('fayo-1149-signoff-*.json')):
 j=json.loads(f.read_bytes())
 if not waive(j.get('authorization','')):continue
 for r in j['items']:
  n=r['id']
  assert n not in historical and ids[n]['互斥结论']=='正式签收'
  historical[n]=(f.name,H(f))
assert len(historical)==139 and len({f for f,h in historical.values()})==48
table('prior-batches.csv',['id','onlyThisSignedBatch','sha256'],[(n,*historical[n]) for n in sorted(historical)])
direct={n for n,r in dev.items() if waive(r.get('basis') or '')}|{n for n,r in actions.items() if waive(r.get('action') or '')}
assert direct&opened.keys()=={'ACT14','C26','REPORT08','SITE01','SYS47'}
assert 'FN093' not in historical and 'FN093' not in direct and '真机' in dev['FN093']['basis']
for n in ['SITE01','SYS47','REPORT08','ACT14']:
 assert waive(a[n]['existingAchievement'])
 assert a[n]['existingAchievement']==dev[n]['basis']==actions[n]['action']
def rule(n):
 if n=='ACT14':return '豁免手机实机，仍须自然周六及原周五信号'
 if n in ['SITE01','SYS47','REPORT08']:return '豁免手机实机，保留双端实操、私有 HTTPS 与费用边界'
 if n=='C26':return '只复用原导入预览豁免，不放宽其余数据和联动'
 if n=='FN093':return '未见本号直接豁免，实机与技术原接口分列'
 if n=='ACT12':return '独立历史授权，未套用其他原号'
 return '仅引原号历史，不扩大范围'
def ref(n):
 return [name for name,rows,key in [('development',dev,'basis'),('external-review',actions,'action'),('106',a,'existingAchievement')] if n in rows and waive(rows[n].get(key) or '')]
table('waivers.csv',['id','ledger','originalReceipt','crossCheck','rule'],
 [(n,ids[n]['互斥结论'],'+'.join(ref(n)) or ('handoff-latest.md L1779' if n=='ACT12' else 'development 仍列真机'),source(n),rule(n)) for n in sorted(direct|{'FN093','ACT12'})])
drop={'FN060','FD050','FD084'}
public={'C07','C25','FN062','RT094','UI12'}
onlyOld={'SITE03','R21'}
check=collections.Counter()
def change(n,group):
 if n in drop:return '取消观看专用目标'
 if n in public:return '取消公共路由与旧双通道切换'
 if n in onlyOld:return '取消公共收件条件'
 if n in ['SITE02','SYS25']:return '取消对外身份实操'
 if group in ['原双角色条件','原两身份条件','原查看功能','原查看或分角色接口']:return '取消第二身份正向验收'
 return '仅核相关路径，保留业务条件'
def retained(n,group):
 if n in drop:return '保留旧证据，改造后旧入口及旧凭据失效'
 if n=='FD007':return '未认证字段为 false'
 if n=='FD017':return '原计划、通知和信号同号'
 if n in ['R21','SYS23','SYS14','14.b','15.b','EV10']:return '原业务事件及时序，非普通测试替代'
 if n in ['SITE03','SYS24','FN063','FD008','FD009','FD010','FD011','FD012','C11']:return '仅核原 WorkBuddy 私密凭据，分清各阶段'
 if n in ['FN065','FN066']:return '本人指定的非生产请求，保留审核门槛'
 if n=='SITE02':return '本人授权现场及设备，失效后拒绝'
 if n in ['SITE01','SYS47']:return '本号免手机实机，保留双端与远程可用性'
 if n=='C26':return '豁免限导入预览，其他联动另核'
 if n in ['FD067','FD068','FD069','FD070','FD073']:return '接口时限与回执原义，现场恢复另证'
 if n in ['FD074','FD075','FD076','FN061','UI06','FN073']:return '本人绑定和恢复规则，不推断归属'
 if n=='SYS37':return '只读不得触发扫描或通知'
 if n in public:return '本人唯一私密通道，保留版本、确认和重试边界'
 return group+'，按 scope.csv 同号核对'
records=[]
for n,r in sorted(scope.items()):
 status=ids[n]['互斥结论']
 assert (n in opened)==(status!='正式签收')==r['previous'].startswith('未签')
 batch=opened[n]['验收批次'] if n in opened else '原签保留'
 if n in opened:check[batch]+=1
 g=r['impact'];records.append((n,batch,source(n),change(n,g),retained(n,g),'保留已签历史' if n not in opened else '保留现证，改造差异待核'))
assert check=={'A继承':14,'B补证':8,'候选原证':24,'C处置事实':1,'外部阻断42':23,'D依赖条件33':17,'盘中待验8':5,'C剩余23':4}
assert sum(1 for n in scope if n in a and n in opened)==49
assert sum(1 for n in scope if n in b and n in opened)==47
assert drop=={n for n,r in scope.items() if r['impact']=='取消原查看专用能力'} and not drop.intersection(opened)
assert public=={n for n,r in scope.items() if r['impact']=='取消公共通道'}
table('actions.csv',['id','batch','source','withdraw','retain','integration'],records)
rc=json.loads((p/'receipts.json').read_bytes())
assert all(rc['current'][key] is None for key in ['generated','dispatched','gatewayAccepted','ownerReceived'])
assert rc['current']['triggeredByThisAudit']==rc['formalDelta']==0
assert {q['key'] for q in rc['history'] if q.get('ownerReceived') is True}=={'E05-linked','FAYO-966'}
assert rc['search']['queries'][0]['issue']==rc['search']['queries'][0]['pr']==[]
e=json.loads((p/'dual.json').read_bytes())
assert all(H(root/'V6_BO'/f)==h for f,h in e['sources'].items() if f!='public/nova/tianshu.html')
assert e['sameBothBooks'] and e['allPaperFieldsValid'] and e['done']
assert e['differentKeys']==[f'books.{i}.cashEvidence.checkedAt' for i in [0,1]]
b1400,b390=e['sessions']
assert [b1400['width'],b390['width']]==[1440,390]
for view in [b1400,b390]:
 assert view['failedOffline'] and view['refresh']==view['reconnectedRefresh']==200
 assert [view[z]['online'] for z in ['initial','offline','postReload']]==[True,False,True]
for k in ['initial','postReload']:
 assert b390[k]['bottom']['allWithinViewport'] and b390[k]['bottom']['uncovered']
 l,r=b390[k]['capsule']['parts'];assert (l['hiddenLeft'],r['hiddenRight'])==(49,51)
 assert b1400[k]['capsule']['scroll']==b1400[k]['capsule']['client']
print('484 map = 388 historical + 47 technical + 49 other open. Explicit batch waivers: 48 signed batches / 139 unique IDs. Historical confirmations kept separate.')
