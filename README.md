# Drink Drank Horse 🐎🍺

A mobile-first, online multiplayer version of the classic horse racing board dice game, played as a drinking game. Everyone joins a room from their own phone by scanning a QR code or typing a 4-letter code. There are no accounts.

The full design is in [docs/SPEC.md](docs/SPEC.md).

## How to play

1. **Deal:** horses 2–12 race on a board, and each player is dealt cards from a 44-card deck (four of each number).
2. **Scratch:** players take turns rolling two dice. The first four different sums rolled are scratched, at penalties of 1, 2, 3 and 4 sips. Every card you hold of a scratched horse costs you its penalty.
3. **Race:** each roll moves the horse with that number one step forward. Rolling a scratched horse makes you pay its penalty.
4. **Payout:** every sip anyone drinks also goes into the pot. When a horse crosses the finish line, the players holding its cards split the pot and hand those sips out.

People can join mid-game and are dealt in. If a player doesn't roll within 60 seconds, their turn is skipped.

## Stack

| | |
|---|---|
| **Backend** | Python 3.13, FastAPI, Pydantic v2, managed with [uv](https://docs.astral.sh/uv/) |
| **Frontend** | Svelte 5, Vite, TypeScript and Tailwind v4, managed with [pnpm](https://pnpm.io/) |
| **Transport** | A single WebSocket (`/ws`). There is no REST API, only a `/healthz` check. |

## Repo layout

```
backend/   FastAPI server: game engine, WebSocket hub, tests
frontend/  Svelte app: screens, components, WebSocket client, mock server for demos
docs/      Spec
```

## Getting started

You need [uv](https://docs.astral.sh/uv/) for the backend, and Node.js with [pnpm](https://pnpm.io/) for the frontend. On NixOS, run the commands below inside `nix-shell -p uv python313 nodejs_22 pnpm`.

### Backend

```bash
cd backend
uv sync                                   # install dependencies
uv run uvicorn app.main:app --reload      # dev server on http://localhost:8000 (WebSocket at /ws)
uv run pytest                             # run tests
```

More detail is in [backend/README.md](backend/README.md).

### Frontend

With the backend running, start the frontend in a second terminal:

```bash
cd frontend
pnpm install                              # install dependencies
pnpm dev                                  # dev server on http://localhost:5173
```

The dev server forwards `/ws` and `/healthz` to the backend at `http://localhost:8000`, so the browser only talks to port 5173. It also listens on your local network, so phones on the same Wi-Fi can join at `http://<your-LAN-IP>:5173`. If your firewall blocks port 5173, open it first.

To play without a backend, run `pnpm dev:mock`, or add `?transport=mock` to the URL. Demo mode fills the room with bots. Join code `LATE` drops you into a race that's already running, and any other code gives you a lobby whose bot host starts the game after a few seconds.

Other commands:

```bash
pnpm test                                 # unit tests (vitest)
pnpm check                                # type-check (svelte-check)
pnpm lint                                 # eslint
pnpm format                               # prettier
pnpm build                                # production build into dist/
```

Optional environment variables, set in `frontend/.env.local`:

| Variable | Default | Purpose |
|---|---|---|
| `VITE_TRANSPORT` | `ws` | `ws` for the real backend, `mock` for demo mode |
| `VITE_BACKEND_ORIGIN` | `http://localhost:8000` | Where the dev server forwards `/ws` and `/healthz` |
| `VITE_WS_URL` | same-origin `/ws` | WebSocket URL for a backend hosted elsewhere |
| `VITE_PUBLIC_ORIGIN` | current origin | Origin used in invite links and QR codes |

## Frontend

### Screens

Home (host a game, or join with a code) → Lobby (QR code, room code and player list) → Game → Results. Invite links have the form `/r/ABCD` and go straight to a name prompt.

### Look

The app looks like a racecourse at night, in a flat style with no glows or drop shadows:

- **Colours:** turf green, brass accents and white rails. Headings use Playfair Display; body text uses Inter.
- **Track:**
  - Each horse runs in its own lane, and every lane is the same length, with a checkered finish line at the top.
  - Dots in each lane show how many more rolls that horse needs to win.
  - Scratched lanes turn to dirt and show their sip penalty.
  - A starting gate along the bottom outlines, in brass, the horses you hold cards for.
- **Horses:** each one wears the standard racing saddle-cloth colour for its number, on the track, in your hand and on the results screen.
- **Rolls:** horses wait for the dice animation to finish before they move.
- **Pot:** shown on an amber tote board.

### Source layout

- `src/screens/`: one component per screen
- `src/components/`: track, dice, hand, timer, QR code, sheets and toasts
- `src/store/game.svelte.ts`: the game store, which applies server snapshots and events
- `src/api/`: wire types and the decoder for server messages
- `src/ws/`: the WebSocket transport, and the mock server used for demo mode
- `src/lib/rules.ts`: game constants and saddle-cloth colours

## Status

- [x] Spec
- [x] Game engine and tests
- [x] WebSocket rooms: create, join, resume, turn timer
- [x] Frontend: Home and a Lobby with a QR code
- [x] Game screen, results and animations
- [x] Racecourse visual design
- [ ] PWA polish: the manifest and icon are in, but there's no service worker or offline support yet
- [ ] Deploy
