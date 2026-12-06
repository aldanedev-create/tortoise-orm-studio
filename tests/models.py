from __future__ import annotations

from enum import Enum

from tortoise import fields, models


class Role(str, Enum):
    ADMIN = "admin"
    USER = "user"
    STAFF = "staff"


class Author(models.Model):
    id            = fields.IntField(pk=True)
    name          = fields.CharField(max_length=100)
    email         = fields.CharField(max_length=200, null=True)
    bio           = fields.TextField(null=True)
    age           = fields.IntField(null=True)
    active        = fields.BooleanField(default=True)
    role          = fields.CharEnumField(Role, default=Role.USER)
    created_at    = fields.DatetimeField(auto_now_add=True)
    metadata      = fields.JSONField(null=True)
    avatar        = fields.BinaryField(null=True)
    password_hash = fields.CharField(max_length=200, null=True)

    class Meta:
        table = "authors"


class Book(models.Model):
    id        = fields.IntField(pk=True)
    title     = fields.CharField(max_length=200)
    author    = fields.ForeignKeyField("models.Author", related_name="books")
    editor    = fields.ForeignKeyField("models.Author", related_name="edited_books", null=True)
    price     = fields.DecimalField(max_digits=10, decimal_places=2, null=True)
    rating    = fields.FloatField(null=True)
    published = fields.DateField(null=True)
    tags      = fields.ManyToManyField("models.Tag", related_name="books")

    class Meta:
        table = "books"


class Profile(models.Model):
    id      = fields.IntField(pk=True)
    author  = fields.OneToOneField("models.Author", related_name="profile")
    website = fields.CharField(max_length=200, null=True)

    class Meta:
        table = "profiles"


class Tag(models.Model):
    id   = fields.IntField(pk=True)
    name = fields.CharField(max_length=50)

    class Meta:
        table = "tags"


class CustomFK(models.Model):
    id     = fields.IntField(pk=True)
    author = fields.ForeignKeyField(
        "models.Author", related_name="custom_fks", source_field="author_fk"
    )
    note   = fields.CharField(max_length=100, null=True)

    class Meta:
        table = "custom_fks"


class Org(models.Model):
    """Target with a non-pk unique key, for `to_field` FK tests."""
    id    = fields.IntField(pk=True)
    code  = fields.CharField(max_length=20, unique=True)
    name  = fields.CharField(max_length=100)
    class Meta:
        table = "orgs"


class Member(models.Model):
    """FK pointing at Org.code rather than Org.id."""
    id    = fields.IntField(pk=True)
    org   = fields.ForeignKeyField("models.Org", to_field="code", related_name="members")
    note  = fields.CharField(max_length=100, null=True)
    class Meta:
        table = "members"


class MemberAlias(models.Model):
    """`to_field` combined with a custom `source_field` (composite case)."""
    id    = fields.IntField(pk=True)
    org   = fields.ForeignKeyField(
        "models.Org", to_field="code", related_name="aliases", source_field="org_code"
    )
    note  = fields.CharField(max_length=100, null=True)
    class Meta:
        table = "member_aliases"
