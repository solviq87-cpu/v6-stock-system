"""Reconcile replacement rows at 649386b7 and re-evaluate the disclosed five matched-day tests."""
import csv, hashlib, itertools, json, statistics, subprocess, sys
from pathlib import Path
assert __debug__
D=Path(__file__).resolve().parents[1]
R=Path(sys.argv[1]).resolve()
pin='649386b78cd12f41f0698da6368d01a2973d6f23'
assert subprocess.check_output(['git','-C',R,'rev-parse','HEAD'],text=True).strip()==pin
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def read(p):return json.loads((D/p).read_bytes())
def rows(p):
 with (D/p).open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
def keyed(p):
 seq=rows(p)
 a={r['id']:r for r in seq}
 assert len(seq)==len(a) and all(r['decision'] in ('建议通过','保留') and all(v.strip() for v in r.values()) for r in seq)
 return a
def yes(a):return {i for i,r in a.items() if r['decision']=='建议通过'}
base=R/'docs/validation/fayo-unified-20261226/open.csv'
assert digest(base)=='c5472d019494110cb166135384b72d6f4995f977da225b3fcead9cca1980c2e8'
seed=subprocess.check_output(['git','-C',R,'show','3e29ad446a3b3f053d8090ed46a85015617723fe:'+str(base.relative_to(R))])
assert hashlib.sha256(seed).hexdigest()=='6463b4424d9b4ef9462b50243e92c9d931d5b92851881f10359d497d07f16b6a'
with base.open(encoding='utf-8-sig',newline='') as f:names,*original=csv.reader(f)
import io
oldhead,*source=csv.reader(io.StringIO(seed.decode('utf-8-sig')))
assert oldhead==names and len(source)==len(original) and all(a[:10]+a[11:]==b[:10]+b[11:] for a,b in zip(original,source))
updated=[a[0] for a,b in zip(original,source) if a[10]!=b[10]]
assert updated==['C23','R16','R18','R19','R20','REPORT01','SYS41']
prior={r[0] for r in original if r[5]=='技术通过待签收'}
opened={r[0] for r in original}
assert len(prior)==29 and len(opened)==len(original)==276
previous=read('root/research.json')
allRows={}; new={}
for a,b,n,extra in [('market','terms',50,{'MD07','MD17'}),('business','business/continuity',73,{'STATE07'}),('strategy','strategy',78,set())]:
 old=keyed(a+'/rows.csv'); fresh=keyed(b+'/rows.csv')
 assert len(old)==n and old.keys()==fresh.keys() and old.keys()<=opened and not old.keys()&allRows.keys()
 assert set(previous[a]['inherited']) | set(previous[a]['additional']) == yes(old)
 if a!=b:
  patches=keyed(b+'/changes.csv')
  if a=='business':
   for k,v in patches.items():assert v.pop('previous')==old[k]['decision']
  assert old | patches == fresh and all(old[k]!=patches[k] for k in patches)
 assert yes(old)|extra==yes(fresh) and not yes(old)&extra
 new[b]=dict(input=digest(D/b/'rows.csv'),technical=len(yes(fresh)),held=len(fresh)-len(yes(fresh)),additions=sorted(extra))
 allRows.update(fresh)
old=keyed('terms/rows.csv'); fresh=keyed('cohort/rows.csv'); changes=keyed('cohort/changes.csv')
assert old | changes == fresh and len(changes)==5
assert yes(old)|{'STR09'}==yes(fresh) and not yes(old)&{'STR09'}
z=read('cohort/lineage.json')['priorSZ']; study=read('cohort/study.json')['summary']['subsequentFrozenStudy']
assert z['priorSZSE']==z['rejectedOneMsLate']==study['cohortSize']==2905
assert z['strictPITRejected'] and z['retained302132']
totals=study['outcomes']
assert study['sessions']==len(study['bySession'])==17
assert study['symbolSessions']==17*2905==totals['observed']+totals['alreadyDelisted']==49385
assert totals['halt']==29 and not totals['noKnownReason'] and not study['journalOrders'] and study['cost']==study['netPnL']==None
assert set(fresh)<=allRows.keys()
allRows.update(fresh)
new['cohort']=dict(input=digest(D/'cohort/rows.csv'),technical=len(yes(fresh)),held=len(fresh)-len(yes(fresh)),additions=['STR09'],replaces='terms')
assert len(allRows)==201 and len(yes(allRows))==47 and len(yes(allRows)&prior)==21
assert not (set(allRows)&prior-yes(allRows))
t=read('business/trigger/linkage.json')['totals']
assert t['versions']*5==t['reviewWindows']==t['knownDue']+t['knownNotDue']+t['calendarUnknownAtFreeze']==175
assert t['calendarUnknownAtFreeze']==t['lateResolvedDateOnly']==78
s=read('strategy/transfer.json')
assert s['pin']==pin and s['plan']==digest(D/'strategy/transfer-plan.json')=='d5c75fdaaaeecd19f1cf2fb0c45eff88b78fc4a596244a9eae44d9c3dcc90772'
assert not any(s[k] for k in ('productionTrialsAdded','realForwardDaysAdded','weightsChanged','trainingRepeated'))
assert set(s['outcomeCounts'])=={'1','3','5','10','20'} and all(sum(v.values())==s['observationCount']==2466 for v in s['outcomeCounts'].values())
summary=rows('strategy/transfer-summary.csv')
assert len(summary)==250 and len(rows('strategy/transfer-failures.csv'))==s['failureCount']==2205
assert len(rows('strategy/transfer-selections.csv'))==len(rows('strategy/transfer-native-selections.csv'))==2700
assert len(s['primary'])==5
tests={}
for k,m in s['primary'].items():
 x=m['deltaBp'];assert len(x)==len(set(m['paired']))==5 and not m['missed']
 p=sum(abs(sum(v*sg for v,sg in zip(x,sign)))>=abs(sum(x))-1e-8 for sign in itertools.product([1,-1],repeat=5))/32
 assert p==m['signFlipP'] and min(1,p*5)==m['bonferroniFive']==1
 match=[g for g in summary if (g['arm'],g['scope'],g['sample'],g['h'],g['omit'])==('transfer','postFit','strict','5',k)]
 assert len(match)==1 and abs(statistics.mean(x)-float(match[0]['deltaNet5']))<1e-7
 tests[k]=[round(statistics.mean(x),5),p,min(1,5*p)]
r=read('strategy/four-independent.json')
assert r['pin']==pin and r['retrospectiveOnly'] and (r['knownDimensionScores'],r['knownRuleDecisions'],r['browserRowsPerOriginal'],r['repeatedAfterReject'])==(8,20,760,760)
print(json.dumps(dict(candidate=pin,scope='Technical review only. Replaces older rows by ID. No formal sign-off or deployment.',openSHA256=digest(base),updatedEvidenceOnly=updated,tables=new,originallyOpen=len(opened),included=len(allRows),inherited=sorted(yes(allRows)&prior),additional=sorted(yes(allRows)-prior),notIncluded=sorted(opened-allRows.keys()),retained=len(allRows)-len(yes(allRows)),formalDelta=0,windows=t,transferMeanBpPAdjustedP=tests),ensure_ascii=False,indent=2))
