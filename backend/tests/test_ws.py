import random
import time

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.main import create_app
from app.store import MemoryRoomStore
from app.ws.handler import Hub


@pytest.fixture
def hub() -> Hub:
    return Hub(MemoryRoomStore(), rng=random.Random(1), turn_timeout=60)


@pytest.fixture
def client(hub: Hub):
    with TestClient(create_app(hub)) as c:
        yield c


def recv_until(ws, msg_type: str, **match) -> tuple[dict, list[dict]]:
    """Read messages until one of `msg_type` (matching nested fields); return it and all seen."""
    seen = []
    for _ in range(200):
        msg = ws.receive_json()
        seen.append(msg)
        if msg["type"] != msg_type:
            continue
        body = msg.get("event", msg)
        if all(body.get(k) == v for k, v in match.items()):
            return msg, seen
    raise AssertionError(f"no {msg_type} {match} in {seen}")


def create(ws, name="Kaitlin") -> tuple[dict, dict]:
    ws.send_json({"type": "create_room", "name": name})
    joined, _ = recv_until(ws, "joined")
    snapshot, _ = recv_until(ws, "snapshot")
    return joined, snapshot


def join(ws, code, name="Ben") -> tuple[dict, dict]:
    ws.send_json({"type": "join_room", "code": code, "name": name})
    joined, _ = recv_until(ws, "joined")
    snapshot, _ = recv_until(ws, "snapshot")
    return joined, snapshot


def test_healthz(client):
    assert client.get("/healthz").json() == {"status": "ok"}


def test_create_and_join(client):
    with client.websocket_connect("/ws") as host, client.websocket_connect("/ws") as guest:
        joined, snap = create(host)
        assert len(joined["code"]) == 4
        assert snap["room"]["phase"] == "lobby"
        assert snap["room"]["players"][0]["is_host"]

        _, guest_snap = join(guest, joined["code"].lower())
        assert [p["name"] for p in guest_snap["room"]["players"]] == ["Kaitlin", "Ben"]

        host_snap, seen = recv_until(host, "snapshot")
        assert any(m.get("event", {}).get("kind") == "player_joined" for m in seen)
        assert len(host_snap["room"]["players"]) == 2


def test_join_unknown_room_and_bad_messages(client):
    with client.websocket_connect("/ws") as ws:
        ws.send_json({"type": "join_room", "code": "ZZZZ", "name": "Ben"})
        assert ws.receive_json()["code"] == "room_not_found"
        ws.send_text("not json")
        assert ws.receive_json()["code"] == "bad_request"
        ws.send_json({"type": "roll"})
        assert ws.receive_json()["code"] == "not_in_room"


def test_full_game_flow(client):
    with client.websocket_connect("/ws") as host, client.websocket_connect("/ws") as guest:
        joined, _ = create(host)
        join(guest, joined["code"])

        guest.send_json({"type": "start_game"})
        assert recv_until(guest, "error")[0]["code"] == "not_host"

        host.send_json({"type": "start_game"})
        snap, _ = recv_until(
            host,
            "snapshot",
        )
        while snap["room"]["phase"] != "scratch":
            snap, _ = recv_until(host, "snapshot")
        guest_snap, _ = recv_until(guest, "snapshot")
        while guest_snap["room"]["phase"] != "scratch":
            guest_snap, _ = recv_until(guest, "snapshot")

        # Hands are private but add up to the full deck.
        assert len(snap["you"]["hand"]) + len(guest_snap["you"]["hand"]) == 44
        assert snap["room"]["game"]["turn_deadline"] is not None

        sockets = {joined["player_id"]: host, guest_snap["you"]["player_id"]: guest}
        game = snap["room"]["game"]
        for _ in range(2000):
            turn = game["turn_player_id"]
            if turn is None:
                break
            ws = sockets[turn]
            ws.send_json({"type": "roll"})
            snap, _ = recv_until(ws, "snapshot")
            game = snap["room"]["game"]
            # Keep the other socket's queue drained.
            other = guest if ws is host else host
            recv_until(other, "snapshot")

        assert snap["room"]["phase"] == "finished"
        assert game["winner"] is not None
        assert "pot" not in game
        # The player whose snapshot this is gives out one sip per winning card they hold.
        me = next(p for p in snap["room"]["players"] if p["id"] == snap["you"]["player_id"])
        assert me["sips_to_give"] == snap["you"]["hand"].count(game["winner"])


def test_resume_after_disconnect(client):
    with client.websocket_connect("/ws") as host:
        joined, _ = create(host)
        with client.websocket_connect("/ws") as guest:
            guest_joined, _ = join(guest, joined["code"])
            recv_until(host, "snapshot")

        event, _ = recv_until(host, "event", kind="player_connection", connected=False)
        assert event["event"]["player_id"] == guest_joined["player_id"]

        with client.websocket_connect("/ws") as guest_again:
            guest_again.send_json({"type": "resume", "token": guest_joined["token"]})
            rejoined, _ = recv_until(guest_again, "joined")
            assert rejoined["player_id"] == guest_joined["player_id"]
            snap, _ = recv_until(guest_again, "snapshot")
            me = next(p for p in snap["room"]["players"] if p["id"] == rejoined["player_id"])
            assert me["connected"]

        with client.websocket_connect("/ws") as stranger:
            stranger.send_json({"type": "resume", "token": "nope"})
            assert stranger.receive_json()["code"] == "invalid_token"


def test_turn_timer_skips_idle_player():
    hub = Hub(MemoryRoomStore(), rng=random.Random(1), turn_timeout=0.2)
    with (
        TestClient(create_app(hub)) as client,
        client.websocket_connect("/ws") as host,
        client.websocket_connect("/ws") as guest,
    ):
        joined, _ = create(host)
        join(guest, joined["code"])
        host.send_json({"type": "start_game"})
        event, _ = recv_until(host, "event", kind="turn_skipped", reason="timeout")
        assert event["event"]["player_id"] == joined["player_id"]
        snap, _ = recv_until(host, "snapshot")
        assert snap["room"]["game"]["turn_player_id"] != joined["player_id"]


def test_disconnected_player_is_removed_after_grace():
    hub = Hub(MemoryRoomStore(), rng=random.Random(1), reconnect_grace=0.2)
    with TestClient(create_app(hub)) as client, client.websocket_connect("/ws") as host:
        joined, _ = create(host)
        with client.websocket_connect("/ws") as guest:
            guest_joined, _ = join(guest, joined["code"])
        # The guest closed their tab and never came back.
        event, _ = recv_until(host, "event", kind="player_left")
        assert event["event"]["player_id"] == guest_joined["player_id"]
        snap, _ = recv_until(host, "snapshot")
        assert [p["id"] for p in snap["room"]["players"]] == [joined["player_id"]]

        # Their saved session no longer gets them back in.
        with client.websocket_connect("/ws") as guest_again:
            guest_again.send_json({"type": "resume", "token": guest_joined["token"]})
            assert recv_until(guest_again, "error")[0]["code"] == "invalid_token"


def test_resume_within_grace_keeps_the_seat():
    hub = Hub(MemoryRoomStore(), rng=random.Random(1), reconnect_grace=0.5)
    with TestClient(create_app(hub)) as client, client.websocket_connect("/ws") as host:
        joined, _ = create(host)
        with client.websocket_connect("/ws") as guest:
            guest_joined, _ = join(guest, joined["code"])
        recv_until(host, "event", kind="player_connection", connected=False)

        with client.websocket_connect("/ws") as guest_again:
            guest_again.send_json({"type": "resume", "token": guest_joined["token"]})
            recv_until(guest_again, "joined")
            time.sleep(0.8)  # well past the grace period
            guest_again.send_json({"type": "start_game"})  # not the host: answered with an error
            assert recv_until(guest_again, "error")[0]["code"] == "not_host"
            snap = hub._snapshot(hub.store.get(joined["code"]), joined["player_id"])
            assert guest_joined["player_id"] in [p.id for p in snap.room.players]


def test_kick_and_leave(client, hub):
    with client.websocket_connect("/ws") as host, client.websocket_connect("/ws") as guest:
        joined, _ = create(host)
        guest_joined, _ = join(guest, joined["code"])

        host.send_json({"type": "kick", "player_id": guest_joined["player_id"]})
        assert recv_until(guest, "error")[0]["code"] == "kicked"
        with pytest.raises(WebSocketDisconnect):
            for _ in range(10):
                guest.receive_json()

        host.send_json({"type": "leave"})
        with pytest.raises(WebSocketDisconnect):
            for _ in range(10):
                host.receive_json()

    assert hub.store.get(joined["code"]) is None


def test_mid_game_join_gets_a_hand(client):
    with (
        client.websocket_connect("/ws") as host,
        client.websocket_connect("/ws") as guest,
        client.websocket_connect("/ws") as late,
    ):
        joined, _ = create(host)
        join(guest, joined["code"])
        host.send_json({"type": "start_game"})
        recv_until(host, "event", kind="game_started")

        _, snap = join(late, joined["code"], name="Late")
        assert snap["room"]["phase"] == "scratch"
        assert len(snap["you"]["hand"]) == 22  # 44 // 2 starting players
