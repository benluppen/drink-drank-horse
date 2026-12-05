"""Game state models. The engine treats these as values: `apply` returns a new copy."""

from enum import StrEnum

from pydantic import BaseModel, Field


class Phase(StrEnum):
    LOBBY = "lobby"
    SCRATCH = "scratch"
    RACE = "race"
    FINISHED = "finished"


class Player(BaseModel):
    id: str
    name: str
    seat: int
    is_host: bool = False
    connected: bool = True
    hand: list[int] = Field(default_factory=list)
    sips_drunk: int = 0
    sips_to_give: int = 0


class Game(BaseModel):
    scratches: list[int] = Field(default_factory=list)
    positions: dict[int, int]
    pot: int = 0
    turn_seat: int | None = None
    # Increments every time the turn moves; lets the turn timer detect stale skips.
    turn_number: int = 0
    last_roll: tuple[int, int] | None = None
    winner: int | None = None
    start_hand_size: int


class Room(BaseModel):
    code: str
    phase: Phase = Phase.LOBBY
    players: list[Player] = Field(default_factory=list)
    game: Game | None = None

    def player(self, player_id: str) -> Player | None:
        return next((p for p in self.players if p.id == player_id), None)

    def by_seat(self, seat: int) -> Player | None:
        return next((p for p in self.players if p.seat == seat), None)

    def seated(self) -> list[Player]:
        return sorted(self.players, key=lambda p: p.seat)

    @property
    def in_play(self) -> bool:
        return self.game is not None and self.phase in (Phase.SCRATCH, Phase.RACE)

    def turn_player(self) -> Player | None:
        if self.game is None or self.game.turn_seat is None:
            return None
        return self.by_seat(self.game.turn_seat)
