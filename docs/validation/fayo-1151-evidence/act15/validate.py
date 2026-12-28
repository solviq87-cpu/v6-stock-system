from pathlib import Path
import json,sys
P=Path(__file__).resolve().parent
def rows(label):
 return [json.loads(r)for r in(P/'logs'/(label+'.ndjson')).read_text().splitlines()]
red=rows(sys.argv[1]);green=rows(sys.argv[2])
def pick(arr,event):return [r for r in arr if r['event']==event]
def one(arr,event):
 a=pick(arr,event);assert len(a)==1;return a[0]
assert one(red,'init')['hashes']==one(green,'init')['hashes']
for a in [red,green]:
 assert one(a,'owner-setup')['ok'] and one(a,'persistence')['sameBytes']
 assert one(a,'before-reload')['active']=='pool' and one(a,'before-restart')['active']=='pre'
assert one(red,'after-reload')['active']=='pre' and one(red,'after-restart')['active']=='pool'
assert one(green,'after-reload')['active']=='pool' and one(green,'after-restart')['active']=='pre'
for x,y in zip(pick(red,'execution-score'),pick(green,'execution-score'),strict=True):
 assert x['displayFill']==y['displayFill'] and y['displayFill'][4]=='¥ 10.00'
 assert x['fill']==y['fill'] and x['fingerprint']==y['fingerprint']
 assert x['order']=={k:v for k,v in y['order'].items() if k!='executionKind'}
 if y['book']=='pool':
  assert x['order']['limitPrice']==10 and x['displayOrder'][3]=='¥ 10.00'
  assert y['order']['executionKind']=='automatic-paper' and y['displayOrder'][3]=='自动模拟成交，未记录原限价'
 else:
  assert y['order']['executionKind']=='research-manual' and x['displayOrder']==y['displayOrder'] and y['displayOrder'][3]=='¥ 11.00'
for x,y in zip(pick(red,'authority'),pick(green,'authority'),strict=True):
 assert x['book']==y['book']
 assert (x['order'][4],y['order'][4])==(('¥ 10.00','自动模拟成交，未记录原限价') if y['book']=='pool' else ('¥ 11.00','¥ 11.00'))
print('PASS original compatibility fields, original order and fill clocks/prices, automatic display, both scoped routes, exact book bytes across restart.')
