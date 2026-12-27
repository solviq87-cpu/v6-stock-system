"""Recheck historical scopes against their declared files only. No new legacy user sessions."""
import sys,json,hashlib,collections,re
from pathlib import Path
def read(p):return json.loads(p.read_bytes())
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def inspect(repo,audit):
 folder=Path(audit)/'docs/validation/fayo-independent-20261226'
 proofs=read(folder/'scope-25/sources.json')['proofs']
 primary=Path(repo)
 summary={'scope':'Static prior evidence only. Legacy screens were captured at their original versions. No renewed viewer run or notification.', 'books':{},'evidence':{}}
 for q in ['handoff','recovery-MD03']:
  root=folder/q;book=root/'SHA256SUMS';lines=book.read_text().splitlines()
  for line in lines:
   if not line.strip():continue
   pre,file=line.split(maxsplit=1)
   assert digest(root/file)==pre,(q,file)
  summary['books'][q]={'hash':digest(book),'entries':len(lines)}
 def source(i):
  k=f'E{i:03d}';doc=proofs[k]
  p=primary/doc['path']
  assert digest(p)==doc['sha256']
  summary['evidence'][k]={q:doc[q] for q in ('path','sha256')}
  return read(p)
 r=source(1);u=source(62)
 assert r['pushCalls']==0 and not r['live']
 views=[]
 for p in r['paths']:
  c=p['counts'];n=sum(c[k] for k in ('rising','falling','flat','changeUnknown'))
  assert n==p['coverage']['processedListed']==5583
  assert p['coverage']['snapshotVersion']==u['archivedDOM']['versions'][0]
  views.append(dict(originalRole=p['role'],width=p['width'],counts=c,denominator=n,version=p['coverage']['snapshotVersion']))
 summary['R01']=views
 signal=source(66)
 assert signal['records']==936 and signal['unchanged'] and not signal['live']
 paths=signal['paths']
 for p in paths:
  assert p['priorRows']==0 and p['holiday']==400 and p['lateRejected']
  assert p['rows']==paths[0]['rows'] and p['active']==paths[0]['active'] and p['original']==paths[0]['original']
  assert len(p['rows'])==len(set(r['root'] for r in p['rows']))==34
 summary['R06']=dict(day=signal['day'],records=signal['records'],roots=34,dayDigest=signal['digest'],
     earlierDay=paths[0]['prior'],earlierRows=0,holidayStatus=400,unchanged=True,laterResponseRejected=True)
 queues=[]
 for i in [4,2,63]:
  run=source(i)
  for p in run['paths']:
   steps=p['states'];v=steps[0]['version']
   assert v==u['archivedDOM']['versions'][int(i==63)]
   assert steps[-1]['levels']==[[5583,5583],[5583,5583]]
   sequence=[]
   for row in steps:
    assert row['version']==v
    ((evaluated,n),(processed,m))=row['levels']
    assert n==m==5583 and evaluated==processed
    assert '待处理 '+str(5583-processed)+' 只' in row['queue']
    assert '替换 0 只' in row['queue'] and '中止 0 只' in row['queue']
    sequence.append(evaluated)
   assert sequence==sorted(set(sequence))
   assert '实算 5583/5583' in steps[-1]['lines'][0] and '已处理 5583/5583' in steps[-1]['lines'][0]
   queues.append(dict(proof=i,role=p['role'],width=p['width'],version=v,completed=sequence,lastLine=steps[-1]['lines'][0]))
 summary['R03_R04_R07_R14']=dict(queues=queues,distinctVersions=len(set(x['version'] for x in queues)),
   activeCards=u['archivedDOM']['hits'],olderCard=u['archivedDOM']['preexisting'])
 pm=source(65)
 rounds=pm['rounds']
 assert len(rounds)==u['naturalPM']['versions']==12
 assert all(x['received']==x['orderedWithin10mAtPublication']==x['reportedBaseEligible']==pm['roster']==5584 for x in rounds)
 assert all(x['nativeSpeed']==0 for x in rounds)
 summary['naturalPM']=dict(count=len(rounds),reportedBasePositions=12*5584,nativeSpeed=0,
    terminalEvaluated=u['naturalPM']['evaluated'],terminalReusedRange=u['naturalPM']['reusedRange'],
    coverageTurnover=pm['turnover'],source=u['naturalPM']['source'],scope='Terminal reuse is not a reconstructed full scan.')
 document=read(folder/'recovery-MD03/MD03.json')
 wire=document['wire'];assert len(wire)==len(document['recalc'])==len(document['attempts'])==7
 results=collections.defaultdict(lambda:{'total':0,'success':0,'failedInRow':0})
 errors=[]
 for x in document['attempts']:
  i=x['wireIndex'];w=wire[i];o=document['recalc'][i];subject=o['来源']
  assert x['source']==subject and int(o['发起'])==w['started'] and int(o['结束'])==w['end']
  assert w['end']>=w['started'] and abs(int(o['原记录起始'])-w['started'])<=1
  errors.append(abs(int(o['原记录起始'])-w['started']))
  r=results[subject];r['total']+=1
  if o['原测失败HTTP']:r['failedInRow']+=1;r['lastFailureCode']=int(o['原测失败HTTP'])
  else:r['success']+=1;r['failedInRow']=0
  assert int(o['累计实发'])==r['total'] and int(o['累计完成'])==r['success']
  assert int(o['连续失败'])==r['failedInRow']
  assert float(o['原诊断完成百分数'])==r['success']/r['total']*100
  r['startDeltaMs']=max(errors)
 summary['MD03']={'sha':document['sha'],'sourceSha':document['source'],'maxStartErrorMs':max(errors),
  'utc':document['utc'],'end':document['end'],'wireCount':len(wire),'sources':dict(results),
  'boundary':'Transmission accounting only. Never infer quote correctness, a sustained provider rate or an unused retry authorization from these counts.'}
 for r in results.values():r.pop('startDeltaMs',None)
 return summary
if __name__=='__main__':print(json.dumps(inspect(*sys.argv[1:]),ensure_ascii=False,indent=2))
