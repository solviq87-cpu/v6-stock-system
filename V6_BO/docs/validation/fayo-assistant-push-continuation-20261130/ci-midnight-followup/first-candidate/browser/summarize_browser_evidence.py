from pathlib import Path
import json,re,hashlib,datetime
root=Path('/workspace/scratch/fe6b8063ab0c/remote-validation/browser')
expected=json.loads((root/'expected-scripts.json').read_text())
head='d1b78cf9f704b63ecf7d75f7cb0793de29ac3f76';tree='62cafd7ffbd2258464c6f21979b4db500975ebf2'
results=[]
for run,job_id in [(46456444617,141980642177),(46456424577,141980572212)]:
 raw=(root/f'{run}-job-{job_id}.log').read_text(encoding='utf-8');lines=raw.splitlines()
 run_meta=json.loads((root/f'{run}-run-final.json').read_text())
 initial=json.loads((root/f'{run}-run-initial.json').read_text())
 jobs=json.loads((root/f'{run}-attempt-1-jobs-final.json').read_text())['jobs'];assert len(jobs)==1
 job=jobs[0];assert job['id']==job_id
 assert run_meta['status']=='completed' and run_meta['conclusion']=='success'
 assert run_meta['head_sha']==head and run_meta['head_commit']['tree_id']==tree
 assert initial['run_attempt']==run_meta['run_attempt']==job['run_attempt']==1
 assert job['head_sha']==head and job['conclusion']=='success' and job['status']=='completed'
 assert all(step['status']=='completed' and step['conclusion']=='success' for step in job['steps'])
 assistant=[];kline=[];settings=[];checkout=None;artifact_urls=[]
 for i,line in enumerate(lines):
  payload=re.sub(r'^\ufeff?\d{4}-\d{2}-\d{2}T\S+Z\s+','',line)
  if 'git log -1 --format=%H' in payload:
   checkout=re.sub(r'^\d{4}-\d{2}-\d{2}T\S+Z\s+','',lines[i+1]).strip()
  if 'Artifact download URL:' in payload: artifact_urls.append(payload.split('Artifact download URL:',1)[1].strip())
  if 'Nova settings browser passed at 1440 and 390:' in payload: settings.append({'line':i+1,'text':payload})
  if payload.startswith('{'):
   try: data=json.loads(payload)
   except (ValueError,TypeError): continue
   if data.get('status')=='passed-isolated-ui' and 'full-captured-archive-pagination-and-old-unknown-event-query-at-both-widths' in data.get('observations',[]): assistant.append({'line':i+1,'result':data})
   if data.get('ok') is True and isinstance(data.get('checks'),list) and data['checks'] and all(isinstance(check,dict) and check.get('imported')==60 and check.get('appended')==5 for check in data['checks']): kline.append({'line':i+1,'result':data})
 assert len(assistant)==len(kline)==len(settings)==1
 a=assistant[0]['result'];assert a['viewports']==[1440,390]
 assert 'saved-enabled-settings-show-real-policy-blockers-at-both-widths' in a['observations']
 assert not any(a[field] for field in ['productionDeployed','realGatewayVerified','realDeviceReceipt','externalMessagesSent'])
 k=kline[0]['result'];assert [check['width'] for check in k['checks']]==[320,390,1366]
 assert all(check['actualAppRoute'] and check['actualManualHttp'] and check['allFourTabs'] and check['correctionEvents']==2 for check in k['checks'])
 scripts=[]
 for script in expected['scripts']:
  assert script in raw,script
  step=7 if script.endswith('verify-browser-clock.js') else 9 if script.endswith('ui-research36-check.js') else 10 if '/workbuddy-' in script else 8
  assert next(s for s in job['steps'] if s['number']==step)['conclusion']=='success'
  scripts.append({'script':script,'step':step,'command_recorded':True,'execution':'successful enclosing step with set-e and required background wait'})
 artifacts=json.loads((root/f'{run}-artifacts.json').read_text())['artifacts'];assert len(artifacts)==1
 assert artifacts[0]['workflow_run']['head_sha']==head and artifacts[0]['workflow_run']['id']==run and artifacts[0]['expired'] is False
 assert artifact_urls and str(artifacts[0]['id']) in artifact_urls[0]
 if run==46456444617:
  merge=json.loads((root/f'{run}-checkout-commit.json').read_text());assert checkout==merge['sha'] and merge['tree']['sha']==tree and head in [p['sha'] for p in merge['parents']]
 else: assert checkout==head
 assert not any('##[error]' in line for line in lines)
 item={'run_id':run,'event':run_meta['event'],'run_url':run_meta['html_url'],'job_id':job_id,'job_url':job['html_url'],
  'head_sha':head,'tree_sha':tree,'attempt':1,'checkout_commit':checkout,'status':'completed','conclusion':'success',
  'started_at':job['started_at'],'completed_at':job['completed_at'],'all_steps_successful':True,'scripts_count':len(scripts),'scripts':scripts,
  'assistant':assistant[0],'settings':settings[0],'kline':kline[0],
  'tap_summaries':[{'line':i+1,'text':line} for i,line in enumerate(lines) if re.search(r'# (tests|pass|fail|cancelled|skipped) \d+',line)],
  'artifact_url':artifact_urls[0],'artifact':artifacts[0],
  'log_integrity':json.loads((root/f'{run}-log-integrity.json').read_text()),
  'raw_log_file':f'{run}-job-{job_id}.log','gzip_log_file':f'{run}-job-{job_id}.log.gz'}
 (root/f'{run}-verified-summary.json').write_text(json.dumps(item,ensure_ascii=False,indent=2)+'\n');results.append(item)
summary={'recorded_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'repository':'solviq87-cpu/v6-stock-system','pull_request':641,
 'expected_head_sha':head,'expected_tree_sha':tree,'read_only_verification':True,'workflows_rerun':False,'source_modified':False,
 'browser_workflow':expected['workflow'],'scripts_per_run':expected['count'],'runs':results,
 'scope':'Actual GitHub Actions Chrome/Playwright runs against isolated fixture applications; no production deployment, real external message, gateway verification or real-device receipt.'}
(root/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
manifest={p.name:{'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in sorted(root.iterdir()) if p.is_file() and p.name not in ['SHA256SUMS.json','README.md']}
(root/'SHA256SUMS.json').write_text(json.dumps(manifest,indent=2)+'\n')
print(json.dumps({'runs':[{'id':r['run_id'],'job':r['job_id'],'conclusion':r['conclusion'],'scripts':r['scripts_count'],'head':r['head_sha'],'checkout':r['checkout_commit'],'tree':r['tree_sha'],'artifact_url':r['artifact_url']} for r in results],'files':len(manifest)},indent=2))

