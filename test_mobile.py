"""uv run --no-project --with playwright python test_mobile.py [screenshot folder]: the phone layout, by touch. Reads only, like test_page.py."""
import glob, os, sys
from playwright.sync_api import sync_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else None
CHROME = sorted(glob.glob(os.path.expanduser('~/Library/Caches/ms-playwright/chromium-*/chrome-mac-arm64/*.app/Contents/MacOS/*')))[-1]
bad = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=['--headless=new', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'])
    # the phone: everything is reached from rows and buttons, never by aiming at the 3D view
    for w in (412, 360):
        g = b.new_context(viewport={'width': w, 'height': 785}, device_scale_factor=2, is_mobile=True, has_touch=True).new_page()
        g.on('console', lambda m: bad.append(m.text) if m.type == 'error' else None)
        g.on('pageerror', lambda e: bad.append(str(e)))
        g.goto('http://127.0.0.1:%s/' % os.environ.get('PORT', 8795))
        g.wait_for_selector('#rows .a', timeout=30000)      # drawn only once the page's script has run and the server has answered
        for _ in range(60):                   # not wait_for_function: the page's security policy blocks it unless it is true at once
            if g.evaluate('st.agents.length&&(st.facts.trees||[]).length'):
                break
            g.wait_for_timeout(500)
        g.wait_for_timeout(2500)
        snap = lambda n: OUT and g.screenshot(path=os.path.join(OUT, 'phone-%d-%s.png' % (w, n)))
        snap('home')
        for kind, panel, now in (('agents', '#term', 'key(sel)'), ('ships', '#ship', 'ship.path')):
            g.tap('[data-kind=%s]' % kind)
            snap(kind)
            ids = g.evaluate("[...document.querySelectorAll('#rows .a')].map(b=>b.dataset.ship||b.dataset.id)")
            assert all(h >= 44 for h in g.evaluate("[...document.querySelectorAll('#rows .a,#top button')].filter(b=>b.offsetHeight&&b.id!='bl').map(b=>b.offsetHeight)")), 'big enough for a thumb'
            if len(ids) < 2:
                continue
            g.locator('#rows .a').first.tap()
            assert g.is_visible(panel) and g.evaluate(now) == ids[0], 'a row opens its panel'
            g.wait_for_timeout(2000)
            snap(kind + '-open')
            g.tap(panel + ' [data-step="1"]')
            assert g.evaluate(now) == ids[1], 'Next goes down the list'
            g.tap(panel + ' [data-step="-1"]')
            assert g.evaluate(now) == ids[0], 'Previous goes back up'
            g.wait_for_timeout(100)
            g.go_back()
            g.wait_for_timeout(300)
            assert not g.is_visible(panel) and g.is_visible('#rows'), "the phone's back button closes the panel"
            g.locator('#rows .a').first.tap()
            g.tap(panel + ' [data-back]')
            assert not g.is_visible(panel), 'and so does Back'
            g.wait_for_timeout(300)
        g.tap('#bw')
        g.wait_for_timeout(400)
        snap('yard')
        assert g.is_visible('#yard') and g.is_visible('#bo'), 'the tabs stay in reach'
        g.tap('#bo')
        assert not g.is_visible('#yard') and g.is_visible('#rows'), 'Station goes home'
        g.tap('#bk')
        g.wait_for_timeout(600)
        snap('client')
        low = g.evaluate("[...document.querySelectorAll('#vb button')].filter(b=>b.getBoundingClientRect().height<44).length")
        assert g.is_visible('#ka') and not low, 'the client is a tab, and its buttons are big enough for a thumb'
        g.tap('#ship [data-back]')
        assert not g.is_visible('#ship') and g.is_visible('#rows'), 'Back leaves it'
        g.tap('#bd')
        g.wait_for_timeout(600)
        snap('defences')
        low = g.evaluate("[...document.querySelectorAll('#vb button')].filter(b=>b.getBoundingClientRect().height<44).length")
        assert g.is_visible('#gl') and not low, 'the defences are a tab too'
        g.tap('[data-craft="1"]')                    # your ship shares the tab with the defences
        g.wait_for_timeout(600)
        snap('ship')
        low = g.evaluate("[...document.querySelectorAll('#vb button')].filter(b=>b.offsetHeight&&b.getBoundingClientRect().height<44).length")
        assert g.is_visible('#cl2') and not low, 'your ship'
        g.evaluate("async()=>{while(busyPoll)await new Promise(r=>setTimeout(r,30));busyPoll=true;window.was=st.convoy;st.convoy={...was,ship:{station:'',hull:100}};shutShip();startRaid({id:'t',kind:'light',page:PAGE})}")   # in this page only
        g.wait_for_timeout(1200)
        snap('raid')
        assert g.is_visible('#hz') and all(g.locator(s).bounding_box()['height'] >= 44 for s in ('#hz', '#hf', '[data-fly=home]')) and not g.is_visible('#top'), 'a raid can be flown by touch'
        assert g.evaluate("[...document.querySelectorAll('#hud .ht,#hud .hs,#hud .hr,#hg2,#hf,#hz')].every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})"), 'and its text fits'
        g.evaluate("()=>{clearRaid();st.convoy=was;overview();busyPoll=false}")
        g.tap('#bd')
        g.wait_for_timeout(600)
        g.locator('[data-man="1"]').first.tap()
        g.wait_for_timeout(1500)
        snap('gun')
        assert g.is_visible('#sight') and g.locator('[data-man="0"]').bounding_box()['height'] >= 44, 'the gun works by touch, with a button to leave it'
        g.tap('[data-man="0"]')
        g.wait_for_timeout(1000)
        assert g.is_visible('#rows') and not g.is_visible('#sight')
        g.tap('#bl')
        assert not g.is_visible('#rows'), 'the list can be hidden to see the whole station'
        g.wait_for_timeout(1200)
        snap('bare')
        g.tap('#bl')
        assert g.is_visible('#rows')
        assert g.evaluate('document.documentElement.scrollWidth') <= w, 'no sideways scroll on a phone'
        g.close()
    b.close()
assert not bad, bad
print('all passed')
