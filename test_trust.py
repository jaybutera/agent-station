"""python3 -B test_trust.py: Claude's question whether it may trust a folder is answered with Yes, and nothing else is."""
import server

ASK = ' Trust this folder?\n\n /tmp/x\n\n %s No, exit\n %s Yes, I trust this folder\n\n enter to confirm'
server.time.sleep = lambda s: None


def run(screen, stuck=False):
    """What trust() says and the keys it sent, against a pretend herdr."""
    at, sent = {'yes': False, 'text': screen}, []

    def herdr(*a, timeout=20):
        if a[1] == 'read':
            now = at['text'] or ASK % ((' ', '❯') if at['yes'] else ('❯', ' '))
            if now == 'blank':                                    # Claude has not drawn its input box yet
                at['text'] = '⏵⏵ bypass permissions on'
            return 0, now
        if a[1] == 'wait':
            assert at['text'] != 'blank', 'too early for a message'
            return (0 if 'bypass' in (at['text'] or '') else 1), ''
        sent.append(a[3])
        if not stuck:
            if a[3] == 'down':
                at['yes'] = True
            elif a[3] == 'enter':
                assert at['yes'], 'chose No'
                at['text'] = 'blank'
        return 0, ''
    server.herdr = herdr
    return server.trust('p'), sent


assert run(None) == (True, ['down', 'enter'])
assert run('Some other question?\n❯ Yes') == (False, [])         # not ours to answer
ok, sent = run(None, stuck=True)
assert not ok and 'enter' not in sent                             # never confirms while No is chosen
print('all passed')
