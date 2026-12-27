"""Only local GitHub source and historical preview summaries. Never load the preview, never execute scripts."""
from pathlib import Path
import hashlib,json,sys
D=Path(__file__).resolve().parent;root=Path(sys.argv[1]);raw=Path(sys.argv[2]).read_bytes()
def H(b):return hashlib.sha256(b).hexdigest()
proof=json.loads((D/'prototype.json').read_bytes())
assert proof['pr']['head']==proof['source']['ref']=='fd1d89804c6746978c1002d67ba6f060532c1205'
assert proof['pr']['number']==1146 and not proof['pr']['merged']
def take(file):
 p=root/'docs/validation'/('fayo-1149-'+file+'.json')
 return json.loads(p.read_bytes()),H(p.read_bytes())
(ci,a),(identity,b),(links,c)=map(take,['ci196','prototype-identity','links259'])
assert ci['prototypeCommit']==identity['head']==proof['source']['ref']
assert identity['repositoryPath']==proof['source']['path']
assert len(raw)==476513 and identity['bytes']==[len(raw)]*2
assert ci['prototypeSha256']==links['prototypeSha256']==H(raw) and identity['sha256']==[H(raw)]*2
assert hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()==proof['source']['blob']
p=ci['preview']
assert p['matchingPrefixBytes']==len(raw) and p['rawBytes']==len(raw)+p['suffixBytes']==477193
assert p['rawSha256']!=H(raw) and not p['wholeDocumentEqual']
jobs=[j for g in proof['runs'].values() for w in g['items'] for j in w['jobs']]
assert len(jobs)==len(set(ci['originalChecks']))==17
assert sorted(j['id']for j in jobs)==sorted(ci['originalChecks'])
assert all(j['status']=='completed'and j['conclusion']=='success'for j in jobs)
assert ci['originalStatus']=={'v6/per-commit-smoke':'success'}
def cards(text,anchor):
 data=json.JSONDecoder().raw_decode(text[text.index(anchor)+len(anchor):])[0]
 assert [v[0]for v in data]==['C%02d'%n for n in range(1,41)]
 return data
orig=cards(raw.decode(),'var CARDS40=')
prototypeTargets={x[0]:x[6]for x in orig}
assert prototypeTargets==links['originalTargets']
latest=(root/'V6_BO/public/nova/tianshu.html').read_bytes()
live=cards(latest.decode(),'var CARDS=')
same=[x[0]for x,y in zip(orig,live)if x[1]==y[1]]
print(json.dumps(dict(sha='897c017768298a331107ed202c4399db5ee67882',sourceBytes=len(raw),sourceSha256=H(raw),sourceBlob=proof['source']['blob'],
 checksJoinedById=len(jobs),workflowCount=sum(g['n']for g in proof['runs'].values()),statusArchiveOnly=ci['originalStatus'],
 archives=dict(ci196=a,prototypeIdentity=b,links259=c),previewArchiveOnly={k:p[k]for k in ['fetchedAt','rawBytes','rawSha256','matchingPrefixBytes','suffixBytes','suffixSha256','wholeDocumentEqual']},
 scope='GitHub prototype recomputed statically. The 12/24 historical preview differs by a suffix. No new preview fetch. IDs and names alone do not establish feature parity.',
 originalTargets=prototypeTargets,currentHtml=H(latest),sameOrderedIds=len(orig),sameLabels=same,differentLabels=[x[0]for x in orig if x[0]not in same]),indent=2))
