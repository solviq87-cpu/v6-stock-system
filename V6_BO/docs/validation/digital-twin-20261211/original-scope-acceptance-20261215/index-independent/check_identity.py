# Read-only original-byte/identity review; does not call the research method.
import json,subprocess,hashlib,pathlib,sys,datetime
root=pathlib.Path('/workspace/next-market'); head=sys.argv[1]
base='V6_BO/docs/validation/digital-twin-20261211/'; sub=base+'next-original-market-20261215/'
def raw(p): return subprocess.check_output(['git','show',head+':'+p],cwd=root)
def doc(p): return json.loads(raw(p))
def sha(b): return hashlib.sha256(b).hexdigest()
checks=[]
def check(n,b): checks.append({'name':n,'pass':bool(b)})
inputs=doc(sub+'index-10-inputs.json'); result=doc(sub+'index-10-result.json')
originals=json.loads(pathlib.Path('/workspace/recovery-evidence/dabanke-existing-originals-readout.json').read_text())
bysha={x['sha256']:x for x in originals}
for inp,out in zip(inputs,result['records']):
 src=bysha[inp['sha256']]; b=pathlib.Path(src['path']).read_bytes(); d=json.loads(b); i=d['index']; w=i['distribution']; m=i['market']; day=inp['day']
 indices={x['name']:x['change'] for x in m['indices']}
 dist=all(w.get(k)==v for k,v in inp['distribution'].items())
 same=all(out[k]==w[k] for k in ['adv','dec','flat','observed','total'])
 close=int(datetime.datetime.fromisoformat(day+'T15:00:00+08:00').timestamp()*1000)
 clocks=close<=m['quoteAt']<=i['knownAt']<=d['knownAt']<=result['asOf'] and close<=w['quoteAt']<=w['knownAt']<=i['knownAt']
 good=sha(b)==inp['sha256']==src['sha256'] and len(b)==src['size'] and d['revision']==inp['revision'] and d['day']==i['day']==w['day']==day==out['day'] and dist and same and out['indices']==indices and len(indices)==len(m['indices'])==5 and out['indexAt']==m['quoteAt'] and out['indexKnownAt']==i['knownAt'] and out['breadthAt']==w['quoteAt'] and out['breadthKnownAt']==w['knownAt'] and clocks and w['adv']+w['dec']+w['flat']==w['observed']<=w['total'] and w['scope']=='沪深京 A 股（含 ST）' and w['source']=='打板客收盘涨跌分布' and i['source']=='打板客连板复盘'
 check('original-byte-and-field-binding-'+day,good)
check('fixed-twelve-record-order',len(inputs)==len(result['records'])==12 and [x['day'] for x in inputs]==[x['day'] for x in result['records']])
check('original-method-source-identity',sha(raw('V6_BO/src/core/market-regime.js'))==result['methodSha256']=='42df8be8520960728d91801ef37452ea8ccf3226188f21dae783620dcc95ce29')
ledger='V6_BO/docs/validation/digital-twin-20261211/acceptance-80.json'
old=json.loads(subprocess.check_output(['git','show','3aa83231e91f747cfb5d57521b18e229425cad90:'+ledger],cwd=root)); cur=doc(ledger)
a=next(x for x in old['items'] if x['id']==10); b=next(x for x in cur['items'] if x['id']==10)
check('original-title-and-two-requirements-unchanged',a['title']==b['title'] and [(x['id'],x['requirement']) for x in a['acceptanceConditions']]==[(x['id'],x['requirement']) for x in b['acceptanceConditions']])
f690=json.loads(subprocess.check_output(['git','show','f6901a96fb20adf4d65be009bf50aca72a39d702:'+ledger],cwd=root)); c=next(x for x in f690['items'] if x['id']==10)
check('already-accepted-10b-object-unchanged',b['acceptanceConditions'][1]==c['acceptanceConditions'][1] and c['acceptanceConditions'][1]['verification']=='已验收')
check('source-result-retains-proxy-and-causal-boundaries',result['heavyWeightAttributionVerified'] is False and result['netReturnMeasured'] is False and result['acceptanceClaimed'] is False and all(x['earningEffect']['deteriorating'] is False for x in result['result']))
check('five-index-series-common-breadth-not-five-independent-markets',len(result['result'])==5 and all(x['known']==12 and x['unknown']==0 for x in result['result']) and len({json.dumps(x['earningEffect'],sort_keys=True) for x in result['result']})==1)
check('registered-method-results-aggregate-identity',sum(len(x['divergence']) for x in result['result'])==9 and sum(len(x['weightSupportPattern']) for x in result['result'])==4)
out={'head':head,'tree':subprocess.check_output(['git','rev-parse',head+'^{tree}'],cwd=root).decode().strip(),'checks':checks,'pass':sum(x['pass'] for x in checks),'fail':sum(not x['pass'] for x in checks),'artifactHashes':{n:sha(raw(sub+n)) for n in ['INDEX-10.md','index-10-inputs.json','index-10-result.json','index-10.cjs']},'scope':'Original10 original-byte and scope verification only; no re-execution of research','formalAcceptanceRegistered':False}
pathlib.Path(__file__).with_name('identity-result.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n');print(json.dumps(out,ensure_ascii=False,indent=2));sys.exit(1 if out['fail'] else 0)
