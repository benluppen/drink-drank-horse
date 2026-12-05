"""The pure game engine: `apply(room, action, rng) -> (new_room, events)`.

No I/O and no clocks. All randomness comes from the `rng` argument, so tests can seed it.
"""

import random
from dataclasses import dataclass

from . import rules
from .events import (
    AnyEvent,
    GameStarted,
    HostChanged,
    Moved,
    Payout,
    Penalty,
    PlayerConnection,
    PlayerJoined,
    PlayerLeft,
    RaceStarted,
    Rolled,
    Scratched,
    TurnSkipped,
    Won,
)
from .state import Game, Phase, Player, Room


class GameError(Exception):
    """A rejected action. `code` is stable and safe to show to clients."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass(frozen=True)
class AddPlayer:
    player_id: str
    name: str


@dataclass(frozen=True)
class SetConnected:
    player_id: str
    connected: bool


@dataclass(frozen=True)
class RemovePlayer:
    """Leave when `by == player_id`, otherwise a kick (host only)."""

    player_id: str
    by: str


@dataclass(frozen=True)
class StartGame:
    by: str


@dataclass(frozen=True)
class Rematch:
    by: str


@dataclass(frozen=True)
class Roll:
    player_id: str


@dataclass(frozen=True)
class SkipTurn:
    """Issued by the turn timer. Ignored (stale_turn) if the turn already moved on."""

    turn_number: int


Action = AddPlayer | SetConnected | RemovePlayer | StartGame | Rematch | Roll | SkipTurn


def apply(room: Room, action: Action, rng: random.Random) -> tuple[Room, list[AnyEvent]]:
    new = room.model_copy(deep=True)
    events: list[AnyEvent] = []
    match action:
        case AddPlayer():
            _add_player(new, action, rng, events)
        case SetConnected():
            _set_connected(new, action, events)
        case RemovePlayer():
            _remove_player(new, action, events)
        case StartGame():
            _deal(new, action.by, Phase.LOBBY, rng, events)
        case Rematch():
            _deal(new, action.by, Phase.FINISHED, rng, events)
        case Roll():
            _roll(new, action.player_id, rng, events)
        case SkipTurn():
            _skip_turn(new, action.turn_number, events)
    return new, events


# --- players -----------------------------------------------------------------


def _require_player(room: Room, player_id: str) -> Player:
    player = room.player(player_id)
    if player is None:
        raise GameError("unknown_player", "That player is not in this room.")
    return player


def _require_host(room: Room, player_id: str) -> Player:
    player = _require_player(room, player_id)
    if not player.is_host:
        raise GameError("not_host", "Only the host can do that.")
    return player


def _add_player(room: Room, action: AddPlayer, rng: random.Random, events: list) -> None:
    name = " ".join(action.name.split())
    if not name or len(name) > rules.MAX_NAME_LENGTH:
        raise GameError("invalid_name", f"Names must be 1-{rules.MAX_NAME_LENGTH} characters.")
    if any(p.name.casefold() == name.casefold() for p in room.players):
        raise GameError("name_taken", "Someone in this room already has that name.")
    if len(room.players) >= rules.MAX_PLAYERS:
        raise GameError("room_full", f"Rooms hold at most {rules.MAX_PLAYERS} players.")
    if room.player(action.player_id) is not None:
        raise GameError("already_joined", "That player is already in this room.")

    seat = max((p.seat for p in room.players), default=-1) + 1
    player = Player(id=action.player_id, name=name, seat=seat, is_host=not room.players)

    if room.in_play:
        assert room.game is not None
        # Late joiners draw from a fresh deck without scratched horses,
        # so they never owe for a scratch that already happened.
        deck = [c for c in rules.full_deck() if c not in room.game.scratches]
        player.hand = sorted(rng.sample(deck, min(room.game.start_hand_size, len(deck))))

    room.players.append(player)
    events.append(PlayerJoined(player_id=player.id, name=player.name))
    _unpark_turn(room, events)


def _set_connected(room: Room, action: SetConnected, events: list) -> None:
    player = _require_player(room, action.player_id)
    if player.connected == action.connected:
        return
    player.connected = action.connected
    events.append(PlayerConnection(player_id=player.id, connected=player.connected))

    if not player.connected and room.in_play and room.turn_player() is player:
        events.append(TurnSkipped(player_id=player.id, reason="disconnected"))
        _advance_turn(room, events)
    _ensure_host(room, events)
    _unpark_turn(room, events)


def _remove_player(room: Room, action: RemovePlayer, events: list) -> None:
    target = _require_player(room, action.player_id)
    kicked = action.by != action.player_id
    if kicked:
        _require_host(room, action.by)

    was_their_turn = room.in_play and room.turn_player() is target
    room.players.remove(target)
    events.append(PlayerLeft(player_id=target.id, kicked=kicked))

    if was_their_turn:
        _advance_turn(room, events)
    _ensure_host(room, events)


def _ensure_host(room: Room, events: list) -> None:
    """Keep exactly one host, preferring the connected player with the lowest seat."""
    if not room.players:
        return
    host = next((p for p in room.players if p.is_host), None)
    if host is not None and host.connected:
        return
    connected = [p for p in room.seated() if p.connected]
    if connected:
        new_host = connected[0]
    elif host is None:
        new_host = room.seated()[0]
    else:
        return
    if host is not None:
        host.is_host = False
    new_host.is_host = True
    events.append(HostChanged(player_id=new_host.id))


# --- turns -------------------------------------------------------------------


def _advance_turn(room: Room, events: list) -> None:
    """Move the turn to the next connected player in seat order."""
    game = room.game
    assert game is not None
    seated = room.seated()
    game.turn_number += 1
    if not seated:
        game.turn_seat = None
        return

    current = game.turn_seat
    start = 0
    if current is not None:
        start = next((i for i, p in enumerate(seated) if p.seat > current), 0)
    rotation = seated[start:] + seated[:start]

    if not any(p.connected for p in rotation):
        # Nobody is here; park the turn until someone reconnects or joins.
        game.turn_seat = rotation[0].seat
        return
    for player in rotation:
        if player.connected:
            game.turn_seat = player.seat
            return
        events.append(TurnSkipped(player_id=player.id, reason="disconnected"))


def _unpark_turn(room: Room, events: list) -> None:
    """If the turn is parked on an absent player and someone is present, move it on."""
    if not room.in_play:
        return
    current = room.turn_player()
    if current is not None and current.connected:
        return
    if not any(p.connected for p in room.players):
        return
    if current is not None:
        events.append(TurnSkipped(player_id=current.id, reason="disconnected"))
    _advance_turn(room, events)


def _skip_turn(room: Room, turn_number: int, events: list) -> None:
    if not room.in_play or room.game is None or room.game.turn_number != turn_number:
        raise GameError("stale_turn", "That turn is already over.")
    current = room.turn_player()
    if current is not None:
        events.append(TurnSkipped(player_id=current.id, reason="timeout"))
    _advance_turn(room, events)


# --- game flow ---------------------------------------------------------------


def _deal(room: Room, by: str, expected_phase: Phase, rng: random.Random, events: list) -> None:
    _require_host(room, by)
    if room.phase != expected_phase:
        raise GameError("wrong_phase", "You can't start a game right now.")
    if len(room.players) < rules.MIN_PLAYERS:
        raise GameError("not_enough_players", f"You need at least {rules.MIN_PLAYERS} players.")

    seated = room.seated()
    for player in seated:
        player.hand = []
        player.sips_drunk = 0
        player.sips_to_give = 0

    deck = rules.full_deck()
    rng.shuffle(deck)
    for i, card in enumerate(deck):
        seated[i % len(seated)].hand.append(card)
    for player in seated:
        player.hand.sort()

    room.game = Game(
        positions={horse: 0 for horse in rules.HORSES},
        start_hand_size=rules.start_hand_size(len(seated)),
    )
    room.phase = Phase.SCRATCH
    events.append(GameStarted())
    _advance_turn(room, events)


def _roll(room: Room, player_id: str, rng: random.Random, events: list) -> None:
    player = _require_player(room, player_id)
    if not room.in_play or room.game is None:
        raise GameError("wrong_phase", "There's nothing to roll for right now.")
    game = room.game
    if room.turn_player() is not player:
        raise GameError("not_your_turn", "It's not your turn.")

    dice = (rng.randint(1, 6), rng.randint(1, 6))
    total = dice[0] + dice[1]
    game.last_roll = dice
    events.append(Rolled(player_id=player.id, dice=dice, total=total))

    if total in game.scratches:
        penalty = rules.SCRATCH_PENALTIES[game.scratches.index(total)]
        _charge(room, player, penalty, total, "rolled_scratched", events)
    elif room.phase == Phase.SCRATCH:
        _scratch(room, total, events)
    else:
        _move(room, total, events)

    if room.phase != Phase.FINISHED:
        _advance_turn(room, events)


def _charge(room: Room, player: Player, sips: int, horse: int, reason, events: list) -> None:
    assert room.game is not None
    player.sips_drunk += sips
    room.game.pot += sips
    events.append(Penalty(player_id=player.id, horse=horse, sips=sips, reason=reason))


def _scratch(room: Room, horse: int, events: list) -> None:
    game = room.game
    assert game is not None
    order = len(game.scratches)
    penalty = rules.SCRATCH_PENALTIES[order]
    game.scratches.append(horse)
    events.append(Scratched(horse=horse, order=order + 1, penalty=penalty))

    for player in room.seated():
        cards = player.hand.count(horse)
        if cards:
            _charge(room, player, penalty * cards, horse, "scratched", events)
            player.hand = [c for c in player.hand if c != horse]

    if len(game.scratches) == len(rules.SCRATCH_PENALTIES):
        room.phase = Phase.RACE
        events.append(RaceStarted())


def _move(room: Room, horse: int, events: list) -> None:
    game = room.game
    assert game is not None
    game.positions[horse] += 1
    events.append(Moved(horse=horse, position=game.positions[horse]))
    if game.positions[horse] >= rules.TRACK_LENGTHS[horse]:
        _finish(room, horse, events)


def _finish(room: Room, horse: int, events: list) -> None:
    game = room.game
    assert game is not None
    game.winner = horse
    game.turn_seat = None
    room.phase = Phase.FINISHED
    events.append(Won(horse=horse, pot=game.pot))

    holders = [(p, p.hand.count(horse)) for p in room.seated()]
    holders = [(p, cards) for p, cards in holders if cards]
    total_cards = sum(cards for _, cards in holders)
    for player, cards in holders:
        share = -(-game.pot * cards // total_cards)  # ceiling division
        player.sips_to_give += share
        events.append(Payout(player_id=player.id, cards=cards, sips=share))
