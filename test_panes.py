"""python3 -B test_panes.py: which session a herdr pane holds, and where a closed one is reopened."""
import json, os, tempfile
import server

A, B, C = 'aaaaaaaa-real', 'bbbbbbbb-oneshot', 'cccccccc-other'
ps = {10: (1, '-zsh'), 11: (10, 'claude --resume x'), 12: (11, '/bin/zsh -c claude -p hi'), 9: (12, 'claude -p hi'),
      20: (1, '-zsh'), 21: (20, 'node wrap'), 22: (21, 'claude'), 30: (1, '-zsh'), 40: (1, 'vim')}
with tempfile.TemporaryDirectory() as d:
    server.LIVE = d
    for pid, sid in ((11, A), (9, B), (22, C), (40, 'dddddddd-reused'), (99, 'eeeeeeee-dead')):
        json.dump({'pid': pid, 'sessionId': sid}, open('%s/%d.json' % (d, pid), 'w'))
    open(d + '/7.json', 'w').write('{half')
    held = server.holders(ps)
    assert held == {11: A, 9: B, 22: C}, held                     # not a dead pid, nor one that is another program now
    assert server.in_pane(10, ps, held) == A                      # the agent, not the claude --resume ... -p it runs
    assert server.in_pane(20, ps, held) == C
    assert server.in_pane(30, ps, held) is None and server.in_pane(None, ps, held) is None

    os.mkdir(d + '/-tmp-my-app')
    log = d + '/-tmp-my-app/x.jsonl'
    open(log, 'w').write('{"type":"last-prompt"}\n{"cwd":"/tmp/elsewhere"}\n{"cwd":"/tmp/my.app"}\n')
    assert server.home_of(log) == '/tmp/my.app'
print('all passed')
