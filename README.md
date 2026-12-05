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
| **Frontend** | Svelte 5, Vite, TypeScript and Tailwind v4 (not started yet) |
| **Transport** | A single WebSocket (`/ws`). There is no REST API. |

## Repo layout

```
backend/   FastAPI server: game engine, WebSocket hub, tests
frontend/  Svelte app (coming next)
docs/      Spec
```

## Getting started

### Backend

```bash
cd backend
uv sync                                   # install dependencies
uv run uvicorn app.main:app --reload      # dev server on http://localhost:8000 (WebSocket at /ws)
uv run pytest                             # run tests
```

More detail is in [backend/README.md](backend/README.md).

### Frontend

Coming soon.

## Status

- [x] Spec
- [x] Game engine and tests
- [x] WebSocket rooms: create, join, resume, turn timer
- [ ] Frontend: Home and a Lobby with a QR code
- [ ] Game screen and animations
- [ ] PWA polish and deploy

---

Hi kaitlin :) · goodaye ben :)
