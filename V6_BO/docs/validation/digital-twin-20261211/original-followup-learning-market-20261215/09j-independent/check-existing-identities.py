# Read only saved artifacts and prior independent review; no business/research execution.
import json,pathlib,hashlib,subprocess
R=pathlib.Path('/workspace/next-cohort');P='V6_BO/docs/validation/digital-twin-20261211/';H='0366b36a5ba85a79616ea5e0552aff6eff928849'
def raw(p,rev=H):return subprocess.check_output(['git','show',rev+':'+p],cwd=R)
def j(p,rev=H):return json.loads(raw(p,rev))
def sha(x):return hashlib.sha256(x).hexdigest()
checks=[]
def ck(n,b):checks.append({'name':n,'pass':bool(b)})
A=pathlib.Path('/workspace/recovery-evidence/original-factor-learning');prior=json.load(open(A/'audit.json'))
for rel,h in prior['gitSha256'].items():
 if rel.startswith('docs/'):
  ck('prior-reviewed-artifact-'+rel,sha(raw('V6_BO/'+rel))==h)
relay=j(P+'next-original-relay-20261215/result.json');auction=j(P+'next-original-learning-20261215/result.json');status=j(P+'next-original-relay-status-20261215/receipt.json')
ck('same-parent-calendar-cutoff-with-distinct-projection-identities',relay['sourceFileSha256']==auction['sourceFileSha256']==status['sourceFileSha256'] and relay['calendar']==auction['calendar']==status['calendar'] and relay['asOf']==auction['asOf']==status['asOf']=='2026-12-15T16:45:00+08:00' and len(relay['hashes'])==2 and len(auction['files'])==2)
ck('relay-explicit-type-and-daily-version-groups-exist',set(relay['byType'])=={'yier','lianban'} and all(len(v)==64 for typ in relay['byType'].values() for dates in typ['daily'].values() for v in dates))
ck('relay-existing-positive-negative-unknown-denominators',relay['all']['registered']==78 and relay['all']['nextValid']==75 and relay['all']['nextSealed']==25 and relay['all']['nextUp']==55 and relay['all']['nextDown']==20 and relay['all']['notDue']==3 and status['retained']=={'nextSealed':25,'nextNotSealed':50,'up':55,'down':20,'failedWithBaseConflict':6} and status['after']['matured']==75 and status['after']['pending']==3)
ck('relay-versions-not-used-for-same-version-decay',all(v['repeats']['sameVersion']==0 and v['repeats']['decay'] is None for v in relay['byType'].values()))
ck('auction-two-days-version-groups-and-original-clock-exclusion',auction['count']==28 and auction['inAuction']==0 and auction['posthoc']['rows']==7 and len(auction['dates'])==2 and auction['dates'][0]['versionDigest']!=auction['dates'][1]['versionDigest'])
ck('prior-independent-review-records-same-groups',prior['auction']['all']['success']==6 and prior['auction']['all']['failure']==15 and prior['auction']['all']['nextSigns']==[16,2,0,3] and prior['uniqueSignalHashes']==106 and len(prior['relay']['types'])==2)
ck('prior-status-fix-control-identity-kept',json.load(open('/workspace/recovery-evidence/original-factor-learning-status/0366-status-after.json'))['rev']==H and json.load(open('/workspace/recovery-evidence/original-factor-learning-status/0366-status-after.json'))['failures']==0)
orig=j(P+'acceptance-80.json','3aa83231e91f747cfb5d57521b18e229425cad90');cur=j(P+'acceptance-80.json');want={'09.j','09.o','09.r','41.c','41.d','44.a','45.a','45.b'}
get=lambda d:{c['id']:c['requirement'] for i in d['items'] for c in i['acceptanceConditions'] if c['id'] in want}
ck('original-eight-condition-texts-not-changed',get(orig)==get(cur) and get(cur)['09.j']=='核查策略表现')
out={'referenceHead':H,'referenceTree':subprocess.check_output(['git','rev-parse',H+'^{tree}'],cwd=R).decode().strip(),'priorIndependentResearchHead':prior['head'],'checks':checks,'pass':sum(x['pass'] for x in checks),'fail':sum(not x['pass'] for x in checks),'scope':'Existing artifact identity and original text only; no new per-security statistics or old experiment rerun','formalAcceptanceRegistered':False};pathlib.Path(__file__).with_name('identity-result.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n');print(json.dumps(out,ensure_ascii=False,indent=2));raise SystemExit(1 if out['fail'] else 0)
