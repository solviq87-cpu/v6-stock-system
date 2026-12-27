"""One optional low-frequency batch of the five remaining Shanghai names, using the approved cached request format."""
from datetime import datetime,timezone
from hashlib import sha256
from pathlib import Path
from urllib.parse import urlsplit,parse_qs
import json,sys
assert __debug__
base=Path(__file__).resolve().parent
sys.path.insert(0,str(base.parent/'tools'))
from szse import get
web=Path(sys.argv[1]);prior=Path(sys.argv[2])
items=sorted(set(e['code'] for g in json.loads((base.parent/'review-1973/streak.json').read_bytes())['groups']for e in g['partialOrConflict']if e['code'].startswith('6')))
assert items==['600567','600606','603009','603580','605255']
last=json.loads(prior.read_bytes())
assert last['status']==200 and last['validBatch'] and last['sha256']=='596f844f8b867996022092c25b0e14689dc68dba9293371e5e33278a1734d203'
assert (datetime.now(timezone.utc)-datetime.fromisoformat(last['receivedAt'])).total_seconds()>20
p=web/'sohu1.json';s=json.loads((web/'sohu1.json.json').read_bytes())
assert sha256(p.read_bytes()).hexdigest()==s['sha256']=='5ceaaf46def287a0fe6f8d9be678c3583de948211667598e0d1dfe14ad26493b'
url=s['url'];q=urlsplit(url);args=parse_qs(q.query)
assert q.scheme=='https' and not q.username and not q.password and q.path=='/hisHq' and q.hostname=='.'.join(['q','stock','sohu','com'])
assert args['start']==['20261221']and args['end']==['20261225']and len(args['code'][0].split(','))==8
target=url.replace('start=20261221','start=20261214').replace('code='+args['code'][0],'code='+','.join('cn_'+k for k in items))
assert urlsplit(target).netloc==q.netloc
f='review-sh5.raw';out=get(web,f,target)
assert out.get('status')==200,'stop after failed retrieval'
assert sha256((web/f).read_bytes()).hexdigest()==out['sha256']
v=json.loads((web/f).read_bytes().decode('gb18030'))
assert all(r['status']==0 for r in v) and sorted(x['code']for x in v)==['cn_'+s for s in items]
print('status',out['status'],'retrieved',out['receivedAt'],'counts',[len(x['hq'])for x in v])
