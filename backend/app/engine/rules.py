"""Fixed game constants (see docs/SPEC.md §1)."""

HORSES: tuple[int, ...] = tuple(range(2, 13))

# Steps each horse needs to finish; shorter for less likely dice sums.
TRACK_LENGTHS: dict[int, int] = {
    2: 3,
    3: 6,
    4: 8,
    5: 11,
    6: 14,
    7: 17,
    8: 14,
    9: 11,
    10: 8,
    11: 6,
    12: 3,
}

CARDS_PER_HORSE = 4

# Sips owed for the 1st, 2nd, 3rd and 4th scratched horse.
SCRATCH_PENALTIES: tuple[int, ...] = (1, 2, 3, 4)

MIN_PLAYERS = 2
MAX_PLAYERS = 12
MAX_NAME_LENGTH = 20

TURN_TIMEOUT_SECONDS = 60.0
# A disconnected player who hasn't reconnected within this long is removed from the room.
RECONNECT_GRACE_SECONDS = 60.0
ROOM_IDLE_TTL_SECONDS = 2 * 60 * 60


def full_deck() -> list[int]:
    """The 44-card deck: four cards for each horse 2-12."""
    return [horse for horse in HORSES for _ in range(CARDS_PER_HORSE)]


def start_hand_size(player_count: int) -> int:
    """Hand size used for players who join after the deal."""
    return max(1, len(full_deck()) // player_count)
