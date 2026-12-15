from pathlib import Path
from fractions import Fraction
import hashlib,json
out=Path('/workspace/recovery-evidence/dat-breadth-review')
p=out/'NEXT_22_25_26_RESULT.json';d=json.loads(p.read_text());checks=[]
def ck(name,actual,expected,tol=0):
 ok=abs(actual-expected)<=tol if isinstance(actual,(int,float)) and isinstance(expected,(int,float)) else actual==expected
 checks.append({'name':name,'pass':ok,'actual':actual,'expected':expected})
for row in d['joined']:
 day=row['day'];m=row['marketOriginal'];n=m['observed'];b=Fraction(str(row['classificationIdentifiability']['conditionalReportedBreadthFeature']))
 for q in row['indexes']:
  p1=Fraction(str(q['originalQuotePrice']));p0=Fraction(str(q['originalReferencePrice']));exact=100*(p1/p0-1)
  ck(day+'/'+q['code']+'/new-reference-price-ratio',q['newPriceVsReferencePct'],float(exact),1e-10)
  ck(day+'/'+q['code']+'/at-or-above-reference',q['atOrAboveReference'],p1>=p0)
 ranges={'rawAttackLower':Fraction(28,100)*b-12,'rawAttackUpper':Fraction(28,100)*b+60,'defensiveLower':Fraction(25,100)*(100-b),'defensiveUpper':100-Fraction(25,100)*b}
 for k,v in ranges.items():ck(day+'/'+k,row['classificationIdentifiability']['interval'][k],float(v),1e-10)
 # Feasibility of the pre-existing branches, as analytic missing-input bounds.
 possible={'neutral','risk_off','mean_reversion'}
 if ranges['rawAttackUpper']>=66:possible.add('risk_on')
 if b>=52:possible.add('trend')
 ck(day+'/possible-state-set',set(row['classificationIdentifiability']['possibleRegimesGivenOnlyThisFeature'])==possible,True)
 ck(day+'/actual-observed-regime-remains-null',row['classificationIdentifiability']['originalPartialConsumerOutput']['observedRegime'],None)
 ck(day+'/observed-feature-count',row['classificationIdentifiability']['originalPartialConsumerOutput']['coverage']['observed'],1)
# Confirm the first predeclared joint event from exact retained quotes and raw counts,
# without recalculating any of the original57 adjacent-return measurements.
events=[]
for a,b in zip(d['joined'],d['joined'][1:]):
 good=lambda r:all(Fraction(str(q['originalQuotePrice']))>=Fraction(str(q['originalReferencePrice'])) for q in r['indexes']) and r['marketOriginal']['adv']>=r['marketOriginal']['dec']
 if good(a) and good(b):events.append((a['day'],b['day']))
first=events[0] if events else None
ck('first-joint-event',tuple(d['original22b']['firstJointRepair'][k] for k in ['referenceRegainedDate','confirmationDate']) if d['original22b']['firstJointRepair'] else None,first)
ck('unknown-sessions',d['original26a']['originalUnknownProjection']['unknownSessions'],len(d['joined']))
ck('feasible-transition-lower',d['original26a']['logicalFeasibleTransitionCountBounds']['minimum'],0)
ck('feasible-transition-upper',d['original26a']['logicalFeasibleTransitionCountBounds']['maximum'],len(d['joined'])-1)
result={'scope':'independent exact-rational checks of new reference-price/interval/identifiability calculations only; no old57 or market-study rerun','resultPath':str(p),'resultSha256':hashlib.sha256(p.read_bytes()).hexdigest(),'comparisons':len(checks),'passed':sum(c['pass'] for c in checks),'failed':[c for c in checks if not c['pass']],'checks':checks,'sourceCertification':False,'scientificClassesAssigned':False,'old57MeasurementsRecalculated':False}
(out/'NEXT_22_25_26_INDEPENDENT.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:v for k,v in result.items() if k!='checks'},ensure_ascii=False))
if result['failed']:raise SystemExit(1)
