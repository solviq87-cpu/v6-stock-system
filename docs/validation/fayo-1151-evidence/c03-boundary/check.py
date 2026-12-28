import json,sys
from pathlib import Path
def lines(path):
 return [json.loads(r) for r in Path(path).read_text().splitlines() if r]
items=lines(sys.argv[1])
assert len(items)==10
for width in (390,1440):
 records=[r for r in items if r['width']==width]
 assert [r['label'] for r in records]==['base-only','empty-evaluated','positive','next-pending','late-scan']
 assert [r['receipt']['counts']['candidates']for r in records]==[None,0,1,None,1]
 assert all(r['offline'] and r['testData'] and r['automatic'] and not r['errors'] and r['receipt']['role']=='edit' and r['receipt']['status']==200 and r['shown'] for r in records)
 for i in (0,3):
  assert '待核' in records[i]['text'] and '命中数未知' in records[i]['text']
  assert '600000' not in records[i]['text'] and '重点 0 只' not in records[i]['dom']['homeFocusNote']
 assert '仅限本批样本' in records[1]['text'] and '入选 0 只' in records[1]['text']
 assert '600000' in records[2]['text'] and '600001' in records[4]['text'] and '600000' not in records[4]['text']
 print('PASS',width,'base only, evaluated empty, first, new publication pending, selection recovered')
