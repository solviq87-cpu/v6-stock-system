"""Offline receipt audit from repository root; include both commits and the evidence sibling files."""
import csv, hashlib, io, json, os, re, subprocess
from pathlib import Path
from collections import Counter
assert __debug__
current='b5df1ae01ddd7df461acebe5e669fd8b1415ef88'
independent='c1a8e6f30d5e2db1e97f2d66f22c84accaa29c52'
base='docs/validation/fayo-independent-20261226/recheck/strategy/r1973/'
import gzip
here=Path(__file__).resolve().parent/'previous-proposal'
def archived(name):return gzip.decompress((here/(name+'.gz')).read_bytes())
sha=lambda b:hashlib.sha256(b).hexdigest()
refs={}
def raw(ref,path):
    data=subprocess.check_output(['git','show',ref+':'+path],env={**os.environ,'GIT_NO_LAZY_FETCH':'1'})
    refs[ref+':'+path]=sha(data)
    return data
def old(path):
    return raw(independent,base+path)
archive=old('flow-source.json')
a=json.loads(archive)
definitions={d['service']:d['fieldsAndDecimalScale']for d in a['definitions']}
daily=definitions['ssl_qsfx_zjlrqs']
assert daily['r0_net']==['主力净流入/万',-4] and daily['netamount']==['净流入/万',-4]
assert daily['turnover']==['换手率',-2]and daily['r0x_ratio']==['主力罗盘',0]
tiers=definitions['ssl_qsfx_lscjfb']
assert [tiers[k][0]for k in ('netamount','r0_net','r1_net','r2_net','r3_net')]==['全部','超大单','大单','小单','散单']
assert all(d['equalFourTierSum']==d['residualNotLarge']==d['matchedRows']==60 for d in a['symbols'].values())
assert len(a['symbols'])==3
assert a['topTable']['equalNet']==a['topTable']['equalR0Net']==a['topTable']['rows']==20
opposites={(symbol,day)for symbol,d in a['symbols'].items()for day in d['oppositeSign']}
assert len(opposites)==a['total']['mainSignConflict']==40
assert a['total']['eligiblePointInTime']==0
legacy={}
frontHashes={}
for which in ('before','after'):
    q=json.loads(old('flow-'+which+'.json'))
    rows=old('flow-'+which+'.csv')
    assert q['inputs']==sha(archive) and q['rowsSha256']==sha(rows)
    r=list(csv.DictReader(io.StringIO(rows.decode())))
    assert len(r)==len({(x['code'],x['day'])for x in r})==180
    assert {(x['code'],x['day'])for x in r if x['scopeSign']=='true'}==opposites
    legacy[which]={k:dict(Counter(x[k]or 'blank' for x in r))for k in ['muse','supplyR0','falseLarge','scopeSign']}
    if which=='before':
        for path,expected in q['sourceHashes'].items():
            data=raw(current,'V6_BO/'+path)
            frontHashes[path]=(sha(data)==expected)
        assert all(v for k,v in frontHashes.items()if k.startswith('public/nova/'))
legacy['disclosure']='Independent original historical evidence. Its after column is the archived isolated patch on '+a['pin']+', not an execution on the latest private raw files. Six front-end source hashes match this pre-fix revision; the updated backend was integrated separately.'
old('flow-fields.patch')
proof={}
for file in ['flow-before.tap','flow-after.tap','flow-old-contracts.tap','flow-regress.tap']:
    contents=archived(file)
    proof[file]={'sha256':sha(contents),**{k:int(n)for k,n in re.findall(r'^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$',contents.decode(),re.M)}}
patch=archived('flow.patch')
origTests=[
 ('muse-core-chain',432,'把四档合计1000000作为主力展示，应展示r0 42711126并另列合计。'),
 ('muse-core-chain',485,'合计减r0是其余三档合计，不能作为单独r1；第486行还断言错误的主力定义。'),
 ('muse-source-mainflow',81,'同一来源的主力30000000与r0 20000000冲突，不能继续作为可用或推导大单。'),
 ('muse-source-mainflow',152,'原桥接应保留四档合计30000000，主力仅r0 20000000。'),
 ('muse-source-mainflow',327,'同一记录主力55000000与r0 40000000不一致，不能给另一个来源充当独立方向佐证。'),
 ('muse-storage-history-wiring',131,'历史缓存应继续保留总额25520048，主力为r0 20000000，不应命中旧错误口径缓存。')]
failures=[]
lines=archived('flow-regress.tap').decode()
for short,n,reason in origTests:
    f='V6_BO/test/'+short+'.test.mjs'
    assert (f+':'+str(n)+':') in lines
    line=raw(current,f).decode().splitlines()[n-1]
    assert b'+++ b/'+f.encode() not in patch
    failures.append({'path':f,'line':n,'assertion':line.strip(),'reason':reason})
assert len(failures)==proof['flow-regress.tap']['fail']==6
assert proof['flow-old-contracts.tap']['pass']==91 and proof['flow-before.tap']['fail']==8 and proof['flow-after.tap']['pass']==8
print(json.dumps({'scope':'49.b input semantics only; no live data or earned predictive pairs. New test rows are deliberately artificial error controls. Public counts derive from archived independent source analyses, not private original quotes.',
 'base':current,'independent':independent,'patchSha256':sha(patch),'sourceBindings':refs,'definitions':definitions,'archivedIdentities':a['total'],'top20':a['topTable'],
 'sameOriginalModules':frontHashes,'inheritedReceiptCrossCheck':legacy,'localRegressions':proof,'conflicts':failures,
 'missing':'原六条历史接口断言与实证口径冲突，需按原责任人流程裁定字段定义。不得以四档合计填主力。49.b另缺事前同股双臂预测和成熟成本后效，不能正式签收。'},ensure_ascii=False,indent=2))
