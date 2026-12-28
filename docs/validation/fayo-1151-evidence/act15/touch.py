"""Real Chromium touch injection in the loopback-only test browser. Never mutate the DOM."""
def swipe(p,table,output,label,book,out):
    wrap=table.locator('xpath=..')
    wrap.scroll_into_view_if_needed()
    cell=table.locator('tbody tr').first.locator('td').nth(3)
    def metrics():
        return cell.evaluate("""n=>{
          const w=n.closest('table').parentElement, r=w.getBoundingClientRect(), c=n.getBoundingClientRect();
          return {left:w.scrollLeft,scrollWidth:w.scrollWidth,clientWidth:w.clientWidth,overflow:getComputedStyle(w).overflowX,
                  visible:c.left>=r.left-1 && c.right<=r.right+1 && c.left>=0 && c.right<=innerWidth+1,
                  text:n.innerText,rect:[r.left,r.right,c.left,c.right]};
        }""")
    before=metrics();m=before
    if not m['visible']:
        assert m['overflow'] in ('auto','scroll') and m['scrollWidth']>m['clientWidth'],m
        cdp=p.context.new_cdp_session(p)
        for _ in range(3):
            rect=wrap.bounding_box()
            x=rect['x']+rect['width']-24;y=rect['y']+rect['height']*0.5
            def send(kind,point):
                cdp.send('Input.dispatchTouchEvent',dict(type=kind,touchPoints=[] if point is None else [dict(x=point,y=y,id=31)]))
            send('touchStart',x)
            for i in range(1,11):
                send('touchMove',x-(rect['width']-50)*i/10)
                p.wait_for_timeout(26)
            p.wait_for_timeout(90);send('touchEnd',None);p.wait_for_timeout(180)
            m=metrics()
            if m['visible']:break
        cdp.detach()
    out('touch-limit',book=book,before=before,after=m)
    assert m['visible'] and m['text']==('自动模拟成交，未记录原限价' if book=='pool' else '¥ 11.00')
    wrap.screenshot(path=str(output/(label+'-'+book+'-swiped.png')))
