"""python3 -B test_aim.py: which object in the game a tool call is about."""
import server, trees

H, A, B = trees.HOME, '1160bc05-c3e7-4f93-8ea7-667f849bad83', '757460eb-788b-4361-a423-ee192662354a'
trees.found['trees'] = [{'path': '~/src/wt/' + n, 'branch': b, 'name': n, 'main': m} for n, b, m in (('ict-viz', 'viz', False), ('ict-viz-one', 'viz-one', False), ('home', 'master', True))]


def aim(tool, text, cwd='', me=A):
    t = {'tool': tool, 'arg': text, 'full': text, 'doing': text, 'cwd': cwd}
    r = server.aim_at(t, me, {'w5:p1': B, 'lumi': B, 'Pick targets': B}, {A: 'me', B: 'other'})
    return r and (r['kind'], r.get('id'), r['how'])


LOGS = H + '/.claude/projects/-Users-x/'
for want, got in (
    (('tree', '~/src/wt/ict-viz-one', 'read'), aim('Read', H + '/src/wt/ict-viz-one/a.py')),
    (('tree', '~/src/wt/ict-viz', 'write'), aim('Edit', '~/src/wt/ict-viz/a.py')),
    (('tree', '~/src/wt/ict-viz', 'read'), aim('Bash', 'cd ~/src/wt/ict-viz && cat a.py')),
    (('tree', '~/src/wt/ict-viz', 'run'), aim('Bash', 'cargo test 2>&1 | tail -5', cwd=H + '/src/wt/ict-viz/rust')),
    (('tree', '~/src/wt/ict-viz', 'run'), aim('Bash', 'cd ~/src/wt/ict-viz; cargo build >/dev/null')),
    (('tree', '~/src/wt/ict-viz', 'write'), aim('Bash', 'git -C ~/src/wt/ict-viz commit -qm x')),
    (('tree', '~/src/wt/ict-viz', 'write'), aim('Bash', 'echo hi > ~/src/wt/ict-viz/note.md')),
    (None, aim('Read', H + '/src/wt/ict-vizier/a.py')),                      # a longer name is another folder
    (None, aim('Read', H + '/src/wt/home/a.py')),                            # a main checkout is not parked in the hangar
    (('agent', B, 'read'), aim('Read', LOGS + B + '.jsonl')),
    (('agent', B + '/agent-a1', 'read'), aim('Bash', 'tail -5 ' + LOGS + B + '/subagents/agent-a1.jsonl')),
    (None, aim('Read', LOGS + A + '/tool-results/x.txt')),                   # its own files
    (None, aim('Read', LOGS + A + '.jsonl')),
    (('agent', B, 'read'), aim('Bash', 'herdr agent read lumi --source visible')),
    (('agent', B, 'write'), aim('Bash', 'herdr agent prompt w5:p1 "hello"')),
    (('agent', B, 'write'), aim('SendMessage', '{\n "to": "Pick targets",\n "message": "x"\n}')),
    (None, aim('Bash', 'herdr agent list')),
    (('cargo', None, 'write'), aim('Bash', 'cd ~/src/wt/ict-viz && git push origin x:master')),
    (('towers', None, 'run'), aim('Bash', 'python3 tools/bt.py run nyam')),
    (('yard', None, 'run'), aim('Bash', 'curl -s 127.0.0.1:8790/runs?n=5')),
    (('cut', 'gold', 'read'), aim('Bash', 'ls ~/docs/yt-channel/videos/gold/')),
    (None, aim('Bash', "cat > /tmp/x <<'EOF'\ngit push ~/src/wt/ict-viz\nEOF\necho done")),   # text being written, not an action
    (None, aim('Bash', "python3 - <<'EOF'\npython3 tools/bt.py run x\ngit pu")),                # cut off before the end marker
    (None, aim('Agent', 'look at ~/src/wt/ict-viz')),
    (None, aim(None, '')),
):
    assert want == got, (want, got)
print('all passed')
