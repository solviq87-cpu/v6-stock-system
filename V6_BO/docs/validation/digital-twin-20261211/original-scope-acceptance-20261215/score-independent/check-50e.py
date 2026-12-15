# Original-byte and one-pass sample/statistic checks. Does NOT run F02 permutations.
import json,pathlib,subprocess,hashlib,math
from fractions import Fraction
root=pathlib.Path('/workspace/next-cohort'); private=pathlib.Path('/workspace/private-prod-evidence')
head='9be31f7c4419bf5e3ca7b802533ce21d8e4441b4'; prefix='V6_BO/docs/validation/digital-twin-20261211/next-original-cohort-20261215/'
def raw(p,rev=head): return subprocess.check_output(['git','show',rev+':'+p],cwd=root)
def d(p,rev=head): return json.loads(raw(p,rev))
def sha(b):return hashlib.sha256(b).hexdigest()
checks=[]
def check(n,b):checks.append({'name':n,'pass':bool(b)})
src=d(prefix+'missed-study.json'); out=d(prefix+'score-test.json')
check('09q-exact-receipt-reused',sha(raw(prefix+'missed-study.json'))==out['evidenceSha256']=='90b413c10a687cad710bb55696168da518a23f165fd858d5a03bfd83da620177' and raw(prefix+'missed-study.json')==raw(prefix+'missed-study.json','54a7a4f61a1a27986abe88387a10251c2cfc2886'))
originals={}
for name in ['auction-log.json','close-review-2026-11-24.json','close-review-2026-11-26.json']:
 b=(private/name).read_bytes();check('original-sha-'+name,sha(b)==src['inputs'][name]);originals[name]=json.loads(b)
log=originals['auction-log.json']; dates=['2026-11-24','2026-11-26']; seen=set(); rows=[]; days=[]; duplicate=[]
for day,result in zip(dates,out['days']):
 strong=[r for r in log if r['date']==day.replace('-','') and r.get('tier')!='sub']
 check('unique-original-strong-rows-'+day,len({r['code'] for r in strong})==len(strong))
 p=originals['close-review-'+day+'.json'];sealed={r['symbol'] for r in p['sealed']['records']};broken={r['symbol'] for r in p['broken']['records']}
 check('disjoint-complete-pools-'+day,not sealed&broken and all(p[k]['complete'] is True and p[k]['dateMatched'] is True and p[k]['tradeDate']==day and p[k]['status']=='observed-unverified' for k in ['sealed','broken']))
 retained=[]; excluded={'sealed':0,'broken':0,'unmatched':0}
 for r in strong:
  label='sealed' if r['code'] in sealed else 'broken' if r['code'] in broken else 'unmatched'
  if r['code'] in seen:excluded[label]+=1;duplicate.append({'day':day,'score':r['score'],'label':label});continue
  seen.add(r['code']);retained.append({**r,'label':label})
 counts={k:sum(r['label']==k for r in retained) for k in ['sealed','broken','unmatched']}; counts['total']=len(retained)
 check('first-security-before-outcome-counts-'+day,counts==result['counts'] and excluded==result['excluded'])
 matched=[r for r in retained if r['label']!='unmatched']; rows+=matched
 check('finite-scores-'+day,all(isinstance(r['score'],(int,float)) and math.isfinite(r['score']) for r in matched))
 treat=[r['score'] for r in matched if r['label']=='sealed'];control=[r['score'] for r in matched if r['label']=='broken']
 u=sum((Fraction(1) if x>y else Fraction(1,2) if x==y else Fraction(0)) for x in treat for y in control)
 auc=u/(len(treat)*len(control));days.append({'day':day,'n':len(matched),'u':str(u),'auc':str(auc)})
 check('exact-rank-statistic-'+day,float(u)==result['u'] and float(auc)==result['auc'])
 n=len(matched); allscores=sorted(r['score'] for r in matched)
 rank=lambda score: Fraction(allscores.index(score)+1+len(allscores)-allscores[::-1].index(score),2)
 diff=sum((rank(s)/n for s in treat),Fraction(0))/len(treat)-sum((rank(s)/n for s in control),Fraction(0))/len(control)
 check('same-day-midrank-identity-'+day,diff==auc-Fraction(1,2))
check('first-security-fixed-denominator-88-49-39',len(seen)==88 and len(rows)==49 and len(seen)-len(rows)==39 and out['distinctSecurities']==88 and out['matched']==49)
check('later-excluded-outcomes-not-selected-to-help',len(duplicate)==5 and sorted(x['score'] for x in duplicate if x['label']=='sealed')==[23,29] and sum(x['label']=='unmatched' for x in duplicate)==3)
auc=sum((x['n']*Fraction(x['auc']) for x in days),Fraction(0))/49
check('exact-weighted-auc',auc==Fraction(19769,41160) and abs(float(auc)-out['weightedAuc'])<=math.ulp(float(auc)))
check('original-F02-observed-agrees-with-rank-statistic',abs(float(auc-Fraction(1,2))-out['permutation']['observed'])<1e-12 and out['permutation']['perms']==1000 and out['permutation']['seed']==42 and out['permutation']['rows']==49 and out['permutation']['strata']==2)
check('cluster-insufficiency-and-exchangeability-not-upgraded',out['exchangeabilityVerified'] is False and out['clusterInterval']=={'status':'unknown','reason':'insufficient-clusters','clusters':2})
ledger='V6_BO/docs/validation/digital-twin-20261211/acceptance-80.json'; old=next(x for x in d(ledger,'3aa83231e91f747cfb5d57521b18e229425cad90')['items'] if x['id']==50);cur=next(x for x in d(ledger)['items'] if x['id']==50);previous=next(x for x in d(ledger,'54a7a4f61a1a27986abe88387a10251c2cfc2886')['items'] if x['id']==50)
check('original-title-and-six-requirements-unchanged',old['title']==cur['title'] and [(x['id'],x['requirement']) for x in old['acceptanceConditions']]==[(x['id'],x['requirement']) for x in cur['acceptanceConditions']])
check('five-accepted-condition-objects-unchanged',all(x==previous['acceptanceConditions'][i] and x['verification']=='已验收' for i,x in enumerate(cur['acceptanceConditions']) if x['id']!='50.e'))
early=raw('V6_BO/server.js','3aa83231e91f747cfb5d57521b18e229425cad90').decode();check('original-auction-composite-and-separate-score-prob-preexist','function auctionScoreOf(' in early and 'score: x.score' in early and 'prob: (ztMap[x.code]' in early)
changes=subprocess.check_output(['git','diff','--name-only','54a7a4f61a1a27986abe88387a10251c2cfc2886',head],cwd=root).decode().splitlines();check('candidate-docs-only',len(changes)==5 and all(p.startswith(prefix) for p in changes))
result={'head':head,'tree':subprocess.check_output(['git','rev-parse',head+'^{tree}'],cwd=root).decode().strip(),'checks':checks,'pass':sum(x['pass'] for x in checks),'fail':sum(not x['pass'] for x in checks),'exactAuc':str(auc),'days':days,'methodSourceSha256':sha(raw('V6_BO/src/core/research-stats-validity.js')),'artifactHashes':{x:sha(raw(prefix+x)) for x in ['SCORE-TEST.md','score-test.cjs','score-test.json','missed-study.json']},'scope':'Original50.e identity/de-duplication/one observed statistic verification only; no F02 permutation rerun','formalAcceptanceRegistered':False}
pathlib.Path(__file__).with_name('identity-result.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps(result,ensure_ascii=False,indent=2));raise SystemExit(1 if result['fail'] else 0)
