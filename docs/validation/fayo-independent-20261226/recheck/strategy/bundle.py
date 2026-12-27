"""Offline packaging of private receipts only. Inputs use collect.py and collect-support.py layouts."""
from pathlib import Path
from hashlib import sha256
from base64 import b64encode
import json,gzip,os,sys
if not __debug__:raise RuntimeError('Enable assertions')
raw,extra=map(Path,sys.argv[1:3]);D=Path(os.environ['FAYO_PRIVATE']);O=Path(__file__).resolve().parent
codes=json.loads((O/'selection-codes.json').read_bytes())['selection']
copies=[];support={}
def item(f,key):
 b=f.read_bytes();m=json.loads(f.with_suffix('.meta').read_bytes())
 if key=='sha256' and 'rawHash' in m:
  m['sha256']=m.pop('rawHash');m['url']=m.pop('requestUrl');m['provider']='sina'
 assert m['bytes']==len(b)and m[key]==sha256(b).hexdigest()and m['http']=='200'
 return b,m
for c in codes:
 b,m=item(raw/(c+'.json'),'rawHash');q=json.loads(b)['result']['data']
 assert len(q)==180 and q[-1]['day']=='2026-12-25'
 copies.append(dict(meta=m,raw=b.decode()))
for c,root in [('600050',extra),('000009',extra/'000009')]:
 support[c]={}
 for name in ['sina','tencent','sohu']:
  b,m=item(root/(name+'.json'),'sha256')
  support[c][name]=dict(meta=m,base64=b64encode(b).decode())
for name,v in [('sina-24',copies),('support-raw',support)]:
 z=gzip.compress(json.dumps(v,separators=(',',':')).encode(),mtime=0);f=D/(name+'.json.gz')
 if not f.exists():f.write_bytes(z)
 else:assert json.loads(gzip.decompress(f.read_bytes()))==v
 print(name,len(z),sha256(z).hexdigest(),sha256(f.read_bytes()).hexdigest())
