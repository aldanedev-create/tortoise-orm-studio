from __future__ import annotations
import json
import pytest


H = {"x-requested-with": "studio"}


class TestReads:
    async def test_health(self, client_ro):
        r = await client_ro.get("/api/health")
        assert r.status_code == 200
        assert r.json()["ok"] is True

    async def test_schema_has_models(self, client_ro):
        r = await client_ro.get("/api/schema")
        assert r.status_code == 200
        keys = {m["key"] for m in r.json()["models"]}
        assert "models.Author" in keys

    async def test_static_root(self, client_ro):
        r = await client_ro.get("/")
        assert r.status_code == 200
        assert r.headers["content-type"].startswith("text/html")


class TestWrites:
    async def test_create_list_get_update_delete(self, client_rw, tortoise_db):
        # CREATE
        r = await client_rw.post("/api/models/models.Author",
                                  json={"name": "Ann", "age": 30}, headers=H)
        assert r.status_code == 201
        row = r.json()
        pk = row["_pk"]

        # LIST
        r = await client_rw.get("/api/models/models.Author")
        assert r.json()["total"] == 1

        # GET
        r = await client_rw.get(f"/api/models/models.Author/{pk}")
        assert r.json()["name"] == "Ann"

        # UPDATE
        r = await client_rw.patch(f"/api/models/models.Author/{pk}",
                                   json={"age": 31}, headers=H)
        assert r.json()["age"] == 31

        # DELETE
        r = await client_rw.delete(f"/api/models/models.Author/{pk}", headers=H)
        assert r.json() == {"deleted": 1}

    async def test_read_only_blocks_write(self, client_ro):
        r = await client_ro.post("/api/models/models.Author",
                                  json={"name": "X"}, headers=H)
        assert r.status_code == 403
        assert r.json()["error"]["code"] == "read_only"

    async def test_csrf_blocks_write(self, client_rw):
        r = await client_rw.post("/api/models/models.Author", json={"name": "X"})
        assert r.status_code == 403

    async def test_remote_client_blocked(self, client_remote):
        r = await client_remote.get("/api/health")
        assert r.status_code == 403


class TestFiltersAndSort:
    async def test_filter(self, client_rw, seeded):
        r = await client_rw.get(
            "/api/models/models.Author",
            params={"filter": json.dumps([{"field": "age", "op": "gte", "value": 28}])},
        )
        assert r.json()["total"] == 1
        assert r.json()["items"][0]["name"] == "Ann"

    async def test_sort_desc(self, client_rw, seeded):
        r = await client_rw.get("/api/models/models.Author", params={"sort": "-age"})
        ages = [i["age"] for i in r.json()["items"]]
        assert ages == sorted(ages, reverse=True)

    async def test_search(self, client_rw, seeded):
        r = await client_rw.get("/api/models/models.Author", params={"search": "bob"})
        assert r.json()["total"] == 1


class TestPagination:
    async def test_pages(self, client_rw, tortoise_db):
        from tests.models import Author
        for i in range(5):
            await Author.create(name=f"A{i}")
        p1 = await client_rw.get("/api/models/models.Author", params={"page": 1, "limit": 2})
        p3 = await client_rw.get("/api/models/models.Author", params={"page": 3, "limit": 2})
        assert p1.json()["total"] == 5 and len(p1.json()["items"]) == 2
        assert len(p3.json()["items"]) == 1


class TestExport:
    async def test_csv(self, client_rw, seeded):
        r = await client_rw.get("/api/models/models.Author/export", params={"format": "csv"})
        assert r.status_code == 200
        assert "text/csv" in r.headers["content-type"]
        assert "attachment" in r.headers["content-disposition"]

    async def test_json(self, client_rw, seeded):
        r = await client_rw.get("/api/models/models.Author/export", params={"format": "json"})
        assert r.status_code == 200
        assert r.json()[0]["name"] in ("Ann", "Bob")


class TestRelations:
    async def test_backward_fk(self, client_rw, seeded):
        ann, _, bk = seeded
        r = await client_rw.get(f"/api/models/models.Author/{ann.id}/books")
        assert r.json()["total"] == 1
        assert r.json()["items"][0]["title"] == "Hello"

    async def test_m2m_add_remove(self, client_rw, seeded):
        from tests.models import Book, Tag
        ann, _, bk = seeded
        t3 = await Tag.create(name="new")
        r = await client_rw.post(f"/api/models/models.Book/{bk.id}/tags",
                                  json={"ids": [t3.id]}, headers=H)
        assert r.json()["count"] == 1
        r = await client_rw.request("DELETE", f"/api/models/models.Book/{bk.id}/tags",
                                    json={"ids": [t3.id]}, headers=H)
        assert r.json()["count"] == 1


class TestSecurityHeaders:
    async def test_on_success(self, client_ro):
        r = await client_ro.get("/api/health")
        assert r.headers["x-content-type-options"] == "nosniff"
        assert "content-security-policy" in r.headers

    async def test_on_error(self, client_ro):
        r = await client_ro.get("/api/nothing")
        assert r.headers["x-content-type-options"] == "nosniff"
