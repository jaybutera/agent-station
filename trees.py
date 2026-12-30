"""Git worktrees on this Mac: what each one holds, what depends on it, and closing one without losing work.

Closing keeps the branch, moves every file git does not have into kept/, and only then removes the folder.
What is deleted is build output that can be made again (REBUILD) and exact copies of files in the main checkout.
"""
import filecmp, glob, hashlib, json, os, re, shutil, subprocess, threading, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

HOME = os.path.expanduser('~')
HERE = os.path.dirname(os.path.abspath(__file__))
KEPT = os.path.join(HERE, 'kept')
LOGS = os.path.join(HOME, '.claude/projects')
SEEN = os.path.join(HERE, 'trees-seen.json')
REBUILD = {'node_modules', '.venv', '__pycache__', '.pytest_cache', '.ruff_cache', '.mypy_cache', '.next', '.DS_Store'}
ENV = {**os.environ, 'GIT_OPTIONAL_LOCKS': '0'}          # looking must not touch the index
DAY = 86400
short = lambda p: p.replace(HOME, '~', 1) if p.startswith(HOME) else p


def run(*a, timeout=60):
    try:
        return subprocess.run(a, capture_output=True, text=True, errors='replace', timeout=timeout, env=ENV)
    except subprocess.TimeoutExpired:
        return subprocess.CompletedProcess(a, 124, '', 'timed out')


def git(d, *a, ok=False):
    r = run('git', '-C', d, *a)
    if ok and r.returncode:
        raise RuntimeError('git %s: %s' % (a[0], r.stderr.strip()[:300]))
    return r.stdout


def repos():
    out = {}
    for g in glob.glob(HOME + '/src/*/.git') + glob.glob(HOME + '/src/wt/*/.git') + glob.glob(HOME + '/docs/*/.git'):
        c = git(os.path.dirname(g), 'rev-parse', '--path-format=absolute', '--git-common-dir').strip()
        if c:
            out[c] = os.path.dirname(c)
    return sorted(out.values())


def listed(repo):
    out = []
    for block in git(repo, 'worktree', 'list', '--porcelain').strip().split('\n\n'):
        w = {'main': not out, 'branch': None, 'locked': False}
        for l in block.splitlines():
            k, _, v = l.partition(' ')
            if k == 'worktree':
                w['path'] = v
            elif k == 'branch':
                w['branch'] = v[11:]
            elif k == 'locked':
                w['locked'] = True
        if 'path' in w:
            out.append(w)
    return out


def build_dir(p):
    """Cargo's output folder, and only that: it is next to a Cargo.toml or carries cargo's own marker."""
    return os.path.basename(p) == 'target' and (os.path.exists(p + '/CACHEDIR.TAG') or os.path.exists(os.path.dirname(p) + '/Cargo.toml'))


def rebuildable(p):
    b = os.path.basename(p)
    return b in REBUILD or b.endswith(('.pyc', '.tsbuildinfo')) or build_dir(p)


def files_under(p):
    """Every file at or below p that could not be made again. Links are listed, never followed."""
    if rebuildable(p) and not os.path.islink(p):
        return
    if os.path.islink(p) or not os.path.isdir(p):
        if os.path.lexists(p):
            yield p
        return
    for e in os.scandir(p):
        yield from files_under(e.path)


def status(path):
    """[(code, relative path)] for everything git sees as different, untracked or ignored."""
    parts, out = git(path, 'status', '--porcelain', '-z', '--ignored', ok=True).split('\0'), []
    i = 0
    while i < len(parts):
        if parts[i]:
            out.append((parts[i][:2], parts[i][3:].rstrip('/')))
            i += parts[i][0] in 'RC'
        i += 1
    return out


def token(path, st):
    head = git(path, 'rev-parse', 'HEAD').strip()
    return hashlib.sha1((head + repr(sorted(st))).encode()).hexdigest()[:16]


def base(repo):
    for b in ('master', 'main'):
        r = [x for x in ('origin/' + b, b) if git(repo, 'rev-parse', '-q', '--verify', x).strip()]
        if r:
            return b, r
    return 'master', []


def unmerged(path, bases):
    """Commits here whose change is in neither GitHub's main branch nor the local one."""
    left = None
    for b in bases:
        new = {l[2:].split(' ')[0] for l in git(path, 'cherry', b, 'HEAD').splitlines() if l[0] == '+'}
        left = new if left is None else left & new
    left = left or set()
    only = set(git(path, 'rev-list', 'HEAD', '--not', '--remotes').split()) & left
    log = [l.split('\t', 1) for l in git(path, 'log', '--format=%H%x09%s', *('^' + b for b in bases), 'HEAD').splitlines()] if left else []
    return [{'s': s[:140], 'local': h in only} for h, s in log if h in left]


def mentions(paths):
    """One pattern that finds any of these folders, but not a longer name that starts the same."""
    return re.compile('(' + '|'.join(re.escape(p) for p in sorted(paths, key=len, reverse=True)) + r')(?![\w.-])')


def users(paths):
    """{path: [what depends on it]}: running programs, startup services, links and config from outside it."""
    out, pat = {p: {} for p in paths}, mentions(paths)
    def add(p, kind, text):
        out[p].setdefault(kind, set()).add(text)
    pid = name = ''
    for l in run('lsof', '-w', '-n', '-P', '-u', str(os.getuid()), '-Fpcn', timeout=40).stdout.splitlines():
        if l[0] == 'p':
            pid = l[1:]
        elif l[0] == 'c':
            name = l[1:]
        elif l[0] == 'n' and pid != str(os.getpid()):
            m = pat.match(l[1:])
            if m and name not in ('mds', 'mdworker', 'git', 'du', 'lsof', 'fseventsd'):
                add(m[1], 'agent' if name.startswith('claude') else 'shell' if name in ('zsh', 'bash', 'fish') else 'program', name)
    procs = {f[0]: f[1:] for l in run('ps', '-axo', 'pid=,ppid=,command=').stdout.splitlines() if len(f := l.split(None, 2)) == 3}
    me, own = str(os.getpid()), set()                    # this command and whatever started it name the folder without using it
    while me in procs and me not in own:
        own.add(me)
        me = procs[me][0]
    for i, (_, l) in procs.items():
        for p in pat.findall(l) if i not in own else ():
            if not re.match(r'\S*(git|du|grep|rg|lsof|zsh|bash|claude)\b', l):
                add(p, 'program', os.path.basename(l.split()[0]))
    texts = glob.glob(HOME + '/Library/LaunchAgents/*') + glob.glob(HOME + '/src/wt/serve*/*.toml') + glob.glob(HOME + '/.claude/skills/**/*.md', recursive=True) \
        + glob.glob(HOME + '/src/ict-strategies/tools/*.py') + glob.glob(HOME + '/.local/bin/*')
    for f in texts:
        try:
            if os.path.getsize(f) < 500_000:
                s = open(f, errors='replace').read()
                for p in set(pat.findall(s)) | {HOME + x[1:] for x in set(mentions([short(p) for p in paths]).findall(s))}:
                    if not f.startswith(p + '/'):
                        add(p, 'service' if '/LaunchAgents/' in f else 'config', re.sub(r'^local\.|\.plist.*$', '', os.path.basename(f)))
        except (OSError, KeyError):
            pass
    try:
        for p in set(pat.findall(json.dumps(json.load(urllib.request.urlopen('http://127.0.0.1:8790/config', timeout=2))))):
            add(p, 'config', 'backtest job server')
    except Exception:
        pass
    prune = ['(', *' -o '.join('-name ' + n for n in ('node_modules', '.venv', '.git', 'target')).split(), ')', '-prune']
    for l in run('find', HOME + '/src', HOME + '/docs', HOME + '/.local/bin', '-maxdepth', '5', *prune, '-o', '-type', 'l', '-print', timeout=40).stdout.splitlines():
        m = pat.match(os.path.normpath(os.path.join(os.path.dirname(l), os.readlink(l)))) if os.path.islink(l) else None
        if m and not l.startswith(m[1] + '/'):
            add(m[1], 'link', short(l))
    return {p: {k: sorted(v) for k, v in d.items()} for p, d in out.items()}


SAYS = {'agent': 'An agent is open in it', 'shell': 'A terminal is open in it', 'program': 'Running from it', 'service': 'Started at login from it',
        'config': 'Named in', 'link': 'Linked from'}


def holds(u, w):
    out = ['Locked in git'] if w['locked'] else []
    for k, says in SAYS.items():
        if k in u and not (k == 'shell' and 'agent' in u):
            out.append(says if k in ('agent', 'shell') else '%s: %s' % (says, ', '.join(u[k][:3])))
    g = git(w['path'], 'rev-parse', '--path-format=absolute', '--git-dir').strip()
    if any(os.path.exists(g + '/' + x) for x in ('MERGE_HEAD', 'rebase-merge', 'rebase-apply', 'CHERRY_PICK_HEAD')):
        out.append('A merge or rebase is half done')
    return out


def leftovers(repo, path, st, exact=False):
    """Ignored files that could not be made again, split into (own, copies of the main checkout's file).
    The list goes by size alone for files over 1 MB. Closing compares every byte."""
    own, copy = [], []
    for code, rel in st:
        if code != '!!':
            continue
        for f in files_under(os.path.join(path, rel)):
            r = os.path.relpath(f, path)
            m = os.path.join(repo, r)
            if os.path.islink(f):
                copy.append(r)                            # the link goes, what it points at stays
            elif os.path.isfile(m) and os.path.getsize(m) == os.path.getsize(f) and (not exact and os.path.getsize(f) > 1_000_000 or filecmp.cmp(f, m, shallow=False)):
                copy.append(r)
            else:
                own.append(r)
    return own, copy


def look(repo, w, used, old=None):
    """Everything about one worktree. With old, its last entry, the slow parts (size, ignored files, what uses it) are taken from there."""
    path, (bname, bases) = w['path'], base(repo)
    st = status(path)
    mine = [(c, r) for c, r in st if c != '!!']
    gone = [r for c, r in mine if c.strip() == 'D']        # a deleted file is still in git, so nothing would be lost
    edits = [{'c': 'new' if c == '??' else 'changed', 'f': r} for c, r in mine if c.strip() != 'D']
    own, _ = ([], []) if w['main'] or old else leftovers(repo, path, st)
    size = lambda r: os.lstat(os.path.join(path, r)).st_size
    g = git(path, 'rev-parse', '--path-format=absolute', '--git-dir').strip()
    times = [int(git(path, 'log', '-1', '--format=%ct').strip() or 0)]
    for f in [g + '/logs/HEAD'] + [os.path.join(path, e['f']) for e in edits[:200]]:
        try:
            times.append(os.path.getmtime(f))
        except OSError:
            pass
    du = [old['kb']] if old else run('du', '-sk', path).stdout.split()
    new = {'path': short(path), 'repo': os.path.basename(repo), 'root': short(repo), 'name': os.path.basename(path), 'branch': w['branch'], 'main': w['main'], 'base': bname,
            'kb': int(du[0]) if du else 0, 'edits': edits[:60], 'nedits': len(edits), 'gone': len(gone), 'commits': (c := unmerged(path, bases) if w['branch'] != bname or not w['main'] else [])[:60],
            'ncommits': len(c), 'nlocal': sum(x['local'] for x in c), 'own': own[:40], 'nown': len(own), 'ownkb': sum(map(size, own)) // 1024,
            'holds': [] if w['main'] else holds(used.get(path, {}), w), 'at': max(times), 'token': token(path, st), 'git': g}
    if old:
        new.update({k: old[k] for k in ('own', 'nown', 'ownkb', 'holds', 'agent', 'agentAt')})
        new['state'] = state_of(new)
    return new


def state_of(t):
    # work first: a folder in use can still hold work that never reached master
    return 'main' if t['main'] else 'work' if t['nedits'] or t['ncommits'] else 'use' if t['holds'] else 'new' if time.time() - max(t['at'], t['agentAt']) < DAY else 'done'


# ---- which agent worked in a folder: read from the tool calls and folders in the transcripts
seen_lock = threading.Lock()


def who(paths):
    """{path: [session, time]} of the last agent that really worked there (three or more steps in it)."""
    with seen_lock:
        try:
            c = json.load(open(SEEN))
        except (OSError, ValueError):
            c = {'files': {}, 'hits': {}}
        pat = re.compile(rb'(?:/Users/[\w.-]+|~)(/src/[\w./-]+|/docs/[\w./-]+)')
        known = {p[len(HOME):].encode(): p for p in paths}
        for f in glob.glob(LOGS + '/*/*.jsonl') + glob.glob(LOGS + '/*/*/subagents/*.jsonl'):
            try:
                s = os.stat(f)
            except OSError:
                continue
            at = c['files'].get(f, 0)
            if s.st_mtime < time.time() - 60 * DAY or s.st_size <= at:
                continue
            sid = os.path.basename(os.path.dirname(os.path.dirname(f))) if '/subagents/' in f else os.path.basename(f)[:-6]
            with open(f, 'rb') as h:
                h.seek(at)
                for line in h:
                    if not line.endswith(b'\n'):
                        break
                    at += len(line)
                    if b'"tool_use"' not in line or len(line) > 400_000:
                        continue
                    hit = set()
                    for m in pat.findall(line):
                        parts = m.split(b'/')
                        hit |= {p for n in range(3, 7) if (p := b'/'.join(parts[:n])) in known}
                    if hit:
                        t = re.search(rb'"timestamp":"([^"]+)"', line)
                        for p in hit:
                            r = c['hits'].setdefault(known[p], {}).setdefault(sid, [0, ''])
                            r[0] += 1
                            r[1] = max(r[1], t[1].decode() if t else '')
            c['files'][f] = at
            time.sleep(0)
        json.dump(c, open(SEEN + '.new', 'w'))
        os.replace(SEEN + '.new', SEEN)
    from datetime import datetime
    out = {}
    for p in paths:
        l = [(r[1], s) for s, r in c['hits'].get(p, {}).items() if r[0] >= 3 and r[1]]
        if l:
            t, s = max(l)
            out[p] = [s, datetime.fromisoformat(t.replace('Z', '+00:00')).timestamp()]
    return out


# ---- the list the game shows
found = {'at': 0, 'trees': [], 'busy': False}
gate, closing = threading.Lock(), threading.Lock()


def scan():
    todo = [(r, w) for r in repos() for w in listed(r) if os.path.isdir(w['path'])]
    paths = [w['path'] for _, w in todo if not w['main']]
    used = users(paths) if paths else {}
    def one(x):
        try:
            return look(x[0], x[1], used)
        except Exception as e:                           # one broken folder must not hide the rest, and cannot be closed
            return {'path': short(x[1]['path']), 'repo': os.path.basename(x[0]), 'root': short(x[0]), 'name': os.path.basename(x[1]['path']), 'branch': x[1]['branch'], 'main': x[1]['main'], 'base': 'master', 'kb': 0,
                    'edits': [], 'nedits': 0, 'gone': 0, 'commits': [], 'ncommits': 0, 'nlocal': 0, 'own': [], 'nown': 0, 'ownkb': 0, 'holds': ['Could not be read: ' + str(e)[:120]], 'at': 0, 'token': '', 'git': ''}
    with ThreadPoolExecutor(6) as ex:
        out = list(ex.map(one, todo))
    last = who([w['path'] for _, w in todo])
    for t in out:
        a = last.get(HOME + t['path'][1:] if t['path'][0] == '~' else t['path'])
        t['agent'], t['agentAt'] = (a[0], a[1]) if a else (None, 0)
        t['state'] = state_of(t)
    return out


def refresh(wait=False, older=600):
    """Rescan in the background when the list is older than this many seconds."""
    def go():
        try:
            t = scan()
            found.update(at=time.time(), trees=t, error=None)
        except Exception as e:
            found.update(at=time.time(), error=str(e)[:200])
        finally:
            found['busy'] = False
    with gate:
        if found['busy'] or time.time() - found['at'] < older:
            return
        found['busy'] = True
    go() if wait else threading.Thread(target=go, daemon=True).start()


# ---- what changes between scans: new commits, and the worktrees agents are in right now
marks, again, commits = {}, {}, []           # size of each HEAD log; when a worktree was last read again; commits just made


def reread(paths):
    """Read these worktrees again without the slow parts, and put them in the list."""
    for p in paths:
        old = next((t for t in found['trees'] if t['path'] == p), None)
        if not old or not old['token']:
            continue
        full = HOME + p[1:] if p[0] == '~' else p
        root = HOME + old['root'][1:] if old['root'][0] == '~' else old['root']
        try:
            w = next(w for w in listed(root) if w['path'] == full)
            new = look(root, w, {}, old)
        except (StopIteration, OSError, RuntimeError):
            continue                         # closed or half gone: the next scan settles it
        found['trees'] = [new if t is old else t for t in found['trees']]


def pulse(active=()):
    """Cheap enough for every poll: one stat for each worktree. Returns the commits made in the last minute, newest last."""
    now = time.time()
    todo = {p for p in active if now - again.get(p, 0) > 20}
    for t in found['trees']:
        log = t.get('git') and t['git'] + '/logs/HEAD'
        try:
            size = os.path.getsize(log) if log else 0
        except OSError:
            continue
        was, marks[t['path']] = marks.get(t['path']), size
        if was is None or size <= was:
            continue
        with open(log, 'rb') as h:
            h.seek(was)
            for l in h.read(200_000).decode('utf-8', 'replace').splitlines():
                m = re.match(r'[0-9a-f]{40} ([0-9a-f]{40}) .* (\d{10}) \S+\t(?:commit|commit \(initial\)|cherry-pick): (.*)', l)
                if m and now - int(m[2]) < 60:
                    commits.append({'id': m[1], 'at': int(m[2]), 's': m[3][:120], 'path': t['path'], 'main': t['main'], 'repo': t['repo']})
        todo.add(t['path'])
    commits[:] = [c for c in commits if now - c['at'] < 60]
    added = {r: os.path.getmtime(d) for r in {t['root'] for t in found['trees']} if os.path.isdir(d := (HOME + r[1:] if r[0] == '~' else r) + '/.git/worktrees')}
    if any(m > found['at'] for m in added.values()) and now - found['at'] > 30:
        refresh(older=0)                     # a worktree was opened or closed somewhere else
    if todo:
        again.update({p: now for p in todo})
        threading.Thread(target=reread, args=(todo,), daemon=True).start()
    return list(commits)


def story(t):
    """What a worktree was for, from git: the commits made in it, the files they touched, and any handoff notes."""
    p = HOME + t['path'][1:] if t['path'][0] == '~' else t['path']
    made, start = [], None
    for l in git(p, 'log', '-g', '--format=%H%x09%ct%x09%gs%x09%s', 'HEAD').splitlines():
        h, at, how, s = (l.split('\t', 3) + [''] * 3)[:4]
        if re.match(r'(commit|cherry-pick|rebase.*\((pick|reword|squash|fixup)\))', how) and s not in [m['s'] for m in made]:
            made.append({'h': h, 'at': int(at), 's': s[:160]})
    here = bool(made)
    if not made:                                     # the folder's history is gone or empty: the newest commits on its branch
        for l in git(p, 'log', '-6', '--no-merges', '--format=%H%x09%ct%x09%s').splitlines():
            h, at, s = l.split('\t', 2)
            made.append({'h': h, 'at': int(at), 's': s[:160]})
    for m in made[:12]:
        m['b'] = re.sub(r'\n(Co-Authored-By|Claude-Session|Signed-off-by):.*', '', '\n' + git(p, 'show', '-s', '--format=%b', m['h'])).strip()[:700]
    files = {}
    for m in made[:25]:
        for f in git(p, 'show', '--format=', '--name-only', m['h']).split('\n'):
            if f:
                files[f] = files.get(f, 0) + 1
    notes = []
    for f in sorted({e['f'] for e in t['edits']} | set(files)):
        if re.search(r'(^|/)(HANDOFF|PLAN|NOTES)[^/]*\.md$', f) and os.path.isfile(p + '/' + f):
            notes.append({'f': f, 's': open(p + '/' + f, errors='replace').read(1500)})
    return {'made': made[:25], 'nmade': len(made), 'here': here, 'files': sorted(files, key=lambda f: -files[f])[:14], 'nfiles': len(files), 'notes': notes[:3]}


def sessions(path):
    """The agents that worked in it most, newest first: [session, steps, last time]."""
    try:
        h = json.load(open(SEEN))['hits'].get(HOME + path[1:] if path[0] == '~' else path, {})
    except (OSError, ValueError):
        return []
    top = sorted(((s, n, at) for s, (n, at) in h.items() if n >= 3), key=lambda x: -x[1])[:4]
    return sorted(top, key=lambda x: x[2], reverse=True)


hits = [None, {}]


def worked(sid):
    """The worktrees one agent worked in, most steps first: [path]."""
    try:
        m = os.stat(SEEN).st_mtime_ns
        if hits[0] != m:
            hits[:] = [m, json.load(open(SEEN))['hits']]
    except (OSError, ValueError, KeyError):
        pass
    n = {short(p): h[sid][0] for p, h in hits[1].items() if sid in h}
    return sorted((p for p in n if n[p] >= 3), key=lambda p: -n[p])


def kept():
    out = []
    for d in sorted(glob.glob(KEPT + '/*/'), reverse=True):
        kb = run('du', '-sk', d).stdout.split()
        out.append({'path': short(d.rstrip('/')), 'kb': int(kb[0]) if kb else 0})
    return out


def close(path, tok, working=()):
    """Close one worktree. Everything is checked again here; the page's word is not taken for anything."""
    path = HOME + path[1:] if path.startswith('~') else path
    with closing:
        hit = [(r, w) for r in repos() for w in listed(r) if w['path'] == path and not w['main']]
        if not hit:
            raise ValueError('That is not a worktree that can be closed.')
        repo, w = hit[0]
        st = status(path)
        if token(path, st) != tok:
            raise ValueError('It changed since you looked. The list has been read again.')
        why = holds(users([path])[path], w)
        a = who([path]).get(path)
        if a and a[0] in working:
            why.append('An agent is working in it now')
        if why:
            raise ValueError('Cannot close yet. ' + '. '.join(why) + '.')
        head = git(path, 'rev-parse', 'HEAD', ok=True).strip()
        note = None
        if not w['branch'] and not git(repo, 'for-each-ref', '--contains', head, '--count=1').strip():
            note = 'kept/' + os.path.basename(path)       # commits on no branch would be lost, so give them one
            git(repo, 'branch', note, head, ok=True)
        # 1. put everything git does not have into kept/
        dest = os.path.join(KEPT, os.path.basename(path) + time.strftime('-%Y-%m-%d-%H%M%S'))
        own, copies = leftovers(repo, path, st, exact=True)
        moves = list(own)
        edited = [r for c, r in st if c not in ('!!', '??') and c.strip() != 'D']
        for c, r in st:
            if c == '??':
                moves += [os.path.relpath(f, path) for f in files_under(os.path.join(path, r))]
        if moves or edited:
            os.makedirs(dest)
            json.dump({'repo': short(repo), 'worktree': short(path), 'branch': w['branch'] or note, 'commit': head}, open(dest + '/FROM.json', 'w'), indent=1)
            if edited:
                for name, args in (('changes.patch', ('HEAD',)), ('staged.patch', ('--cached',))):
                    r = subprocess.run(['git', '-C', path, 'diff', '--binary', *args], capture_output=True, env=ENV)
                    if r.returncode:
                        raise RuntimeError('Could not save the changes, so nothing was closed.')
                    if r.stdout:
                        open(os.path.join(dest, name), 'wb').write(r.stdout)
            for r in edited + moves:
                f, to = os.path.join(path, r), os.path.join(dest, 'files', r)
                if not os.path.lexists(f):
                    continue
                os.makedirs(os.path.dirname(to), exist_ok=True)
                (shutil.copy2 if r in edited else shutil.move)(f, to, **({'follow_symlinks': False} if r in edited else {}))
        # 2. look once more: only build output, checked copies and saved edits may remain
        ok = set(copies) | set(edited)
        for c, r in status(path):
            if c.strip() != 'D':
                for f in files_under(os.path.join(path, r)):
                    if os.path.relpath(f, path) not in ok:
                        raise RuntimeError('Something new appeared in it (%s), so it was not removed. Saved files are in %s.' % (os.path.relpath(f, path), short(dest)))
        # 3. remove the folder. The branch stays.
        kb = run('du', '-sk', path).stdout.split()
        r = subprocess.run(['git', '-C', repo, 'worktree', 'remove', '--force', path], capture_output=True, text=True, timeout=300)
        if r.returncode:
            raise RuntimeError(r.stderr.strip()[:300])
        p = short(path)
        found['trees'] = [t for t in found['trees'] if t['path'] != p]
        return {'kept': short(dest) if moves or edited else None, 'branch': w['branch'] or note, 'kb': int(kb[0]) if kb else 0}


if __name__ == '__main__':
    import sys
    if len(sys.argv) != 3 or sys.argv[1] != 'close':
        sys.exit('usage: python3 trees.py close <worktree folder>   keeps the branch, and moves files git does not have into ' + short(KEPT))
    p = os.path.realpath(os.path.expanduser(sys.argv[2]))
    try:
        r = close(p, token(p, status(p)))
        print('Closed. Branch kept: %s. Files kept: %s.' % (r['branch'] or 'none needed', r['kept'] or 'none needed'))
    except (ValueError, RuntimeError) as e:
        sys.exit('Not closed. ' + str(e))
