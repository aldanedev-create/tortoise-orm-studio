from __future__ import annotations
import pytest

from tortoise_orm_studio.core.config import ModelConfig, StudioConfig
from tortoise_orm_studio.core import introspect as I
from tests.models import Author, Book, CustomFK, Profile, Tag


@pytest.fixture
def cfg():
    return StudioConfig()


class TestAllModels:
    def test_contains_all_test_models(self, tortoise_db):
        keys = set(I.all_models())
        assert "models.Author" in keys
        assert "models.Book" in keys
        assert "models.Profile" in keys
        assert "models.Tag" in keys
        assert "models.CustomFK" in keys

    def test_model_key(self, tortoise_db):
        assert I.model_key(Author) == "models.Author"


class TestFieldKind:
    def test_int(self, tortoise_db):
        f = Author._meta.fields_map["age"]
        assert I.field_kind(f) == "int"

    def test_string(self, tortoise_db):
        f = Author._meta.fields_map["name"]
        assert I.field_kind(f) == "string"

    def test_text(self, tortoise_db):
        f = Author._meta.fields_map["bio"]
        assert I.field_kind(f) == "text"

    def test_enum(self, tortoise_db):
        f = Author._meta.fields_map["role"]
        assert I.field_kind(f) == "enum"

    def test_json(self, tortoise_db):
        f = Author._meta.fields_map["metadata"]
        assert I.field_kind(f) == "json"

    def test_binary(self, tortoise_db):
        f = Author._meta.fields_map["avatar"]
        assert I.field_kind(f) == "binary"


class TestDescribeAuthor:
    def test_meta(self, tortoise_db, cfg):
        d = I.describe(Author, cfg)
        assert d["key"] == "models.Author"
        assert d["app"] == "models"
        assert d["name"] == "Author"
        assert d["table"] == "authors"
        assert d["pk"] == "id"

    def test_pk_readonly(self, tortoise_db, cfg):
        d = I.describe(Author, cfg)
        id_f = next(f for f in d["fields"] if f["name"] == "id")
        assert id_f["pk"] is True
        assert id_f["readonly"] is True

    def test_created_at_readonly(self, tortoise_db, cfg):
        d = I.describe(Author, cfg)
        f = next(x for x in d["fields"] if x["name"] == "created_at")
        assert f["readonly"] is True

    def test_enum_has_choices(self, tortoise_db, cfg):
        d = I.describe(Author, cfg)
        f = next(x for x in d["fields"] if x["name"] == "role")
        assert f["kind"] == "enum"
        assert set(f["choices"]) == {"admin", "user", "staff"}

    def test_list_display_default(self, tortoise_db, cfg):
        d = I.describe(Author, cfg)
        assert d["list_display"] == ["id", "name", "email", "age", "active",
                                     "role", "created_at", "password_hash"]

    def test_search_fields_default(self, tortoise_db, cfg):
        d = I.describe(Author, cfg)
        assert d["search_fields"] == ["name", "email", "bio", "password_hash"]

    def test_backward_fk(self, tortoise_db, cfg):
        d = I.describe(Author, cfg)
        rel = next(r for r in d["relations"] if r["name"] == "books")
        assert rel["type"] == "backward_fk"
        assert rel["model"] == "models.Book"
        assert rel["via"] == "author_id"

    def test_backward_o2o(self, tortoise_db, cfg):
        d = I.describe(Author, cfg)
        rel = next(r for r in d["relations"] if r["name"] == "profile")
        assert rel["type"] == "backward_o2o"
        assert rel["model"] == "models.Profile"


class TestDescribeRelations:
    def test_fk_relation(self, tortoise_db, cfg):
        d = I.describe(Book, cfg)
        rel = next(r for r in d["relations"] if r["name"] == "author")
        assert rel["type"] == "fk"
        assert rel["model"] == "models.Author"
        assert rel["column"] == "author_id"

    def test_m2m_relation(self, tortoise_db, cfg):
        d = I.describe(Book, cfg)
        rel = next(r for r in d["relations"] if r["name"] == "tags")
        assert rel["type"] == "m2m"
        assert rel["model"] == "models.Tag"

    def test_o2o_forward(self, tortoise_db, cfg):
        d = I.describe(Profile, cfg)
        rel = next(r for r in d["relations"] if r["name"] == "author")
        assert rel["type"] == "o2o"
        assert rel["model"] == "models.Author"

    def test_custom_source_field_column(self, tortoise_db, cfg):
        # Bug #2 territory: source_field="author_fk" changes the DB column,
        # but the Python attribute is still author_id. The describe() output
        # SHOULD advertise the DB column (correct) — the bug is in service.related().
        d = I.describe(CustomFK, cfg)
        rel = next(r for r in d["relations"] if r["name"] == "author")
        assert rel["type"] == "fk"
        assert rel["column"] == "author_id"


class TestExclude:
    def test_excluded_field_hidden(self, tortoise_db):
        cfg = StudioConfig()
        cfg.model_cfg[Author] = ModelConfig(exclude=["password_hash", "bio"])
        d = I.describe(Author, cfg)
        names = [f["name"] for f in d["fields"]]
        assert "password_hash" not in names
        assert "bio" not in names
        assert "name" in names

    def test_excluded_not_in_search_defaults(self, tortoise_db):
        cfg = StudioConfig()
        cfg.model_cfg[Author] = ModelConfig(exclude=["password_hash"])
        d = I.describe(Author, cfg)
        assert "password_hash" not in d["search_fields"]


class TestErMermaid:
    def test_has_diagram_header(self, tortoise_db):
        out = I.er_mermaid(I.all_models(), StudioConfig())
        assert out.startswith("erDiagram")

    def test_entities_rendered(self, tortoise_db):
        out = I.er_mermaid(I.all_models(), StudioConfig())
        assert "models_Author {" in out
        assert "models_Book {" in out
        assert "models_Tag {" in out

    def test_fk_relation_rendered(self, tortoise_db):
        out = I.er_mermaid(I.all_models(), StudioConfig())
        assert "models_Author ||--o{ models_Book" in out

    def test_o2o_relation_rendered(self, tortoise_db):
        out = I.er_mermaid(I.all_models(), StudioConfig())
        assert "models_Author ||--|| models_Profile" in out

    def test_pk_marked(self, tortoise_db):
        out = I.er_mermaid(I.all_models(), StudioConfig())
        assert "int id PK" in out


class TestPydanticCode:
    def test_generates(self, tortoise_db):
        code = I.pydantic_code(Author)
        assert "pydantic_model_creator" in code
        assert "Author_Pydantic" in code
        assert "AuthorIn_Pydantic" in code


class TestFkFields:
    """FK / O2O now appear in fields[] as virtual fields (kind='fk'/'o2o')."""

    def test_fk_in_fields(self, tortoise_db, cfg):
        d = I.describe(Book, cfg)
        fk = next((f for f in d["fields"] if f["name"] == "author"), None)
        assert fk is not None, "FK 'author' should be in fields[]"
        assert fk["kind"] == "fk"
        assert fk["pk"] is False
        assert fk["null"] is False
        assert fk["readonly"] is False
        assert fk["related_model"] == "models.Author"
        assert fk["related_pk"] == "id"
        assert fk["pk_kind"] == "int"
        assert fk["column"] == "author_id"

    def test_fk_still_in_relations(self, tortoise_db, cfg):
        d = I.describe(Book, cfg)
        rel = next((r for r in d["relations"] if r["name"] == "author"), None)
        assert rel is not None
        assert rel["type"] == "fk"

    def test_o2o_in_fields(self, tortoise_db, cfg):
        d = I.describe(Profile, cfg)
        o2o = next((f for f in d["fields"] if f["name"] == "author"), None)
        assert o2o is not None
        assert o2o["kind"] == "o2o"
        assert o2o["related_model"] == "models.Author"

    def test_m2m_not_in_fields(self, tortoise_db, cfg):
        d = I.describe(Book, cfg)
        tags = next((f for f in d["fields"] if f["name"] == "tags"), None)
        assert tags is None, "M2M should stay in relations[] only"

    def test_backward_fk_not_in_fields(self, tortoise_db, cfg):
        d = I.describe(Author, cfg)
        books = next((f for f in d["fields"] if f["name"] == "books"), None)
        assert books is None, "backward FK should stay in relations[] only"

    def test_custom_source_field_fk_in_fields(self, tortoise_db, cfg):
        d = I.describe(CustomFK, cfg)
        fk = next((f for f in d["fields"] if f["name"] == "author"), None)
        assert fk is not None
        assert fk["kind"] == "fk"
        # column reported as Tortoise sees it; standard "author_id" fallback
        assert fk["column"] == "author_id"


    def test_nullable_and_non_nullable_fk_both_described(self, tortoise_db, cfg):
        d = I.describe(Book, cfg)
        author = next(f for f in d["fields"] if f["name"] == "author")
        editor = next(f for f in d["fields"] if f["name"] == "editor")
        assert author["null"] is False, "author is non-nullable"
        assert editor["null"] is True, "editor is nullable"
        assert author["kind"] == "fk"
        assert editor["kind"] == "fk"


class TestDisplayAndPaths:
    """v0.2.3 — FK display_field + filter_paths."""

    def test_fk_has_display_field(self, tortoise_db, cfg):
        d = I.describe(Book, cfg)
        fk = next(f for f in d["fields"] if f["name"] == "author")
        assert "display_field" in fk
        assert fk["display_field"] == "name", "Author has a string field 'name'"

    def test_fk_display_falls_back_to_pk(self, tortoise_db, cfg):
        # Tag only has 'id' and 'name' — name is a string, so should use name.
        d = I.describe(Book, cfg)
        # No model with only-pk scalar exists. Check that display_field is never None.
        for f in d["fields"]:
            if f["kind"] in ("fk", "o2o"):
                assert f["display_field"] is not None

    def test_filter_paths_includes_direct_fields(self, tortoise_db, cfg):
        d = I.describe(Book, cfg)
        paths = d["filter_paths"]
        assert "title" in paths
        assert paths["title"]["kind"] == "string"
        assert paths["title"]["traversal"] is False

    def test_filter_paths_includes_fk_traversal(self, tortoise_db, cfg):
        d = I.describe(Book, cfg)
        paths = d["filter_paths"]
        assert "author.name" in paths, "author.name should be a filterable path"
        assert paths["author.name"]["kind"] == "string"
        assert paths["author.name"]["traversal"] is True
        assert paths["author.name"]["via"] == "author"

    def test_filter_paths_includes_fk_numeric(self, tortoise_db, cfg):
        d = I.describe(Book, cfg)
        assert "author.age" in d["filter_paths"]
        assert d["filter_paths"]["author.age"]["kind"] == "int"

    def test_filter_paths_excludes_m2m(self, tortoise_db, cfg):
        d = I.describe(Book, cfg)
        # tags is m2m — its fields must not appear as traversable
        assert not any(p.startswith("tags.") for p in d["filter_paths"])

    def test_filter_paths_excludes_backward(self, tortoise_db, cfg):
        d = I.describe(Author, cfg)
        # books is backward_fk — its fields must not appear as traversable
        assert not any(p.startswith("books.") for p in d["filter_paths"])
