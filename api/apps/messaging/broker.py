"""Optional Redis pub/sub adapter for real-time messaging fanout.

When REDIS_URL is configured and `redis` is installed, new chat events publish to
`dhansetu:chat:<thread_id>`. Otherwise messaging continues seamlessly using
PostgreSQL persistence + adaptive polling (safe for Vercel serverless).
"""

import json

from django.conf import settings


def get_broker_status() -> dict:
    redis_url = getattr(settings, "REDIS_URL", "").strip()
    if not redis_url:
        return {"transport": "postgres_polling", "redis_configured": False}
    try:
        import redis  # noqa: F401
        return {"transport": "redis_pubsub", "redis_configured": True}
    except ImportError:
        return {"transport": "postgres_polling", "redis_configured": False}


def publish_chat_event(thread_id: str, payload: dict) -> bool:
    redis_url = getattr(settings, "REDIS_URL", "").strip()
    if not redis_url:
        return False
    try:
        import redis
        client = redis.Redis.from_url(redis_url, socket_connect_timeout=2, socket_timeout=2)
        client.publish(f"dhansetu:chat:{thread_id}", json.dumps(payload, default=str))
        return True
    except Exception:
        return False
