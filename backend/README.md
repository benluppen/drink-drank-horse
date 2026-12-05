# Backend

FastAPI + WebSocket server for Drink Drank Horse. See [../docs/SPEC.md](../docs/SPEC.md).

```bash
uv sync                                   # install
uv run uvicorn app.main:app --reload      # dev server on :8000 (WebSocket at /ws)
uv run pytest                             # tests
uv run ruff check . && uv run ruff format .
uv run python -m app.export_schema        # JSON Schema of the WebSocket protocol
```

Run a single worker: rooms live in process memory.

## Layout

- `app/engine/`: the pure game rules (`apply(room, action, rng) -> (room, events)`), with no I/O
- `app/store/`: room storage (in-memory) and player tokens
- `app/ws/handler.py`: the `Hub`, which handles WebSocket sessions, broadcasts and the 60-second turn timer
- `app/schemas.py`: the wire messages, which are the source of truth for the frontend types
