"""Public research receipts, never private keys or customer accounts. No network."""
from pathlib import Path
from collections import Counter
from datetime import datetime
from urllib.parse import urlparse
import sys,csv,json,hashlib,re
folder,dest=map(Path,sys.argv[1:3])
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def stamp(s):return datetime.fromisoformat(s.replace('Z','+00:00'))
rows=[]
for p in sorted(folder.glob('*.meta')):
 m=json.loads(p.read_bytes())
 name=m['name'];post=m.get('post')
 assert name==p.stem and '/' not in name and stamp(m['startAt'])<=stamp(m['knownAt'])
 assert m['url'].startswith('https://')
 assert not re.search(r'(?:token|password|cookie|credential|ticket|apikey|access_key|secret)\s*=',m['url'],re.I)
 if post is not None:
  assert set(post)<=set('pageSize stock seDate keyword title channelCode plateCode pageNum'.split())
 body=folder/name
 ok=body.is_file()
 if ok:
  assert m.get('status')==200 and body.stat().st_size==m['bytes'] and sha(body)==m['sha256']
 else:assert m.get('status')!=200
 kind='30.d venue comparison' if name.startswith('study-') else 'retrospective private research'
 rows.append([name,m['startAt'],m['knownAt'],m.get('status',m.get('error')),m.get('bytes'),m.get('sha256'),ok,sha(p),kind,m['url'],m.get('referer') or '',json.dumps(post,ensure_ascii=False,separators=(',',':')) if post else ''])
with (dest/'sources.csv').open('w',newline='') as f:
 w=csv.writer(f,lineterminator='\n');w.writerow('file requestUTC receivedUTC status bytes bodySHA256 bytesVerified metadataSHA256 use URL referer publicJSON'.split());w.writerows(rows)
summary={'receipts':len(rows),'bytesRechecked':sum(r[6] for r in rows),'status':Counter(str(r[3]) for r in rows),'hosts':Counter(urlparse(r[9]).netloc for r in rows),'missingBodies':[r[0] for r in rows if not r[6]],'scope':'Public HTTP metadata in private raw directory, including research-only probes and failed attempts. Four earlier receipts supplied by parent retain their own receipt UTC. No redistribution of full vendor data. Governed provider reads, legacy evidence and browser checks have their own metadata.'}
(dest/'sources.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
print(summary['receipts'],summary['bytesRechecked'])
