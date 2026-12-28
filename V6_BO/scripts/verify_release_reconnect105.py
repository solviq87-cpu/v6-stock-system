"""Bounded negative release controls across a real browser network interruption."""
import json
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.goto(base+'/nova/index.html#/settings/release')
    panel=page.locator('main')
    expect(panel).to_contain_text('尚无收件箱同步记录',timeout=35000)
    def inspect():
        return page.evaluate("""async ()=>{
          const rows={};
          for(const [name,body] of [['requests',null],['command',null],['publish',{files:[]}],['update',{stage:'invalid'}]]){
            try{
              const r=await fetch('/api/release/'+name,{method:body?'POST':'GET',cache:'no-store',
                headers:{Authorization:'Bearer '+localStorage.getItem('qd_device'),'Content-Type':'application/json'},
                body:body?JSON.stringify(body):undefined});
              const d=await r.json();
              rows[name]=d.ok===false&&d.error&&!d.queued&&!d.locked?'rejected':
                d.ok===true&&d.source==='unconfigured'&&d.count===0?'unconfigured':
                d.ok===true&&d.pending===false&&d.queue===0?'empty':'unexpected';
            }catch(e){rows[name]=e.name}
          }
          return rows
        }""")
    prior=inspect()
    assert prior==dict(requests='unconfigured',command='empty',publish='rejected',update='rejected'),prior
    page.context.set_offline(True)
    try:
        failed=inspect()
        assert set(failed.values())=={'TypeError'},failed
        panel.get_by_role('button',name='重新读取',exact=True).click()
        expect(panel).to_contain_text('暂时无法读取')
    finally:
        page.context.set_offline(False)
    restored=inspect()
    assert restored==prior,restored
    page.reload()
    expect(panel).to_contain_text('尚无收件箱同步记录',timeout=35000)
    assert not (root/'release_command.d').exists() and not (root/'release_box_sync.json').exists()
    assert not events.read_text()
    return dict(before=prior,offline=failed,recovered=restored,queueCreated=False,notifications=0)

if __name__=='__main__':main(verify)
