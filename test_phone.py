"""python3 -B test_phone.py: who can reach the station. Over the tailnet, only the owner's own phone."""
import gzip, http.client, json, threading, time
import server

server.PORT = 18795
NAME = 'mac.example.ts.net'
HOST, PHONE = NAME + ':18795', '100.64.0.2'
peer = lambda ip, os, user=1, **k: {'TailscaleIPs': [ip], 'OS': os, 'UserID': user, **k}
net = {'Self': {'DNSName': NAME + '.', 'UserID': 1}, 'Peer': {
    'a': peer(PHONE, 'android'), 'b': peer('100.64.0.3', 'linux'), 'c': peer('100.64.0.4', 'iOS', 2), 'd': peer('100.64.0.5', 'iOS', Expired=True)}}
server.net[:] = [time.time() + 1e6, net]
r = server.refusal
assert r('127.0.0.1:18795', None) is None and r('localhost:18795', None) is None
assert r(HOST, None) and r('evil.example:18795', None) and r(None, None)
assert r(HOST, PHONE) is None
for ip in ('100.64.0.3', '100.64.0.4', '100.64.0.5', '100.64.0.9', '', '127.0.0.1', PHONE + ', 100.64.0.3'):   # a server, someone else's, expired, unknown
    assert r(HOST, ip), ip
assert r('127.0.0.1:18795', '100.64.0.3') and r('127.0.0.1:18795', PHONE) and r('evil.example:18795', PHONE)
server.net[1] = {}                          # Tailscale is off
assert r(HOST, PHONE) and r(':18795', PHONE) and r('127.0.0.1:18795', None) is None
server.net[1] = net

s = server.ThreadingHTTPServer(('127.0.0.1', server.PORT), server.H)
threading.Thread(target=s.serve_forever, daemon=True).start()


def ask(method, path, **h):
    c = http.client.HTTPConnection('127.0.0.1', server.PORT, timeout=10)
    c.request(method, path, body='{}' if method == 'POST' else None, headers={k.replace('_', '-'): v for k, v in h.items()})
    a = c.getresponse()
    return a.status, a.getheader('Content-Encoding'), a.read()


code, enc, body = ask('GET', '/live.js', Host=HOST, X_Forwarded_For=PHONE, Accept_Encoding='gzip')
assert code == 200 and enc == 'gzip' and gzip.decompress(body) == open(server.HERE + '/live.js', 'rb').read()
assert ask('GET', '/live.js', Host='127.0.0.1:18795', Accept_Encoding='gzip')[:2] == (200, None)
assert ask('GET', '/state', Host=HOST, X_Forwarded_For='100.64.0.3')[0] == 403
post = lambda origin, ip=PHONE, host=HOST, **h: ask('POST', '/nothing', Host=host, X_Forwarded_For=ip, Origin=origin, **h)[0]
assert post('http://' + HOST, X_Station='1') in (404, 409)      # let in, and there is nothing to do
assert post('http://' + HOST) == 403 and post('http://evil.example', X_Station='1') == 403
assert post('http://' + HOST, ip='100.64.0.3', X_Station='1') == 403
assert ask('POST', '/nothing', Host='127.0.0.1:18795', Origin='http://' + HOST, X_Station='1')[0] == 403
s.shutdown()
print('all passed')
