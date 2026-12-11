"""WebSocket hub: sessions, broadcasting and turn timers around the pure engine."""

import asyncio
import contextlib
import logging
import random
import secrets
import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass

import anyio
from fastapi import WebSocket, WebSocketDisconnect
from pydantic import BaseModel, ValidationError

from app import engine
from app import schemas as wire
from app.engine import GameError, rules
from app.store import RoomRecord, RoomStore

log = logging.getLogger(__name__)

MAX_MESSAGE_CHARS = 4096

# Application close codes (4000-4999).
CLOSE_REPLACED = 4001  # the same player connected from somewhere else
CLOSE_KICKED = 4002
CLOSE_EXPIRED = 4003


@dataclass(frozen=True)
class Session:
    code: str
    player_id: str


def _new_player_id() -> str:
    return uuid.uuid4().hex[:12]


class Hub:
    def __init__(
        self,
        store: RoomStore,
        *,
        turn_timeout: float = rules.TURN_TIMEOUT_SECONDS,
        reconnect_grace: float = rules.RECONNECT_GRACE_SECONDS,
        room_ttl: float = rules.ROOM_IDLE_TTL_SECONDS,
        rng: random.Random | None = None,
        clock: Callable[[], float] = time.time,
    ) -> None:
        self.store = store
        self.turn_timeout = turn_timeout
        self.reconnect_grace = reconnect_grace
        self.room_ttl = room_ttl
        self.rng = rng or secrets.SystemRandom()
        self.clock = clock
        self._connections: dict[str, dict[str, WebSocket]] = {}  # code -> player_id -> ws
        self._timers: dict[str, asyncio.Task[None]] = {}
        self._deadlines: dict[str, tuple[int, float]] = {}  # code -> (turn_number, deadline)
        # (code, player_id) -> task that removes a disconnected player if they don't come back
        self._departures: dict[tuple[str, str], asyncio.Task[None]] = {}

    # --- connection loop -----------------------------------------------------

    async def serve(self, ws: WebSocket) -> None:
        await ws.accept()
        session: Session | None = None
        try:
            while True:
                text = await ws.receive_text()
                message = self._parse(text)
                if message is None:
                    await self._send(ws, wire.ErrorMsg(code="bad_request", message="Bad message."))
                    continue
                session, keep_open = await self._dispatch(ws, session, message)
                if not keep_open:
                    return
        except WebSocketDisconnect:
            pass
        finally:
            if session is not None:
                # The connection task may already be cancelled (server shutdown, test client
                # teardown); shield so the cleanup isn't cut off at its first await.
                with anyio.CancelScope(shield=True):
                    await self._handle_disconnect(ws, session)

    @staticmethod
    def _parse(text: str) -> BaseModel | None:
        if len(text) > MAX_MESSAGE_CHARS:
            return None
        try:
            return wire.client_message_adapter.validate_json(text)
        except ValidationError:
            return None

    async def _dispatch(
        self, ws: WebSocket, session: Session | None, message: BaseModel
    ) -> tuple[Session | None, bool]:
        try:
            if isinstance(message, wire.CreateRoom | wire.JoinRoom | wire.Resume):
                if session is not None:
                    raise GameError("already_in_room", "You're already in a room.")
                match message:
                    case wire.CreateRoom(name=name):
                        return await self._create(ws, name), True
                    case wire.JoinRoom(code=code, name=name):
                        return await self._join(ws, code, name), True
                    case wire.Resume(token=token):
                        return await self._resume(ws, token), True

            if session is None:
                raise GameError("not_in_room", "Create or join a room first.")
            pid = session.player_id
            match message:
                case wire.StartGame():
                    await self._act(session, engine.StartGame(by=pid))
                case wire.Rematch():
                    await self._act(session, engine.Rematch(by=pid))
                case wire.Roll():
                    await self._act(session, engine.Roll(player_id=pid))
                case wire.Kick(player_id=target):
                    await self._kick(session, target)
                case wire.Leave():
                    await self._leave(ws, session)
                    return None, False
        except GameError as e:
            await self._send(ws, wire.ErrorMsg(code=e.code, message=e.message))
        return session, True

    # --- session messages ----------------------------------------------------

    async def _create(self, ws: WebSocket, name: str) -> Session:
        record = self.store.create(self.clock())
        async with record.lock:
            pid = _new_player_id()
            try:
                events = self._commit(record, engine.AddPlayer(player_id=pid, name=name))
            except GameError:
                self.store.delete(record.room.code)
                raise
            return await self._admit(ws, record, pid, events)

    async def _join(self, ws: WebSocket, code: str, name: str) -> Session:
        record = self._record(code)
        async with record.lock:
            pid = _new_player_id()
            events = self._commit(record, engine.AddPlayer(player_id=pid, name=name))
            return await self._admit(ws, record, pid, events)

    async def _resume(self, ws: WebSocket, token: str) -> Session:
        found = self.store.resolve_token(token)
        if found is None:
            raise GameError("invalid_token", "That game session has expired.")
        record, pid = found
        async with record.lock:
            if record.room.player(pid) is None:
                self.store.revoke_token(record, pid)
                raise GameError("invalid_token", "That game session has expired.")
            old_ws = self._connections.get(record.room.code, {}).get(pid)
            events = self._commit(record, engine.SetConnected(player_id=pid, connected=True))
            session = await self._admit(ws, record, pid, events, token=token)
            if old_ws is not None and old_ws is not ws:
                await self._send(
                    old_ws, wire.ErrorMsg(code="replaced", message="You joined from elsewhere.")
                )
                await self._close(old_ws, CLOSE_REPLACED)
            return session

    async def _admit(
        self,
        ws: WebSocket,
        record: RoomRecord,
        pid: str,
        events: list,
        token: str | None = None,
    ) -> Session:
        code = record.room.code
        token = token or self.store.issue_token(record, pid)
        self._cancel_departure(code, pid)
        self._connections.setdefault(code, {})[pid] = ws
        await self._send(ws, wire.JoinedMsg(code=code, player_id=pid, token=token))
        await self._broadcast(record, events)
        return Session(code=code, player_id=pid)

    # --- game messages -------------------------------------------------------

    async def _act(self, session: Session, action: engine.Action) -> None:
        record = self._record(session.code)
        async with record.lock:
            events = self._commit(record, action)
            await self._broadcast(record, events)

    async def _kick(self, session: Session, target: str) -> None:
        record = self._record(session.code)
        async with record.lock:
            events = self._commit(
                record, engine.RemovePlayer(player_id=target, by=session.player_id)
            )
            self.store.revoke_token(record, target)
            kicked_ws = self._connections.get(session.code, {}).pop(target, None)
            await self._broadcast(record, events)
        if kicked_ws is not None:
            await self._send(
                kicked_ws, wire.ErrorMsg(code="kicked", message="The host removed you.")
            )
            await self._close(kicked_ws, CLOSE_KICKED)

    async def _leave(self, ws: WebSocket, session: Session) -> None:
        record = self.store.get(session.code)
        if record is not None:
            async with record.lock:
                if record.room.player(session.player_id) is not None:
                    events = self._commit(
                        record,
                        engine.RemovePlayer(player_id=session.player_id, by=session.player_id),
                    )
                    self.store.revoke_token(record, session.player_id)
                    self._connections.get(session.code, {}).pop(session.player_id, None)
                    await self._broadcast(record, events)
                if not record.room.players:
                    self._drop_room(session.code)
        await self._close(ws, 1000)

    async def _handle_disconnect(self, ws: WebSocket, session: Session) -> None:
        record = self.store.get(session.code)
        if record is None:
            return
        async with record.lock:
            connections = self._connections.get(session.code, {})
            if connections.get(session.player_id) is not ws:
                return  # replaced, kicked or already gone
            del connections[session.player_id]
            if record.room.player(session.player_id) is None:
                return
            events = self._commit(
                record, engine.SetConnected(player_id=session.player_id, connected=False)
            )
            # Schedule before the first await so the departure can't be skipped.
            self._schedule_departure(session.code, session.player_id)
            await self._broadcast(record, events)

    # --- reconnect grace -----------------------------------------------------

    def _schedule_departure(self, code: str, pid: str) -> None:
        """Remove a disconnected player unless they resume within the grace period."""
        self._cancel_departure(code, pid)
        self._departures[(code, pid)] = asyncio.create_task(self._depart_after_grace(code, pid))

    def _cancel_departure(self, code: str, pid: str) -> None:
        task = self._departures.pop((code, pid), None)
        if task is not None and task is not asyncio.current_task():
            task.cancel()

    async def _depart_after_grace(self, code: str, pid: str) -> None:
        await asyncio.sleep(self.reconnect_grace)
        if self._departures.get((code, pid)) is asyncio.current_task():
            del self._departures[(code, pid)]
        record = self.store.get(code)
        if record is None:
            return
        async with record.lock:
            if pid in self._connections.get(code, {}) or record.room.player(pid) is None:
                return  # came back, or already left or kicked
            try:
                events = self._commit(record, engine.RemovePlayer(player_id=pid, by=pid))
            except GameError:
                return
            self.store.revoke_token(record, pid)
            await self._broadcast(record, events)
            if not record.room.players:
                self._drop_room(code)

    # --- state changes and fan-out -------------------------------------------

    def _record(self, code: str) -> RoomRecord:
        record = self.store.get(code)
        if record is None:
            raise GameError("room_not_found", "There's no room with that code.")
        return record

    def _commit(self, record: RoomRecord, action: engine.Action) -> list:
        """Apply an action. Call with `record.lock` held."""
        record.room, events = engine.apply(record.room, action, self.rng)
        record.last_active = self.clock()
        self._sync_timer(record)
        return events

    async def _broadcast(self, record: RoomRecord, events: list) -> None:
        code = record.room.code
        event_texts = [wire.EventMsg(event=e).model_dump_json() for e in events]
        for pid, ws in list(self._connections.get(code, {}).items()):
            try:
                for text in event_texts:
                    await ws.send_text(text)
                await ws.send_text(self._snapshot(record, pid).model_dump_json())
            except Exception:
                log.debug("send to %s in %s failed", pid, code, exc_info=True)

    def _snapshot(self, record: RoomRecord, player_id: str) -> wire.SnapshotMsg:
        game = record.room.game
        deadline = self._deadlines.get(record.room.code)
        turn_deadline = None
        if game is not None and deadline is not None and deadline[0] == game.turn_number:
            turn_deadline = deadline[1]
        return wire.build_snapshot(
            record.room,
            player_id,
            turn_deadline=turn_deadline,
            turn_timeout=self.turn_timeout,
            server_time=self.clock(),
        )

    @staticmethod
    async def _send(ws: WebSocket, message: BaseModel) -> None:
        with contextlib.suppress(Exception):
            await ws.send_text(message.model_dump_json())

    @staticmethod
    async def _close(ws: WebSocket, code: int) -> None:
        with contextlib.suppress(Exception):
            await ws.close(code)

    # --- turn timer ----------------------------------------------------------

    def _sync_timer(self, record: RoomRecord) -> None:
        """(Re)start the turn timer whenever the turn moves; stop it when no one is up."""
        code = record.room.code
        game = record.room.game
        turn_player = record.room.turn_player()
        if game is None or not record.room.in_play or turn_player is None:
            self._cancel_timer(code)
            return
        current = self._deadlines.get(code)
        if current is not None and current[0] == game.turn_number:
            return
        self._cancel_timer(code)
        self._deadlines[code] = (game.turn_number, self.clock() + self.turn_timeout)
        self._timers[code] = asyncio.create_task(self._expire_turn(code, game.turn_number))

    def _cancel_timer(self, code: str) -> None:
        self._deadlines.pop(code, None)
        task = self._timers.pop(code, None)
        if task is not None and task is not asyncio.current_task():
            task.cancel()

    async def _expire_turn(self, code: str, turn_number: int) -> None:
        await asyncio.sleep(self.turn_timeout)
        if self._timers.get(code) is asyncio.current_task():
            del self._timers[code]
        record = self.store.get(code)
        if record is None:
            return
        async with record.lock:
            try:
                events = self._commit(record, engine.SkipTurn(turn_number=turn_number))
            except GameError:
                return
            await self._broadcast(record, events)

    # --- cleanup -------------------------------------------------------------

    def _drop_room(self, code: str) -> None:
        self._cancel_timer(code)
        for key in [k for k in self._departures if k[0] == code]:
            self._cancel_departure(*key)
        self._connections.pop(code, None)
        self.store.delete(code)

    async def expire_idle_rooms(self) -> None:
        cutoff = self.clock() - self.room_ttl
        for record in self.store.idle_since(cutoff):
            code = record.room.code
            for ws in list(self._connections.get(code, {}).values()):
                await self._close(ws, CLOSE_EXPIRED)
            self._drop_room(code)

    async def run_expiry(self, interval: float = 60.0) -> None:
        while True:
            await asyncio.sleep(interval)
            try:
                await self.expire_idle_rooms()
            except Exception:
                log.exception("room expiry failed")
