"""C38 read-only evidence. Receiver settings are not market observations."""
from verify_pages85 import prepare,wait_for_scan,main,local_pair

def verify(browser,base,password,root):
    editor,viewer,t,v,*_=local_pair(browser,base,password)
    day=wait_for_scan(editor,base,t)['closeScan']['day']
    events=root/'wash-events'
    events.write_text('')
    views=[]
    for page,token,role,width in ((editor,t,'edit',1440),(viewer,v,'view',390)):
        page.set_viewport_size(dict(width=width,height=900))
        page.goto(base+'/nova/index.html',wait_until='domcontentloaded')
        got=page.evaluate("""async ([token,role,day])=>{
          const {readCardEvidence}=await import('/nova/card-audit.mjs');
          const {checkedRadarResult}=await import('/nova/radar-card-check.mjs');
          const path='/api/opportunity-radar/receiver';
          const reads=[];
          const api=async url=>{
            const r=await fetch(url,{headers:{Authorization:'Bearer '+token}});
            const body=await r.json();
            if(url.startsWith(path))reads.push({url,body});
            return body;
          };
          const report=await readCardEvidence({api,role,code:'600884',signal:new AbortController().signal,onlyPaths:['/api/state',path]});
          const card=report.cards.find(c=>c.cardId==='C38');
          if(role==='view')return {calls:reads.length,reason:card.routes.find(x=>x.path===path)?.reason};
          if(reads.length!==1||reads[0].url!==path+'?day='+day)throw Error('雷达请求日期或次数不符');
          const r=checkedRadarResult(reads[0].body,day);
          return {status:r.status,frame:r.revision,settings:r.receiver,
            states:card.fields.filter(f=>f.route===path).map(f=>[f.field,f.state]),
            reason:card.routes.find(x=>x.path===path)?.reason,facts:card.facts};
        }""",[token,role,day])
        print(role,str(got)[:480],flush=True)
        if role=='view':
            assert got==dict(calls=0,reason='仅编辑角色可读，查看者不发请求')
            views.append(dict(role=role,width=width,**got))
            continue
        assert got['status']=='not-yet-observed' and got['frame']=='0|'
        assert got['settings']==dict(status='available',revision=0,focus=[],
            preferences=dict(popup=False,sound=False,desktop=False,minimumPriority=3))
        assert got['reason']=='已读取 · 已核对接收设置，扫描结果尚未核实'
        assert any('不能据此判断市场零命中' in line for line in got['facts'])
        assert dict(got['states'])=={'result.receiver.'+k:'ok' for k in ('status','revision','focus','preferences.minimumPriority')}
        views.append(dict(role=role,width=width,**got))
    assert not events.read_text()
    return dict(day=day,views=views,pushCalls=0,physicalDevice=False)

if __name__=='__main__':main(verify,prepare)
