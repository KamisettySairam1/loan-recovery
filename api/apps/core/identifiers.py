from django.db.models import Max


def format_display_id(prefix: str, seq_id: int, pad: int = 5) -> str:
    return f"{prefix}{seq_id:0{pad}d}"


def next_seq_and_display_id(model_class, prefix: str, pad: int = 5) -> tuple[int, str]:
    """Compute the next sequential integer ID and formatted human-readable code.

    Intended to be called inside a database transaction when creating a new record.
    """
    current_max = model_class.objects.aggregate(max_seq=Max("seq_id"))["max_seq"] or 0
    next_seq = current_max + 1
    return next_seq, format_display_id(prefix, next_seq, pad=pad)
