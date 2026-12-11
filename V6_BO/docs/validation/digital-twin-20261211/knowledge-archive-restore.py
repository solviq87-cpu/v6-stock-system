#!/usr/bin/env python3
"""原55原字节诊断保存与仅新0700目录恢复；不执行saveKnowledge或训练。"""
from pathlib import Path
import argparse,collections,datetime,gzip,hashlib,io,json,os,re,resource,signal,subprocess,sys,time,urllib.parse
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[3]
ORIGINAL='04dbd481561cb0ea68fd33f5f521d1aeeed95f98'
BASE='5585a6376e6048fd4770a840da3d4f190cef760b'
SOURCE='docs/validation/fayo-intelligence-quality-20261130/live-intake/archive/000001.json.gz'
AUDIT=HERE/'knowledge-archive-baseline-publication.json'
CHILD=HERE/'knowledge-archive-restore-child.cjs';WRAPPER=ROOT/'V6_BO/tests/helpers/deny-network-connect.py'
HOSTS={'datacenter-web.eastmoney.com','push2ex.eastmoney.com','push2his.eastmoney.com','qt.gtimg.cn','web.ifzq.gtimg.cn'}

def sha(b):return hashlib.sha256(b).hexdigest()
def dump(p,d):
 with p.open('x',encoding='utf8') as f:json.dump(d,f,ensure_ascii=False,indent=2);f.write('\n')
def ident(p):
 b=p.read_bytes();return {'path':str(p.relative_to(ROOT)),'bytes':len(b),'sha256':sha(b)}
def canonical(x):return json.dumps(x,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()
def zipraw(raw):
 f=io.BytesIO()
 with gzip.GzipFile(filename='',mode='wb',fileobj=f,mtime=0,compresslevel=9) as z:z.write(raw)
 return f.getvalue()
def leaves(x,p=''):
 if isinstance(x,dict):
  for k,v in x.items():yield from leaves(v,p+'.'+k)
 elif isinstance(x,list):
  for v in x:yield from leaves(v,p+'[]')
 else:yield p,x

def audit(private):
 assert not AUDIT.exists(),'publication already saved; no overwrite'
 original_raw=gzip.decompress((ROOT/SOURCE).read_bytes());origin=json.loads(original_raw);d=origin['data']
 original=json.loads((HERE/'knowledge-archive-baseline-result.json').read_text())
 expected={x['name']:x for x in original['privateJournal']['files']}
 pub={'schemaVersion':1,'operation':'read-only-private-content-review-and-exact-derived-diagnostic-publication','sourceCommit':BASE,'originalExecutionSourceCommit':ORIGINAL,'originalArchive':ident(ROOT/SOURCE),'originalArchiveRepublished':False,'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'tool':ident(Path(__file__)),'rawBytesModified':False,'newKnowledgeSaves':0,'newMarketComputations':0,'events':[],'gzipParameters':{'mtime':0,'filename':'','compresslevel':9,'note':'deterministic gzip of original bytes, no JSON rewrite'},'reviewScope':'two diagnostics from this generated isolated journal; not a general-purpose privacy classifier','contentConclusion':'only generated knowledge metadata and exact original public-archive-derived summary/references; no user account, credential, private path, raw OHLCV row or original point price','firstBroadRegexReview':{'genericDrivePathHits':8,'genericPriceClauseIdHits':4,'resolvedAs':'https URL s:/ and original rule-ID digits; not private filesystem paths or actual original prices'},'privateJournalFullCopyPublished':False}
 for name in ['000002.json','000003.json']:
  raw=(private/name).read_bytes();assert sha(raw)==expected[name]['sha256'];e=json.loads(raw);body={k:v for k,v in e.items() if k!='hash'};assert sha(canonical(body))==e['hash'];assert sha(canonical({'kind':e['kind'],'data':e['data']}))==e['inputHash'];assert e['kind']=='diagnostic' and e['data']['mode']=='research-knowledge-v1'
  assert set(e)=={'schemaVersion','sequence','previousHash','kind','requestId','inputHash','recordedAt','revision','researchOnly','canTrade','canNotify','productionWeightsChanged','data','hash'}
  basekeys={'schemaVersion','mode','asOf','requestFingerprint','operation','knowledgeKey','version','researchOnly','canTrade','canNotify','productionWeightsChanged','canTrain','autoPromotion','sourceAuthenticityVerified'}
  allowed=basekeys|({'previousId','sourceId','source','sourceFingerprint','validUntil'} if name=='000002.json' else {'targetId'})
  assert set(e['data'])==allowed
  flat=list(leaves(e));strings=[(p,v) for p,v in flat if isinstance(v,str)];urls=[];private_hits=[];credential_hits=[];raw_fields=[]
  for p,v in flat:
   if re.search(r'\.(?:open|high|low|close|volume|amount|bars|prices|ohlcv)(?:\[|\.|$)',p,re.I):raw_fields.append(p)
   if not isinstance(v,str):continue
   if re.search(r'(?:sharecode|webhook|api[_ -]?key|password|bearer\s|token\s*[:=]|secret\s*[:=])',v,re.I):credential_hits.append(p)
   if re.match(r'https?://',v):
    u=urllib.parse.urlsplit(v);assert u.scheme=='https' and u.hostname in HOSTS and not(u.username or u.password or u.query or u.fragment);urls.append(u)
   elif re.search(r'(?:^|[\s\(\x22\x27])/(?:workspace|tmp|home)/|(?:^|\s)[A-Za-z]:[\\/]',v):private_hits.append(p)
  assert not(private_hits or credential_hits or raw_fields)
  summary_counts={'systems':0,'opposition':0,'references':0};decimal_count=0;price_words=0;raw_price_matches=0
  if name=='000002.json':
   s=e['data']['source'];assert set(s)=={'type','identity','sourceId','sourceRevision','sourceRecordedAt','sourceAsOf','sourceInputHash','validUntil','summary','references'}
   assert s['type']=='conclusion' and s['sourceId']==origin['hash'] and s['sourceInputHash']==origin['inputHash'] and s['sourceRecordedAt']==origin['recordedAt'] and s['sourceAsOf']==d['asOf']
   expected_summary={'symbol':d['symbol'],'provider':d['provider'],'tradeDate':d['tradeDate'],'assessment':d['decisionAssessment'].get('status','unknown'),'systems':[{'id':x['id'],'verdict':x['verdict']} for x in d['systems']],'opposition':[{'id':x['id'],'name':x['name'],'reason':x.get('reason'),'evidenceIds':x['evidenceIds']} for x in d['conditions'] if x['status']=='fail'],'meaning':'原封存研究判断；未满足条件不等于交易错误或实际亏损'}
   expected_refs=[{'kind':'analysis','id':origin['hash'],'inputHash':origin['inputHash']}]+[{'kind':'source','id':x['hash'],'source':x['source'],'receivedAt':x['receivedAt'],'url':x.get('url')} for x in d['sourceRefs']]
   assert s['summary']==expected_summary and s['references']==expected_refs and s['identity']=={'symbol':d['symbol'],'provider':d['provider']}
   reasons=[x['reason'] for x in expected_summary['opposition'] if isinstance(x['reason'],str)];tokens=[n for t in reasons for n in re.findall(r'(?<![A-Za-z0-9])\d+\.\d+',t)];bar_values={str(v) for b in d['bars'] for k,v in b.items() if k in ['open','high','low','close','volume','amount']}
   decimal_count=len(tokens);raw_price_matches=sum(x in bar_values for x in tokens);price_words=sum(bool(re.search(r'收盘价|开盘价|最高价|最低价|股价|每股|元|(?:^|\s)(?:open|close|high|low|volume|amount)(?:\s|[:=])',t,re.I)) for t in reasons)
   assert raw_price_matches==0 and price_words==0
   summary_counts={'systems':len(expected_summary['systems']),'opposition':len(expected_summary['opposition']),'references':len(expected_refs)}
  packed=zipraw(raw);assert packed==zipraw(raw)
  target=HERE/('knowledge-archive-baseline-'+name+'.gz')
  with target.open('xb') as f:f.write(packed)
  pub['events'].append({'originalName':name,'eventHash':e['hash'],'previousHash':e['previousHash'],'sequence':e['sequence'],'revision':e['revision'],'recordedAt':e['recordedAt'],'operation':e['data']['operation'],'originalBytes':len(raw),'originalByteSha256':sha(raw),'compressed':ident(target),'rawCanonicalBodyHashVerified':True,'allDistinctFieldKeys':sorted(set(p.split('.')[-1].replace('[]','') for p,v in flat)),'privatePathHits':len(private_hits),'credentialHits':len(credential_hits),'rawOHLCVFieldHits':len(raw_fields),'originalPointPriceMatches':raw_price_matches,'explicitPriceClauses':price_words,'decimalTokensInDerivedReasons':decimal_count,'publicUrlCount':len(urls),'publicUrlHosts':sorted(set(u.hostname for u in urls)),'publicUrlsHaveNoQueryCredentialsOrFragment':True,'summaryCounts':summary_counts,'summaryAndReferencesExactlyMatchPublicSourceDerivation':True})
 dump(AUDIT,pub);print(json.dumps({'reviewed':2,'publishedOriginalDerivedDiagnostics':2,'originalMarketArchiveCopied':False,'privateOrRawPriceHits':0,'newKnowledgeSaves':0},ensure_ascii=False))


def limits():resource.setrlimit(resource.RLIMIT_CPU,(5,5));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
def restore(run,target):
 outputs=[HERE/f'knowledge-archive-restore-{run}-{n}.json' for n in ['plan','result','run-receipt']];stdout=HERE/f'knowledge-archive-restore-{run}.stdout.log';stderr=HERE/f'knowledge-archive-restore-{run}.stderr.log'
 assert not any(p.exists() for p in outputs+[stdout,stderr]),'run-id exists; no overwrite/retry'
 assert target.is_absolute() and not target.exists() and 'public' not in [x.lower() for x in target.parts]
 auditdata=json.loads(AUDIT.read_text());assert sha(Path(__file__).read_bytes())==auditdata['tool']['sha256']
 oldplan=json.loads((HERE/'knowledge-archive-baseline-plan.json').read_text());oldresult=json.loads((HERE/'knowledge-archive-baseline-result.json').read_text());expected={x['path']:x for x in oldplan['sourceFiles']}
 sourcebindings=[]
 for x in oldresult['actual']['loadedSources']:
  p=ROOT/x['path'];assert sha(p.read_bytes())==x['sha256'];sourcebindings.append(x)
 assert ident(WRAPPER)==next(x for x in oldplan['tools'] if x['path']==str(WRAPPER.relative_to(ROOT)))
 plan={'schemaVersion':1,'runId':run,'actualGitCommit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),'originalApiSourceCommit':ORIGINAL,'newDiagnosticsCreated':0,'newKnowledgeSaves':0,'marketCalls':0,'trainingRuns':0,'matureIndependentEffectSamples':0,'freshRootOnly':True,'importedExactOriginalFiles':['000001.json','000002.json','000003.json'],'publication':ident(AUDIT),'originalSourceArchive':ident(ROOT/SOURCE),'boundTools':[ident(x) for x in [Path(__file__),CHILD,WRAPPER]],'runtimeBindingsFromOriginalRun':sourcebindings,'limits':{'oldSpaceMiB':256,'outerSeconds':15,'cpuSeconds':5,'coreBytes':0},'sourcePolicy':'load original existing archive once; exact gzip diagnostic bytes; preserve all recordedAt/hash/sequence; only original S/K read APIs','clockChanged':False}
 dump(outputs[0],plan)
 target.mkdir(mode=0o700);assert target.stat().st_mode&0o777==0o700
 originals=[('000001.json',gzip.decompress((ROOT/SOURCE).read_bytes()))]
 for x in auditdata['events']:
  packed=(ROOT/x['compressed']['path']).read_bytes();assert sha(packed)==x['compressed']['sha256'];raw=gzip.decompress(packed);assert sha(raw)==x['originalByteSha256'];originals.append((x['originalName'],raw))
 for name,raw in originals:
  with (target/name).open('xb') as f:f.write(raw)
  os.chmod(target/name,0o600)
 env=dict(os.environ,DTL55_RESTORE_ROOT=str(target));env.pop('V6_OPTIONAL_RESEARCH_FILE',None)
 command=[sys.executable,str(WRAPPER),'node','--max-old-space-size=256',str(CHILD)];start=time.monotonic();timeout=False
 with stdout.open('xb') as out,stderr.open('xb') as err:
  p=subprocess.Popen(command,cwd=ROOT,env=env,stdout=out,stderr=err,start_new_session=True,preexec_fn=limits)
  while True:
   pid,status,usage=os.wait4(p.pid,os.WNOHANG)
   if pid:p.returncode=os.waitstatus_to_exitcode(status);break
   if time.monotonic()-start>=15:
    timeout=True;os.killpg(p.pid,signal.SIGKILL);_,status,usage=os.wait4(p.pid,0);p.returncode=os.waitstatus_to_exitcode(status);break
   time.sleep(.01)
 actual,error=None,None
 try:actual=json.loads(stdout.read_text())
 except (ValueError,UnicodeError) as e:error=str(e)
 result={'schemaVersion':1,'runId':run,'exitCode':p.returncode,'signal':-p.returncode if p.returncode<0 else None,'timedOut':timeout,'elapsedSecondsWholeChild':time.monotonic()-start,'postExitRusage':{'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime},'stdout':ident(stdout),'stderr':ident(stderr),'actual':actual,'parseError':error,'newKnowledgeSaves':0,'newMarketComputations':0,'restoredRootPublished':False,'noAutomaticRetry':True}
 dump(outputs[1],result)
 receipt={'schemaVersion':1,'runId':run,'operation':'exact-three-event-restore-and-original-reader-once','artifacts':[ident(x) for x in [*outputs[:2],stdout,stderr,Path(__file__),CHILD,WRAPPER,AUDIT]+[ROOT/x['compressed']['path'] for x in auditdata['events']]],'businessReadbackRuns':1,'newKnowledgeSaves':0,'newMarketComputations':0,'trainingRuns':0,'matureIndependentEffectSamples':0,'privateRestoredRootRepublished':False}
 dump(outputs[2],receipt);print(json.dumps({'runId':run,'exitCode':p.returncode,'state':(actual or {}).get('state'),'restoredPrivateDir':str(target),'newKnowledgeSaves':0,'newMarketComputations':0},ensure_ascii=False))


def check(run):
 auditdata=json.loads(AUDIT.read_text());assert auditdata['rawBytesModified'] is False and auditdata['originalArchiveRepublished'] is False
 for x in auditdata['events']:
  b=(ROOT/x['compressed']['path']).read_bytes();raw=gzip.decompress(b);assert sha(b)==x['compressed']['sha256'] and len(b)==x['compressed']['bytes'];assert sha(raw)==x['originalByteSha256'] and len(raw)==x['originalBytes'];assert b==zipraw(raw)
  assert all(x[k]==0 for k in ['privatePathHits','credentialHits','rawOHLCVFieldHits','originalPointPriceMatches','explicitPriceClauses'])
 plan,result,receipt=[json.loads((HERE/f'knowledge-archive-restore-{run}-{s}.json').read_text()) for s in ['plan','result','run-receipt']]
 for x in receipt['artifacts']+plan['boundTools']+[plan['publication'],plan['originalSourceArchive']]:
  b=(ROOT/x['path']).read_bytes();assert sha(b)==x['sha256'] and len(b)==x['bytes'],x['path']
 assert json.loads((ROOT/result['stdout']['path']).read_text())==result['actual']
 expected={x['path']:x for x in json.loads((HERE/'knowledge-archive-baseline-plan.json').read_text())['sourceFiles']}
 a=result['actual']
 if a:
  for x in a['loadedSources']:
   assert expected[x['path']]['sha256']==x['sha256'];b=subprocess.check_output(['git','show',ORIGINAL+':'+x['path']],cwd=ROOT);assert sha(b)==x['sha256']
  if a['state']=='observed-all-readback-controls':
   assert result['exitCode']==0 and result['stderr']['bytes']==0 and result['timedOut'] is False
   assert a['originalBytesUnchanged'] is True and a['filesBefore']==a['filesAfter'] and a['workspaceMode']==0o700 and a['eventCount']==3
   assert [a['snapshots'][s]['current'] for s in ['sourceCutoff','registrationCutoff','expiryCutoff','current']]==[0,1,0,0]
   assert a['snapshots']['expiryCutoff']['rows'][0]['status']=='expired' and a['snapshots']['current']['rows'][0]['status']=='withdrawn'
   assert a['decision']=={'historicalAvailable':1,'currentAvailable':0,'currentInvalidated':1}
 assert all(result[k]==0 for k in ['newKnowledgeSaves','newMarketComputations'])
 print(json.dumps({'verified':True,'runId':run,'publishedDiagnosticOriginalBytes':2,'sourceMarketArchiveRepublished':False,'readbackState':(a or {}).get('state'),'newApiExecutionsByCheck':0,'newKnowledgeSavesByCheck':0,'newMarketComputationsByCheck':0},ensure_ascii=False))


if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);g=p.add_mutually_exclusive_group(required=True);g.add_argument('--prepare-private-journal',type=Path);g.add_argument('--restore-dir',type=Path);g.add_argument('--check',action='store_true');p.add_argument('--run-id',default='baseline');a=p.parse_args();assert re.fullmatch('[a-z0-9-]{1,40}',a.run_id)
 if a.prepare_private_journal:audit(a.prepare_private_journal)
 elif a.restore_dir:restore(a.run_id,a.restore_dir)
 else:check(a.run_id)
