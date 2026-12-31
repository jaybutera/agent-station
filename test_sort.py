"""python3 -B test_sort.py: which station a new agent goes to. Uses made-up agents."""
import server

a = lambda i, pane, project=None, at=0: {'id': i, 'pane': pane, 'project': project, 'at': at}
lead, other = a('lead', 'w1:p1', 'Research', 5), a('other', 'w2:p1', 'Videos', 9)
assert server.join([lead, other, a('branch', 'w1:p2')], {}) == {'branch': 'Research'}                 # opened next to its lead
assert server.join([lead, a('late', 'w1:p3', 'Videos', 7), a('branch', 'w1:p2')], {}) == {'branch': 'Videos'}
assert server.join([lead, a('branch', 'w1:p2')], {'branch': None}) == {}                              # taken out of the game by the user
assert server.join([lead, a('alone', 'w3:p1'), a('no herdr', None), a('w10', 'w10:p1')], {}) == {}    # nothing to do with it
c = {**server.conf(), 'moves': {}}
assert server.sort_into(c, 'x', 'agent-station', 'New agent') and server.sort_into(c, 'x', 'ict-scanner', 'New agent') and server.sort_into(c, 'x', 'home', 'New agent') is None
print('all passed')
