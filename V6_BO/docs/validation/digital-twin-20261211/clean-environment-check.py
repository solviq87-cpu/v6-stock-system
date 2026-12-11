#!/usr/bin/env python3
"""One clean-env read-only historical DTL80 checker. No business recomputation."""
import argparse,datetime,errno,hashlib,json,os,platform,resource,runpy,signal,socket,subprocess,sys,sysconfig,time,traceback
from pathlib import Path
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[3]
BASE='648f445038d4770b883b73a93382a66937744123';TARGET=HERE/'check_acceptance_80.py'
sha=lambda b:hashlib.sha256(b).hexdigest()
def ident(p):
 b=p.read_bytes();return {'path':str(p.relative_to(ROOT)),'bytes':len(b),'sha256':sha(b)}
def dump(p,v):
 with p.open('x',encoding='utf8') as f:json.dump(v,f,ensure_ascii=False,indent=2);f.write('\n')
def child():
 # The original wrapper already checked seccomp before exec. This second local
 # negative control observes the filter still present in this actual process.
 with socket.socket() as probe:blocked=probe.connect_ex(('127.0.0.1',1))
 assert blocked==errno.ENETUNREACH
 stdlib=Path(sysconfig.get_path('stdlib')).resolve();opened=set();commands=[];writes=[]
 def audit(event,args):
  if event=='subprocess.Popen':commands.append({'executable':args[0],'argv':args[1],'cwd':str(args[2]) if args[2] else None,'environmentArgument':'inherit-clean-env' if args[3] is None else 'explicit-child-env-not-audited','pythonFlagsInheritanceCertified':False})
  if event=='open' and isinstance(args[0],str):
   p=Path(args[0]);p=p if p.is_absolute() else ROOT/p
   if p.is_relative_to(ROOT):
    if isinstance(args[2],int) and args[2]&(os.O_WRONLY|os.O_RDWR|os.O_CREAT|os.O_TRUNC|os.O_APPEND):writes.append({'event':event,'path':str(p.relative_to(ROOT)),'flags':args[2]})
    else:opened.add(str(p.relative_to(ROOT)))
  if event in ['os.remove','os.rename','os.mkdir','os.rmdir']:writes.append({'event':event,'arguments':[str(x) for x in args]})
 sys.addaudithook(audit);before=set(sys.modules);start=time.monotonic();error=None;exit_code=0
 original_argv=sys.argv;sys.argv=[str(TARGET),'--check']
 try:runpy.run_path(str(TARGET),run_name='__main__')
 except BaseException as e:
  error={'name':type(e).__name__,'message':str(e)};exit_code=e.code if isinstance(e,SystemExit) and isinstance(e.code,int) else 1;traceback.print_exc()
 finally:sys.argv=original_argv
 checker_elapsed=time.monotonic()-start;target_commands=list(commands);modules=[]
 for name,module in sorted(sys.modules.items()):
  origin=getattr(module,'__file__',None)
  if origin:
   p=Path(origin).resolve();kind='stdlib-or-extension' if p.is_relative_to(stdlib) else 'audit-tool' if p==Path(__file__).resolve() else 'other-file-origin'
  else:kind='builtin-or-no-file'
  modules.append({'name':name,'origin':origin,'classification':kind,'addedDuringOriginalChecker':name not in before})
 # Binary versions are inventory probes only, not dependencies invoked by checker.
 inventory=[]
 for command in [['git','--version'],['node','--version']]:
  try:
   p=subprocess.run(command,env=None,cwd=ROOT,capture_output=True,text=True,timeout=2)
   inventory.append({'argv':command,'exitCode':p.returncode,'stdout':p.stdout.strip(),'stderr':p.stderr.strip(),'businessExecuted':False})
  except Exception as e:inventory.append({'argv':command,'error':str(e),'businessExecuted':False})
 print(json.dumps({'role':'clean-environment-observation','originalCheckerExitCode':exit_code,'error':error,'checkerElapsedSeconds':checker_elapsed,
  'environment':dict(os.environ),'python':{'executable':sys.executable,'version':sys.version,'isolated':sys.flags.isolated,'ignoreEnvironment':sys.flags.ignore_environment,'noUserSite':sys.flags.no_user_site,'noSite':sys.flags.no_site,'dontWriteBytecode':sys.dont_write_bytecode,'sysPath':sys.path,'stdlib':str(stdlib)},
  'networkControl':{'connectExResult':blocked,'expectedENETUNREACH':errno.ENETUNREACH,'kernelFilterAppliedByOriginalWrapper':True},
  'targetSubprocesses':target_commands,'inventoryOnly':inventory,'loadedModules':modules,'repositoryReadPaths':sorted(opened),'observedWriteEvents':writes,
  'allProcessImportsCertified':False,'sdkUninstalledOrAbsentCertified':False,'newKnowledgeRestoreRuns':0,'newMarketOrStrategyComputations':0,'sameCloudLinux':True},ensure_ascii=False))
 raise SystemExit(exit_code)
def limits():
 resource.setrlimit(resource.RLIMIT_AS,(512*1024**2,512*1024**2));resource.setrlimit(resource.RLIMIT_CPU,(10,10));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
def run(name):
 assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()==BASE
 prefix='clean-environment-'+name;assert not list(HERE.glob(prefix+'*')),'used run-id cannot be retried'
 env={'PATH':'/usr/local/bin:/usr/bin:/bin','LANG':'C.UTF-8','LC_ALL':'C.UTF-8','TZ':'UTC','GIT_NO_LAZY_FETCH':'1','GIT_TERMINAL_PROMPT':'0'}
 wrapper=ROOT/'V6_BO/tests/helpers/deny-network-connect.py';tools=[ident(Path(__file__)),ident(TARGET),ident(wrapper)]
 assets=[ident(HERE/p) for p in ['acceptance-80.json','ACCEPTANCE_80.md']]
 plan={'schemaVersion':1,'sourceCommit':BASE,'runId':name,'originalItems':[77,76],'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'environmentVariant':'empty-environment-plus-six-explicit-noncredential-variables; Python-I-S-B launcher',
  'command':['/usr/bin/env','-i',*[k+'='+v for k,v in env.items()],sys.executable,'-I','-S','-B',str(wrapper.relative_to(ROOT)),sys.executable,'-I','-S','-B',str(Path(__file__).relative_to(ROOT)),'--child'],
  'tools':tools,'targetAssets':assets,'limits':{'pythonAddressSpaceMiB':512,'cpuSeconds':10,'outerSeconds':20,'coreBytes':0},
  'singleOriginalCheckerRun':True,'knowledgeRestoreInThisGroup':False,'allChildPythonFlagsInheritedClaimed':False,'network':'original libseccomp.so.2 deny wrapper and its negative control; process-tree filter inherits across exec',
  'scope':'648f4450 historical projection only, not any later root projection or current condition counts','noRetry':True,'noInstallOrNetworkFetch':True}
 dump(HERE/(prefix+'-plan.json'),plan);out=HERE/(prefix+'.stdout.log');err=HERE/(prefix+'.stderr.log');start=time.monotonic();timeout=False
 cmd=['/usr/bin/env','-i',*[k+'='+v for k,v in env.items()],sys.executable,'-I','-S','-B',str(wrapper),sys.executable,'-I','-S','-B',str(Path(__file__)),'--child']
 with out.open('xb') as stdout,err.open('xb') as stderr:
  p=subprocess.Popen(cmd,cwd=ROOT,env={},stdout=stdout,stderr=stderr,start_new_session=True,preexec_fn=limits)
  while True:
   pid,status,usage=os.wait4(p.pid,os.WNOHANG)
   if pid:p.returncode=os.waitstatus_to_exitcode(status);break
   if time.monotonic()-start>=20:
    timeout=True;os.killpg(p.pid,signal.SIGKILL);_,status,usage=os.wait4(p.pid,0);p.returncode=os.waitstatus_to_exitcode(status);break
   time.sleep(.01)
 end=time.monotonic();parsed=[];parse_error=None
 try:parsed=[json.loads(line) for line in out.read_text().splitlines()]
 except (ValueError,UnicodeError) as e:parse_error=str(e)
 result={'schemaVersion':1,'sourceCommit':BASE,'exitCode':p.returncode,'timedOut':timeout,'elapsedSecondsExactChild':end-start,'postExitRusage':{'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime},'stdout':ident(out),'stderr':ident(err),'parsedLines':parsed,'parseError':parse_error,
  'targetBytesUnchanged':assets==[ident(HERE/x) for x in ['acceptance-80.json','ACCEPTANCE_80.md']] and tools[1]==ident(TARGET),'newBusinessComputations':0,'knowledgeRestorationExecuted':False,'newHostOrDaemonEstablished':False,'freeForeverCertified':False,'coreChanged':False}
 dump(HERE/(prefix+'-result.json'),result)
 dump(HERE/(prefix+'-run-receipt.json'),{'schemaVersion':1,'artifacts':[ident(HERE/(prefix+'-'+s+'.json')) for s in ['plan','result']]+tools+[ident(out),ident(err)],'actualChildExitCode':p.returncode,'newOriginalCheckerRuns':1,'newMarketOrStrategyRuns':0,'knowledgeRestoreRuns':0})
 print(json.dumps({'exitCode':p.returncode,'timedOut':timeout,'parseError':parse_error,'originalOutput':parsed[0] if parsed else None,'targetBytesUnchanged':result['targetBytesUnchanged'],'newBusinessComputations':0},ensure_ascii=False))
def check(name):
 prefix='clean-environment-'+name;receipt=json.loads((HERE/(prefix+'-run-receipt.json')).read_text());r=json.loads((HERE/(prefix+'-result.json')).read_text())
 for a in receipt['artifacts']:
  b=(ROOT/a['path']).read_bytes();assert sha(b)==a['sha256'] and len(b)==a['bytes']
 assert [json.loads(line) for line in (ROOT/r['stdout']['path']).read_text().splitlines()]==r['parsedLines']
 print(json.dumps({'status':'saved-clean-env-run-identities-matched','originalExitCode':r['exitCode'],'newOriginalCheckerRuns':0,'newBusinessComputations':0}))
if __name__=='__main__':
 p=argparse.ArgumentParser();g=p.add_mutually_exclusive_group(required=True);g.add_argument('--run-id');g.add_argument('--check');g.add_argument('--child',action='store_true');a=p.parse_args()
 if a.child:child()
 else:
  name=a.run_id or a.check;assert name and len(name)<=40 and name.isascii() and name.replace('-','').isalnum();run(name) if a.run_id else check(name)
