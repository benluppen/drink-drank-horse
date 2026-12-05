"""WebSocket wire format (see docs/SPEC.md §4). The source of truth for frontend types."""

from typing import Annotated, Literal

from pydantic import BaseModel, Field, TypeAdapter

from app.engine import Event, Phase, Room, rules

# --- client -> server --------------------------------------------------------

NameField = Annotated[str, Field(min_length=1, max_length=64)]


class CreateRoom(BaseModel):
    type: Literal["create_room"]
    name: NameField


class JoinRoom(BaseModel):
    type: Literal["join_room"]
    code: Annotated[str, Field(pattern=r"^[A-Za-z]{4}$")]
    name: NameField


class Resume(BaseModel):
    type: Literal["resume"]
    token: Annotated[str, Field(min_length=1, max_length=128)]


class StartGame(BaseModel):
    type: Literal["start_game"]


class Roll(BaseModel):
    type: Literal["roll"]


class Rematch(BaseModel):
    type: Literal["rematch"]


class Kick(BaseModel):
    type: Literal["kick"]
    player_id: str


class Leave(BaseModel):
    type: Literal["leave"]


ClientMessage = Annotated[
    CreateRoom | JoinRoom | Resume | StartGame | Roll | Rematch | Kick | Leave,
    Field(discriminator="type"),
]
client_message_adapter: TypeAdapter[ClientMessage] = TypeAdapter(ClientMessage)


# --- server -> client --------------------------------------------------------


class RulesView(BaseModel):
    track_lengths: dict[int, int]
    scratch_penalties: list[int]
    turn_timeout_seconds: float
    min_players: int
    max_players: int


class PlayerView(BaseModel):
    id: str
    name: str
    seat: int
    is_host: bool
    connected: bool
    hand_size: int
    sips_drunk: int
    sips_to_give: int


class GameView(BaseModel):
    scratches: list[int]
    positions: dict[int, int]
    pot: int
    turn_player_id: str | None
    turn_number: int
    turn_deadline: float | None  # unix seconds; compare with SnapshotMsg.server_time
    last_roll: tuple[int, int] | None
    winner: int | None


class RoomView(BaseModel):
    code: str
    phase: Phase
    players: list[PlayerView]
    game: GameView | None
    rules: RulesView


class YouView(BaseModel):
    player_id: str
    hand: list[int]


class JoinedMsg(BaseModel):
    type: Literal["joined"] = "joined"
    code: str
    player_id: str
    token: str


class SnapshotMsg(BaseModel):
    type: Literal["snapshot"] = "snapshot"
    room: RoomView
    you: YouView
    server_time: float


class EventMsg(BaseModel):
    type: Literal["event"] = "event"
    event: Event


class ErrorMsg(BaseModel):
    type: Literal["error"] = "error"
    code: str
    message: str


ServerMessage = Annotated[
    JoinedMsg | SnapshotMsg | EventMsg | ErrorMsg, Field(discriminator="type")
]


def build_snapshot(
    room: Room,
    player_id: str,
    *,
    turn_deadline: float | None,
    turn_timeout: float,
    server_time: float,
) -> SnapshotMsg:
    game_view = None
    if room.game is not None:
        g = room.game
        turn_player = room.turn_player()
        game_view = GameView(
            scratches=list(g.scratches),
            positions=dict(g.positions),
            pot=g.pot,
            turn_player_id=turn_player.id if turn_player else None,
            turn_number=g.turn_number,
            turn_deadline=turn_deadline,
            last_roll=g.last_roll,
            winner=g.winner,
        )
    me = room.player(player_id)
    return SnapshotMsg(
        room=RoomView(
            code=room.code,
            phase=room.phase,
            players=[
                PlayerView(
                    id=p.id,
                    name=p.name,
                    seat=p.seat,
                    is_host=p.is_host,
                    connected=p.connected,
                    hand_size=len(p.hand),
                    sips_drunk=p.sips_drunk,
                    sips_to_give=p.sips_to_give,
                )
                for p in room.seated()
            ],
            game=game_view,
            rules=RulesView(
                track_lengths=dict(rules.TRACK_LENGTHS),
                scratch_penalties=list(rules.SCRATCH_PENALTIES),
                turn_timeout_seconds=turn_timeout,
                min_players=rules.MIN_PLAYERS,
                max_players=rules.MAX_PLAYERS,
            ),
        ),
        you=YouView(player_id=player_id, hand=list(me.hand) if me else []),
        server_time=server_time,
    )
