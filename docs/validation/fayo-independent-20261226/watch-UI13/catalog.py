from common import *
def menu(p,small):
    if small:p.locator('#bottomMore').click()
    nav=p.locator('#sideDrawer' if small else '.desk-side')
    group=nav.locator('.dgroup:has([data-go=more])')
    if 'open' not in group.get_attribute('class').split():group.locator('.dgroup-head').click()
    group.locator('[data-go=more]').click()
    expect(p.locator('#cardIndex')).to_be_visible()
