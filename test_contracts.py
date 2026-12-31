"""python3 -B test_contracts.py: a contract pays on proof, not on anyone's word. Uses a throwaway repo and a throwaway contracts file, and asks no model."""
import json, os, subprocess, tempfile, contracts

tmp = tempfile.mkdtemp()
contracts.FILE = os.path.join(tmp, 'contracts.json')
repo = os.path.join(tmp, 'engine')
os.mkdir(repo)
env = {**os.environ, 'GIT_AUTHOR_NAME': 't', 'GIT_AUTHOR_EMAIL': 't@t', 'GIT_COMMITTER_NAME': 't', 'GIT_COMMITTER_EMAIL': 't@t'}
git = lambda *a: subprocess.run(['git', '-C', repo, *a], capture_output=True, text=True, check=True, env=env).stdout.strip()


def commit(name):
    open(os.path.join(repo, name), 'w').write(name)
    git('add', '.')
    git('commit', '-qm', name)


git('init', '-q', '-b', 'master')
commit('first')
now, DAY = 1_800_000_000, 86400
ok = {'title': 'Roll dates', 'brief': 'Do it.', 'why': 'goal one', 'size': 'medium', 'days': 2, 'proof': {'kind': 'merge', 'repo': 'engine', 'branch': 'roll-dates'}}

# what the client writes is checked: the pay comes from the size, never from the client, and a proof must be one the server can check
assert contracts.offer_from({**ok, 'pay': 999}, ['engine'])['pay'] == 3
for bad in ({**ok, 'size': 'huge'}, {**ok, 'days': 'soon'}, {**ok, 'title': ''}, {**ok, 'proof': {'kind': 'merge', 'repo': 'other', 'branch': 'x-y'}},
            {**ok, 'proof': {'kind': 'merge', 'repo': 'engine', 'branch': 'master'}}, {**ok, 'proof': {'kind': 'merge', 'repo': 'engine', 'branch': '--upload-pack=x'}},
            {**ok, 'proof': {'kind': 'backtest', 'match': 'a'}}, {**ok, 'proof': {'kind': 'trust me'}}, 'text', {**ok, 'proof': None}):
    assert contracts.offer_from(bad, ['engine']) is None, bad
assert contracts.offer_from({**ok, 'days': 400}, ['engine'])['days'] == 30

by_title = lambda: {c['title']: c for c in contracts.load()['list']}
hand = {**ok, 'title': 'Decide on the stop cap', 'size': 'small', 'proof': {'kind': 'hand', 'what': 'a decision written down'}}
test = {**ok, 'title': 'Backtest vector', 'size': 'large', 'days': 1, 'proof': {'kind': 'backtest', 'match': 'vector/vector.toml'}}
late = {**ok, 'title': 'Never done', 'proof': {'kind': 'merge', 'repo': 'engine', 'branch': 'never'}}
assert contracts.offers('Research', [ok, hand, test, late, {'junk': 1}], ['engine'], now) == 4
assert contracts.offers('Research', 'not a list', ['engine'], now) == 0 and len(by_title()) == 4          # a bad answer leaves the old offers alone
assert contracts.view(now)['wallet'] == 0

# nothing pays before it is accepted, and accepting sets the deadline
probe = lambda c: contracts.merged(repo, c) if c['proof']['kind'] == 'merge' else contracts.ran(jobs, c)
jobs = []
assert contracts.check(now, probe) == []
base = contracts.master_of(repo)[0]
for t in ('Roll dates', 'Decide on the stop cap', 'Backtest vector', 'Never done'):
    assert contracts.act(by_title()[t]['id'], 'accept', now, base) is None
c = by_title()['Roll dates']
assert (c['state'], c['due'], c['n']) == ('open', now + 2 * DAY, 1)
assert contracts.act(c['id'], 'accept', now) == 'That offer is no longer open.'

# a branch with nothing new on it is not a delivery, and neither is work that has not reached master
git('branch', 'roll-dates')
assert contracts.check(now + 10, probe) == []
git('checkout', '-q', 'roll-dates')
commit('a')
commit('b')
assert contracts.check(now + 20, probe) == []
git('checkout', '-q', 'master')
commit('meanwhile')
git('merge', '-q', '--no-edit', 'roll-dates')
paid = contracts.check(now + 30, probe, lambda c, end: 42)
assert [(c['title'], c['by'], c['got'], c['minutes']) for c in paid] == [('Roll dates', 'proof', '2 commits of roll-dates are in master', 42)], paid

# a backtest from before the contract, one without a result and one about something else do not count; the right one does
jobs = [{'id': 1, 'finished': now - 5, 'r': 3.0, 'text': 'vector/vector.toml master'}, {'id': 2, 'finished': now + 40, 'r': None, 'text': 'vector/vector.toml'},
        {'id': 3, 'finished': now + 40, 'r': 1.0, 'text': 'unicorn.toml'}]
assert contracts.check(now + 50, probe) == []
jobs.append({'id': 4, 'finished': now + 60, 'r': -2.5, 'text': 'Vector/vector.toml --fill limit_strict.toml established'})
assert [c['got'] for c in contracts.check(now + 70, probe)] == ['backtest 4 finished with -2.5 R']

# a rebased branch counts too: the same changes are in master under other ids
git('checkout', '-q', '-b', 'never')
commit('c')
git('checkout', '-q', 'master')
commit('other work')
assert contracts.merged(repo, by_title()['Never done']) is None
git('cherry-pick', 'never')
assert git('rev-list', '--count', 'never', '^master') == '1' and contracts.merged(repo, by_title()['Never done']).endswith('of never are in master')
git('reset', '-q', '--hard', 'HEAD~1')

# a hand contract is never paid by the probe, only by you, and it says so. The deadline ends the rest
assert contracts.check(now + DAY, lambda c: 'yes' if c['proof']['kind'] != 'hand' and c['title'] != 'Never done' else None) == []
assert contracts.act(by_title()['Decide on the stop cap']['id'], 'sign', now + DAY) is None
assert by_title()['Decide on the stop cap']['by'] == 'hand'
assert contracts.act(by_title()['Roll dates']['id'], 'sign', now) == 'Only an open contract can be signed off.'
assert [(c['title'], c['state']) for c in contracts.check(now + 2 * DAY + 1, probe)] == [('Never done', 'missed')]
v = contracts.view(now + 3 * DAY)
assert v['wallet'] == 3 + 8 + 1 and [c['state'] for c in v['list']].count('missed') == 1, v

# new offers replace the ones nobody took, and leave everything that was accepted
contracts.offers('Research', [hand], ['engine'], now)
contracts.offers('Research', [test], ['engine'], now)
assert [c['title'] for c in contracts.load()['list'] if c['state'] == 'offered'] == ['Backtest vector'] and len(contracts.load()['list']) == 5
contracts.act(next(c['id'] for c in contracts.load()['list'] if c['state'] == 'offered'), 'decline', now)
assert len(contracts.load()['list']) == 4

# an agent can only be put on an open contract
assert not contracts.attach(by_title()['Roll dates']['id'], 'abc')
contracts.put('goals', 'Ship the vector strategy.')
contracts.put('watch', False)
assert (contracts.load()['goals'], contracts.load()['watch']) == ('Ship the vector strategy.', False)

# a client is docked while it has an offer out or a contract open. New offers while it is docked are the same visit; after it left, a new one
d = contracts.load()
assert d['visits']['Research']['n'] == 2 and not contracts.docked(d, 'Research')
contracts.offers('Research', [hand], ['engine'], now + 9, 'You drifted.', 'watcher')
contracts.offers('Research', [hand, test], ['engine'], now + 10)
d = contracts.load()
assert d['visits']['Research'] == {'n': 3, 'at': now + 10, 'why': '', 'by': 'you'} and {c.get('visit') for c in d['list'] if c['state'] == 'offered'} == {3} and contracts.docked(d, 'Research')

# talking about an offer can change it, within the same checks. An accepted contract can be talked about, but its terms stay
o = next(c for c in d['list'] if c['state'] == 'offered' and c['title'] == 'Backtest vector')
assert contracts.say(o['id'], 'you', 'Make it broader?', now)['talk'][-1]['who'] == 'you'
assert contracts.revise(o['id'], {'title': 'Vector under prop firm rules', 'size': 'medium', 'pay': 500}, ['engine'])
assert not contracts.revise(o['id'], {'size': 'gigantic'}, ['engine']) and not contracts.revise(o['id'], 'no', ['engine'])
c = next(c for c in contracts.load()['list'] if c['id'] == o['id'])
assert (c['title'], c['pay'], c['state'], len(c['talk'])) == ('Vector under prop firm rules', 3, 'offered', 1)
contracts.act(o['id'], 'accept', now)
assert not contracts.revise(o['id'], {'days': 30}, ['engine']) and contracts.say(o['id'], 'client', 'Fine.', now) and not contracts.say(by_title()['Roll dates']['id'], 'you', 'hello', now)

# an offer stands for half an hour, a little longer while you talk about it, and is withdrawn after that. Then the client has nothing left and is gone
contracts.offers('Research', [hand, late], ['engine'], now + 100)
a, b = [c for c in contracts.load()['list'] if c['state'] == 'offered']
assert a['until'] == now + 100 + 30 * 60
contracts.say(b['id'], 'client', 'Yes.', now + 100 + 29 * 60)
contracts.check(now + 100 + 31 * 60, probe)
left = [c for c in contracts.load()['list'] if c['state'] == 'offered']
assert [c['id'] for c in left] == [b['id']] and left[0]['until'] == now + 100 + 39 * 60
assert contracts.act(b['id'], 'accept', now + 100 + 40 * 60) == 'That offer is no longer open.'
contracts.check(now + 100 + 40 * 60, probe)
assert not [c for c in contracts.load()['list'] if c['state'] == 'offered']

# goals that were written for each station become one text
json.dump({'goals': {'A': 'one', 'B': 'two', 'C': ' '}}, open(contracts.FILE, 'w'))
assert contracts.load()['goals'] == 'one\n\ntwo'

# the watcher asks a model only now and then: it is on, there are goals, 15 minutes since its last look, three hours since a client came, and no offers wait
import server
d = {'watch': True, 'goals': 'x', 'visits': {'A': {'at': now - 4 * 3600}}, 'list': []}
assert server.may_look(now, d, now - 16 * 60, False, False)
for no in ((now, {**d, 'watch': False}, 0, False, False), (now, {**d, 'goals': ' '}, 0, False, False), (now, d, now - 14 * 60, False, False), (now, d, 0, True, False), (now, d, 0, False, True),
           (now, {**d, 'visits': {'A': {'at': now - 2 * 3600}}}, 0, False, False), (now, {**d, 'list': [{'state': 'offered'}]}, 0, False, False)):
    assert not server.may_look(*no), no
# each open contract makes clients wait three hours longer: four hours since the last visit is not enough with one open, seven is, and with two it takes nine
one, two = {**d, 'list': [{'state': 'open'}, {'state': 'paid'}]}, {**d, 'list': [{'state': 'open'}, {'state': 'open'}]}
assert not server.may_look(now, one, 0, False, False) and server.may_look(now, {**one, 'visits': {'A': {'at': now - 7 * 3600}}}, 0, False, False)
assert not server.may_look(now, {**two, 'visits': {'A': {'at': now - 7 * 3600}}}, 0, False, False) and server.may_look(now, {**two, 'visits': {'A': {'at': now - 10 * 3600}}}, 0, False, False)
print('all passed')
