"""Print the JSON Schema of the WebSocket protocol, for generating frontend types.

uv run python -m app.export_schema > ../frontend/src/api/protocol.schema.json
"""

import json

from pydantic import TypeAdapter

from app.schemas import ClientMessage, ServerMessage


def protocol_schema() -> dict:
    return {
        "client": TypeAdapter(ClientMessage).json_schema(),
        "server": TypeAdapter(ServerMessage).json_schema(),
    }


if __name__ == "__main__":
    print(json.dumps(protocol_schema(), indent=2))
