"""Defences: what you bought for each station, the raids on it, and what they broke. Paid for with the credits that contracts brought in.

The page flies the raid and reports how it ended. The server decides when one comes and how strong it is, keeps the money, and checks the report.
A raid that no page fought to the end is settled here from the guns that stood there, so closing the page is no way out.
Everything is kept in defense.json, which is not in git.
"""
import json, os, random, threading, uuid

HERE = os.path.dirname(os.path.abspath(__file__))
FILE = os.path.join(HERE, 'defense.json')
HOUR = 3600
ITEMS = {'rapid': 200, 'rail': 400, 'shield': 500}             # credits. A small contract pays 100, a medium one 300, a large one 800
MOUNTS = 6                                                     # places on a station where one of these can stand
FIX, WORST = 50, 3                                             # credits to repair one level of damage, or one gun; how badly a part can be damaged
PARTS = {'': ('core', 'ring', 'read', 'write', 'run', 'ask', 'cut', 'done', 'pad'), 'research': ('towers', 'yard', 'cargo', 'hangar'), 'youtube': ('works',), 'market': ('works',)}
GAP = (2 * HOUR, 6 * HOUR)                                     # the time from one raid to the next
AWAY = 10 * 60                                                 # no page for this long means you were gone
WARN, FIGHT = 60, 5 * 60                                       # seconds of warning, and how long a page gets to fight it out
lock = threading.RLock()


def load():
    try:
        with open(FILE) as f:
            d = json.load(f)
    except (OSError, ValueError):
        d = {}
    return {'items': {}, 'damage': {}, 'spent': 0, 'raid': None, 'next': 0, 'seen': 0, 'ease': 3, 'log': [],
            'won': 0, 'ship': None, 'slip': None, 'run': None, 'passing': {}, 'runs': [], **d}     # the second line belongs to convoy.py


def save(d):
    with open(FILE + '.tmp', 'w') as f:
        json.dump(d, f, indent=1)
    os.replace(FILE + '.tmp', FILE)


def purse(d, earned):
    """The wallet: what contracts ever paid and what your ship brought home, without what was spent."""
    return max(0, earned + d['won'] - d['spent'])


def slip(d, station):
    return bool(station) and station == (d['slip'] or (d['ship'] or {}).get('station'))


def parts(kind, slip=False):
    """The buildings of a station. `slip` is the one your own ship stands on, where it has one."""
    return PARTS[''] + PARTS.get(kind, ()) + (('slip',) if slip else ())


def size(kind, ease=0, slip=False):
    """How many small and heavy raiders come: they follow how large the station is, one for every two buildings, and a heavy one counts for three.
    Anything that can be added to a station later belongs in `parts`, and counts here by itself.
    `ease` goes up after a raid that went badly and down after one that went well. It starts
    at its highest, so the first raids are small."""
    threat = max(2, len(parts(kind, slip)) // 2 - ease)
    heavy = threat // 6
    return threat - 3 * heavy, heavy


def raid_on(d, station, kind, now, earned):
    own = slip(d, station)
    small, heavy = size(kind, d['ease'], own)
    wallet = purse(d, earned)
    d['raid'] = {'id': uuid.uuid4().hex[:12], 'station': station, 'kind': kind, 'slip': own, 'at': now + WARN, 'small': small, 'heavy': heavy, 'page': None,
                 'loot': int(min(200, wallet * .2) // 10 * 10)}


def finish(d, now, damage, guns, stolen, killed):
    """Write down how a raid ended. Only what can be true is taken over from a report."""
    r = d['raid']
    here, items = d['damage'].setdefault(r['station'], {}), d['items'].get(r['station'], [])
    hurt = 0
    for p in parts(r['kind'], r.get('slip')):
        n = damage.get(p, 0)
        n = max(0, min(WORST - here.get(p, 0), n)) if type(n) is int else 0
        if n:
            here[p] = here.get(p, 0) + n
            hurt += n
    out = [i for i in items if i['id'] in guns and not i.get('out')]
    for i in out:
        i['out'] = True
    lost = r['loot'] if stolen else 0
    d['spent'] += lost
    d['ease'] = min(3, d['ease'] + 1) if lost or out or hurt >= 6 else max(0, d['ease'] - 1) if hurt <= 2 else d['ease']
    d['log'] = [{'at': now, 'station': r['station'], 'came': r['small'] + r['heavy'], 'killed': max(0, min(r['small'] + r['heavy'], killed)), 'hurt': hurt, 'guns': len(out), 'lost': lost}] + d['log'][:19]
    d['raid'], d['next'] = None, now + random.uniform(*GAP)


def settle(d, now):
    """A raid nobody fought out on a page: each gun stops what it would stop on an average raid."""
    r, dice = d['raid'], random.Random(d['raid']['id'])
    kinds = [i['kind'] for i in d['items'].get(r['station'], []) if not i.get('out')]
    threat = r['small'] + 3 * r['heavy']
    stopped = min(threat, 2 * kinds.count('rapid') + 3 * kinds.count('rail'))
    left, damage = threat - stopped, {}
    for _ in range(max(0, min(12, 2 * left) - 3 * kinds.count('shield'))):
        p = dice.choice(parts(r['kind'], r.get('slip')))
        damage[p] = damage.get(p, 0) + 1
    finish(d, now, damage, [], left > 0, int((r['small'] + r['heavy']) * stopped / threat))


def tick(now, station, kind, earned):
    """Called whenever a page asks how things stand. `station` is the one it shows: raiders go where you are looking.
    Coming back after a while away never puts you straight into a raid."""
    with lock:
        d = load()
        was = json.dumps(d)
        if not d['next']:
            d['next'] = now + random.uniform(*GAP)
        if now - d['seen'] > AWAY:
            d['next'] = max(d['next'], now + random.uniform(5 * 60, 20 * 60))
        if now - d['seen'] > 60:                     # often enough to know that you are here, without writing the file at every poll
            d['seen'] = now
        if d['raid']:
            if now > d['raid']['at'] + FIGHT:
                settle(d, now)
        elif now >= d['next'] and station and not d['run']:      # never while you are out on a raid of your own
            raid_on(d, station, kind, now, earned)
        if json.dumps(d) != was:
            save(d)
        return d


def view(d, now, earned):
    r = d['raid']
    return {'items': d['items'], 'damage': d['damage'], 'log': d['log'], 'prices': ITEMS, 'fix': FIX, 'mounts': MOUNTS, 'wallet': purse(d, earned),
            'raid': r and {**{k: r[k] for k in ('id', 'station', 'small', 'heavy', 'loot', 'page')}, 'in': r['at'] - now}}


def bill(d, station):
    return FIX * (sum(d['damage'].get(station, {}).values()) + sum(bool(i.get('out')) for i in d['items'].get(station, [])))


def patch(station):
    """A commit to one of a station's repos repairs one level of damage there for free, the worst first. Returns the part."""
    with lock:
        d = load()
        here = d['damage'].get(station) or {}
        if not here or d['raid'] and d['raid']['station'] == station:
            return None
        p = max(here, key=here.get)
        here[p] -= 1
        if not here[p]:
            del here[p]
        save(d)
        return p


def act(x, station, kind, now, earned):
    """Buy, take down, repair, or lure raiders. Returns what went wrong, or None."""
    with lock:
        d = load()
        do, items, wallet = x.get('do'), d['items'].setdefault(station, []), purse(d, earned)
        if d['raid'] and d['raid']['station'] == station and do != 'buy':
            return 'Not while raiders are here.'
        if do == 'buy':
            k, m, taken = x.get('kind'), x.get('mount'), {i['mount'] for i in items}
            if k not in ITEMS:
                return 'No such item'
            free = [i for i in range(MOUNTS) if i not in taken]
            if not free:
                return 'Every place is taken. Take something down first.'
            if ITEMS[k] > wallet:
                return 'That costs %d cr and you have %d cr. Contracts pay credits.' % (ITEMS[k], wallet)
            items.append({'id': uuid.uuid4().hex[:12], 'kind': k, 'mount': m if type(m) is int and m in free else free[0]})
            d['spent'] += ITEMS[k]
        elif do == 'scrap':
            i = next((i for i in items if i['id'] == x.get('id')), None)
            if not i:
                return 'That is gone already.'
            items.remove(i)
            d['spent'] -= 0 if i.get('out') else ITEMS[i['kind']] // 2
        elif do == 'repair':                         # as much as the money covers: guns first, then the worst damage
            here, had = d['damage'].setdefault(station, {}), wallet
            if not bill(d, station):
                return 'Nothing is damaged.'
            while wallet >= FIX and bill(d, station):
                broken = next((i for i in items if i.get('out')), None)
                if broken:
                    del broken['out']
                else:
                    p = max(here, key=here.get)
                    here[p] -= 1
                    if not here[p]:
                        del here[p]
                wallet -= FIX
            if wallet == had:
                return 'One repair costs %d cr and you have %d cr.' % (FIX, wallet)
            d['spent'] += had - wallet
        elif do == 'lure':
            if d['raid']:
                return 'Raiders are already on their way.'
            if d['run']:
                return 'Not while your ship is out.'
            raid_on(d, station, kind, now, earned)
        else:
            return 'Unknown action'
        save(d)


def fight(x, now):
    """One page takes the raid on ('claim') and later says how it ended ('over'). Returns what went wrong, or None."""
    with lock:
        d, page = load(), str(x.get('page') or '')[:40]
        r = d['raid']
        if not r or r['id'] != x.get('id') or not page:
            return 'That raid is over.'
        if x.get('do') == 'claim':
            if now < r['at'] - 3:
                return 'They are not here yet.'
            if r['page'] not in (None, page):
                return 'The raid is being fought on another screen.'
            r['page'] = page
        elif x.get('do') == 'over' and r['page'] == page:
            dmg, guns, n = x.get('damage'), x.get('guns'), x.get('killed')
            finish(d, now, dmg if isinstance(dmg, dict) else {}, guns if isinstance(guns, list) else [], x.get('stolen') is True, n if type(n) is int else 0)
        else:
            return 'That is not your raid.'
        save(d)
