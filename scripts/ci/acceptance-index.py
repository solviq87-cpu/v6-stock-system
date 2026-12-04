#!/usr/bin/env python3
"""Read-only completion index. Artifacts are bounded data, never executable code."""
import io,json,os,re,sys,urllib.request,urllib.parse,zipfile,datetime
REPO='solviq87-cpu/v6-stock-system'
WORKFLOWS={'V6 CI':'v6-ci.yml','V6 UI Browser Geometry':'v6-ui-browser.yml','V6 PR Commit Coverage':'v6-pr-commit-coverage.yml'}
FULL={'verify','verify-web','cloud-records-cas','cloud-records-cas-client','cloud-records-real-login','cloud-records-http-auth','cloud-records-backup-preflight','cloud-records-ledger-anchor-audit','cloud-ledger-failclosed','workbuddy-readonly-audit','a-share-session-data-quality','multi-source-data-lineage'}
class Redirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,req,fp,code,msg,headers,url):
  if urllib.parse.urlparse(url).scheme!='https': raise ValueError('HTTPS required')
  new=super().redirect_request(req,fp,code,msg,headers,url)
  if urllib.parse.urlparse(url).hostname!='api.github.com': new.remove_header('Authorization')
  return new
OPENER=urllib.request.build_opener(Redirect())
def strict_json(data):
 def pairs(values):
  result={}
  for k,v in values:
   if k in result: raise ValueError('duplicate JSON key')
   result[k]=v
  return result
 return json.loads(data,object_pairs_hook=pairs,parse_constant=lambda v:(_ for _ in ()).throw(ValueError('non-finite JSON')))
def download(route):
 req=urllib.request.Request('https://api.github.com/repos/'+REPO+'/'+route,headers={'Authorization':'Bearer '+os.environ['GITHUB_TOKEN'],'Accept':'application/vnd.github+json'})
 with OPENER.open(req,timeout=15) as response:
  data=response.read(2097153)
  if len(data)>2097152: raise ValueError('response budget')
  return data
def api(route): return strict_json(download(route))
def report_zip(blob,suite):
 with zipfile.ZipFile(io.BytesIO(blob)) as archive:
  items=archive.infolist()
  if len(items)!=1 or items[0].filename!='report-'+suite+'.json' or items[0].file_size>131072 or items[0].flag_bits&1: raise ValueError('unsafe report archive')
  return strict_json(archive.read(items[0]))
def select_report(items,owner,suite):
 if not owner or not owner.get('started_at') or not owner.get('completed_at'): return None
 instant=lambda v:datetime.datetime.fromisoformat(v.replace('Z','+00:00'))
 start=instant(owner['started_at']);end=instant(owner['completed_at'])+datetime.timedelta(seconds=5)
 matches=[a for a in items if re.fullmatch('ci-result-'+suite+'-[a-f0-9]{40}',a['name']) and not a['expired'] and a['size_in_bytes']<=2097152 and start<=instant(a['created_at'])<=end]
 return matches[0] if len(matches)==1 else None
def decision(runs,jobs,reports,current):
 reasons=[];backend=reports.get('backend',{})
 if current.get('draft') or current.get('head') is None: reasons.append('draft-or-unknown-head')
 for name,file in WORKFLOWS.items():
  r=runs.get(name,{})
  if r.get('path')!='.github/workflows/'+file or r.get('head_sha')!=current.get('head') or any(r.get(k,{}).get('full_name')!=REPO for k in ['repository','head_repository']): reasons.append('identity:'+name)
  if r.get('status')!='completed' or r.get('conclusion')!='success': reasons.append('unfinished-or-failed:'+name)
 if not {'backend','browser'}.issubset(reports): reasons.append('missing-report')
 for suite,r in reports.items():
  if r.get('result')!='success' or r.get('validationPhase')!='acceptance' or r.get('sourceSha')!=backend.get('sourceSha') or r.get('baseSha')!=current.get('base') or r.get('level')!=backend.get('level'): reasons.append('report-scope:'+suite)
 if backend.get('level') not in ['L0','L1','L2','L3','L4']: reasons.append('unknown-risk')
 rows=jobs.get('V6 CI',[]);names={j.get('name') for j in rows}
 if not FULL.issubset(names) or len(names)!=len(rows): reasons.append('missing-or-duplicate-jobs')
 for j in rows:
  required=backend.get('level')=='L4' or j.get('name') in ['verify','verify-web']
  if j.get('status')!='completed' or (j.get('conclusion')!='success' if required else j.get('conclusion') not in ['success','skipped']): reasons.append('job:'+str(j.get('name')))
 for name,expected in [('V6 UI Browser Geometry','visual-geometry'),('V6 PR Commit Coverage','commit-status-coverage')]:
  js=jobs.get(name,[])
  if len(js)!=1 or js[0].get('name')!=expected or js[0].get('status')!='completed' or js[0].get('conclusion')!='success': reasons.append('job:'+expected)
 return {'sourceHead':current.get('head'),'sourceCheckout':backend.get('sourceSha'),'base':current.get('base'),'risk':backend.get('level'),'mergeAllowed':not reasons,'deployAllowed':False,'reasons':sorted(set(reasons)),
  'deploymentRemaining':['MCP signed preview','production approval','backup and rollback verification','real market/device/delivery acceptance'],'suiteReports':reports,
  'runs':{k:{'id':v.get('id'),'attempt':v.get('run_attempt'),'url':v.get('html_url')} for k,v in runs.items()}}
def collect(event):
 trigger=event['workflow_run'];sha=trigger['head_sha'];kind=trigger['event']
 if not re.fullmatch('[a-f0-9]{40}',sha) or kind not in ['push','pull_request'] or any(trigger[k]['full_name']!=REPO for k in ['repository','head_repository']): raise ValueError('untrusted trigger')
 raw=api('actions/runs?'+urllib.parse.urlencode({'head_sha':sha,'event':kind,'per_page':100}))['workflow_runs']
 if len(raw)>=100: raise ValueError('incomplete run index')
 runs={}
 for r in raw:
  if r['name'] in WORKFLOWS and (r['name'] not in runs or r['id']>runs[r['name']]['id']): runs[r['name']]=r
 current={'head':sha,'base':None,'draft':True};number=None
 if kind=='pull_request':
  prs=trigger.get('pull_requests',[])
  if not prs:
   related=api('commits/'+sha+'/pulls?per_page=100')
   if len(related)>=100: raise ValueError('incomplete PR index')
   prs=[p for p in related if p['state']=='open' and p['head']['sha']==sha]
  if len(prs)!=1: raise ValueError('ambiguous PR identity')
  number=prs[0]['number'];p=api('pulls/'+str(number));branch=api('branches/'+urllib.parse.quote(p['base']['ref'],safe=''))
  current={'head':p['head']['sha'],'base':branch['commit']['sha'],'draft':p['draft'] or p['state']!='open'}
 jobs={};reports={}
 for name,r in runs.items():
  js=api('actions/runs/'+str(r['id'])+'/jobs?per_page=100')
  if js['total_count']!=len(js['jobs']): raise ValueError('incomplete job page')
  jobs[name]=js['jobs']
  if name=='V6 PR Commit Coverage': continue
  suite='backend' if name=='V6 CI' else 'browser';aa=api('actions/runs/'+str(r['id'])+'/artifacts?per_page=100')
  if aa['total_count']!=len(aa['artifacts']): raise ValueError('incomplete artifact page')
  owners=[j for j in js['jobs'] if j['name']==('verify' if suite=='backend' else 'visual-geometry')]
  chosen=select_report(aa['artifacts'],owners[0] if len(owners)==1 else None,suite)
  if chosen:
   reports[suite]=report_zip(download('actions/artifacts/'+str(chosen['id'])+'/zip'),suite)
   if reports[suite].get('sourceSha')!=chosen['name'][-40:]: raise ValueError('artifact source identity mismatch')
 if kind=='push' and reports.get('backend'): current['base']=reports['backend'].get('baseSha')
 result=decision(runs,jobs,reports,current);result['pullRequest']=number
 if kind=='push': result['mergeAllowed']=False;result['reasons'].append('postmerge-or-awaiting-canonical-PR')
 return result
if __name__=='__main__':
 try: result=collect(strict_json(open(os.environ['GITHUB_EVENT_PATH']).read()))
 except Exception as exc: result={'mergeAllowed':False,'deployAllowed':False,'state':'pending-or-unverifiable','reason':type(exc).__name__}
 destination=os.path.join(os.environ.get('RUNNER_TEMP','.'),'ci-acceptance.json')
 with open(destination,'w') as out: json.dump(result,out,ensure_ascii=False,indent=2)
 if os.environ.get('GITHUB_STEP_SUMMARY'):
  with open(os.environ['GITHUB_STEP_SUMMARY'],'a') as out: out.write('## FAYO final CI acceptance\n\nMerge allowed: '+str(result['mergeAllowed'])+'\n\nDeploy allowed: false (independent production gates required).\n\nEvidence: ci-acceptance.json. Pending, failed or unverifiable stays blocked.\n')
