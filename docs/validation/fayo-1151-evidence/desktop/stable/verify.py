from pathlib import Path
import sys,json,hashlib,datetime,collections,math,statistics
P=Path(sys.argv[1])
raw=(P/'reads.jsonl').read_bytes()
rows=[json.loads(x) for x in raw.splitlines()]
def filehash(data):return hashlib.sha256(data).hexdigest()
def local(t):return datetime.datetime.fromtimestamp(t/1000,datetime.timezone(datetime.timedelta(hours=8))).isoformat()
def stats(data):
 nums=sorted(data)
 return dict(first=data[0],last=data[-1],min=min(data),max=max(data),median=statistics.median(nums),p95=nums[math.ceil(len(nums)*.95)-1])
head='a5aa7fcb0b200d406e51fe56b916201583a4268c'
checks=dict(sha=head,hash=filehash(raw),scope='two isolated Chromium contexts, disposable owner and actual packaged backend, no market supplier or production traffic',rows=len(rows),first=local(rows[0]['at']),last=local(rows[-1]['at']),widths=dict(collections.Counter(x.get('width') for x in rows)))
paths=['/api/state','/api/risk-workbench','/api/quant-picks?board=all&max=50','/api/paper/ledger','/api/system/readiness']
checks['badCycles']=[r['i'] for i,r in enumerate(rows) if r['i']!=i or not all(r.get(v) for v in ['online','sameServer','owner']) or r.get('overflow') or [v.get('path') for v in r.get('reads',[])]!=paths or r['reads'][0]['session']!='edit' or not r['reads'][0]['authenticated'] or any(v.get('failure') or v.get('http')!=200 for v in r['reads'])]
checks['resources']={k:stats([r['service'][k] for r in rows]) for k in rows[0]['service']}
byPath=collections.defaultdict(list)
for r in rows:
 for a in r.get('reads',[]):byPath[a['path']].append(a)
checks['requests']={k:dict(count=len(v),ms=stats([a['ms'] for a in v]),uniqueLedgerDigests=len({a.get('digest') for a in v}) if k==paths[3] else None) for k,v in byPath.items()}
checks['completeUniverseScans']=sum(v.get('complete')==True for v in byPath[paths[2]])
checks['realQuoteSnapshots']=sum(bool(v.get('snapshotDay') and v.get('stocksAt')) for v in byPath[paths[0]])
checks['sessions']=dict(collections.Counter(str(v.get('trading')) for v in byPath[paths[0]]))
if (P/'end.json').is_file():
 end=json.loads((P/'end.json').read_bytes())
 assert len(rows)==241 and end['status']=='completed' and end['digest']==checks['hash'] and end['elapsed']>=7200
 checks['elapsed']=end['elapsed']
 checks['bundle']=end['bundle']
 checks['events']=len(end['events'])
 (P/'report.json').write_text(json.dumps(checks,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:checks[k] for k in ['rows','first','last','badCycles','completeUniverseScans','realQuoteSnapshots','sessions']})[:385])
print(checks['resources']['rss'],checks['resources']['fd'],checks['requests'][paths[3]])
