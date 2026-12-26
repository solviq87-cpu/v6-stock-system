import hashlib,json,sys
from pathlib import Path
D=Path(__file__).resolve().parent
if not __debug__:raise RuntimeError('assertions required')
for name in (sys.argv[1:] or ['red','assessed']):
 data=json.loads((D/(name+'.json')).read_text())
 assert set(data['roles'])=={'edit','view'}
 for identity,v in data['roles'].items():
  assert not v['errors']
  assert v['network']==(['/api/steady-up','/api/trend-scan','/api/ztpre'] if identity=='edit' else [])
  if name=='red':
   assert all('未判定' in y for x in v['states'] for y in x['rows'])
   continue
  want=['success','computing','failure','busy','success','empty','stale','missing','success']
  if identity=='edit':
   want+=['duplicate','advance']
   assert '已读取更新' in v['advance']
   assert all('尚未确认扫描结果' in a['note'] for a in v['acks'][:2])
   assert '形态扫描已返回' in v['acks'][2]['note']
  assert [x['state'] for x in v['states']]==want
  for r in v['states']:
   key=r['state']
   assert len(r['rows'])==3
   for i,y in enumerate(r['rows']):
    assert 'PRIVATE' not in y
    if key=='success':
     assert ('结果 %s 只 · 列出前 %s 只 · 状态 上轮完成'%[(2289,30),(66,12),(4612,20)][i]) in y
    elif key=='duplicate':assert '待核对' in y and '上轮完成' not in y
    elif key=='empty':assert '结果 0 只 · 状态 上轮完成' in y
    else:
     expected={'busy':'未判定','stale':'依据日不符','missing':'未运行','failure':'上轮失败','advance':'上轮失败','computing':'扫描中'}[key]
     assert '结果 未判定' in y and '状态 '+expected in y
     if key in ['failure','computing','advance']:assert '保留列表' in y
 print(name,data['sha'],data['hashes'])
