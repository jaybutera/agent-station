"""python3 -B test_waits.py: an agent whose own command, subagent or timer still runs is waiting, not finished. Uses real processes it starts and ends."""
import json, os, subprocess, sys, tempfile, time
import server

stamp = lambda at: time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime(at))
now = time.time()


def tool(name, at, **i):
    return json.dumps({'type': 'assistant', 'timestamp': stamp(at), 'cwd': '/tmp/x', 'message': {'content': [{'type': 'tool_use', 'name': name, 'input': i}]}}) + '\n'


def say(at, s):
    return json.dumps({'type': 'assistant', 'timestamp': stamp(at), 'message': {'content': [{'type': 'text', 'text': s}]}}) + '\n'


def look(path, ss=(), alive=True):
    ps, kids = server.procs(), {}
    for p, (up, _) in ps.items():
        kids.setdefault(up, []).append(p)
    return server.waits([os.getpid()] if alive else [], ps, kids, server.tail(path), ss, path, time.time())


with tempfile.TemporaryDirectory() as d:
    log, snap = d + '/a.jsonl', d + '/.claude/shell-snapshots'
    os.makedirs(snap)
    open(snap + '/s.sh', 'w').close()
    run = 'sleep 31; echo "it\'s done"'
    open(log, 'w').write(tool('Bash', now - 90, command=run, description='Run the long tests') + tool('Bash', now - 60, command='ls', description='List') + say(now - 50, 'The tests are running.'))
    assert look(log) == [], 'nothing runs'

    def start(cmd):
        p = subprocess.Popen(['/bin/zsh', '-c', 'source %s/s.sh; eval %s; true' % (snap, "'" + cmd.replace("'", "'\"'\"'") + "'")], stdout=subprocess.DEVNULL, start_new_session=True)
        time.sleep(.6)
        return p

    def stop(p):
        os.killpg(p.pid, 15)
        p.wait()

    p = start(run)
    got = look(log)
    assert [w['what'] for w in got] == ['Run the long tests'] and abs(got[0]['since'] - (now - 90)) < 2, got
    assert look(log, alive=False) == [], 'only its own processes count'
    stop(p)
    assert look(log) == [], 'it ended'

    p = start('"%s" -m http.server 0 --bind 127.0.0.1' % sys.executable)      # a dev server is not something to wait for
    time.sleep(1)
    assert look(log) == [], look(log)
    stop(p)

    assert [w['what'] for w in look(log, [{'live': True, 'title': 'Check it'}, {'live': False, 'title': 'Old'}])] == ['its subagent: Check it']
    open(log, 'a').write(tool('ScheduleWakeup', now - 30, delaySeconds=600, reason='CI takes ten minutes', prompt='x') + say(now - 29, 'Waiting.'))
    assert look(log)[0]['what'] == 'CI takes ten minutes' and look(log)[0]['until'] > now
    assert look(log, alive=False) == [], 'a closed session does not wake up'
    open(log, 'a').write(tool('ScheduleWakeup', now - 20, stop=True))
    assert look(log) == [], 'it was called off'
    open(log, 'a').write(tool('ScheduleWakeup', now - 5000, delaySeconds=600, reason='x', prompt='x'))
    assert look(log) == [], 'its time has passed'
print('all passed')
