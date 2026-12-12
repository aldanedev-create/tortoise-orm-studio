"""Regression tests for bugs found in the bug-hunting pass.

Each test is a *sentinel*: it was written and observed FAILING before the
corresponding fix, then the fix was applied and the test turned green. Keep
them here so none of the issues can silently regress.

Bugs covered:
* CSV injection guard could be bypassed with leading whitespace/control chars
  (``  =cmd``, ``\\t=cmd``), which spreadsheet apps still parse as formulas.
* The security-hardening docstring claims the shared guard rejects
  absolute-form and scheme-relative request targets, but it never did. The
  guard must reject them explicitly rather than relying on a 404 from routing.
"""
from __future__ import annotations

import asyncio
import csv
import io
import json
import time

import pytest

from tests.models import Author
from tortoise_orm_studio import Studio
from tortoise_orm_studio.core.config import StudioConfig
from tortoise_orm_studio.core.http import StudioRequest
from tortoise_orm_studio.core.ratelimit import InMemoryRateLimiter
from tortoise_orm_studio.core.service import StudioService


def svc(read_only=False, **kw):
    return StudioService(StudioConfig(read_only=read_only, **kw))


# === Bug 1: CSV injection bypass with leading whitespace =================

@pytest.mark.parametrize("payload", [
    "  =cmd",          # leading spaces
    "\t=cmd",          # leading tab
    "\r=cmd",          # leading carriage return
    "\n=cmd",          # leading newline
    "  +cmd",          # leading spaces before +
    "\t-sum",          # leading tab before -
    "   @SUM(A1:A9)",  # leading spaces before @
])
async def test_export_csv_guards_leading_whitespace_formulas(tortoise_db, payload):
    await Author.create(name=payload)
    _, body = await svc().export("models.Author", "csv", None, [], None, None)
    rows = list(csv.reader(io.StringIO(body.decode())))
    # The data row's `name` cell must have been neutralised with a leading apostrophe.
    cells = [c for row in rows[1:] for c in row]
    assert any(c == "'" + payload for c in cells), (
        f"leading-whitespace formula {payload!r} was not neutralised: {cells!r}"
    )


# === Bug 2: absolute-form / scheme-relative targets must be rejected ======

@pytest.mark.parametrize("target", [
    "//evil.example/api/health",        # scheme-relative
    "http://evil.example/api/health",   # absolute-form (http)
    "https://evil.example/api/health",  # absolute-form (https)
    "///api/health",                    # excess slashes
])
def test_guard_rejects_absolute_form_targets(target):
    studio = Studio(read_only=True)  # no auth, localhost-only
    resp = asyncio.run(studio.handle(StudioRequest("GET", target, client="127.0.0.1")))
    assert resp.status == 403, f"{target!r} was not rejected (status {resp.status})"
    assert json.loads(resp.body)["error"]["code"] == "forbidden"


# === Bug 4: keyset cursor ignores the effective sort order =================

async def test_cursor_pagination_follows_sort_order(tortoise_db):
    """Following next_cursor while sorting by a non-pk field must not repeat or skip rows."""
    # Insert in an order deliberately unrelated to `age`, so pk order != age order.
    for name, age in [("D", 40), ("B", 20), ("E", 50), ("A", 10), ("C", 30)]:
        await Author.create(name=name, age=age)
    svc = StudioService(StudioConfig(read_only=True))
    seen, after = [], None
    for _ in range(10):
        out = await svc.list("models.Author", 1, 2, "age", [], None, None, after=after)
        seen += [(r["name"], r["age"]) for r in out["items"]]
        after = out.get("next_cursor")
        if not after or len(seen) >= 5:
            break
    expected = [("A", 10), ("B", 20), ("C", 30), ("D", 40), ("E", 50)]
    assert seen == expected, f"cursor pagination broke sort order: {seen!r} != {expected!r}"


async def test_cursor_pagination_follows_descending_sort(tortoise_db):
    for name, age in [("D", 40), ("B", 20), ("E", 50), ("A", 10), ("C", 30)]:
        await Author.create(name=name, age=age)
    svc = StudioService(StudioConfig(read_only=True))
    seen, after = [], None
    for _ in range(10):
        out = await svc.list("models.Author", 1, 2, "-age", [], None, None, after=after)
        seen += [(r["name"], r["age"]) for r in out["items"]]
        after = out.get("next_cursor")
        if not after or len(seen) >= 5:
            break
    expected = [("E", 50), ("D", 40), ("C", 30), ("B", 20), ("A", 10)]
    assert seen == expected, f"descending cursor pagination broke: {seen!r} != {expected!r}"


# === Bug 5: AI prompt must advertise the real text operators ================

def test_prompt_advertises_text_operators(tortoise_db):
    from tortoise_orm_studio.core.ai import build_prompt
    from tortoise_orm_studio.core.filters import TEXT
    desc = svc()._ctx("models.Author")[1]
    prompt = build_prompt(desc, "find users")
    line = next((line for line in prompt.splitlines() if "Text operators" in line), "")
    assert line, "prompt has no 'Text operators' line"
    for op in sorted(TEXT):
        assert op in line, f"prompt omits valid text operator {op!r}: {line!r}"
    # The first parenthesised group must be the operators, not the field kinds.
    operator_list = line.split("Text operators (", 1)[1].split(")", 1)[0]
    assert "enum" not in operator_list, "field kinds still listed as the operators"


# === Bug 6: rate limiter must prune expired client keys =====================

def test_rate_limiter_prunes_expired_keys():
    lim = InMemoryRateLimiter(limit=100, window=0.05)
    lim.check("10.0.0.1")
    assert "10.0.0.1" in lim._hits
    time.sleep(0.06)
    lim.check("10.0.0.2")   # a later request should evict the stale key
    assert "10.0.0.1" not in lim._hits, "expired client key was never pruned"


# === Bug 7: FK/O2O related read bypasses the row scope ======================

async def test_related_fk_read_honours_row_scope(tortoise_db):
    """Reading an out-of-scope parent through a child's FK must not leak the row."""
    from tortoise.expressions import Q

    from tests.models import Book

    ann = await Author.create(name="Ann")
    bob = await Author.create(name="Bob")
    await Book.create(title="ByAnn", author=ann)
    by_bob = await Book.create(title="ByBob", author=bob)

    def scope(model, action):
        return Q(pk=ann.pk) if model is Author else None

    svc = StudioService(StudioConfig(read_only=True, scope=scope))
    out = await svc.related("models.Book", str(by_bob.pk), "author", 1, 25, None)
    assert out["items"] == [], f"out-of-scope author leaked via related: {out['items']!r}"
    assert out["total"] == 0
