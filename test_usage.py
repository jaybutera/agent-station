"""python3 -B test_usage.py: the plan's limits are read right from Claude Code's cache. Uses made-up data, asks nothing."""
import datetime, server

now = 1_800_000_000
at = lambda s: datetime.datetime.fromtimestamp(now + s, datetime.timezone.utc).isoformat()
week = {'kind': 'weekly_all', 'group': 'weekly', 'percent': 14, 'percent_precise': 13.2, 'resets_at': at(86400), 'scope': None}
d = {'cachedUsageUtilization': {'fetchedAtMs': now * 1000 - 5000, 'accountUuid': 'secret', 'utilization': {
    'limits': [{'kind': 'session', 'group': 'session', 'percent': 91, 'resets_at': at(600), 'scope': None}, week,
               {**week, 'percent': 7, 'percent_precise': 0, 'scope': {'model': {'id': None, 'display_name': 'Fable'}}}, {**week, 'resets_at': at(-1)}],
    'extra_usage': {'is_enabled': False, 'monthly_limit': 10000, 'used_credits': 250, 'decimal_places': 2, 'currency': 'USD', 'disabled_reason': 'out_of_credits'}}}}
got = server.limits(d, now)
assert [(l['name'], l['pct'], l['span']) for l in got['limits']] == [('5 hours', 91, 18000), ('Week', 13.2, 604800), ('Fable', 0, 604800)], got   # and the one that has reset is gone
assert got['limits'][1]['end'] == now + 86400 and got['at'] == now - 5
assert got['extra'] == {'on': False, 'why': 'out_of_credits', 'used': 2.5, 'max': 100, 'cur': 'USD'}, got['extra']
assert 'secret' not in str(got)
assert server.limits({}, now) == {'at': 0, 'limits': [], 'extra': None}
print('all passed')
