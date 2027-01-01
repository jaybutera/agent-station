"""Your own ship, and the cargo convoys it raids: the second way to earn credits.

The page flies the raid and reports how it ended. The server decides which convoys are in reach, what a crate is worth and how long until the next one,
and checks the report. Kept in defense.json together with the rest of the money.
"""
import random, uuid
import defense
from defense import HOUR, load, lock, purse, save

PRICE = 300                                                    # credits, about one medium contract
FULL, FIT, MEND = 100, 30, 20                                  # a whole hull; the least it flies with; what one commit mends. One credit mends one point
LIMIT = 15 * 60                                                # a raid that no page ended by then is over, and went badly
# what a convoy has, and how long until the next of its kind passes. A page cannot bring home more than `crates`
CONVOYS = {'light': {'crates': 6, 'each': 15, 'turrets': 3, 'escorts': 0, 'heavy': 0, 'gap': 2 * HOUR},
           'guarded': {'crates': 10, 'each': 25, 'turrets': 6, 'escorts': 3, 'heavy': 0, 'gap': 5 * HOUR},
           'armed': {'crates': 14, 'each': 45, 'turrets': 9, 'escorts': 4, 'heavy': 1, 'gap': 12 * HOUR}}


def over(d, now, crates, hull, lost, killed):
    """Write down how a raid ended. Nothing is brought home by a ship that was shot down."""
    r, s = d['run'], d['ship']
    c = CONVOYS[r['kind']]
    s['hull'] = 0 if lost else max(1, min(s['hull'], hull))
    got = 0 if lost else max(0, min(c['crates'], crates)) * c['each']
    d['won'] += got
    d['runs'] = [{'at': now, 'kind': r['kind'], 'crates': got // c['each'], 'got': got, 'lost': lost, 'hull': s['hull'], 'killed': max(0, min(c['turrets'] + c['escorts'] + c['heavy'], killed))}] + d['runs'][:19]
    d['run'], d['next'] = None, max(d['next'], now + 5 * 60)   # nobody attacks the moment you are back


def tick(now):
    with lock:
        d = load()
        if d['run'] and now > d['run']['at'] + LIMIT:
            over(d, now, 0, d['ship']['hull'] - 30, False, 0)
            save(d)


def view(now):
    d = load()
    r = d['run']
    return {'ship': d['ship'], 'price': PRICE, 'fit': FIT, 'mend': MEND, 'log': d['runs'], 'run': r and {k: r[k] for k in ('id', 'kind', 'page')},
            'convoys': {k: {**{x: c[x] for x in ('crates', 'each', 'turrets', 'escorts', 'heavy')}, 'in': max(0, d['passing'].get(k, 0) - now)} for k, c in CONVOYS.items()}}


def mend():
    """A commit at any station mends the hull a little for free, so there is always a way to fly again without money."""
    with lock:
        d = load()
        if d['ship'] and not d['run'] and d['ship']['hull'] < FULL:
            d['ship']['hull'] = min(FULL, d['ship']['hull'] + MEND)
            save(d)


def act(x, station, now, earned):
    """Buy the ship, repair it, take it out, or say how a raid ended. Returns what went wrong, or None."""
    with lock:
        d, do, page = load(), x.get('do'), str(x.get('page') or '')[:40]
        s, r, wallet = d['ship'], d['run'], purse(d, earned)
        if do == 'over':
            n, hull, kills = (v if type(v) is int else 0 for v in (x.get('crates'), x.get('hull'), x.get('killed')))
            if not r or r['id'] != x.get('id') or r['page'] != page:
                return 'That raid is over.'
            over(d, now, n if now - r['at'] >= 15 else 0, hull, x.get('lost') is True, kills)
        elif r:
            return 'Your ship is out.'
        elif do == 'buy':
            if s:
                return 'You have a ship already.'
            if PRICE > wallet:
                return 'That costs %d cr and you have %d cr.' % (PRICE, wallet)
            d['ship'] = {'station': station, 'hull': FULL}
            d['spent'] += PRICE
        elif not s:
            return 'You have no ship.'
        elif do == 'repair':
            n = min(FULL - s['hull'], wallet)
            if s['hull'] >= FULL:
                return 'Nothing is damaged.'
            if n <= 0:
                return 'You have no credits. Every commit mends the hull by %d%% for free.' % MEND
            s['hull'] += n
            d['spent'] += n
        elif do == 'launch':
            k = x.get('kind')
            if k not in CONVOYS or not page:
                return 'No such convoy'
            if s['station'] != station:
                return 'Your ship is at %s.' % s['station']
            if d['raid']:
                return 'Not while raiders are about.'
            if s['hull'] < FIT:
                return 'The hull is at %d%%. It needs %d%% to fly.' % (s['hull'], FIT)
            if d['passing'].get(k, 0) > now:
                return 'That convoy is gone.'
            d['run'] = {'id': uuid.uuid4().hex[:12], 'kind': k, 'page': page, 'at': now}
            d['passing'][k] = now + CONVOYS[k]['gap'] * random.uniform(.8, 1.2)
        else:
            return 'Unknown action'
        save(d)
