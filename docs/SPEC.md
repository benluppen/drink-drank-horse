# Drink Drank Horse: Spec

A mobile-first web app of the classic horse racing board dice game, played as a **drinking game**. Everyone joins an **online room** from their own phone. The rules are classic and fixed. There are no accounts, and games are ephemeral.

- **Frontend:** Svelte 5 + Vite + TypeScript + Tailwind v4
- **Backend:** Python, FastAPI + Pydantic v2

---

## 1. Game rules

### Horses and track
There are 11 horses numbered 2–12, one per sum of two six-sided dice. Each horse's track length (steps to finish) reflects how likely its sum is:

| Horse | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Steps | 3 | 6 | 8 | 11 | 14 | 17 | 14 | 11 | 8 | 6 | 3 |

### Deck
The deck has 44 cards, four of each number from 2 to 12. It's a standard deck with the Aces and Kings removed, where J=11 and Q=12. The whole deck is shuffled and dealt round-robin, so some players may hold one more card than others.

### Unit
1 sip.

### Phases
1. **Lobby:** 2–12 players join by code or QR code. The host starts the game.
2. **Deal:** the server deals every card.
3. **Scratch:** players roll in seat order. The first four *distinct* sums rolled are scratched, in order, at penalties of **1, 2, 3 and 4 sips**.
   - When a horse is scratched, each player drinks `penalty × number of cards they hold of that horse` and adds the same amount to the pot. Those cards are discarded.
   - Rolling a sum that's already scratched: the roller drinks that horse's penalty, it's added to the pot, and play moves to the next player.
4. **Race:** players roll in seat order.
   - A sum belonging to a live horse moves that horse forward one step.
   - A sum belonging to a scratched horse: the roller drinks its penalty, and it's added to the pot.
   - The first horse to reach its step count wins.
5. **Payout:** players holding cards of the winning horse split the pot by card count and **give out** those sips to anyone. Shares are rounded up.
6. **Finished:** the host can start a rematch with the same players, which reshuffles and goes back to step 2.

### Penalties
Paying a penalty means drinking **now** *and* adding the same number of sips to the pot that the winners give out later.

### Joining mid-game
Anyone can join as a full player during the scratch or race phase.
- They take the next seat at the end of the turn order.
- They're dealt a hand the same size as the starting hands, `floor(44 / players at the start)` with a minimum of 1. The cards come from a fresh virtual 2–12 deck (four of each number) with the already-scratched horses removed, so a late joiner never inherits a penalty retroactively.
- From then on their cards count like anyone else's. If one of their horses is scratched later they pay for it, and if they hold the winner they share the payout.
- The payout split is always by card count among holders of the winning horse when the race ends, so stakes can grow during the game.

### Turn timer
If a player hasn't rolled within **60 seconds**, their turn is skipped (no roll, no penalty) and play moves to the next player. A disconnected player's turn is skipped straight away.

---

## 2. Architecture

```
frontend/  Svelte 5 + Vite + TypeScript + Tailwind v4 (mobile-first SPA, PWA manifest)
backend/   FastAPI + Pydantic v2, uvicorn, managed with uv
docs/      this spec
```

- **The server is authoritative.** All dice come from the server's `secrets.SystemRandom`, and clients only send intents.
- **Pure game engine:** `backend/app/engine/` contains no I/O. `apply(state, action, rng) -> (new_state, events)` is deterministic when given a seeded RNG, which makes it unit-testable.
- **Transport:** one WebSocket per player for everything. There is no REST API (see §4).
- **Storage:** an in-process `RoomStore` interface with an in-memory implementation. Rooms expire after 2 hours idle. A Redis implementation can come later if we need several workers. For v1, run a single uvicorn worker.
- **Shared types:** Pydantic models are the source of truth. A script exports the JSON Schema of the WebSocket message unions, and `json-schema-to-typescript` generates `frontend/src/api/types.gen.ts`.

## 3. Data model (Pydantic)

- `Player { id, name, seat, is_host, connected, hand: list[int] (sent only to its owner), sips_drunk, sips_to_give }`
- `Room { code (4 letters), players, phase: lobby|scratch|race|finished, game: Game|None, created_at, last_active }`
- `Game { scratches: list[int] (ordered, max 4), positions: dict[int,int], pot: int, turn_seat: int, last_roll: (d1,d2)|None, winner: int|None, start_hand_size: int, log: list[Event] }`
- **Player auth:** on create or join the server issues an opaque `player_token`, which the client keeps in `localStorage` so it can reconnect. The server stores only a hash of the token.

## 4. API: WebSocket only

Everything, including creating and joining rooms, goes over a single WebSocket. The only HTTP route is `GET /healthz`, for the host platform's health checks.

Going WebSocket-only gives us one code path, one message schema and one auth flow. The trade-off is small: the client has to open a socket before it can create a room, and a missing room shows up as an error reply rather than an HTTP 404.

**Endpoint:** `GET /ws`

Client → server (a discriminated union on `type`):
- Session: `create_room {name}`, `join_room {code, name}`, `resume {token}`
  - `create_room` and `join_room` reply with `joined {code, player_id, token}`.
  - A client opening a socket with a saved token sends `resume`.
  - `join_room` works in any phase. Mid-game joiners are dealt in (§1).
  - Errors: `room_not_found`, `room_full` (12 players).
- Game: `start_game`, `roll`, `rematch`, `kick {player_id}`, `leave`

Server → client:
- `snapshot {room, you}`: the full state for this player, sent after every change
- `event {event: {kind, …}}`: drives animations. Kinds are `player_joined`, `player_left`, `player_connection`, `host_changed`, `game_started`, `rolled`, `scratched`, `penalty`, `race_started`, `moved`, `won`, `payout` and `turn_skipped`.
- `error {code, message}`

Rules:
- Always send a full snapshot (state is small) and use events only for animation. A reconnect is simply a fresh snapshot.
- If the host leaves, host passes to the connected player with the lowest seat.

## 5. Frontend (mobile-first)

- **Screens:** Home (create, or join with a code) → Lobby → Game → Results.
- **Lobby:**
  - A large **QR code** for the join link `https://<host>/r/ABCD`, generated in the browser with a library such as `lean-qr` or `qrcode`.
  - The room code in big letters, and a copy/share button using `navigator.share`.
  - The player list, and a Start button for the host.
  - Opening `/r/ABCD` takes a player straight to a name prompt and then sends `join_room`.
- **Game screen (portrait):**
  - The track sits on top as 11 vertical lanes (2–12). Each horse moves upward toward its finish line, and scratched lanes are greyed out with a 1–4 badge.
  - The middle shows the pot counter and whose turn it is, with the 60-second countdown.
  - The bottom shows the player's own hand (chips showing card numbers) and a large thumb-reach **Roll** button that is enabled only on their turn.
- **Feedback:** a dice animation using Svelte transitions, `navigator.vibrate` when a player owes drinks, and "Kaitlin drinks 3 🍺" toasts.
- **State:** a WebSocket client with auto-reconnect and backoff. The latest snapshot is held in a Svelte 5 rune-based store (`$state`).
- **Styling:** Tailwind CSS v4, using its Vite plugin.
- **Targets:** iOS Safari and Android Chrome, 360px wide and up, with Add to Home Screen (PWA manifest) support.

### Why Svelte 5
We picked Svelte 5 (with Vite, not SvelteKit) because its runtime is tiny (~3–5 KB), it has built-in transitions and animations for the horses and dice, and runes make a WebSocket-driven store trivial. We also looked at SolidJS, Preact + signals, Lit, and vanilla TS. React was judged heavier than this app needs.

## 6. Repo layout and tooling

```
backend/
  app/
    main.py
    ws/handler.py
    engine/{rules.py, state.py, actions.py}
    store/memory.py
    schemas.py
  tests/{test_engine.py, test_ws.py}
frontend/
  src/
    api/types.gen.ts
    ws/
    store/
    screens/
    components/{Track, Dice, JoinQR}.svelte
scripts/gen_types.sh
```

- **Backend:** `uv`, `ruff`, `pytest`, `pytest-asyncio`
- **Frontend:** `pnpm`, `vite`, `vitest`, `eslint`, `prettier`

## 7. Milestones

1. **Engine and its tests:** dealing, the scratch rules, the race, payout rounding, mid-game join.
2. **Rooms over the WebSocket:** create, join and resume, the 60-second turn skip, host transfer.
3. **Frontend Home and Lobby:** with the QR code, against a live backend.
4. **Game screen:** track, dice, animations, results.
5. **Polish and deploy:** PWA, then deploy (for example Fly.io for the API and static hosting for the frontend).

## 8. Testing

- **Engine (`pytest`, seeded RNG):** scratch duplicates, a full race, odd pot splits, and a mid-game joiner who never receives a scratched horse.
- **WebSocket integration:** FastAPI `TestClient` with two simulated players, covering create, join, resume and the timer skip.
- **Manual:** a playthrough on two phones, or on two browser tabs at a mobile viewport.
