"""REPORT11. Replay the original #1148 merge and the owner-only retirement.
Run at Git root with Python Playwright, Node 22 and loopback as the only link.
The optional argument is FIELD_OUT from ui13.py and ui13_watch.py at this HEAD.
Assert the *old rejection*, report the new result separately. No private delivery,
password changes, approved accounts or restored viewer permissions.
"""
from pair import *
import csv,io,re
assert [name for _,name in socket.if_nameindex()]==['lo']
retirement='d54402b489e01e6fb565055c87a938ec7d1d8234'
previous='7e33433a2a288a2c5bd107c3ca3faeec61bcb06c'
retention='090cef5370d20941c6a4a9953c45378c36998442'
numbered='a374b2eea37761c904923bdcf6ec7b50d78a1ae0'
mapped='385a3d93adf892b1e6dad9ad45a1cfa79412e9ae'
ledger='docs/validation/fayo-168-20261217/items.csv'
disabled=['FN055','FN056','FN060','FN072']
old_routes={'/api/lock/pending-list','/api/lock/pending-approve','/api/lock/pending-status','/api/feishu/probe'}
added_routes={'/api/research/recon-health-readback','/api/paper/ledger-recon-readback'}
env=dict(os.environ,GIT_NO_LAZY_FETCH='1',GIT_NO_REPLACE_OBJECTS='1')


def git(*args):
    return subprocess.check_output(['git','--no-replace-objects',*args],cwd=ROOT.parent,env=env)


def source(ref,name):
    return git('show',ref+':'+name)


def roster(ref):
    rows=csv.DictReader(io.StringIO(source(ref,ledger).decode('utf-8-sig')))
    ids=[(r['编号'],r['独立验收对象']) for r in rows if r['编号'].startswith('FN')]
    assert len(ids)==len(dict(ids))==117
    return dict(ids)


def server(ref):
    return source(ref,'V6_BO/server.js').decode()


def routes(text):
    return set(re.findall(r"""\bp\s*===\s*['"](/api/[^'"]+)['"]""",text))


assert git('rev-parse',retirement+'^').decode().strip()==previous
for ref in [retirement,numbered,mapped]:git('merge-base','--is-ancestor',ref,sha)
notes=source(retirement,'HANDOFF.md').decode()
assert all(word in notes for word in ('唯一所有者','关闭查看凭据','待批准共享','私密飞书','旧授权不复活'))
old=server(previous)
current=server(sha)
assert routes(old)-routes(server(retirement))==old_routes
assert routes(old)-routes(current)==old_routes
assert "if (role === 'view')" in old.split("if (p === '/api/lock/change'",1)[1].split('\n  }',1)[0]
assert '/api/lock/change' in routes(current)
assert (ROOT/'server.js').read_bytes()==current.encode()

# Preserve the 2026-12-25 comparator verbatim, including its real nonzero status.
comparator=source(retention,'V6_BO/scripts/verify-1148-retention.cjs')
assert hashlib.sha256(comparator).hexdigest()=='105180e25d77ab3c4350e7da934eb647b8e4feb72e1225632de93fa9c93d1a7f'
raw=subprocess.run(['node','--expose-internals','-',sha],cwd=ROOT/'scripts',
      env=env,input=comparator,stdout=subprocess.PIPE)
assert raw.returncode==1
record=json.loads(raw.stdout)
assert record['current']==sha and record['paths']==141 and len(record['modules'])==22
assert sum(m['original'] for m in record['modules'])==138
assert all(m['wasReachable'] and m['reachable'] and not m['missing'] for m in record['modules'])
assert set(record['removedComparisons'])==old_routes
assert routes(current)-routes(server(record['original']))==added_routes
before=roster(record['original'])
assert roster(previous)==roster(retirement)==roster(sha)==before
print(json.dumps(dict(revision=sha,original=record['original'],merge=record['merger'],
       retirement=retirement,numbered=numbered,mapped=mapped,legacyExit=raw.returncode,retainedPaths=record['paths'],
       changedAfterIntegration=len(record['changedAfterIntegration']),modules=22,exports=138,
       oldRoutes=record['oldRoutes'],currentRoutes=record['currentRoutes'],
       removedRoutes=sorted(old_routes),addedReadOnly=sorted(added_routes))),flush=True)

# FN060 was the old view-password action, not a separate deleted URL.
# The fourth retired URL was the independent delivery probe. Neither
# reconciliation readback is a substitute for a former user permission.
program="""
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {createAuthoritativeDenominator,denominatorIssuesFor} from './public/nova/muse-p3bc21-authority.mjs';
import {produceP3bc21Item} from './public/nova/muse-p3bc21-producer.mjs';
import {dispatch423} from './public/nova/muse-semantics-423.mjs';
import {p3bcCheck} from './public/nova/muse-p3bc-closeout.mjs';
import {retiredOwnerItem,retiredOwnerRoute} from './public/nova/muse-wiring-permissions.mjs';
const data=JSON.parse(fs.readFileSync(0,'utf8'));
const old=await import(pathToFileURL(path.join(data.archived,'muse-semantics-423.mjs')).href);
const retired=await import(pathToFileURL(path.join(data.archived,'numbered.mjs')).href);
const routed=await import(pathToFileURL(path.join(data.archived,'mapped.mjs')).href);
const {revision,ids,issuedAt,expected}=data;
for(const check of [retiredOwnerItem,retired.retiredOwnerItem])assert.deepEqual(ids.filter(check),expected);
for(const url of data.disabled)assert.ok(retiredOwnerRoute(url)&&routed.retiredOwnerRoute(url));
assert.equal(retiredOwnerRoute('/api/lock/change'),false);
const roster=createAuthoritativeDenominator({kind:'features',ids,revision,sourceRef:data.ledger+'#FN',issuedAt});
assert.deepEqual(denominatorIssuesFor('REPORT11',ids.length,{revision,denominators:{features:roster}}).issues,[]);
const active=ids.filter(id=>!retiredOwnerItem(id));
assert.equal(active.length,113);
const parsed=produceP3bc21Item('REPORT11',{revision,archiveRecord:{id:'REPORT11',revision,capturedAt:Date.now(),
 provenance:'authoritative-roster',data:{featuresBeforeList:roster.ids,featuresAfterList:active}}});
assert.deepEqual(parsed.payload.removed,expected);
const historical=old.dispatch423('REPORT11',parsed.payload);
assert.equal(historical.state,'rejected');
assert.equal(historical.computed.check,'noRegression');
const latest=dispatch423('REPORT11',parsed.payload);
assert.equal(latest.state,'partial');
const options={revision,denominators:{features:roster}};
const compare=p=>p3bcCheck('REPORT11',p,options);
assert.equal(compare(parsed.payload).closeoutReady,true);
assert.equal(compare(parsed.payload).acceptance,'not-formally-accepted');
for(const id of active){
 const list=active.filter(item=>item!==id);
 assert.equal(compare({...parsed.payload,featuresAfterList:list,featuresAfter:list.length,
  removed:[...expected,id]}).state,'rejected');
}
for(const id of expected)assert.equal(compare({...parsed.payload,featuresAfterList:[...active,id],
   featuresAfter:114,removed:expected.filter(v=>v!==id)}).state,'rejected');
assert.equal(compare({...parsed.payload,featuresBeforeList:undefined}).state,'rejected');
console.log(JSON.stringify({before:roster.count,retainedByPolicy:active.length,
 retired:parsed.payload.removed,oldGate:historical.state,currentGate:latest.state,signoff:false}));
"""
with tempfile.TemporaryDirectory() as archived:
    for name in ['semantics-423','wiring-permissions','wiring-sensitive','wiring-state',
                 'wiring-envelope','envelope-collision-table']:
        file='muse-'+name+'.mjs'
        (Path(archived)/file).write_bytes(source(retirement,'V6_BO/public/nova/'+file))
    for name,ref in [('numbered',numbered),('mapped',mapped)]:
        (Path(archived)/(name+'.mjs')).write_bytes(source(ref,'V6_BO/public/nova/muse-wiring-permissions.mjs'))
    data=dict(archived=archived,revision=sha,ledger=ledger,expected=disabled,ids=list(before),
              issuedAt=int(git('log','-1','--format=%ct',sha,'--',ledger))*1000,
              disabled=sorted(old_routes))
    subprocess.run(['node','--input-type=module','-e',program],cwd=ROOT,
                   input=json.dumps(data),text=True,check=True)

def observe(page,retired):
    key=page.evaluate("localStorage.getItem('qd_device')")
    def call(url,data=None,token=key):
        r=page.request.fetch(base+url,method='POST' if data is not None else 'GET',
          headers={'Authorization':'Bearer '+token,'Origin':base},data=data,max_redirects=0)
        return r.status,r.json() if 'json' in r.headers.get('content-type','') else {}

    status,identity=call('/api/lock/status')
    assert status==200 and identity.get('role')=='edit' and identity.get('hasPassword') is True
    assert 'hasViewPassword' not in identity
    status,private=call('/api/settings/feishu')
    assert status==200 and private['ok'] is True and not private['private']['configured']
    assert private['diagnostics']['private']['deviceReceipt']=='unknown'
    assert private['diagnostics']['private']['connection']=='not-verified'
    status,devices=call('/api/lock/devices')
    assert status==200 and devices['ok'] and devices['items']
    assert all(item['role']=='edit' for item in devices['items'])
    # Confirm the old handlers are absent even for the authorized owner.
    # Run only against this sealed copy with no external route or channel.
    paths=[(p,None if p.endswith('status') else {}) for p in sorted(old_routes)]
    paths.append(('/api/lock/pending-list',None))
    for path,body in paths:
        status,value=call(path,body)
        assert status==404 and value.get('ok') is not True,(path,status)
    status,value=call('/api/lock/change',{'role':'view'})
    assert value.get('ok') is False and value.get('error')=='所有者验证请求无效',status
    assert not any(k in value for k in ('token','deviceToken','role'))
    assert call('/api/lock/status')[1].get('gen')==identity.get('gen')
    assert [(i['id'],i['role']) for i in call('/api/lock/devices')[1]['items']]==[
        (i['id'],i['role']) for i in devices['items']]
    ledger_read='/api/paper/ledger-recon-readback'
    research='/api/research/recon-health-readback?id=STR05'
    for url in [ledger_read,research,'/api/lock/devices','/api/settings/feishu']:
        status,denied=call(url,token=retired)
        assert status in (401,403) and denied.get('ok') is not True
        assert not set(denied)&{'items','private','amounts','result','token','credentials'}
    for url in [ledger_read,research]:
        assert call(url,{})[0]==405
    status,review=call(research)
    assert status==422 and review.get('state')=='unknown' and review.get('reason')=='sample-export-missing'
    original=call('/api/paper')[1]['paper']
    for account in ['pool','pre']:
        status,readback=call(ledger_read+'?account='+account)
        assert status==200 and readback['state']=='balanced-readback' and not readback['canTrade']
        assert readback['amounts']['cash']==original[account]['cash']
        assert readback['revision']==original[account]['accounting']['cashEvidence']['revision']
    print('retired methods absent',len(paths),'view identity denied, owner and private settings read,',
          'two isolated account readbacks, no sample export, read-only verbs and withdrawn device verified',flush=True)


with pair() as (pc,phone,w,restart,retired):
    for page in (pc,phone):page.goto(base+'/manifest.json')
    observe(pc,retired)
    restart()
    observe(phone,retired)

if len(sys.argv)>1:
    folder=Path(sys.argv[1])
    for name,version,after,n in [('current','base','restart',2),('watch','source','afterRestart',3)]:
        data=json.loads((folder/('ui13-'+name+'.json')).read_bytes())
        assert data[version]==sha
        assert {x['width'] for x in data['views']}=={x['width'] for x in data[after]}=={390,1440}
        for view in data['views']:
            assert len(view['writes'])==n
            for row in view['writes']:
                assert row['oldRole']==403
                if name=='current':
                    assert row['serverResponse']==200 and row['replyDropped'] and row['otherDeviceEqual']
                    assert row['doubleActivationRequests']==1 and row['actual']==row['replayRevision']
                    assert view['changedContent']==422 and view['replayedSaveDidNotRestore']
                else:
                    assert row['status']==200 and row['receiptDropped'] and row['doubleActivationPOST']==1
        print('same candidate',name,'original writes',2*n,flush=True)
