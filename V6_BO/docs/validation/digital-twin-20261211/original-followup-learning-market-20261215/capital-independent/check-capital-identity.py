# Original scope/bytes/clock/algebra verification only. Does not execute study or verify.py.
import json,pathlib,subprocess,hashlib,posixpath,datetime
R=pathlib.Path('/workspace/next-market');H='c8abe15bf439bab53b35df2613a5cc3c71a189ad';F='d7edf35b1d6c8440c7e2c2d6fd84e5afb4516a37';P='V6_BO/docs/validation/digital-twin-20261211/next-original-market-20261215/next-capital/'
def raw(p,rev=H):return subprocess.check_output(['git','show',rev+':'+p],cwd=R)
def j(p,rev=H):return json.loads(raw(p,rev))
def sha(x):return hashlib.sha256(x).hexdigest()
checks=[]
def ck(n,b):checks.append({'name':n,'pass':bool(b)})
meta=j(P+'metadata.json');out=j(P+'result.json');index=j(posixpath.normpath(P+'../index-10-inputs.json'));prior=j(posixpath.normpath(P+'../result.json'))['disclosure'];private=pathlib.Path('/workspace/private-prod-evidence')
ck('accurate-head-tree-clean',subprocess.check_output(['git','rev-parse','HEAD'],cwd=R).decode().strip()==H and subprocess.check_output(['git','rev-parse',H+'^{tree}'],cwd=R).decode().strip()=='b3c23d40f0718caabfbdc3ec631b7d767ff68c10' and not subprocess.check_output(['git','status','--porcelain'],cwd=R).strip())
ck('only-five-new-research-artifacts',len(subprocess.check_output(['git','diff','--name-only',F,H],cwd=R).decode().splitlines())==5 and all(x.startswith(P) for x in subprocess.check_output(['git','diff','--name-only',F,H],cwd=R).decode().splitlines()))
ck('fixed-plan-metadata-bytes-before-result',raw(P+'PLAN.md')==raw(P+'PLAN.md',F) and raw(P+'metadata.json')==raw(P+'metadata.json',F))
ck('exact-result-hash',sha(raw(P+'result.json'))=='f1d5bd1625dfb484c7e0ee205d0f0f329a7126d942a5db645aa6f802092a718d')
ck('fixed12-index-manifest-inputs',len(meta)==len(index)==12 and all((m['day'],m['sha256'],m['revision'])==(i['day'],i['sha256'],i['revision']) for m,i in zip(meta,index)))
for m in meta:
 day=m['day'];name='dabanke-'+('20261207' if day=='2026-12-07' else day)+'.json';b=(private/name).read_bytes();d=json.loads(b);c=d['disclosures'];single=[x for x in c['rows'] if x['span']['multi'] is False]
 ck('original-byte-source-clock-identity-'+day,len(b)==m['bytes'] and sha(b)==m['sha256'] and d['day']==c['day']==day and d['version']==m['version']==1 and d['revision']==m['revision'] and c['source']==m['source']=='打板客 · 交易所龙虎榜披露' and c['publishedAt']==m['publishedAt'] and c['knownAt']==m['knownAt'] and d['knownAt']==m['allChannelsAt'] and len(single)==m['single'] and len({x['code'] for x in single})==m['uniqueSingle'] and len(c['rows'])-len(single)==m['multiExcluded'])
ck('source-bytes-total-not-new-private-scan',sum(m['bytes'] for m in meta)==1375576)
ck('all-four-plan-source-pins-current',len(out['pins'])==4 and all(sha(raw(posixpath.normpath(P+n)))==h for n,h in out['pins'].items()))
ck('original-function-source-exact',out['pins']['../../../../../src/core/observed-market-regime.js']=='1278ac4c3f0c4de9f7e18aaea787027726126ffaa7f789b23b51cbbe052455ca')
ck('12-07-prior09h-entire-summary-inherited',out['days'][-1]['inherited09h'] is True and all(out['days'][-1][k]==v for k,v in prior.items()))
ck('daily-result-identity-counts-clock-match-meta',out['dates']==[x['day'] for x in meta] and all(r['day']==m['day'] and r['source']==m['source'] and r['knownAt']==m['knownAt'] and r['publishedAt']==m['publishedAt'] and r['single']==m['single'] and r['uniqueSingle']==m['uniqueSingle'] and r['multiExcluded']==m['multiExcluded'] for m,r in zip(meta,out['days'])))
ms=lambda s:round(datetime.datetime.fromisoformat(s).timestamp()*1000)
ck('archive-published-known-collected-before-cutoff',all(ms(m['day']+'T15:00:00+08:00')<=m['publishedAt']<=m['knownAt']<=m['allChannelsAt']<=ms(out['asOf']) for m in meta))
p=out['originalProjection'];reported=out['reported'];start=next(i for i,r in enumerate(out['days']) if r['reportedNetCents']<0);anchor=out['days'][start]
ck('first-negative-anchor-and-after-anchor-parameter-algebra',anchor['day']==p['troughDate']==reported['anchor']=='2026-11-24' and p['cumulativeRecoveryThreshold']*100==-anchor['reportedNetCents'] and p['series'][0]['tradeDate']==out['dates'][start+1] and len(p['series'])==len(meta)-start-1)
ck('zero-crossing-cny-fen-algebra-not-threshold-tuning',out['unit']=='CNY' and out['storageUnit']=='fen' and p['recoveryDate']==reported['firstCrossing']=='2026-11-26' and p['sessionsToRecover']==2 and (next(x['cumulativeNetFlow'] for x in p['series'] if x['tradeDate']==p['recoveryDate'])-p['cumulativeRecoveryThreshold'])*100==next(x['cumulativeCents'] for x in reported['path'] if x['day']==p['recoveryDate'])==1577000000)
confirm=out['dates'].index(reported['confirmation']);ck('confirmation-kept-separate-from-crossing-and-actual-archive-clock',reported['firstConfirmedStart']=='2026-11-26' and reported['confirmation']=='2026-11-27' and max(m['knownAt'] for m in meta[:confirm+1])==ms(reported['confirmationKnownByArchive'])==ms('2026-11-28T10:08:02.491+08:00'))
ck('original-partial-errors-and-limits-preserved',p['status']=='descriptive-only' and p['missingDays']==[] and p['invalidRows']==p['futureKnownExcluded']==p['outOfCalendarRows']==0 and p['duplicateDays']==[] and p['capitalInferredFromPrice'] is False and p['crossDimensionOrder']=='unknown-not-supplied-here' and out['historicalKnowledgeCertified'] is False and out['sameSecurities'] is False and out['crossScopeRanking'] is False and out['canTrade'] is False and out['canNotify'] is False)
ledger='V6_BO/docs/validation/digital-twin-20261211/acceptance-80.json';old=j(ledger,'3aa83231e91f747cfb5d57521b18e229425cad90');cur=j(ledger);condition=lambda d:next(c for i in d['items'] if i['id']==30 for c in i['acceptanceConditions'] if c['id']=='30.c')
ck('original30c-unaltered-and-not-self-registered',condition(old)['requirement']==condition(cur)['requirement']=='分析资金恢复顺序' and condition(cur)['verification']!='已验收' and p['acceptanceRegistered'] is False)
result={'head':H,'tree':'b3c23d40f0718caabfbdc3ec631b7d767ff68c10','planFreeze':F,'checks':checks,'pass':sum(x['pass'] for x in checks),'fail':sum(not x['pass'] for x in checks),'scope':'Original12 byte/metadata, explicit original method and existing output algebra checks only; no research or original arithmetic re-execution','formalAcceptanceRegistered':False}
pathlib.Path(__file__).with_name('identity-result.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps(result,ensure_ascii=False,indent=2));raise SystemExit(1 if result['fail'] else 0)
