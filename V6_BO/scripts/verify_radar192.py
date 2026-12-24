"""FD141. Confirm the shared state field and compare all four card receipts."""
from verify_radar191 import prepare,main,local_pair,expect
import json
from datetime import datetime,timezone,timedelta

def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.goto(base+'/nova/index.html#/settings/diagnostics',wait_until='domcontentloaded')
    page.get_by_text('指标依赖与异常影响',exact=True).click()
    page.get_by_label('核验证券代码').fill('688023')
    search=page.get_by_label('查找指标依赖')
    box=search.locator('..')
    search.fill('FD141')
    with page.expect_response(lambda r:r.url.split('?')[0]==base+'/api/state') as response:
        page.get_by_role('button',name='核对所选字段',exact=True).click()
    radar=response.value.json()['opportunityRadar']
    print(radar['day'],radar['total'])
    details=box.locator('[data-radar-audit]')
    expect(details).to_be_visible(timeout=12000)
    details.locator('summary').click()
    lines=details.locator('p').all_inner_texts()
    ids=['C01','C02','C17','C38']
    for k in ids:expect(box).to_contain_text(k+' · 已读取 · 字段符合')
    output=page.evaluate("""async()=>{
     const {readCardEvidence}=await import('/nova/card-audit.mjs')
     const api=async path=>(await fetch(path,{headers:{Authorization:'Bearer '+localStorage.getItem('qd_device')}})).json()
     const run=async api=>readCardEvidence({api,role:'edit',code:'688023',signal:new AbortController().signal,onlyPaths:['/api/state']})
     const extract=report=>report.cards.filter(c=>c.fields.some(f=>f.field==='opportunityRadar.items[]')).map(c=>({
      card:c.cardId,fields:c.fields.filter(f=>f.field==='opportunityRadar.items[]'),facts:c.radarFacts}))
     const result=extract(await run(api))
     const state=await api('/api/state'),drops=[]
     for(const kind of ['missing','mixed','duplicate','mock','future','changed','day']){
      let n=0
      const rows=extract(await run(async()=>{
       const s=structuredClone(state),r=s.opportunityRadar;n++
       if(kind==='missing')delete s.opportunityRadar
       if(kind==='mixed')r.total++
       if(kind==='mock')r.items[0].simulated=true
       if(kind==='duplicate')r.items[1].code=r.items[0].code
       if(kind==='future')r.items[0].observedAt=r.asOf+1
       if(kind==='changed'&&n===2)delete s.opportunityRadar
       if(kind==='day')r.day='2026-12-18'
       return s
      }))
      if(rows.length!==4||rows.some(c=>c.facts||c.fields.some(f=>f.state==='ok')))throw Error(kind)
      drops.push(kind)
     }
     return {result,drops}
    }""")
    assert [c['card'] for c in output['result']]==ids
    assert all(c['facts'][1:]==lines and c['fields'][0]['state']=='ok' for c in output['result'])
    def clock(at):return datetime.fromtimestamp(at/1000,timezone(timedelta(hours=8))).strftime('%H:%M:%S')
    items=[]
    for x,line in zip(radar['items'],lines,strict=True):
        assert line.startswith(x['code']+' · 首次发现 '+clock(x['firstDiscoveredAt'])+' · 记录 '+clock(x['observedAt'])+' · 修订 '+str(x['revision'])+' · ')
        items.append({k:x[k] for k in ('code','firstDiscoveredAt','observedAt','revision','kind')})
    assert not events.read_text()
    return dict(output,day=radar['day'],total=radar['total'],items=items,asOf=radar['asOf'],summary=details.locator('summary').inner_text(),pushCalls=0)
if __name__=='__main__':main(verify,prepare)
