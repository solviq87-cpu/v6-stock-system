"""C23/53.e, MD10/SYS31. Verify retained observations without resampling.
Original invocations from V6_BO with Node 22.23.4:
  export FAYO_RECEIPTS="$(mktemp -d)"
  node ../docs/validation/fayo-logic-20261226/tools/learning.cjs | gzip > "$FAYO_RECEIPTS/learning.json.gz"
  unshare -rn node ../docs/validation/fayo-logic-20261226/tools/governor.cjs | gzip > "$FAYO_RECEIPTS/governor.json.gz"
The detached observer head added only evidence to c09508e9. Product, original
checkers and WB122 bytes match that public base. No provider connection.
"""
import os, gzip, hashlib, json, subprocess
from pathlib import Path

base = 'c09508e91923a031d515bbffa5fdff2ffe1db03a'
folder = Path(__file__).resolve().parent
def source(name):
    return subprocess.check_output(['git','-C',str(folder),'show',base+':'+name])
def receipt(name):
    return json.loads(gzip.decompress((Path(os.environ['FAYO_RECEIPTS'])/(name+'.json.gz')).read_bytes()))
g = receipt('governor')
assert g['networkRequests']==0 and hashlib.sha256(source('V6_BO/'+g['source'])).hexdigest()==g['hash']
by_id={x['id']:x for x in g['attempts']}
live=by_id[g['liveNumber']]
orphan=by_id[g['abnormalNumber']]
assert live['during']['stateUnavailable'] and live['lockVisibleAfterState']
assert live['writer']['hit']['status']==429 and not live['residual'] and live['stored']
assert not live['afterTx']['stateUnavailable'] and live['afterEm']['restrictionStatus']==429
assert live['probes']['oldTx']['ok'] and not live['probes']['newEm']['ok']
after=g['afterCooldown']
assert after['when']>after['resumeAt']==live['writer']['hit']['resumeAt']
assert all(after[key]['ok'] for key in ('oldTx','oldEm','noCollisionEm','freshTx'))
assert after['fileUnchanged'] and not after['state']['stateUnavailable']
assert orphan['residual'] and g['orphanPreserved'] and all(not a['ok'] for a in orphan['probes'].values())
assert g['corrupt']['error']['blocked'] and g['corrupt']['state']['stateUnavailable']
q=g['queue']
assert q['full']['code']=='MARKET_QUEUE_FULL' and q['cancelled']['code']=='MARKET_QUEUE_ABORTED'
assert not q['ran'] and q['separate']['ok'] and q['after']['active']==q['after']['queued']==0
print('MD10/SYS31', 'held/released, cooldown, orphan, damage and queue verified', after['when']-after['resumeAt'], 'ms past expiry')
m=json.loads(source('docs/validation/fayo-wb122-real-market-input-20261225.json'))
r=receipt('learning')
rows=r['rows']
assert [x['day'] for x in rows]==m['tradeDates'][m['splitDay']:]
assert r['allCorrect'] and r['mismatches']==0 and r['pairedDays']==len(rows)-1==108
assert r['formalWeightsChanged'] is False
prior=None
for i,x in enumerate(rows):
    d=x['details']
    states={f['id']:f['state'] for f in x['states']}
    assert len(states)==len(x['states'])==5
    if not i:
        assert all(d[k] is None for k in ('previousDay','added','dropped','candidateStateChanges','transitions','positiveIcEntries','positiveIcExits'))
    else:
        assert d['previousDay']==rows[i-1]['day']
        assert set(d['addedIds'])==states.keys()-prior.keys() and d['added']==len(d['addedIds'])
        assert set(d['droppedIds'])==prior.keys()-states.keys() and d['dropped']==len(d['droppedIds'])
        expected={(k,prior[k],states[k]) for k in states.keys()&prior.keys() if prior[k]!=states[k]}
        assert {(p['id'],p['from'],p['to']) for p in d['transitions']}==expected
        assert d['candidateStateChanges']==len(expected)==x['actual']==x['expected']
        assert x['icUp']==d['positiveIcEntries'] and x['icDown']==d['positiveIcExits']
    prior=states
print('C23/53.e', len(rows),'days,', sum(x['actual'] for x in rows[1:]),'transitions,',
      sum(x['icUp'] for x in rows[1:]),'positive IC entries,',sum(x['icDown'] for x in rows[1:]),'exits')
