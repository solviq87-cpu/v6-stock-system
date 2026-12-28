"""Select by native pool identity, never by a position in the visual layout."""


def pool_tab(page, key):
    if not key.isascii() or not key.replace('-', '').isalnum():
        raise ValueError('invalid pool key')
    selector = f'[data-pool-key="{key}"]'
    group = page.locator('#poolTabs .pool-group').filter(has=page.locator(selector))
    group.wait_for(state='visible')
    tab = group.locator(selector)
    if not tab.is_visible():
        group.locator('summary').click()
    tab.wait_for(state='visible')
    return tab
