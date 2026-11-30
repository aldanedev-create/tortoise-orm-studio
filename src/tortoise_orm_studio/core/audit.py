"""Built-in audit log — a Tortoise model plus a ready-made hook.

Two opt-in steps for users:

    # 1. Register the model
    TORTOISE_ORM = {
        "apps": {"models": {
            "models": ["models", "tortoise_orm_studio.core.audit"],
            "default_connection": "default",
        }},
        ...
    }

    # 2. Use the hook
    from tortoise_orm_studio import Studio
    from tortoise_orm_studio.core.audit import hook as audit_hook
    studio = Studio(read_only=False, audit=audit_hook)

``GET /api/audit`` reads back the log if the model is registered and the
table exists. Otherwise it returns ``{"available": false}`` with no error.
"""
from __future__ import annotations

from typing import Any, Dict, Optional

from tortoise import fields, models


class StudioAudit(models.Model):
    """One row per audited action. Registered when the user opts in."""

    id        = fields.IntField(pk=True)
    action    = fields.CharField(max_length=32, index=True)     # create|update|delete|m2m_add|m2m_remove
    model     = fields.CharField(max_length=200, index=True)    # e.g. "models.Author"
    object_pk = fields.CharField(max_length=200, null=True)     # the pk of the audited row
    before    = fields.JSONField(null=True)
    after     = fields.JSONField(null=True)
    actor     = fields.CharField(max_length=200, null=True, index=True)
    at        = fields.DatetimeField(auto_now_add=True, index=True)

    class Meta:
        table = "studio_audit"

    def __str__(self) -> str:
        return f"{self.action} {self.model} {self.object_pk}"


async def hook(event: Dict[str, Any]) -> None:
    """Async audit hook — pass as ``Studio(audit=hook)``.

    Silently swallows DB errors: audit failures must never block the write
    they're recording. Worst case: a missing log entry, never a failed save.
    """
    try:
        await StudioAudit.create(
            action=event.get("action", "unknown"),
            model=event.get("model", ""),
            object_pk=str(event["pk"]) if event.get("pk") is not None else None,
            before=event.get("before"),
            after=event.get("after"),
            actor=event.get("actor"),
        )
    except Exception:
        pass


def make_hook() -> Any:
    """Return a fresh copy of the hook (useful for tests)."""
    return hook
