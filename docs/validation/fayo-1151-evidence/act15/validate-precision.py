import json,pathlib
def read(p):return [json.loads(r) for r in p.read_text().splitlines()]
def one(rows,key):
 (r,)=[r for r in rows if r['event']==key]
 return r
for v in ['wide','touch']:
 p=pathlib.Path('evidence')/(v+'.ndjson')
 before=read('original'/p)
 after=read(p)
 assert one(before,'init')['hashes']==one(after,'init')['hashes']
 for root,rows in [(pathlib.Path('original'),before),(pathlib.Path('.'),after)]:
  assert one(rows,'init')['source']==(root/'baseline.txt').read_text().strip()
  assert one(rows,'authority')['fee']=='¥ 5.00' and one(rows,'persistence')['sameBytes']
  positions=[r for r in rows if r['event']=='capture']
  assert len(positions)==5
  for r in positions:
   assert r['visible'] and (root/'evidence'/r['image']).stat().st_size>1000
   expected='¥ 10.00' if rows is before else '¥ 10.004' if r['image'].endswith('-limit.png') else '¥ 10.002'
   assert expected==r['text'],(r['image'],r['text'])
 print(v, 'PASS identical inputs, five prices, fee, persisted account')
