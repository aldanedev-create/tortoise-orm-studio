from aiohttp import web
from tortoise import Tortoise, connections
from tortoise_orm_studio import Studio, basic_auth

TORTOISE_ORM = {"connections": {"default": "sqlite://db.sqlite3"},
                "apps": {"models": {"models": ["models"], "default_connection": "default"}}}


async def on_startup(app):
    await Tortoise.init(config=TORTOISE_ORM)


async def on_cleanup(app):
    await connections.close_all()


app = web.Application()
app.on_startup.append(on_startup)
app.on_cleanup.append(on_cleanup)
Studio(read_only=False, auth=basic_auth("admin", "change-me")).mount(app, "aiohttp", prefix="/studio")

if __name__ == "__main__":
    web.run_app(app, port=8080)
