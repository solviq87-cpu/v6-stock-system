"""Reconcile the original workbook, #168, the native registry and two disjoint groups of UI observations."""
from pathlib import Path
import csv,json,hashlib,sys,subprocess,openpyxl,re,collections
checkout,registry,catalog,out=map(Path,sys.argv[1:])
def read(p):return json.loads(p.read_bytes())
def h(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(name,entries):
 items=list(entries)
 with (out/name).open('w',encoding='utf-8-sig',newline='') as f:
  writer=csv.DictWriter(f,fieldnames=list(items[0]),lineterminator='\n')
  writer.writeheader();writer.writerows(items)
def unique(arr):
 s=set(arr)
 assert len(s)==len(arr)
 return s
d=checkout/'docs/validation'
book=d/'fayo-muse-handoff-20261215/FAYO.xlsx'
primary=d/'fayo-168-20261217/items.csv'
case=d/'fayo-1151-browser/review-82203c67/combined-current.json'
orig={r[0]:r[3] for r in list(csv.reader(primary.open(encoding='utf-8-sig')))[1:]}
assert len(orig)==1229
wb=openpyxl.load_workbook(book,read_only=True,data_only=True)
cards,fields,apis=[list(wb[k].values)[3:] for k in ('卡片','页面字段','接口')]
reg=read(registry);screen=read(catalog);historical=read(case)
assert reg['sha']==screen['head']==subprocess.check_output(['git','-C',str(checkout),'rev-parse','HEAD'],text=True).strip()
byID={c['id']:c for c in reg['cards']}
assert len(byID)==len(cards)==40
for i,name,level,*z in cards:
 assert (byID[i]['name'],byID[i]['priority'])==(name,level),(i,name,byID[i]['name'])
assigned=collections.defaultdict(list)
for c in byID.values():
 for r in c['routes']:
  assert r['method']=='*'
  assigned[r['path']].append(c['id'])
assert len(assigned)==105
methods=collections.defaultdict(list)
for m,p,perm,*_ in apis:
 if p in assigned:methods[p].append(' '.join((m,perm)))
routes=[]
for n in range(1,106):
 key='RT%03d'%n
 path,rights=orig[key].split(' 路由权限及异常边界 ')
 assert path in assigned and sorted(rights.split('、'))==sorted(methods[path]),(key,path,rights,methods[path])
 routes.append(dict(编号=key,原路径=path,原方法与身份=rights,原关联卡=' '.join(assigned[path]),归档GET状态=historical['routes'].get(path,'该场景无对应读取'),归档GET原因=historical['routeReasons'].get(path,'')))
assert unique([r['原路径'] for r in routes])==set(assigned)
write('routes-105.csv',routes)
specs=['method','path','field','type','permission']
source=[dict(zip(specs,row[:5])) for row in fields]
assert source==reg['original']
globalKeys=unique([(it['method'],it['path'],it['field']) for it in source])
positions={}
for method,kind,size in [('GET','fields',297),('POST','post',118)]:
 matched=[]
 for c in byID.values():
  for it in c[kind]:
   assert it['method']==method and it in source
   matched.append((c['id'],it['path'],it['field']))
 positions[method]=unique(matched)
 assert len(matched)==size
origPos=positions['GET']
casePos={(c,p,f):v for c,p,f,v in historical['fields']}
assert set(casePos)==origPos and len(casePos)==len(historical['fields'])==297
audit=[];fieldrows=[];tally=collections.defaultdict(collections.Counter);flat=[]
for n,row in enumerate(fields,1):
 m,p,f,typ,perm,loc=row
 id='FD%03d'%n
 assert ' '.join(['、'.join(assigned[p]),m,p,f])==orig[id]
 fieldrows.append(dict(编号=id,原工作簿行=n+3,方法=m,路径=p,字段=f,原类型=typ,原权限=perm,原关联卡=' '.join(assigned[p])))
 for card in assigned[p]:
  status=casePos[(card,p,f)] if m=='GET' else '需单独核写入'
  if m=='GET':flat.append((card,p,f))
  audit.append(dict(编号=id,方法=m,路径=p,字段=f,卡片=card,归档状态=status))
  tally[card][m]+=1;tally[card][status]+=1
assert len(fieldrows)==268 and unique(flat)==origPos and len(audit)==415
assert unique([(row['卡片'],row['路径'],row['字段']) for row in audit if row['方法']=='POST'])==positions['POST']
assert set((row['方法'],row['路径'],row['字段']) for row in audit)==globalKeys
write('fields-268.csv',fieldrows);write('locations-415.csv',audit)
views={v['width']:v for v in screen['runs']};assert set(views)=={390,1440}
report=[]
for i,c in byID.items():
 n=tally[i]
 q={'卡号':i,'原名称':c['name'],'原判据':c['criteria'],'归档GET位置':n['GET'],'归档有值':n['ok'],'独立POST位置':n['POST']}
 for width,v in views.items():
  assert set(v['cards'])==set(byID) and len(v['pools'])==22
  item=v['cards'][i]
  q[str(width)+'落点']=item['target']+' '+str(item['anchor'] or '')
  q[str(width)+'实操']=item['state']
  q[str(width)+'隔离反馈']=item.get('status','')
  q[str(width)+'操作期间接口']=','.join(a[0]+' '+a[1]+' '+str(a[2]) for a in item.get('httpDuringView',[]))
 report.append(q)
write('cards-40.csv',report)
c1=collections.Counter(v[0] for v in fields)
c2=collections.Counter(i['方法'] for i in audit)
info=dict(head=screen['head'],workbook=h(book),items=h(primary),registry=h(registry),catalog=h(catalog),historicFile=h(case),historicBase=historical['baseVersion'],historicDay=historical['day'],historicSnapshot=historical['snapshot'],historicChanges=historical['changes'],historicLive=historical['live'],historicalCounts=collections.Counter(casePos.values()),paths=len(routes),pathMethods=sum(map(len,methods.values())),historicGETRoutes=collections.Counter(historical['routes'].values()),original=c1,locations=c2,withoutRegisteredGet=[i for i in byID if not tally[i]['GET']],visits={w:{'states':collections.Counter(x['state'] for x in v['cards'].values()),'failed':[i for i,x in v['cards'].items() if x.get('status')=='读取失败'],'pools':collections.Counter(x['state'] for x in v['pools'].values()),'errors':v['errors'],'prevented':v['prevented']} for w,v in views.items()})
assert len(info['withoutRegisteredGet'])==18 and info['historicalCounts']['ok']==historical['totals']['exactFields']
(out/'crosswalk.json').write_text(json.dumps(info,ensure_ascii=False,indent=1)+'\n')
print('verified',c1,c2,info['historicalCounts'])
