"""Events emitted by the engine. Clients use them to drive animations and toasts."""

from typing import Annotated, Literal

from pydantic import BaseModel, Field


class PlayerJoined(BaseModel):
    kind: Literal["player_joined"] = "player_joined"
    player_id: str
    name: str


class PlayerLeft(BaseModel):
    kind: Literal["player_left"] = "player_left"
    player_id: str
    kicked: bool = False


class PlayerConnection(BaseModel):
    kind: Literal["player_connection"] = "player_connection"
    player_id: str
    connected: bool


class HostChanged(BaseModel):
    kind: Literal["host_changed"] = "host_changed"
    player_id: str


class GameStarted(BaseModel):
    kind: Literal["game_started"] = "game_started"


class Rolled(BaseModel):
    kind: Literal["rolled"] = "rolled"
    player_id: str
    dice: tuple[int, int]
    total: int


class Scratched(BaseModel):
    kind: Literal["scratched"] = "scratched"
    horse: int
    order: int  # 1-4
    penalty: int


class Penalty(BaseModel):
    kind: Literal["penalty"] = "penalty"
    player_id: str
    horse: int
    sips: int
    reason: Literal["scratched", "rolled_scratched"]


class RaceStarted(BaseModel):
    kind: Literal["race_started"] = "race_started"


class Moved(BaseModel):
    kind: Literal["moved"] = "moved"
    horse: int
    position: int


class Won(BaseModel):
    kind: Literal["won"] = "won"
    horse: int
    pot: int


class Payout(BaseModel):
    kind: Literal["payout"] = "payout"
    player_id: str
    cards: int
    sips: int


class TurnSkipped(BaseModel):
    kind: Literal["turn_skipped"] = "turn_skipped"
    player_id: str
    reason: Literal["timeout", "disconnected"]


AnyEvent = (
    PlayerJoined
    | PlayerLeft
    | PlayerConnection
    | HostChanged
    | GameStarted
    | Rolled
    | Scratched
    | Penalty
    | RaceStarted
    | Moved
    | Won
    | Payout
    | TurnSkipped
)

Event = Annotated[AnyEvent, Field(discriminator="kind")]
