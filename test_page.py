"""uv run --no-project --with playwright python test_page.py: a quick look at the running game. Reads only: starts, messages and ends no agent.

Needs the server on :8795 (or PORT) and a Playwright Chromium. Screenshots go to the folder given as the first argument.
"""
import glob, os, sys
from playwright.sync_api import sync_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else None
CHROME = sorted(glob.glob(os.path.expanduser('~/Library/Caches/ms-playwright/chromium-*/chrome-mac-arm64/*.app/Contents/MacOS/*')))[-1]
bad = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=['--headless=new', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'])
    g = b.new_page(viewport={'width': 1440, 'height': 860})
    g.on('console', lambda m: bad.append(m.text) if m.type == 'error' else None)
    g.on('pageerror', lambda e: bad.append(str(e)))
    shot = lambda n: OUT and g.screenshot(path=os.path.join(OUT, n + '.png'))
    wait = g.wait_for_timeout
    dist = lambda: g.evaluate('Math.round(view.d)')
    g.goto('http://127.0.0.1:%s/' % os.environ.get('PORT', 8795))
    for _ in range(60):                       # the first worktree scan takes about ten seconds
        wait(500)
        if g.evaluate('(st.facts.trees||[]).length'):
            break
    wait(4000)
    shot('station')
    far = dist()
    if g.evaluate('parked().length'):
        miss = g.evaluate('''()=>parked().filter(t=>{const q=treePos(t.path).project(cam);return aim({clientX:(q.x+1)/2*innerWidth,clientY:(1-q.y)/2*innerHeight}).find(u=>u.tree)?.tree.path!=t.path}).length''')
        assert not miss, '%d ships cannot be clicked' % miss
    if g.evaluate('mine().filter(look4).length'):
        g.evaluate('choose(mine().filter(look4)[0].id)')
        wait(2500)
        shot('agent')
        assert dist() < 60 and g.is_visible('#term'), 'opening an agent zooms in'
        g.click('#cl')
        wait(2500)
        assert dist() == far, 'closing it zooms back out'
    for button, panel in (('#ops', '#board'), ('#bw', '#yard'), ('#bm', '#map')):
        g.click(button)
        wait(700)
        assert g.is_visible(panel), panel
        shot(panel[1:])
        g.keyboard.press('Escape')
        assert not g.is_visible(panel), panel
    other = g.evaluate('st.projects.find(p=>p.name!=here)?.name')
    if other:
        g.evaluate('n=>warp(n)', other)
        wait(3500)
        assert g.evaluate('here') == other, 'warp'
        shot('warp')
    g.set_viewport_size({'width': 400, 'height': 800})
    wait(300)
    assert g.evaluate('document.documentElement.scrollWidth') <= 400, 'no sideways scroll on a phone'
    b.close()
assert not bad, bad
print('all passed')
