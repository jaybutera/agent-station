"""Contracts: your goals in the game, what a visiting client offers to pay for, and the proof that it was delivered.

A contract pays only on something this Mac can see: a branch whose commits reached master, or a backtest that finished with a result.
One that has no such proof is signed off by hand, and stays marked that way. Past its deadline a contract is missed and pays nothing.
Everything is kept in contracts.json, which is not in git.
"""
import json, os, re, subprocess, threading, uuid

HERE = os.path.dirname(os.path.abspath(__file__))
FILE = os.path.join(HERE, 'contracts.json')
DAY = 86400
PAY = {'small': 1, 'medium': 3, 'large': 8}      # hundreds of credits. Fixed for each size, so two runs of the client price the same work the same
BRANCH = re.compile(r'^[A-Za-z0-9][\w./-]{1,58}[A-Za-z0-9]$')
OFFER, TALK = 30 * 60, 10 * 60                   # an offer stands for half an hour, and for ten minutes after the client last answered you about it
lock = threading.RLock()


def load():
    try:
        with open(FILE) as f:
            d = json.load(f)
    except (OSError, ValueError):
        d = {}
    g = d.get('goals', '')
    if isinstance(g, dict):                       # goals were once written for each station
        g = '\n\n'.join(v for v in g.values() if v.strip())
    return {'goals': g, 'list': d.get('list', []), 'n': d.get('n', 0), 'visits': d.get('visits', {}), 'watch': d.get('watch', True)}


def save(d):
    with open(FILE + '.tmp', 'w') as f:
        json.dump(d, f, indent=1)
    os.replace(FILE + '.tmp', FILE)


def put(key, value):
    """Your goals in the game ('goals'), or whether the watcher may send clients ('watch')."""
    with lock:
        d = load()
        d[key] = value
        save(d)


def offer_from(x, repos):
    """One offer as the client wrote it, checked and cut to size. None if it is incomplete or names a proof that cannot be checked."""
    if not isinstance(x, dict) or not isinstance(x.get('proof'), dict):
        return None
    flat = lambda k, n, o=x: ' '.join(str(o.get(k) or '').split())[:n]
    e, title, brief = x['proof'], flat('title', 70), str(x.get('brief') or '').strip()[:3000]
    try:
        days = max(1, min(30, int(x.get('days'))))
    except (TypeError, ValueError):
        return None
    if e.get('kind') == 'merge':
        if e.get('repo') not in repos or not BRANCH.match(str(e.get('branch') or '')) or '..' in e['branch'] or e['branch'] in ('master', 'main'):
            return None
        proof = {'kind': 'merge', 'repo': e['repo'], 'branch': e['branch']}
    elif e.get('kind') == 'backtest':
        proof = {'kind': 'backtest', 'match': flat('match', 60, e)}
        if len(proof['match']) < 3:
            return None
    elif e.get('kind') == 'hand':
        proof = {'kind': 'hand', 'what': flat('what', 200, e)}
    else:
        return None
    if not title or not brief or x.get('size') not in PAY:
        return None
    return {'title': title, 'brief': brief, 'why': flat('why', 200), 'size': x['size'], 'pay': PAY[x['size']], 'days': days, 'proof': proof}


def docked(d, station):
    """A client stays at a station while it has an offer out or a contract open there."""
    return any(c['station'] == station and c['state'] in ('offered', 'open') for c in d['list'])


def offers(station, items, repos, now, why='', by='you'):
    """Put the client's new offers in place of the ones nobody accepted. A client that was not docked arrives: that is a new visit.
    `why` is the watcher's reason for sending it, `by` who called it. Returns how many offers were usable."""
    new = [o for o in (offer_from(x, repos) for x in (items if isinstance(items, list) else [])[:8]) if o]
    with lock:
        d = load()
        if new:
            n = d['visits'].get(station, {}).get('n', 0) + (not docked(d, station))
            d['visits'][station] = {'n': n, 'at': now, 'why': why[:300], 'by': by}
            d['list'] = [c for c in d['list'] if not (c['station'] == station and c['state'] == 'offered')]
            d['list'] += [{'id': uuid.uuid4().hex[:12], 'station': station, 'state': 'offered', 'offered': now, 'until': now + OFFER, 'agents': [], 'visit': n, **o} for o in new]
            save(d)
    return len(new)


def say(cid, who, text, now):
    """One line in the talk about an offer or an open contract, from 'you' or the 'client'. Returns the contract, or None if it is closed."""
    with lock:
        d = load()
        c = next((c for c in d['list'] if c['id'] == cid and c['state'] in ('offered', 'open')), None)
        if c and text.strip():
            c['talk'] = (c.get('talk') or [])[-39:] + [{'who': who, 's': text.strip()[:4000], 'at': now}]
            if c['state'] == 'offered':           # an offer you are talking about does not run out under you
                c['until'] = max(c.get('until', 0), now + TALK)
            save(d)
        return c


def revise(cid, x, repos):
    """The client changes an offer after you talked about it. Only an offer: the terms of an accepted contract stay as they were."""
    with lock:
        d = load()
        c = next((c for c in d['list'] if c['id'] == cid and c['state'] == 'offered'), None)
        new = c and isinstance(x, dict) and offer_from({**{k: c[k] for k in ('title', 'brief', 'why', 'size', 'days', 'proof')}, **x}, repos)
        if new:
            c.update(new)
            save(d)
        return bool(new)


def act(cid, do, now, base=None):
    """Accept or decline an offer, or sign an open contract off by hand. `base` is where master stood on acceptance. Returns what went wrong, or None."""
    with lock:
        d = load()
        c = next((c for c in d['list'] if c['id'] == cid), None)
        if not c:
            return 'That contract is gone.'
        if do in ('accept', 'decline') and (c['state'] != 'offered' or do == 'accept' and now > c.get('until', now)):
            return 'That offer is no longer open.'
        if do == 'accept':
            d['n'] += 1
            c.update(state='open', accepted=now, due=now + c['days'] * DAY, base=base, n=d['n'])
        elif do == 'decline':
            d['list'].remove(c)
        elif do == 'sign':
            if c['state'] != 'open':
                return 'Only an open contract can be signed off.'
            c.update(state='paid', done=now, by='hand', got='')
        else:
            return 'Unknown action'
        save(d)


def attach(cid, sid):
    """An agent started from a contract's brief works on it: its active minutes count as the contract's cost."""
    with lock:
        d = load()
        c = next((c for c in d['list'] if c['id'] == cid and c['state'] == 'open'), None)
        if c and sid not in c['agents']:
            c['agents'].append(sid)
            save(d)
        return bool(c)


def check(now, probe, spent=lambda c, end: 0):
    """Pay every open contract whose proof is there, and mark the ones past their deadline as missed. `probe` returns the proof in words, or None.
    An offer nobody took in time is withdrawn."""
    with lock:
        d, changed = load(), []
        gone = [c for c in d['list'] if c['state'] == 'offered' and now > c.setdefault('until', now + OFFER)]
        d['list'] = [c for c in d['list'] if c not in gone]
        for c in d['list']:
            if c['state'] != 'open':
                continue
            got = probe(c) if c['proof']['kind'] != 'hand' else None
            if got:
                c.update(state='paid', done=now, by='proof', got=got[:200])
            elif now > c['due']:
                c.update(state='missed', done=c['due'])
            else:
                continue
            c['minutes'] = spent(c, c['done'])
            changed.append(c)
        save(d)
        return changed


def master_of(path):
    """Where the main branch stands now, and its name."""
    for m in ('master', 'main'):
        r = subprocess.run(['git', '-C', path, 'rev-parse', '--verify', '-q', 'refs/heads/' + m], capture_output=True, text=True, timeout=8)
        if not r.returncode:
            return r.stdout.strip(), m
    return None, None


def merged(path, c):
    """The proof of a merge contract: the branch holds commits that were not in master when the contract was accepted, and every one of them is in master now.
    A branch that was rebased or cherry-picked across counts. One that was squashed into a single new commit does not look merged to git: sign that off by hand."""
    g = lambda *a: subprocess.run(['git', '-C', path, *a], capture_output=True, text=True, timeout=8)
    br, (_, main) = 'refs/heads/' + c['proof']['branch'], master_of(path)
    if not main or not c.get('base') or g('rev-parse', '--verify', '-q', br).returncode:
        return None
    new = int(g('rev-list', '--count', br, '^' + c['base']).stdout.strip() or 0)
    if not new:
        return None
    if int(g('rev-list', '--count', br, '^' + main).stdout.strip() or 1):
        marks = [l[0] for l in g('cherry', main, br).stdout.splitlines() if l]
        if not marks or '+' in marks:
            return None
    return '%d commit%s of %s %s in %s' % (new, '' if new == 1 else 's', c['proof']['branch'], 'is' if new == 1 else 'are', main)


def ran(jobs, c):
    """The proof of a backtest contract: a job that names the thing finished with a result after the contract was accepted."""
    want = c['proof']['match'].lower()
    for j in jobs:
        if j['finished'] > c['accepted'] and j.get('r') is not None and want in j['text'].lower():
            return 'backtest %s finished with %+.1f R' % (j['id'], j['r'])
    return None


def view(now, spent=lambda c, end: 0):
    """What the page shows: every offer and open contract, the latest forty that ended, and the wallet."""
    d = load()
    ended = sorted((c for c in d['list'] if c['state'] in ('paid', 'missed')), key=lambda c: -c['done'])
    out = [c for c in d['list'] if c['state'] in ('offered', 'open')] + ended[:40]
    for c in out:
        if c['state'] == 'open':
            c['minutes'] = spent(c, now)
    return {'wallet': sum(c['pay'] for c in ended if c['state'] == 'paid'), 'goals': d['goals'], 'watch': d['watch'], 'visits': d['visits'], 'list': out}
