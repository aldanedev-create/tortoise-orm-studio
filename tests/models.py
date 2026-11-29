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
