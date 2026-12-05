"""Room storage. v1 keeps everything in process memory (run a single uvicorn worker)."""

import asyncio
import hashlib
import secrets
from dataclasses import dataclass, field
from typing import Protocol

from app.engine import Room

# No I or O, to avoid confusion with 1 and 0.
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ"
CODE_LENGTH = 4


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


@dataclass
class RoomRecord:
    room: Room
    created_at: float
    last_active: float
    # player_id -> sha256(token); the raw token is only ever held by the client.
    token_hashes: dict[str, str] = field(default_factory=dict)
    # Serializes every change to this room.
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)


class RoomStore(Protocol):
    def create(self, now: float) -> RoomRecord: ...
    def get(self, code: str) -> RoomRecord | None: ...
    def delete(self, code: str) -> None: ...
    def issue_token(self, record: RoomRecord, player_id: str) -> str: ...
    def revoke_token(self, record: RoomRecord, player_id: str) -> None: ...
    def resolve_token(self, token: str) -> tuple[RoomRecord, str] | None: ...
    def idle_since(self, cutoff: float) -> list[RoomRecord]: ...


class MemoryRoomStore:
    def __init__(self) -> None:
        self._rooms: dict[str, RoomRecord] = {}
        self._tokens: dict[str, tuple[str, str]] = {}  # token hash -> (code, player_id)
        self._rng = secrets.SystemRandom()

    def create(self, now: float) -> RoomRecord:
        while True:
            code = "".join(self._rng.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
            if code not in self._rooms:
                break
        record = RoomRecord(room=Room(code=code), created_at=now, last_active=now)
        self._rooms[code] = record
        return record

    def get(self, code: str) -> RoomRecord | None:
        return self._rooms.get(code.upper())

    def delete(self, code: str) -> None:
        record = self._rooms.pop(code, None)
        if record is not None:
            for token_hash in record.token_hashes.values():
                self._tokens.pop(token_hash, None)

    def issue_token(self, record: RoomRecord, player_id: str) -> str:
        self.revoke_token(record, player_id)
        token = secrets.token_urlsafe(24)
        token_hash = hash_token(token)
        record.token_hashes[player_id] = token_hash
        self._tokens[token_hash] = (record.room.code, player_id)
        return token

    def revoke_token(self, record: RoomRecord, player_id: str) -> None:
        token_hash = record.token_hashes.pop(player_id, None)
        if token_hash is not None:
            self._tokens.pop(token_hash, None)

    def resolve_token(self, token: str) -> tuple[RoomRecord, str] | None:
        found = self._tokens.get(hash_token(token))
        if found is None:
            return None
        code, player_id = found
        record = self._rooms.get(code)
        return (record, player_id) if record is not None else None

    def idle_since(self, cutoff: float) -> list[RoomRecord]:
        return [r for r in self._rooms.values() if r.last_active < cutoff]
