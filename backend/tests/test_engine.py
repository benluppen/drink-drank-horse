import random
from collections import Counter

import pytest

from app.engine import (
    AddPlayer,
    GameError,
    Phase,
    Rematch,
    RemovePlayer,
    Roll,
    Room,
    SetConnected,
    SkipTurn,
    StartGame,
    apply,
    rules,
)


class ScriptedRng(random.Random):
    """Seeded RNG whose dice rolls come from a script (falls back to random once empty)."""

    def __init__(self, dice: list[int] | None = None, seed: int = 0) -> None:
        super().__init__(seed)
        self.dice = list(dice or [])

    def randint(self, a: int, b: int) -> int:
        return self.dice.pop(0) if self.dice else super().randint(a, b)


def kinds(events) -> list[str]:
    return [e.kind for e in events]


def lobby(n: int, rng: random.Random | None = None) -> Room:
    rng = rng or ScriptedRng()
    room = Room(code="TEST")
    for i in range(n):
        room, _ = apply(room, AddPlayer(f"p{i}", f"Player {i}"), rng)
    return room


def started(n: int = 3, rng: random.Random | None = None) -> Room:
    rng = rng or ScriptedRng()
    room, _ = apply(lobby(n, rng), StartGame("p0"), rng)
    return room


def roll(room: Room, player_id: str, d1: int, d2: int):
    return apply(room, Roll(player_id), ScriptedRng([d1, d2]))


# --- lobby -------------------------------------------------------------------


def test_first_player_is_host_and_seats_increase():
    room = lobby(3)
    assert [p.seat for p in room.players] == [0, 1, 2]
    assert [p.is_host for p in room.players] == [True, False, False]


def test_join_validation():
    room = lobby(1)
    with pytest.raises(GameError) as e:
        apply(room, AddPlayer("x", "  player 0 "), ScriptedRng())
    assert e.value.code == "name_taken"
    with pytest.raises(GameError) as e:
        apply(room, AddPlayer("x", "   "), ScriptedRng())
    assert e.value.code == "invalid_name"
    full = lobby(rules.MAX_PLAYERS)
    with pytest.raises(GameError) as e:
        apply(full, AddPlayer("x", "Late"), ScriptedRng())
    assert e.value.code == "room_full"


def test_apply_does_not_mutate_input():
    room = lobby(2)
    apply(room, StartGame("p0"), ScriptedRng())
    assert room.phase == Phase.LOBBY
    assert room.game is None


def test_start_requires_host_and_two_players():
    with pytest.raises(GameError) as e:
        apply(lobby(1), StartGame("p0"), ScriptedRng())
    assert e.value.code == "not_enough_players"
    with pytest.raises(GameError) as e:
        apply(lobby(2), StartGame("p1"), ScriptedRng())
    assert e.value.code == "not_host"


# --- deal --------------------------------------------------------------------


def test_deal_uses_whole_deck_round_robin():
    room = started(3)
    hands = [p.hand for p in room.seated()]
    assert [len(h) for h in hands] == [15, 15, 14]
    assert Counter(c for h in hands for c in h) == Counter(rules.full_deck())
    assert room.phase == Phase.SCRATCH
    assert room.game is not None
    assert room.game.start_hand_size == 14
    assert room.game.turn_seat == 0


# --- scratch -----------------------------------------------------------------


def test_scratch_charges_every_holder_per_card():
    room = started(3)
    room.players[0].hand = [2, 7, 7]
    room.players[1].hand = [7]
    room.players[2].hand = [3]

    room, events = roll(room, "p0", 3, 4)

    assert room.game.scratches == [7]
    assert [p.sips_drunk for p in room.seated()] == [2, 1, 0]
    assert room.game.pot == 3
    assert room.players[0].hand == [2]
    assert room.players[1].hand == []
    assert kinds(events) == ["rolled", "scratched", "penalty", "penalty"]
    assert room.game.turn_seat == 1


def test_rolling_already_scratched_horse_in_scratch_phase_charges_roller():
    room = started(2)
    room, _ = roll(room, "p0", 1, 1)  # scratch 2 (1st, 1 sip/card)
    room, _ = roll(room, "p1", 1, 2)  # scratch 3 (2nd, 2 sips/card)
    drunk_before = room.player("p0").sips_drunk
    pot_before = room.game.pot

    room, events = roll(room, "p0", 2, 1)  # 3 again

    assert room.game.scratches == [2, 3]
    assert room.player("p0").sips_drunk == drunk_before + 2
    assert room.game.pot == pot_before + 2
    assert kinds(events) == ["rolled", "penalty"]


def test_fourth_scratch_starts_race():
    room = started(2)
    for pid, dice in [("p0", (1, 1)), ("p1", (1, 2)), ("p0", (2, 2)), ("p1", (2, 3))]:
        room, events = roll(room, pid, *dice)
    assert room.game.scratches == [2, 3, 4, 5]
    assert room.phase == Phase.RACE
    assert events[-1].kind == "race_started"


# --- race --------------------------------------------------------------------


def racing(n: int = 2) -> Room:
    room = started(n)
    room.phase = Phase.RACE
    room.game.scratches = [2, 3, 4, 5]
    return room


def test_race_moves_live_horse():
    room = racing()
    room, events = roll(room, "p0", 3, 4)
    assert room.game.positions[7] == 1
    assert kinds(events) == ["rolled", "moved"]


def test_race_rolling_scratched_horse_charges_its_penalty():
    room = racing()
    room, _ = roll(room, "p0", 1, 3)  # 4 is the 3rd scratch
    assert room.player("p0").sips_drunk == 3
    assert room.game.pot == 3


def test_win_splits_pot_by_cards_rounding_up():
    room = racing(3)
    room.game.positions[12] = rules.TRACK_LENGTHS[12] - 1
    room.game.pot = 5
    room.players[0].hand = [12]
    room.players[1].hand = [12, 12]
    room.players[2].hand = [6]

    room, events = roll(room, "p0", 6, 6)

    assert room.phase == Phase.FINISHED
    assert room.game.winner == 12
    assert room.game.turn_seat is None
    assert [p.sips_to_give for p in room.seated()] == [2, 4, 0]  # ceil(5/3), ceil(10/3)
    assert kinds(events) == ["rolled", "moved", "won", "payout", "payout"]


def test_cannot_roll_out_of_turn_or_after_finish():
    room = racing()
    with pytest.raises(GameError) as e:
        roll(room, "p1", 3, 4)
    assert e.value.code == "not_your_turn"

    room.game.positions[12] = rules.TRACK_LENGTHS[12] - 1
    room, _ = roll(room, "p0", 6, 6)
    with pytest.raises(GameError) as e:
        roll(room, "p1", 3, 4)
    assert e.value.code == "wrong_phase"


@pytest.mark.parametrize("seed", range(25))
def test_full_random_game_invariants(seed):
    rng = random.Random(seed)
    room = started(4, rng)
    for _ in range(10_000):
        if room.phase == Phase.FINISHED:
            break
        room, _ = apply(room, Roll(room.turn_player().id), rng)
    assert room.phase == Phase.FINISHED
    assert len(room.game.scratches) == 4
    winner = room.game.winner
    assert winner not in room.game.scratches
    assert room.game.positions[winner] == rules.TRACK_LENGTHS[winner]
    # Every sip drunk went into the pot.
    assert sum(p.sips_drunk for p in room.players) == room.game.pot
    # Rounding up never hands out less than the pot.
    if any(winner in p.hand for p in room.players):
        assert sum(p.sips_to_give for p in room.players) >= room.game.pot


# --- mid-game join -----------------------------------------------------------


@pytest.mark.parametrize("seed", range(25))
def test_late_joiner_never_gets_a_scratched_horse(seed):
    room = racing(3)
    room, events = apply(room, AddPlayer("late", "Late"), random.Random(seed))
    late = room.player("late")
    assert len(late.hand) == room.game.start_hand_size
    assert not set(late.hand) & set(room.game.scratches)
    assert late.seat == 3
    assert kinds(events) == ["player_joined"]


def test_late_joiner_in_lobby_or_finished_gets_no_hand():
    room, _ = apply(lobby(2), AddPlayer("late", "Late"), ScriptedRng())
    assert room.player("late").hand == []


def test_late_joiner_shares_payout():
    room = racing(2)
    room, _ = apply(room, AddPlayer("late", "Late"), ScriptedRng())
    room.game.positions[12] = rules.TRACK_LENGTHS[12] - 1
    room.game.pot = 4
    for p in room.players:
        p.hand = [12] if p.id in ("p1", "late") else []
    room, _ = roll(room, "p0", 6, 6)
    assert room.player("late").sips_to_give == 2
    assert room.player("p1").sips_to_give == 2


# --- turns, disconnects, hosts ----------------------------------------------


def test_turn_wraps_in_seat_order():
    room = racing(3)
    seats = []
    for _ in range(4):
        seats.append(room.game.turn_seat)
        room, _ = roll(room, room.turn_player().id, 3, 4)
    assert seats == [0, 1, 2, 0]


def test_disconnecting_on_your_turn_skips_you():
    room = racing(3)
    room, events = apply(room, SetConnected("p0", False), ScriptedRng())
    assert room.game.turn_seat == 1
    assert "turn_skipped" in kinds(events)


def test_disconnected_players_are_skipped_when_turn_advances():
    room = racing(3)
    room, _ = apply(room, SetConnected("p1", False), ScriptedRng())
    room, events = roll(room, "p0", 3, 4)
    assert room.game.turn_seat == 2
    assert events[-1].kind == "turn_skipped"


def test_host_moves_to_lowest_connected_seat_and_back_on_leave():
    room = lobby(3)
    room, events = apply(room, SetConnected("p0", False), ScriptedRng())
    assert room.player("p1").is_host
    assert not room.player("p0").is_host
    assert events[-1].kind == "host_changed"
    room, _ = apply(room, RemovePlayer("p1", "p1"), ScriptedRng())
    assert room.player("p2").is_host


def test_skip_turn_timer():
    room = racing(2)
    turn = room.game.turn_number
    room, events = apply(room, SkipTurn(turn), ScriptedRng())
    assert room.game.turn_seat == 1
    assert events[0].kind == "turn_skipped"
    with pytest.raises(GameError) as e:
        apply(room, SkipTurn(turn), ScriptedRng())
    assert e.value.code == "stale_turn"


def test_removing_current_player_passes_turn():
    room = racing(3)
    room, _ = apply(room, RemovePlayer("p0", "p0"), ScriptedRng())
    assert room.game.turn_seat == 1


def test_only_host_can_kick():
    room = lobby(3)
    with pytest.raises(GameError) as e:
        apply(room, RemovePlayer("p2", by="p1"), ScriptedRng())
    assert e.value.code == "not_host"
    room, events = apply(room, RemovePlayer("p2", by="p0"), ScriptedRng())
    assert room.player("p2") is None
    assert events[0].kicked


def test_turn_parks_when_everyone_leaves_and_resumes_on_reconnect():
    room = racing(2)
    room, _ = apply(room, SetConnected("p0", False), ScriptedRng())
    room, _ = apply(room, SetConnected("p1", False), ScriptedRng())
    room, _ = apply(room, SetConnected("p0", True), ScriptedRng())
    assert room.turn_player().id == "p0"


# --- rematch -----------------------------------------------------------------


def test_rematch_redeals_and_resets_sips():
    room = racing(2)
    room.game.positions[12] = rules.TRACK_LENGTHS[12] - 1
    room.players[0].sips_drunk = 9
    room, _ = roll(room, "p0", 6, 6)
    with pytest.raises(GameError):
        apply(room, StartGame("p0"), ScriptedRng())
    room, _ = apply(room, Rematch("p0"), ScriptedRng())
    assert room.phase == Phase.SCRATCH
    assert room.game.scratches == []
    assert all(p.sips_drunk == 0 and p.sips_to_give == 0 for p in room.players)
    assert sum(len(p.hand) for p in room.players) == len(rules.full_deck())
