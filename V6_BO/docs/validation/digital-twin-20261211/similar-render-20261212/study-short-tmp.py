#!/usr/bin/env python3
"""Static-only by default. Reuse frozen launcher with one TMPDIR substitution."""
from pathlib import Path
import argparse,copy,hashlib,json,os,stat,tempfile,datetime,subprocess,sys
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[4]
ORIGINAL=HERE/'study.py'
OLD_PLAN=HERE/'plan.json'
PLAN=HERE/'short-tmp-plan.json'
RUN_ID='reviewed-short-tmp-once-47gh'
OLD_LAUNCHER_SHA='a15b6c29cdbe19547c5e71790da54b0617a5e92f67ac39d414221357b0079df7'
OLD_PLAN_SHA='8a278ccb0d50aa671f75ba42a39aacabfd6e8438307f72ba6dff68c79afdac97'
FAILURE_RECEIPT_SHA='82625d7afe046ac41aef4f85347ffc5f93ad429fa13ba090fdb5a6f6547d2b00'
ANCHOR="'TMPDIR':str(private/'tmp')"
REPLACEMENT="'TMPDIR':DTL47_SHORT_TMP"
def sha(b):return hashlib.sha256(b).hexdigest()
def identity(p):
 b=p.read_bytes();return {'path':p.relative_to(ROOT).as_posix(),'bytes':len(b),'sha256':sha(b)}
def dump_new(p,value):
 with p.open('x',encoding='utf-8') as f:json.dump(value,f,ensure_ascii=False,indent=2);f.write('\n')
 os.chmod(p,0o600)
def derived_bytes():
 original=ORIGINAL.read_bytes();assert sha(original)==OLD_LAUNCHER_SHA
 assert sha(OLD_PLAN.read_bytes())==OLD_PLAN_SHA
 text=original.decode();assert text.count(ANCHOR)==1
 return original,text.replace(ANCHOR,REPLACEMENT).encode()
def runtime(short_tmp=None):
 old,new=derived_bytes()
 # Module code only defines functions; __main__ and its browser run are false.
 ns={'__file__':str(Path(__file__).resolve()),'__name__':'dtl47_short_tmp_frozen_launcher',
     'DTL47_SHORT_TMP':short_tmp}
 exec(compile(new,str(ORIGINAL),'exec'),ns)
 # Necessary new evidence identities; no original renderer/fixture option changes.
 ns['PLAN']=PLAN;ns['RUN_ID']=RUN_ID
 return ns
def prepare():
 assert not PLAN.exists(),'O_EXCL: short-TMPDIR plan is already frozen'
 old,new=derived_bytes();parent=json.loads(OLD_PLAN.read_bytes());p=copy.deepcopy(parent)
 p.update(phase='short-private-tmp-static-only-awaiting-new-independent-review',
  createdAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),runId=RUN_ID,
  variation={'identity':'DTL47GH-TMP-PATH-V2','purpose':'only remove the observed Unix-domain socket pathname limit',
   'parentPlanSha256':OLD_PLAN_SHA,'parentToolHead':'d8afdf2054f1b78d06415e0b705bd6a584ff5810',
   'preservedFailureHead':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),
   'preservedFailedRunId':'reviewed-once-47gh','preservedFailureReceiptSha256':FAILURE_RECEIPT_SHA,
   'originalLauncherSha256':sha(old),'derivedLauncherSha256':sha(new),
   'exactSubstitution':{'from':ANCHOR,'to':REPLACEMENT,'occurrences':1},
   'namespaceOverrides':{'PLAN':'short-tmp-plan.json','RUN_ID':RUN_ID},
   'newTmpdir':'tempfile.mkdtemp(prefix=f47-,dir=/tmp), unique random 0700 owner directory; full root <=40 UTF-8 bytes',
   'cleanup':'after ended child, remove only this root if empty; never recursively delete files or original evidence',
   'unchanged':['study.cjs','fixture.json','two original product modules','browser flags','kernel network wrapper','resource limits','four controls and expected text'],
   'executionAttempts':0})
 p['tools'].append(identity(Path(__file__)))
 p['authorization']='a NEW root+independent reviewer receipt must bind this plan, unchanged child, this wrapper launcher and unchanged fixture; old approval cannot authorize this variant'
 with (HERE/'short-tmp-derived-launcher.py.txt').open('xb') as f:f.write(new)
 dump_new(PLAN,p)
 print(json.dumps({'staticPreparationOnly':True,'browserLaunches':0,'rendererCalls':0,'planSha256':sha(PLAN.read_bytes()),'derivedLauncherSha256':sha(new)}))
def checked():
 ns=runtime();p=ns['checked_plan']()
 assert (HERE/'short-tmp-derived-launcher.py.txt').read_bytes()==derived_bytes()[1]
 assert p['variation']['parentPlanSha256']==OLD_PLAN_SHA and p['runId']==RUN_ID
 return p
def run(review):
 p=checked();approval=json.loads(review.read_bytes())
 assert approval['approvedByRoot'] is True and approval['approvedByIndependentReviewer'] is True
 for key,expected in [('planSha256',sha(PLAN.read_bytes())),('childSha256',sha((HERE/'study.cjs').read_bytes())),
  ('launcherSha256',sha(Path(__file__).read_bytes())),('fixtureSha256',sha((HERE/'fixture.json').read_bytes()))]:assert approval[key]==expected,key
 private=Path('/workspace/private-dtl')/('similar-render-'+RUN_ID+'-20261212')
 assert not private.exists(),'unique reviewed variant was already attempted; do not retry'
 short=Path(tempfile.mkdtemp(prefix='f47-',dir='/tmp'))
 st=short.lstat();assert stat.S_ISDIR(st.st_mode) and st.st_uid==os.getuid() and st.st_mode&0o777==0o700
 assert len(os.fsencode(short))<=40
 binding={'schemaVersion':1,'variation':'DTL47GH-TMP-PATH-V2','runId':RUN_ID,
  'privateTmpdir':str(short),'tmpdirMode':oct(st.st_mode&0o777),'tmpdirOwnedByCurrentUid':True,
  'privateTmpdirUtf8Bytes':len(os.fsencode(short)),'parentFailureReceiptSha256':FAILURE_RECEIPT_SHA,
  'planSha256':sha(PLAN.read_bytes()),'wrapperSha256':sha(Path(__file__).read_bytes()),
  'derivedFrozenLauncherSha256':sha(derived_bytes()[1]),'businessRetries':0}
 try:returncode=runtime(str(short))['run'](review)
 finally:
  try:short.rmdir();binding['emptyRootRemoved']=True
  except OSError:binding['emptyRootRemoved']=False
  if private.is_dir():
   # Additive wrapper record; the frozen original receipt remains untouched.
   binding['underlyingReceiptSha256']=sha((private/'receipt.json').read_bytes()) if (private/'receipt.json').exists() else None
   dump_new(private/'short-tmp-binding.json',binding)
 return returncode
if __name__=='__main__':
 parser=argparse.ArgumentParser();group=parser.add_mutually_exclusive_group();group.add_argument('--prepare',action='store_true');group.add_argument('--static-check',action='store_true');group.add_argument('--run',action='store_true');parser.add_argument('--review-approval',type=Path);a=parser.parse_args()
 if a.run:
  assert a.review_approval is not None,'NEW separate static-review receipt required';sys.exit(run(a.review_approval))
 elif a.static_check:checked();print(json.dumps({'staticIdentityOnly':True,'browserLaunches':0,'rendererCalls':0}))
 else:prepare()
