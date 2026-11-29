from __future__ import annotations
import pytest

from tortoise_orm_studio.core.config import StudioConfig
from tortoise_orm_studio.core.filters import build_query, OPS, TEXT, UNFILTERABLE
from tortoise_orm_studio.core.http import StudioError
from tortoise_orm_studio.core import introspect as I
from tests.models import Author, Book, Role


@pytest.fixture
def author_desc(tortoise_db):
    return I.describe(Author, StudioConfig())


@pytest.fixture
def author_enums(tortoise_db):
    return {"role": Role}


@pytest.fixture
def book_desc(tortoise_db):
    return I.describe(Book, StudioConfig())


def _q(desc, enums=None, filters=None, search=None, sort=None):
    return build_query(desc, enums or {}, filters or [], search, sort)


class TestOperators:
    def test_eq_int(self, author_desc):
        out = _q(author_desc, filters=[{"field": "age", "op": "eq", "value": 30}])
        assert out["q"] is not None
        assert "age=30" in out["code"]

    def test_eq_string(self, author_desc):
        out = _q(author_desc, filters=[{"field": "name", "op": "eq", "value": "Ann"}])
        assert "name='Ann'" in out["code"]

    def test_ne_wraps_in_not(self, author_desc):
        out = _q(author_desc, filters=[{"field": "age", "op": "ne", "value": 30}])
        assert out["code"].startswith("~")

    @pytest.mark.parametrize("op,val", [("gt", 20), ("gte", 20), ("lt", 40), ("lte", 40)])
    def test_compare(self, author_desc, op, val):
        out = _q(author_desc, filters=[{"field": "age", "op": op, "value": val}])
        assert f"age__{op}" in out["code"]

    def test_in(self, author_desc):
        out = _q(author_desc, filters=[{"field": "name", "op": "in", "value": ["Ann", "Bob"]}])
        assert "name__in" in out["code"]

    @pytest.mark.parametrize("op", ["contains", "icontains", "startswith",
                                     "istartswith", "endswith", "iendswith"])
    def test_text_ops_on_string(self, author_desc, op):
        out = _q(author_desc, filters=[{"field": "name", "op": op, "value": "an"}])
        assert f"name__{op}" in out["code"]

    def test_isnull_true(self, author_desc):
        out = _q(author_desc, filters=[{"field": "email", "op": "isnull", "value": True}])
        assert "email__isnull=True" in out["code"]

    def test_isnull_false(self, author_desc):
        out = _q(author_desc, filters=[{"field": "email", "op": "isnull", "value": False}])
        assert "email__isnull=False" in out["code"]


class TestValidation:
    def test_unknown_field(self, author_desc):
        with pytest.raises(StudioError) as e:
            _q(author_desc, filters=[{"field": "nope", "op": "eq", "value": 1}])
        assert e.value.status == 400 and e.value.code == "bad_filter"

    def test_unknown_operator(self, author_desc):
        with pytest.raises(StudioError) as e:
            _q(author_desc, filters=[{"field": "age", "op": "regex", "value": "x"}])
        assert e.value.code == "bad_filter"

    def test_contains_on_int_rejected(self, author_desc):
        with pytest.raises(StudioError) as e:
            _q(author_desc, filters=[{"field": "age", "op": "contains", "value": "3"}])
        assert e.value.code == "bad_filter"

    def test_in_needs_list(self, author_desc):
        with pytest.raises(StudioError) as e:
            _q(author_desc, filters=[{"field": "name", "op": "in", "value": "Ann"}])
        assert e.value.code == "bad_filter"

    def test_filter_json_rejected(self, author_desc):
        with pytest.raises(StudioError) as e:
            _q(author_desc, filters=[{"field": "metadata", "op": "eq", "value": {}}])
        assert e.value.code == "bad_filter"

    def test_filter_binary_rejected(self, author_desc):
        with pytest.raises(StudioError) as e:
            _q(author_desc, filters=[{"field": "avatar", "op": "eq", "value": {}}])
        assert e.value.code == "bad_filter"

    def test_isnull_on_json_allowed(self, author_desc):
        out = _q(author_desc, filters=[{"field": "metadata", "op": "isnull", "value": True}])
        assert "metadata__isnull=True" in out["code"]


class TestSearch:
    def test_search_ors_icontains(self, author_desc):
        out = _q(author_desc, search="ann")
        assert "icontains" in out["code"]
        assert "|" in out["code"]

    def test_search_ignores_unknown_search_fields(self, author_desc):
        author_desc["search_fields"] = ["nope", "name"]
        out = _q(author_desc, search="ann")
        assert "name__icontains" in out["code"]
        assert "nope" not in out["code"]

    def test_search_empty_desc_skipped(self, author_desc):
        author_desc["search_fields"] = []
        out = _q(author_desc, search="ann")
        assert out["q"] is None


class TestSort:
    def test_single_sort(self, author_desc):
        out = _q(author_desc, sort="name")
        assert out["order"] == ["name"]

    def test_desc_sort(self, author_desc):
        out = _q(author_desc, sort="-age")
        assert out["order"] == ["-age"]

    def test_multi_sort(self, author_desc):
        out = _q(author_desc, sort="-age,name")
        assert out["order"] == ["-age", "name"]

    def test_sort_on_json_rejected(self, author_desc):
        with pytest.raises(StudioError) as e:
            _q(author_desc, sort="metadata")
        assert e.value.code == "bad_sort"

    def test_sort_unknown_field(self, author_desc):
        with pytest.raises(StudioError) as e:
            _q(author_desc, sort="nope")
        assert e.value.code == "bad_sort"


class TestCombined:
    def test_multiple_filters_anded(self, author_desc):
        out = _q(author_desc, filters=[
            {"field": "age", "op": "gte", "value": 18},
            {"field": "active", "op": "eq", "value": True},
        ])
        assert " & " in out["code"]
        assert "age__gte" in out["code"]
        assert "active=" in out["code"]

    def test_filter_plus_search(self, author_desc):
        out = _q(author_desc,
                 filters=[{"field": "age", "op": "gte", "value": 18}],
                 search="ann")
        assert "age__gte" in out["code"]
        assert "icontains" in out["code"]
        assert " & " in out["code"]

    def test_enum_filter(self, author_desc, author_enums):
        out = _q(author_desc, author_enums,
                 filters=[{"field": "role", "op": "eq", "value": "admin"}])
        assert out["q"] is not None


class TestTraversal:
    """v0.2.3 — filters and sorts with 'fk.field' dotted paths."""

    @pytest.fixture
    def book_desc(self, tortoise_db):
        return I.describe(Book, StudioConfig())

    def test_filter_author_name_icontains(self, book_desc):
        out = _q(book_desc, filters=[{"field": "author.name", "op": "icontains", "value": "ann"}])
        assert "author__name__icontains" in out["code"]

    def test_filter_author_age_gte(self, book_desc):
        out = _q(book_desc, filters=[{"field": "author.age", "op": "gte", "value": 18}])
        assert "author__age__gte" in out["code"]

    def test_filter_unknown_traversal_field_400(self, book_desc):
        with pytest.raises(StudioError) as e:
            _q(book_desc, filters=[{"field": "author.nope", "op": "eq", "value": "x"}])
        assert e.value.code == "bad_filter"

    def test_filter_traversal_text_op_on_int_400(self, book_desc):
        with pytest.raises(StudioError) as e:
            _q(book_desc, filters=[{"field": "author.age", "op": "contains", "value": "1"}])
        assert e.value.code == "bad_filter"

    def test_sort_author_name_asc(self, book_desc):
        out = _q(book_desc, sort="author.name")
        assert out["order"] == ["author__name"]

    def test_sort_author_name_desc(self, book_desc):
        out = _q(book_desc, sort="-author.name")
        assert out["order"] == ["-author__name"]

    def test_sort_traversal_on_json_400(self, book_desc):
        with pytest.raises(StudioError) as e:
            _q(book_desc, sort="author.metadata")
        assert e.value.code == "bad_sort"
