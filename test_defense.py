"""python3 -B test_defense.py: credits buy defences, raids come and end, and a report from the page cannot claim what cannot be. Uses a throwaway file."""
import os, tempfile, defense as D

D.FILE = os.path.join(tempfile.mkdtemp(), 'defense.json')
now, S, K = 1_800_000_000, 'Research', 'research'
act = lambda earned=0, **x: D.act(x, S, K, now, earned)
have = lambda: D.load()['items'].get(S, [])
wallet = lambda earned: D.view(D.load(), now, earned)['wallet']

# nothing without money, and only what is on the list
assert 'costs 200 cr' in act(100, do='buy', kind='rapid') and act(9999, do='buy', kind='laser') and act(9999, do='dance') and not have()
assert act(300, do='buy', kind='rapid', mount=3) is None and have()[0]['mount'] == 3 and wallet(300) == 100
# a mount holds one thing, and a nonsense mount becomes the first free one
for m in (3, 'x', 99, True, None):
    assert act(9999, do='buy', kind='rapid', mount=m) is None
assert sorted(i['mount'] for i in have()) == list(range(6)) and 'taken' in act(9999, do='buy', kind='rail')
# taking one down gives half back
before = wallet(9999)
assert act(9999, do='scrap', id=have()[0]['id']) is None and wallet(9999) == before + 100 and act(9999, do='scrap', id='gone')

# a raid comes only when it is due, at the station on screen, and never right after you come back
D.save({})
d = D.tick(now, S, K, 0)
assert not d['raid'] and now + 2 * 3600 <= d['next'] <= now + 6 * 3600
due = d['next'] + 1
d = D.tick(due, S, K, 0)
assert not d['raid'] and d['next'] >= due + 5 * 60, 'you were away'
t = due
while not d['raid']:
    t += 30
    d = D.tick(t, S, K, 0)
    assert t < due + 21 * 60
r = d['raid']
assert (r['station'], r['small'], r['heavy'], r['at'], r['loot']) == (S, 3, 0, t + D.WARN, 0), 'the first raid is an easy one'
# how many come follows how large the station is, not what you own, earned or went through
assert D.size('research') == (3, 1) and D.size('youtube') == (5, 0) and D.size('plain') == (4, 0) and D.size('research', 3) == (3, 0) and D.size('plain', 3) == (2, 0)
D.PARTS['big'] = tuple('abcdefghijklmnopqrstu')
assert D.size('big') == (9, 2), 'a larger one draws more'
del D.PARTS['big']

# no repairs or refunds during a raid. One page fights it, and only that page says how it ended
assert 'while' in act(9999, do='repair') and act(9999, do='lure')
say = lambda at, page='a', **x: D.fight({'id': r['id'], 'page': page, **x}, at)
assert say(t, do='claim') and say(t + 60, do='claim') is None and say(t + 61, do='claim') is None and say(t + 61, 'b', do='claim') and say(t + 61, 'b', do='over')
assert say(t + 90, do='over', damage={'core': 2, 'ring': 99, 'moon': 3, 'pad': -4, 'ask': 'x', 'cut': True}, guns='x', killed=50) is None
d = D.load()
assert d['damage'][S] == {'core': 2, 'ring': 3} and d['log'][0] == {'at': t + 90, 'station': S, 'came': 3, 'killed': 3, 'hurt': 5, 'guns': 0, 'lost': 0}
assert d['raid'] is None and d['next'] >= t + 90 + 2 * 3600 and say(t + 91, do='over')

# a commit repairs one level for free, the worst first. Credits repair as far as they go
assert D.patch(S) == 'ring' and D.patch('Elsewhere') is None
assert 'One repair costs' in act(40, do='repair')
assert act(120, do='repair') is None and wallet(120) == 20 and sum(D.load()['damage'][S].values()) == 2
assert act(1000, do='repair') is None and D.load()['damage'][S] == {} and D.load()['spent'] == 200 and act(1000, do='repair') == 'Nothing is damaged.'

# raiders take a fifth of the wallet, 200 at most, if one gets away with it. A gun that was knocked out is repaired, or is worth nothing
assert act(1000, do='buy', kind='rail') is None and act(1000, do='lure') is None
r = D.load()['raid']
assert r['loot'] == 80 and D.patch(S) is None
D.fight({'id': r['id'], 'page': 'a', 'do': 'claim'}, now + 60)
D.fight({'id': r['id'], 'page': 'a', 'do': 'over', 'guns': [have()[0]['id'], 'no'], 'stolen': True}, now + 90)
assert wallet(1000) == 320 and have()[0]['out'] and D.load()['log'][0]['lost'] == 80
assert act(1000, do='repair') is None and 'out' not in have()[0] and wallet(1000) == 270

# a raid nobody fought out is settled from the guns: with none they do harm and get away with money, with enough of them they do not
def alone(kinds, earned=3000):
    D.save({'ease': 0, 'items': {S: [{'id': str(i), 'kind': k, 'mount': i} for i, k in enumerate(kinds)]}})
    act(earned, do='lure')
    at = D.load()['raid']['at']
    assert D.tick(at + D.FIGHT - 1, S, K, earned)['raid']
    return D.tick(at + D.FIGHT + 1, S, K, earned)['log'][0]
assert alone([])['hurt'] >= 8 and alone([])['lost'] == 200
assert alone(['shield'])['hurt'] < alone([])['hurt']
assert alone(['rail'] * 5)['hurt'] == 0 and alone(['rail'] * 5)['lost'] == 0
# a raid that went badly makes the next ones easier, up to three raiders, and good ones take that back
D.save({'ease': 0, 'items': {S: [{'id': 'a', 'kind': 'rail', 'mount': 0}]}})
def after(hurt):
    act(0, do='lure')
    r = D.load()['raid']
    D.fight({'id': r['id'], 'page': 'a', 'do': 'claim'}, now + 60)
    D.fight({'id': r['id'], 'page': 'a', 'do': 'over', 'damage': hurt}, now + 90)
    D.save({**D.load(), 'damage': {}})
    return D.load()['ease']
assert [after({'core': 3, 'ring': 3}) for _ in range(4)] == [1, 2, 3, 3] and after({'core': 3}) == 3 and [after({}) for _ in range(4)] == [2, 1, 0, 0]
print('all passed')
