from __future__ import annotations

import pytest

from tortoise_orm_studio.adapters import registry


def test_register_and_lookup():
    def fake(app, studio, **kw):
        pass
    registry.register("MyFramework", fake)
    assert registry.get_installer("myframework") is fake
    assert registry.get_installer("MYFRAMEWORK") is fake


def test_builtin_lookup():
    # FastAPI/Starlette both map to install_starlette
    inst = registry.get_installer("fastapi")
    assert callable(inst)


def test_builtin_aiohttp():
    inst = registry.get_installer("aiohttp")
    assert callable(inst)


def test_unknown_raises_with_helpful_message():
    with pytest.raises(LookupError) as e:
        registry.get_installer("totally-not-a-framework-xyz")
    assert "BaseAdapter" in str(e.value) or "register()" in str(e.value)


def test_case_insensitive():
    def fake(app, studio, **kw):
        pass
    registry.register("CaseTest", fake)
    assert registry.get_installer("CASETEST") is fake
    assert registry.get_installer("casetest") is fake


def test_reregistration_overwrites():
    def a(app, studio, **kw): pass
    def b(app, studio, **kw): pass
    registry.register("Overwrite", a)
    registry.register("Overwrite", b)
    assert registry.get_installer("Overwrite") is b
