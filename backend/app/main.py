import asyncio
import contextlib
from collections.abc import AsyncIterator

from fastapi import FastAPI, WebSocket

from app.store import MemoryRoomStore
from app.ws.handler import Hub


def create_app(hub: Hub | None = None) -> FastAPI:
    hub = hub or Hub(MemoryRoomStore())

    @contextlib.asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        expiry = asyncio.create_task(hub.run_expiry())
        try:
            yield
        finally:
            expiry.cancel()

    app = FastAPI(title="Drink Drank Horse", lifespan=lifespan)
    app.state.hub = hub

    @app.get("/healthz")
    async def healthz() -> dict[str, str]:
        return {"status": "ok"}

    @app.websocket("/ws")
    async def websocket(ws: WebSocket) -> None:
        await hub.serve(ws)

    return app


app = create_app()
