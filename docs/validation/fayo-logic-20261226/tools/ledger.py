"""Join published scopes by exact original identifier. No edits to any authority."""
import subprocess,csv,io,re,pathlib,sys,collections,json
read=lambda ref,name:subprocess.check_output(['git','show',ref+':docs/validation/'+name]).decode('utf-8-sig')
audit='123a2a35e691010ed6e3feca035e82a7ffc73cfe'
candidate='2b95326ef37203ebb36bd76e149c5eee000f1372'
out=pathlib.Path(sys.argv[1]);out.mkdir(exist_ok=True,parents=True)
def rows(name):
 return list(csv.DictReader(io.StringIO(read(audit,'fayo-independent-20261226/handoff/'+name+'.csv'))))
def index(data):
 d={k['编号']:k for k in data}
 assert len(d)==len(data)
 return d
allrows=index(rows('ids-1229'));t=rows('technical-170');c=rows('conditions-106');data=index(t+c)
count=collections.Counter(k['互斥结论'] for k in allrows.values())
assert len(allrows)==1229 and count=={'正式签收':953,'技术通过待签收':29,'尚未完成':247},count
assert len(t)==170 and len(c)==106 and len(data)==276
assert set(data)=={k for k,x in allrows.items() if x['互斥结论']!='正式签收'}
assert all(data[k]['互斥结论']==allrows[k]['互斥结论'] for k in data)
a={k for k in data if data[k]['互斥结论']=='技术通过待签收'}
b=set(re.search('已向 #1151 提请 40 项\n([^\n]+)',read(candidate,'fayo-1151-handoff.txt')).group(1).strip().split('、'))
assert b<=data.keys() and (len(a&b),len(a-b),len(b-a))==(17,12,23)
groups={'双方均列，交原权限裁定':sorted(a&b),'仅独审技术通过待签收':sorted(a-b),'仅主线提请，按原缺口复核':sorted(b-a),'均未提请':sorted(data.keys()-(a|b))}
for name,n in [('decision',3),('inventory276',4)]:
 with open(out/(name+'.csv'),'w',encoding='utf-8-sig',newline='') as f:
  writer=csv.DictWriter(f,fieldnames=['编号','分组','原清单',*list(t[0])[1:]])
  writer.writeheader()
  for group,ids in list(groups.items())[:n]:
   for k in ids: writer.writerow({**data[k],'分组':group,'原清单':allrows[k]['来源']})
s={'sourceAudit':audit,'sourceMain':candidate,'scope':'原件交集，未复签，不代表新头已获技术通过','status':count,'groups':{k:len(v) for k,v in groups.items()}}
for key in ['final-24','final-13']:
 s[key]=collections.Counter(k['独立裁定'] for k in rows(key))
(out/'boundary.json').write_text(json.dumps(s,ensure_ascii=False,indent=1)+'\n')
print(s)
