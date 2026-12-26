from pathlib import Path
import sys,json
if not __debug__:raise RuntimeError('assertions required')
base=Path(__file__).resolve().parent
for label in sys.argv[1:] or ('red','green'):
 expected=label!='red'
 for phase in ('clean','corrupt','restore'):
  trial=json.loads((base/(label+'-'+phase+'.json')).read_text())
  assert trial['meta']['phase']==phase
  assert set(trial['roles'])=={'edit','view'}
  for role,r in trial['roles'].items():
   assert r['status']==200 and not r['errors']
   if phase=='restore':
    assert r['body']['totalStocks']==51 and r['body']['offset']==0
    assert r['stamp']=='历史快照'
    row=r['pageTwo']
    assert row['injected']==('clean' if role=='edit' else 'corrupt')
    assert row['stockRemains'] is (not expected)
    assert row['nextButton']==int(not expected)
    common=json.loads((base/(label+'-'+row['injected']+'.json')).read_text())['roles'][role]
    assert row['stamp']==common['stamp']
    if expected:assert row['content']==common['hint']
   else:
    assert r['body']['ok'] is False and r['body']['status']=='not-ready'
    assert (r['body'].get('archiveStatus')=='read-failed')==(phase=='corrupt')
    if expected:
     assert r['stamp']==('未发布' if phase=='clean' else '原档异常')
     assert ('命中数未知' if phase=='clean' else '校验') in r['hint']
    else:assert r['stamp']=='读取失败' and '查询条件' in r['hint']
    assert '零命中' not in r['hint']
 print(label,'native missing and damaged archives, both interrupted pages verified')
