import json

from rest_framework.renderers import JSONRenderer


def audit_snapshot(data):
    return json.loads(JSONRenderer().render(data))
