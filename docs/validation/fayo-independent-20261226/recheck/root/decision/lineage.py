"""Reconcile immutable issue references with candidate artifacts. No side effects. Abort if the ledger moves."""
from pathlib import Path
from collections import Counter
import csv,json,io,re,sys,subprocess,hashlib
C=Path(sys.argv[1]).resolve()
head=sys.argv[2]
assert re.fullmatch('[0-9a-f]{40}',head)
def git(*args):
    return subprocess.check_output(['git','-C',str(C),*args])
def ref(name):
    return git('rev-parse',name).decode().strip()
def sha(data):
    return hashlib.sha256(data).hexdigest()
assert ref(head+'^{commit}')==head
issue=Path(sys.argv[3]).read_bytes()
assert sha(issue)=='a0c12541bbdab1205103121e2d1633e7ae00f0a3dd090348e7751199cdd6af45','The 2026-12-27 04:43 UTC Issue 168 snapshot has changed. Reconcile the latest ledger first.'
body=issue.decode()
assert '正式签收 953/1229，剩余 276 项' in body
four=set(re.findall(r'^- ([A-Z]+\d+)　',body.split('## 2026-12-26 原 1229 项正式台账更新')[-1],re.M))
assert four=={'C16','REPORT12','RT013','RT015'}
old='4baad166ee0d8c879e1f4cfce30fc55188e2fc0d'
wb='9f6f551d2edbe969c4abb9b6bccaf0b40bdf9e65'
ph='9846b205729ff05d543923cb872fce27922c828d'
base='40186199c07e7bcc1f327a894e38e01da410d8e5'
t0='3e29ad446a3b3f053d8090ed46a85015617723fe'
t1='522f98cebfd7adff52c422fb73255dfe01823e55'
t2='649386b78cd12f41f0698da6368d01a2973d6f23'
inputs={}
for p in set([old,wb,ph,base,t0,t1,t2]):
    git('merge-base','--is-ancestor',p,head)
git('merge-base','--is-ancestor',old,wb)
def raw(pin,path,expect=None):
    key=pin+':docs/validation/'+path
    data=git('show',key)
    blob=ref(key)
    if expect:assert expect==blob
    inputs[key]=dict(blob=blob,sha256=sha(data),bytes=len(data))
    return data
def table(data):
    s,*z=csv.reader(io.StringIO(data.decode('utf-8-sig'),newline=''))
    assert all(len(x)==len(s) for x in z) and len(z)==len({x[0] for x in z})
    return {x[0]:x for x in z}
def anchored(pin,f):
    assert pin+'/docs/validation/'+f in body
    return json.loads(raw(pin,f))
orig=table(raw(head,'fayo-168-20261217/items.csv'))
first=anchored(old,'fayo-1149-development.json')['tasks']
signed=anchored(wb,'fayo-wb129-signoff-evidence-index-20261226.json')['items']
remaining=anchored(wb,'fayo-wb129-remaining-106-corrected-20261226.json')['items']
B=raw(wb,'fayo-wb129-technical-174-batch-submission-20261226.md','3519d41e81d2b039edeb4139bd0c46a7f227622e').decode('utf-8-sig')
numbers=re.findall(r'^(\d{3})\. \*\*(.+?)\*\*',B,re.M)
assert [int(i) for i,k in numbers]==list(range(1,175))
a174={k for i,k in numbers}
a949={s['id'] for s in first if s['signed'] is True}
a953={s['id'] for s in signed if s['formalSignoff'] is True}
a106={s['id'] for s in remaining if s['formalSignoff'] is False}
assert set(orig)=={s['id'] for s in first} and len(first)==len(orig)==1229
assert len(a949)==949 and len(a953)==len(signed)==953 and a953-a949==four and a949<a953
assert len(a174)==174 and a174&a953==four and not a174&a106 and not a953&a106
assert len(a106)==len(remaining)==106
technical=a174-four
todo=technical|a106
assert len(technical)==170 and len(todo)==276 and todo==set(orig)-a953
c=Counter(s['section'] for s in remaining)
assert c=={'外部阻断42':42,'D依赖条件33':33,'C剩余23':23,'盘中待验8':8}
u='fayo-unified-20261226/'
raw(base,u+'README.md','76ec1206386222bdc95bb7f450ab0749c8099fdd')
blobs={'ids':'e9f289b893d6dbfc585c9b6412feebc8f60e87eb','packages':'f6baad4ed95fdac36d5746c055a4a7195d81c7ee','open':'92d465f3509edc42478cbad0b75d3f5bee9140ae'}
traces=[]
prev=None
for t in dict.fromkeys([base,t0,t1,t2,head]):
    ids,packages,opened=(table(raw(t,u+f+'.csv',blobs[f] if t==base else None)) for f in ('ids','packages','open'))
    assert set(ids)==set(orig) and Counter(s[1] for s in ids.values())=={'原452':452,'今日':777}
    assert all(ids[i][1]==orig[i][1] for i in ids)
    assert {i for i,s in ids.items() if s[2]=='正式签收'}==a953
    assert {i for i,s in ids.items() if s[3]=='历史949'}==a949
    assert set(opened)==todo and all(ids[i][2:4]==s[5:7] and orig[i][1]==s[4] for i,s in opened.items())
    assert all(opened[s['id']][6]==s['section'] for s in remaining)
    pairs=[(id,p) for id,r in opened.items() for p in r[1].split()]
    other=[(id,k[:2]) for k,r in packages.items() for id in r[5].split()]
    assert len(packages)==32 and {k[:2] for k in packages}=={str(i).zfill(2) for i in range(1,33)}
    assert len(pairs)==len(set(pairs))==len(other)==332 and set(pairs)==set(other)
    delta={}
    if prev:
        for k in opened:
            fields=[ix for ix,(v,w) in enumerate(zip(prev[k],opened[k])) if v!=w]
            if fields:delta[k]=fields
            assert not set(fields)-{10,12},'new scope or status change in '+k
    else:
        prior={i for i,s in opened.items() if s[5]=='技术通过待签收'}
        dev={i for i,s in opened.items() if s[3].startswith(('双方','仅主线'))}
        assert (len(prior),len(dev),len(prior&dev),len(prior|dev))==(29,40,17,52)
        assert prior&a106=={'SYS14'} and '09.a' in technical and len(prior&technical)==28
    traces.append(dict(sha=t,tree=ref(t+'^{tree}'),status=Counter(x[2] for x in ids.values()),
                       packageLinks=len(pairs),distinctOpen=len(opened),changedOpenColumnsZeroBased=delta))
    prev=opened
print(json.dumps(dict(head=head,issue=168,issueBodyWithLF=sha(issue),evidenceOnly=True,formalDelta=0,
    sourceParts=Counter(s[1] for s in ids.values()),historical=len(a949),registered=sorted(four),signed=len(a953),
    remaining=len(todo),technical=len(technical),originalConditions=c,
    handoffOnly=dict(both=sorted(prior&dev),devOnly=sorted(dev-prior),independentOnly=sorted(prior-dev),
                     withinTechnical=sorted(prior&technical),within106=sorted(prior&a106)),
    traces=traces,verifiedInputBlobs=inputs),ensure_ascii=False,indent=2))
