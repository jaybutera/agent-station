"""python3 -B test_convoy.py: your ship is bought, flown, mended and paid for, and a page's report cannot claim more than the convoy had. Uses a throwaway file."""
import os, tempfile, convoy as C, defense as D

D.FILE = os.path.join(tempfile.mkdtemp(), 'defense.json')
now, S = 1_800_000_000, 'Research'
act = lambda earned=0, at=now, station=S, **x: C.act({'page': 'a', **x}, station, at, earned)
wallet = lambda earned=0: D.view(D.load(), now, earned)['wallet']
ship = lambda: D.load()['ship']

# nothing flies without a ship, and a ship costs money
assert act(do='launch', kind='light') and 'costs 300 cr' in act(299, do='buy') and not ship()
assert act(400, do='buy') is None and wallet(400) == 100 and ship() == {'station': S, 'hull': 100} and D.load()['slip'] == S and act(9999, do='buy')
# it stands on a slip of its own, which is one more building to attack
assert 'slip' in D.parts('research', D.slip(D.load(), S)) and not D.slip(D.load(), 'Elsewhere') and D.size('research', 0, True) == (4, 1)

# it leaves from where it stands, for a convoy that exists
assert 'is at Research' in act(station='Elsewhere', do='launch', kind='light') and act(do='launch', kind='gold') and act(do='launch', kind='light', page='')
assert act(do='launch', kind='light') is None
run = D.load()['run']
assert C.view(now)['convoys']['light']['in'] > 1.5 * 3600 and C.view(now)['convoys']['guarded']['in'] == 0
# while it is out nothing else happens: no second raid, no repairs, and nobody attacks the station
assert act(do='launch', kind='guarded') == act(900, do='repair') == 'Your ship is out.' and D.act({'do': 'lure'}, S, 'research', now, 0)
D.save({**D.load(), 'next': now - 1, 'seen': now})
assert not D.tick(now + 30, S, 'research', 0)['raid']

# only the page that flies says how it ended, and only what can be true counts
end = lambda at=now + 90, **x: act(400, at, do='over', **{'id': run['id'], 'crates': 99, 'hull': 250, 'killed': 50, **x})
assert end(page='b') and end(id='x') and end() is None and end()
assert wallet(400) == 100 + 6 * 15 and ship()['hull'] == 100 and D.load()['runs'][0] == {'at': now + 90, 'kind': 'light', 'crates': 6, 'got': 90, 'lost': False, 'hull': 100, 'killed': 4}
assert not D.tick(now + 95, S, 'research', 0)['raid'], 'not the moment you are back'
assert act(do='launch', kind='light', at=now + 95) == 'That convoy is gone.'

# a ship that is shot down is gone with its crates. The slip stays, and a new ship costs the same again
assert act(do='launch', kind='guarded') is None
run = D.load()['run']
assert end(lost=True, crates=5, hull=80) is None and wallet(400) == 190 and not ship() and D.load()['slip'] == S and D.slip(D.load(), S)
assert D.load()['runs'][0]['lost'] and act(400, do='launch', kind='armed') == 'You have no ship.' and 'costs 300' in act(400, do='buy')
D.save({**D.load(), 'spent': 210 + 90, 'won': 90})
assert act(600, do='buy') is None and wallet(600) == 90
# a damaged one needs mending before it flies: with credits, or a little with every commit
D.save({**D.load(), 'spent': 300, 'ship': {'station': S, 'hull': 0}})
assert 'needs 30%' in act(do='launch', kind='armed') and 'no credits' in C.act({'do': 'repair'}, S, now, 0 + 210)
C.mend()
C.mend()
assert ship()['hull'] == 40 and act(400, do='repair') is None and ship()['hull'] == 100 and wallet(400) == 130 and act(400, do='repair') == 'Nothing is damaged.'
# as far as the money goes
D.save({**D.load(), 'ship': {'station': S, 'hull': 10}})
assert act(295, do='repair') is None and ship()['hull'] == 35 and wallet(295) == 0

# crates in the first seconds are made up. A raid nobody ends is over after a while, with damage and no loot
assert act(do='launch', kind='armed') is None
run = D.load()['run']
assert end(at=now + 5, hull=35) is None and D.load()['runs'][0]['got'] == 0
D.save({**D.load(), 'passing': {}})
assert act(do='launch', kind='armed') is None
C.tick(now + C.LIMIT - 1)
assert D.load()['run']
C.tick(now + C.LIMIT + 1)
assert not D.load()['run'] and ship()['hull'] == 5 and D.load()['runs'][0]['got'] == 0
# walking away from a fight that is going badly does not save the ship: the page has said how the hull is
for said, hull in ((80, 50), (25, None)):
    D.save({**D.load(), 'passing': {}, 'ship': {'station': S, 'hull': 100}})
    assert act(do='launch', kind='light') is None
    run = D.load()['run']
    say = lambda **x: act(id=run['id'], **x)
    assert say(do='hull', hull=said) is None and say(do='hull', hull=99) is None and say(do='hull', hull='x') is None and say(do='hull', hull=1, page='b')
    assert say(do='quit') is None and (ship() or {}).get('hull') == hull and say(do='quit')
# not with raiders on the way
D.save({**D.load(), 'passing': {}, 'ship': {'station': S, 'hull': 100}})
assert D.act({'do': 'lure'}, S, 'research', now, 0) is None and 'raiders' in act(do='launch', kind='light')
print('all passed')
