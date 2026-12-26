from common import *
def stamp(ms):
 return datetime.datetime.fromtimestamp(ms/1000,datetime.timezone(datetime.timedelta(hours=8))).strftime('%Y/%m/%d %H:%M:%S.')+str(ms%1000).zfill(3)
with start('cold')as(b,base,roles,root):
 d=root/'data/signal-evidence'
 controls=json.loads(subprocess.check_output(['node',str(Path(__file__).with_suffix('.cjs')),str(d)]))
 a=metas()|dict(note='只用隔离派生双记录验证原链，临时目录，不计实源',entry='/nova/index.html#/opportunities/intraday',controls=controls,checks=[],ui=[])
 def flush():save('trace.json',a)
 flush()
 report(controls['observed'])
 for item in controls['samples']:
  key=item['id']; q=item['quote']
  route='/api/signals/evidence?code='+item['code']+'&date='+item['day']+'&id='+key
  file=d/item['day']/item['code']/(key+'.json')
  raw=file.read_bytes(); original=json.loads(raw)
  with b.new_context()as ctx:
   def get(case,role='edit',uri=route):
    response,m=request(ctx.request,base,roles.get(role),uri)
    a['checks'].append(m|dict(case=case,role=role,rows=len(response.get('records',[])),canTrade=response.get('canTrade'),error=response.get('error'),locked=response.get('locked'),ok=response.get('ok')))
    flush()
    return response,m['status']
   actual,s=get('archive')
   assert s==200 and actual['records']==[original] and actual['canTrade'] is False
   for case,role,uri in [('wrong code','edit',route.replace('002235','002236')),('wrong date','edit',route.replace('12-25','12-24')),('viewer','view',route),('guest','anon',route)]:
    neg,s=get(case,role,uri)
    assert not neg.get('records') and (s in (401,403,422,423) or (s==200 and neg.get('locked') is True and ((neg.get('ok') is False and role=='view') or (role=='anon' and 'needPassword' in neg)))),(case,s,neg.keys())
   try:
    modified=json.loads(raw)
    modified['evidence']['risk']['text']='隔离未核风险'
    file.write_text(json.dumps(modified,ensure_ascii=False))
    neg,s=get('changed risk')
    assert s==422 and not neg.get('records')
   finally:file.write_bytes(raw)
   restored,s=get('recover');assert s==200 and restored==actual
  page='/nova/index.html?symbol='+item['code']+'&day='+item['day']+'&signal='+key+'#/opportunities/intraday'
  for w in (1440,390):
   for role in ['edit','view']:
    row=dict(id=key,at=now());a['ui'].append(row)
    p=page_make(b,base,roles[role],w,role,row,page)
    try:
     btn=p.get_by_role('button',name='读取通知引用的冻结依据',exact=True)
     if role=='edit':
      btn.first.wait_for(timeout=13000)
      with p.expect_response(lambda r:urlsplit(r.url).path=='/api/signals/evidence') as event:btn.first.click()
      resp=event.value
      assert parse_qs(urlsplit(resp.url).query)==parse_qs(urlsplit(route).query) and resp.status==200 and resp.json()==actual
      line=p.get_by_role('status').filter(has_text='历史归档，未经独立认证')
      text=line.first.inner_text(timeout=5000)
      expected=['触发 '+stamp(item['ts']),item['strategyVersion'],str(q['price'])+' 元',q['quoteSource'],'行情 '+stamp(q['quoteAt']),'接收 '+stamp(q['receivedAt']),item['risk']['text'],item['risk']['invalidWhen'],'证据不完整']
      for c in item['conditions']:expected += [f"{c['label']} {c['value']} >= {c['threshold']}（{c['source']}，计算 {stamp(c['updatedAt'])}）"]
      row.update(receipt=text,failed=[x for x in expected if x not in text],otherRisk=any(v['risk']['text'] in text for v in controls['samples'] if v['id']!=key))
     else:
      p.wait_for_timeout(1350)
      row.update(buttons=btn.count(),hasPublicText=('公开观察提示' in p.locator('body').inner_text()),hasRiskText=any(x['risk']['text'] in p.locator('body').inner_text() for x in controls['samples']))
     row['overflow']=p.evaluate('document.documentElement.scrollWidth-innerWidth')
     screenshot(p,str(w)+'-'+role+'-'+key[:6])
    except Exception as e:
     row['exception']=clean(err(e)); row['body']=clean(p.locator('body').inner_text()[:1500])
    finally:
     p.close();flush()
    report([w,role,row.get('exception'),row.get('errors'),row.get('failed'),row.get('buttons')])

assert len(a['ui'])==8 and len(a['checks'])==14 and len(controls['rows'])==30
for row in a['ui']:
 assert not row.get('exception') and not row['errors'] and row['overflow']==0
 if row['role']=='view':
  assert not row['buttons'] and row['hasPublicText'] and not row['hasRiskText']
  assert not any(v['path']=='/api/signals/evidence' for v in row['read'])
 else:
  assert not row['failed'] and not row['otherRisk']
print('isolated controls verified')
