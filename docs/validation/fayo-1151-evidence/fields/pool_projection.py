"""Check current display of the original POST field projection only. No real request submitted or live-data claim."""
from pair import *
from phoenix_pool_dom import pool_tab
import datetime
out={'sha':sha,'scope':'Isolated owner / and /m, historical POST items only, mock transport and clock for UI replay. No live or quota use; natural POST proof retained separately.','cases':[]}
for key,name,endpoint in [('auction','pool183','auction-resonance'),('quant','quant184','quant-picks')]:
 src=Path('docs/validation/fayo-1149-'+name+'.json')
 d=json.loads(src.read_bytes())
 rows=[x for x in d['rows'] if x['method']=='POST']
 when=max(x['at'] for x in rows)
 items=([dict(code=x['code'],openingEvidence=x['opening'],price=x['price'],quoteAt=x['quoteAt'],reasons=x['reasons'],score=x['score']) for x in d['checked']] if key=='auction' else d['rows'][0]['items'])
 with pair(observed_at=when) as (pc,phone,w,restart,retired):
  for p in [pc,phone]:
   width=p.viewport_size['width']
   p.clock.set_fixed_time(datetime.datetime.fromtimestamp(when/1000,datetime.timezone.utc))
   p.emulate_media(reduced_motion='reduce')
   visit(p)
   expect(p.locator('#bootStatus')).to_have_count(0,timeout=24000)
   click(p,p.locator('[data-go="opp"]:visible').first)
   click(p,pool_tab(p,key))
   target=p.locator('#poolDetailEntry a')
   expect(target).to_have_attribute('href','/nova/index.html#/opportunities/'+key)
   click(p,target)
   b=p.get_by_role('button',name='盘中重算本池',exact=True)
   print(width,key,p.url,flush=True)
   expect(b).to_be_enabled(timeout=30000)
   row,=[r for r in rows if r['width']==width]
   projections=[]
   routePath='/api/'+endpoint
   deny=p.request.post(base+routePath+'?board=all&max=50',headers={'Origin':base,'Authorization':'Bearer '+retired},data={},max_redirects=0)
   assert deny.status in (401,403),deny.status
   def respond(route):
    r=route.request
    if r.method=='GET':route.continue_();return
    assert r.method=='POST' and r.post_data_json=={}
    projections.append(r.method)
    route.fulfill(json=dict(row['data'],items=items))
   p.route(base+routePath+'?*',respond)
   with p.expect_response(lambda r:urlsplit(r.url).path==routePath and r.request.method=='POST',timeout=18000):click(p,b)
   receipt=p.locator('[data-pool-receipt='+key+']')
   expect(receipt).to_contain_text('主动重算',timeout=10000)
   if not receipt.evaluate('e=>e.open'):click(p,receipt.locator('summary'))
   text=receipt.inner_text()
   assert str(len(items))+' 行' in text
   cards=p.locator('.fy-stock-card[data-code]')
   codes=cards.evaluate_all('els=>els.map(e=>e.dataset.code)')
   print(key,width,len(codes),cards.first.inner_text()[:440],flush=True)
   assert codes==[x['code'] for x in sorted(items,key=lambda v:-v['score'])]
   p.get_by_label('股票池排序',exact=True).select_option('original')
   codes=cards.evaluate_all('els=>els.map(e=>e.dataset.code)')
   assert codes==[x['code'] for x in items]
   for card,x in zip(cards.all(),items):
    expect(card).to_be_visible()
    visible=card.inner_text()
    assert '原记录价（非当前行情）' in visible and ('%.2f'%x['price']) in visible and str(x['score']) in visible
    assert '尚无独立当前源端报价' in visible
    if key=='auction':
     detail=p.locator('[data-opening-code="'+x['code']+'"]')
     expect(detail).to_be_visible()
     actual=detail.inner_text()
     assert ('%.2f 元'%x['openingEvidence']['price']) in actual and '非即时确认' in actual and x['openingEvidence']['source'] in actual
    elif x['historyScope']=='previous-settled-session':
     expect(card).to_contain_text('历史日线截至 '+x['historyThrough'])
   assert projections==['POST']
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
   out['cases'].append(dict(id='FD205' if key=='auction' else 'FD187',key=key,width=width,source=str(src),sha256=hashlib.sha256(src.read_bytes()).hexdigest(),displayedCards=len(codes),defaultScoreOrder=True,sameOrderedCodes=True,priceAndScoreMatched=True,nonInstantOnly=True,openingFieldsMatched=len(items) if key=='auction' else None,previousSessionLabels=sum(x.get('historyScope')=='previous-settled-session' for x in items),retiredRealStatus=deny.status,originalAction=projections,rootOverflow=0,summary=text[:133]))
   record('pool-projection.json',out)
