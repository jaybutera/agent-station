"""python3 -B test_models.py: the model that wrote the last reply is found, whatever else the log says. Uses made-up lines."""
import json, server

say = lambda m, t='assistant': json.dumps({'type': t, 'message': {'model': m, 'role': t, 'content': []}})
assert server.model_of([say('claude-opus-5-6'), say('claude-fable-5-2')]) == 'claude-fable-5-2'                 # it was switched: the last one counts
assert server.model_of([say('claude-fable-5-2'), say('<synthetic>'), 'half a li"assistant"']) == 'claude-fable-5-2'
assert server.model_of([json.dumps({'type': 'user', 'toolUseResult': {'model': 'claude-haiku-5-5', 'k': 'assistant'}, 'message': {'role': 'user', 'content': 'x'}})]) is None
assert server.model_of([]) is None
print('all passed')
