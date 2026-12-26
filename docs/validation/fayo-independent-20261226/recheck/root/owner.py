"""Existing editor of the disposable service only. This is not proof of owner-only enforcement."""
def login(browser,base,password):
 page=browser.new_page(service_workers='block')
 try:
  return page.request.post(base+'/api/lock/unlock',headers={'Origin':base},data={'password':password,'role':'edit','fp':'LOCAL_OWNER_AUDIT'}).json()['token']
 finally:page.close()
