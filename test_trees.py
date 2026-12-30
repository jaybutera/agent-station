"""python3 test_trees.py: closes real worktrees in a throwaway home folder and checks that no work is lost."""
import os, subprocess, sys, tempfile
if 'STATION_TEST' not in os.environ:
    with tempfile.TemporaryDirectory(dir=os.path.realpath(tempfile.gettempdir())) as d:
        sys.exit(subprocess.run([sys.executable, '-B', __file__], env={**os.environ, 'HOME': d, 'STATION_TEST': '1', 'GIT_AUTHOR_NAME': 't', 'GIT_AUTHOR_EMAIL': 't@t', 'GIT_COMMITTER_NAME': 't', 'GIT_COMMITTER_EMAIL': 't@t'}).returncode)
import trees
H = os.environ['HOME']
R, W = H + '/src/app', H + '/src/wt'
trees.KEPT, trees.SEEN = H + '/kept', H + '/seen.json'


def sh(d, *a):
    return subprocess.run(a, cwd=d, check=True, capture_output=True, text=True).stdout


def put(p, s):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    open(p, 'w').write(s)


def tree(name, *flags):
    sh(R, 'git', 'worktree', 'add', '-q', *(flags or ('-b', name)), W + '/' + name)
    return W + '/' + name


def item(p):
    trees.found['at'] = 0
    trees.refresh(wait=True, older=0)
    return next(t for t in trees.found['trees'] if t['path'] == trees.short(p))


def refused(p, tok, say):
    try:
        trees.close(p, tok)
    except (ValueError, RuntimeError) as e:
        assert say in str(e), e
        assert os.path.isdir(p)
        return
    raise AssertionError('should have refused: ' + say)


os.makedirs(R); os.makedirs(W)
sh(R, 'git', 'init', '-q', '-b', 'master')
put(R + '/.gitignore', 'data/\n__pycache__/\nnode_modules/\n.env\ntarget/\nbig\n')
put(R + '/a.txt', 'one\n'); put(R + '/b.txt', 'b\n'); put(R + '/data/same.csv', 'same'); put(R + '/data/differs.csv', 'main')
sh(R, 'git', 'add', '.'); sh(R, 'git', 'commit', '-qm', 'first')

# a finished one: only build output, a copy of the main data, and a link. Nothing is kept, the branch stays
p = tree('done'); put(p + '/node_modules/x/i.js', '1'); put(p + '/data/same.csv', 'same'); os.symlink(R + '/data', p + '/big')
t = item(p); assert (t['nedits'], t['ncommits'], t['nown'], t['holds']) == (0, 0, 0, []), t
r = trees.close(p, t['token'])
assert r['kept'] is None and not os.path.exists(p) and 'done' in sh(R, 'git', 'branch') and open(R + '/data/same.csv').read() == 'same'

# work everywhere: a commit, an edit, a staged-then-edited file, a new file, ignored files git never had
p = tree('work'); put(p + '/c.txt', 'c'); sh(p, 'git', 'add', '.'); sh(p, 'git', 'commit', '-qm', 'only here')
put(p + '/a.txt', 'staged\n'); sh(p, 'git', 'add', 'a.txt'); put(p + '/a.txt', 'edited\n'); os.remove(p + '/b.txt')
put(p + '/new dir/nöte.md', 'note'); put(p + '/.env', 'KEY'); put(p + '/data/differs.csv', 'mine'); put(p + '/src/target/notes.txt', 'not cargo'); put(p + '/src/__pycache__/x.pyc', 'x')
t = item(p); assert (t['nedits'], t['gone'], t['ncommits'], t['nlocal'], t['nown']) == (2, 1, 1, 1, 3), t
old = t['token']; put(p + '/late.txt', 'late'); refused(p, old, 'changed since')
r = trees.close(p, item(p)['token']); k = r['kept'].replace('~', H, 1)
assert not os.path.exists(p) and sh(R, 'git', 'show', 'work:c.txt') == 'c'
for f, s in (('a.txt', 'edited\n'), ('new dir/nöte.md', 'note'), ('.env', 'KEY'), ('data/differs.csv', 'mine'), ('src/target/notes.txt', 'not cargo'), ('late.txt', 'late')):
    assert open(k + '/files/' + f).read() == s, f
assert '+edited' in open(k + '/changes.patch').read() and '+staged' in open(k + '/staged.patch').read() and not os.path.exists(k + '/files/src/__pycache__')
q = tree('again', '--detach'); sh(q, 'git', 'checkout', '-q', 'work'); sh(q, 'git', 'apply', k + '/changes.patch'); assert open(q + '/a.txt').read() == 'edited\n'

# same size, different content must be kept, not taken for a copy
p = tree('twin'); put(p + '/data/same.csv', 'SAME'); r = trees.close(p, item(p)['token'])
assert open(r['kept'].replace('~', H, 1) + '/files/data/same.csv').read() == 'SAME'

# commits on no branch get one
p = tree('loose', '--detach'); put(p + '/d.txt', 'd'); sh(p, 'git', 'add', '.'); sh(p, 'git', 'commit', '-qm', 'loose')
r = trees.close(p, item(p)['token']); assert r['branch'] == 'kept/loose' and sh(R, 'git', 'show', 'kept/loose:d.txt') == 'd'

# merged by rebase counts as merged
p = tree('picked'); put(p + '/e.txt', 'e'); sh(p, 'git', 'add', '.'); sh(p, 'git', 'commit', '-qm', 'e')
put(R + '/z.txt', 'z'); sh(R, 'git', 'add', 'z.txt'); sh(R, 'git', 'commit', '-qm', 'z'); sh(R, 'git', 'cherry-pick', 'picked'); assert item(p)['ncommits'] == 0

# refusals: something runs in it, a link points at it, a login service names it, it is locked, it is the main folder. A longer name is not a match
p = tree('app-x'); tree('app-xy')
s = subprocess.Popen(['sleep', '60'], cwd=p); t = item(p); assert 'sleep' in t['holds'][0], t; refused(p, t['token'], 'Running'); s.kill(); s.wait()
os.symlink(p + '/a.txt', H + '/src/link'); refused(p, item(p)['token'], 'Linked'); os.remove(H + '/src/link')
put(H + '/Library/LaunchAgents/local.svc.plist', '<string>%s/run</string>' % p); refused(p, item(p)['token'], 'svc'); assert item(W + '/app-xy')['holds'] == []; os.remove(H + '/Library/LaunchAgents/local.svc.plist')
sh(R, 'git', 'worktree', 'lock', p); refused(p, item(p)['token'], 'Locked'); sh(R, 'git', 'worktree', 'unlock', p)
refused(R, item(R)['token'], 'not a worktree'); assert item(p)['holds'] == []
c = lambda x: subprocess.run([sys.executable, '-B', os.path.join(trees.HERE, 'trees.py'), 'close', x], capture_output=True, text=True)
assert c(R).returncode and os.path.isdir(R)                      # the command an agent runs obeys the same rules
s = subprocess.Popen(['sleep', '60'], cwd=p); r = c(p); s.kill(); s.wait(); assert r.returncode and 'Cannot close yet' in r.stderr and os.path.isdir(p), r
r = c(p); assert r.returncode == 0 and 'app-x' in r.stdout and not os.path.exists(p), r
print('all passed')
