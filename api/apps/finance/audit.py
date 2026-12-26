from .models import FinancialAuditEvent


def audit_financial_record(
    user,
    action,
    entity_type,
    instance,
    previous_state=None,
    new_state=None,
):
    FinancialAuditEvent.objects.create(
        user=user,
        entity_type=entity_type,
        entity_id=instance.id,
        action=action,
        previous_state=previous_state,
        new_state=new_state,
    )
