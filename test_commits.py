"""python3 -B test_commits.py: a new commit is noticed at once, counted on its worktree, and credited to the agent that made it."""
import os, subprocess, tempfile, time
import trees

with tempfile.TemporaryDirectory() as home:
    home = os.path.realpath(home)
    trees.HOME = home
    main, wt = home + '/repo', home + '/wt-a'
    def g(d, *a):
        r = subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', '-C', d, *a], capture_output=True, text=True)
        assert not r.returncode, r.stderr
    os.mkdir(main)
    g(main, 'init', '-qb', 'master')
    g(main, 'commit', '-qm', 'one', '--allow-empty')
    g(main, 'worktree', 'add', '-qb', 'a', wt)
    trees.refresh = lambda older=0: None                 # the scan is not what is tested here
    trees.found['trees'] = [trees.look(main, w, {}) for w in trees.listed(main)]
    for t in trees.found['trees']:
        t.update(own=[], nown=0, ownkb=0, holds=[], agent=None, agentAt=0)
        t['state'] = trees.state_of(t)
    trees.found['at'] = time.time()
    get = lambda: next(t for t in trees.found['trees'] if not t['main'])

    def until(ok):
        for _ in range(50):
            if ok():
                return
            time.sleep(.1)
        assert ok(), get()

    assert trees.pulse() == [], 'commits made before the game looked are not news'
    kb = get()['kb']
    g(wt, 'commit', '-qm', 'two', '--allow-empty')
    new = trees.pulse()
    assert [(c['s'], c['path'], c['main']) for c in new] == [('two', '~/wt-a', False)], new
    until(lambda: get()['ncommits'] == 1)
    assert get()['state'] == 'work' and get()['nlocal'] == 1 and get()['kb'] == kb, get()
    assert len(trees.pulse()) == 1, 'told once, kept for a minute'

    open(wt + '/loose.txt', 'w').write('x')
    trees.pulse({'~/wt-a'})                              # an agent is there; read again at most every 20 s
    assert get()['nedits'] == 0
    trees.again.clear()
    trees.pulse({'~/wt-a'})
    until(lambda: get()['nedits'] == 1)

    g(main, 'commit', '-qm', 'three', '--allow-empty')
    assert trees.pulse()[-1]['main'], 'made in the main folder: goes on the cargo ship'
    n = len(trees.pulse())
    g(wt, 'reset', '-q', '--soft', 'HEAD~1')
    assert len(trees.pulse()) == n, 'a reset is not a commit'

    import server
    c, now = new[0], new[0]['at']
    ran = lambda at, cwd, text: [(at, cwd, text)]
    who = lambda *a: server.made_by(c, a)
    assert who(('x', ran(now - 5, '/elsewhere', 'cd ~/wt-a && git commit -m two')), ('y', ran(now - 2, main, 'git commit -m z'))) == 'x'
    assert who(('x', ran(now - 5, wt, 'git commit -m two')), ('y', None)) == 'x'
    assert who(('x', ran(now - 5, wt + '-longer', 'git commit -m two'))) is None
    assert who(('x', ran(now + 30, wt, 'git commit -m two'))) is None       # it came after
    assert who() is None                                                    # you made it yourself
print('all passed')
