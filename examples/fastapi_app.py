from fastapi import FastAPI
from tortoise.contrib.fastapi import register_tortoise
from tortoise_orm_studio import Studio, basic_auth

TORTOISE_ORM = {"connections": {"default": "sqlite://db.sqlite3"},
                "apps": {"models": {"models": ["models"], "default_connection": "default"}}}
app = FastAPI()
register_tortoise(app, config=TORTOISE_ORM, generate_schemas=True)
studio = Studio(read_only=False, auth=basic_auth("admin", "change-me"))
studio.mount(app, "fastapi", prefix="/studio")   # open http://127.0.0.1:8000/studio/
