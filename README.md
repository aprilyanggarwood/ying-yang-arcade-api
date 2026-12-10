# Ying-Yang Arcade API

The backend for April's Game Parlor, built with [Hono](https://hono.dev/) and
MongoDB. It owns all authentication and game state for **Battleship** (over HTTP)
and **Liar's Dice** (over HTTP and WebSockets). The server decides every rule:
whose turn it is, which moves are legal, and when a game ends. The client can
never tamper with the game.

**Author:** April Yang
**Live API:** https://ying-yang-arcade-api.onrender.com
**Frontend app:** https://ying-yang-arcade.onrender.com ([repo](https://github.com/aprilyanggarwood/ying-yang-arcade))
**Game logic package:** [@april-cs-npm/arcade-core](https://www.npmjs.com/package/@april-cs-npm/arcade-core)

## Overview

- **Auth** uses sessions. Passwords are hashed with bcrypt, and a session id
  stored in an httpOnly cookie identifies the logged-in user. Players can also
  log in with **GitHub** (OAuth); a GitHub login ends in the same kind of session.
- **Game rules** come from the published `@april-cs-npm/arcade-core` package,
  which is pure JavaScript with no database or framework code. The frontend
  imports the same package.
- **Liar's Dice is real-time.** Players connect to `/ws` with a short-lived
  ticket. The server keeps each active game in memory as a *room*, validates
  every message, and sends each player only what they are allowed to see.
- **Hidden information never leaves the server.** Battleship hides the
  opponent's un-hit ships. Liar's Dice sends every player the *number* of dice
  each player holds, but dice *faces* only for their own hand.

## Requirements

- Node.js 22.17+
- A MongoDB connection string (e.g. MongoDB Atlas)

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env` and fill in the values:

   | Variable | Used for |
   | --- | --- |
   | `MONGODB_URI` | the MongoDB connection string |
   | `TICKET_SECRET` | signing 30-second socket tickets; a long random string |
   | `GITHUB_CLIENT_ID` | the GitHub OAuth app's client ID |
   | `GITHUB_CLIENT_SECRET` | the GitHub OAuth app's client secret |

   Generate a `TICKET_SECRET` with:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

   `.env` is gitignored and must never be committed.

3. Run locally:

   ```bash
   npm run dev
   ```

   The API starts on http://localhost:3000, and the socket is at
   `ws://localhost:3000/ws`.

4. Run the pure rule tests (no database needed):

   ```bash
   node test/rules.test.js
   ```

## Authentication

Login state is a session. Register, login, and GitHub login set an httpOnly
`sessionId` cookie; logout deletes the session server-side and clears the cookie.

| Method | Path | Description | Success |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | Create a user (`username`, `password`), hash the password, start a session. | 201 |
| POST | `/api/auth/login` | Log in with `username` and `password`; starts a session. | 200 |
| POST | `/api/auth/logout` | End the session and clear the cookie. | 200 |
| GET | `/api/auth/me` | Return the logged-in user, or 401 if not logged in. | 200 |
| POST | `/api/auth/github` | Trade a GitHub OAuth `code` for a user and a session. | 200 |
| GET | `/api/ticket` | Trade the session for a 30-second socket ticket. | 200 |

### Login with GitHub

The frontend handles the redirect to GitHub and checks the OAuth `state`
parameter. It then sends GitHub's one-time `code` to `POST /api/auth/github`.
The API exchanges the code for an access token using the client secret, reads
the player's GitHub profile, and finds or creates the user. The secret and the
access token never reach the browser, and the token is never stored.

GitHub accounts are matched by GitHub's numeric user id, never by email, so a
GitHub login is never merged into a password account. If a GitHub username is
already taken, the account gets a free variant (`name-gh1`, `name-gh2`, ...). A
GitHub-only account has no password, so password login rejects it with the
usual 401.

### Socket tickets

On Render, the frontend and API run on different hosts, so the browser can't
send the frontend's session cookie to the API's socket. Instead, the frontend's
server calls `GET /api/ticket` with the session cookie, and the API returns a
JWT signed with `TICKET_SECRET`:

```json
{ "userId": "6afe...", "username": "april", "exp": 1796341311 }
```

It expires after 30 seconds, so the browser fetches a new one for every
connection attempt. The payload is signed, not hidden: changing any field breaks
the signature.

## Battleship (HTTP)

All of these require a logged-in user (401 otherwise). Game responses never
include the opponent's un-hit ship positions.

| Method | Path | Description | Success |
| --- | --- | --- | --- |
| GET | `/api/games` | List games waiting for a second player, plus games the user is in (boards omitted). | 200 |
| POST | `/api/games` | Create a game; the user becomes player 1 and gets a random board. | 201 |
| GET | `/api/games/:id` | Get one game, with the opponent's board hidden for the viewer. | 200 |
| POST | `/api/games/:id/join` | Join a waiting game as player 2 (gets a random board; game becomes active). | 200 |
| POST | `/api/games/:id/shots` | Fire a shot at `{ row, col }` on your turn. | 200 |

## Liar's Dice (HTTP)

Creating, listing, and joining games use HTTP. Playing uses the socket.

| Method | Path | Description | Success |
| --- | --- | --- | --- |
| GET | `/api/liars-dice` | Open games plus games the user is in. Every seat's dice are removed. | 200 |
| POST | `/api/liars-dice` | Create a game; the creator takes the first seat. | 201 |
| GET | `/api/liars-dice/:id` | One game as this viewer may see it. A non-seated user may view a waiting game (no dice are dealt yet), but gets 409 once it has started. | 200 |
| POST | `/api/liars-dice/:id/join` | Take a seat in a waiting game. Joining again when already seated returns the game (200). | 200 |

Joining is one atomic MongoDB update: the filter requires that the game is still
waiting, the user isn't seated, and a seat is free. Two players racing for the
last seat can't both get it.

## Liar's Dice rules

- 3 to 6 players, each starting with 5 dice. Each round, everyone still in rolls
  in secret.
- **Ones are wild**, and **bids on ones are not allowed** (a face must be 2-6).
- A new bid must have a larger quantity (any face), or the same quantity with a
  higher face.
- On your turn you may **challenge** instead. If the table has at least that
  many matching dice (counting ones), the challenger loses a die; otherwise the
  bidder does.
- The loser opens the next round, or the next player with dice if the loser is
  out. The last player with dice wins.
- Only the creator can start, once at least 3 players are seated and everyone
  seated is online.
- **A disconnected player's turn is skipped after 20 seconds.** The next player
  faces the same standing bid. A skipped player keeps their dice and plays
  normally after reconnecting.

## The real-time service (WebSocket)

Connect to `/ws` (`wss://` in production). Every message in either direction is
JSON with a `type` field.

### Connecting

1. The socket opens for anyone, but can do nothing yet.
2. The client's **first message** must be `auth`, with a fresh ticket and the
   game id.
3. The server verifies the ticket's signature and expiry, checks the user holds
   a seat in that game, and adds the socket to the game's room.
4. The server replies with a `game` message, and from then on sends one to
   everyone in the room whenever anything changes.

### Client to server

| `type` | Fields | Allowed when |
| --- | --- | --- |
| `auth` | `ticket`, `gameId` | first message only |
| `start` | none | you created the game; it is waiting; at least 3 seated; everyone seated is online |
| `bid` | `quantity`, `face` | the game is active, it is your turn, and the bid is a legal raise |
| `challenge` | none | the game is active, it is your turn, and there is a bid to challenge |

Only `quantity` and `face` are read from a bid. Who is bidding always comes from
the socket's verified ticket, never from the message.

### Server to client

**`game`**, sent to each player separately, with their own view:

```json
{
  "type": "game",
  "online": ["april", "ming"],
  "turnSecondsLeft": 20,
  "game": {
    "_id": "6b12...",
    "status": "active",
    "creator": "6afe...",
    "round": 2,
    "turn": "hong",
    "players": [
      { "userId": "6afe...", "username": "april", "diceCount": 5 },
      { "userId": "6b12...", "username": "ming", "diceCount": 4 },
      { "userId": "6b13...", "username": "hong", "diceCount": 5 }
    ],
    "myDice": [4, 3, 3, 2, 1],
    "currentBid": { "username": "ming", "quantity": 3, "face": 5 },
    "bidHistory": [{ "username": "april", "quantity": 3, "face": 4 }, "..."],
    "lastResult": {
      "round": 1,
      "bid": { "username": "april", "quantity": 3, "face": 3 },
      "challenger": "ming",
      "actual": 6,
      "loser": "ming",
      "hands": [{ "username": "april", "dice": [1, 3, 5, 5, 6] }, "..."]
    },
    "winner": null
  }
}
```

| Field | Meaning |
| --- | --- |
| `status` | `waiting`, `active`, or `complete` |
| `turn`, `winner` | usernames (or `null`) |
| `creator`, `players[].userId` | user ids |
| `players[].diceCount` | how many dice each player holds; faces are never included |
| `myDice` | the viewer's own hand; `null` if the viewer isn't seated |
| `lastResult` | the last challenge's reveal. Those hands are public once revealed; the new round's dice stay private |
| `online` | usernames with at least one open socket in the room (two tabs count once) |
| `turnSecondsLeft` | seconds until an offline player's turn is skipped, or `null` |

**`error`**, sent only to the player who caused it:

```json
{ "type": "error", "code": "NOT_YOUR_TURN" }
```

| Code | Meaning |
| --- | --- |
| `BAD_MESSAGE` | the message wasn't valid JSON |
| `UNKNOWN_TYPE` | no such message type |
| `NOT_IN_ROOM` | the socket hasn't finished joining its room |
| `NOT_CREATOR` | only the creator can start |
| `ALREADY_STARTED` | the game has already started |
| `NOT_ENOUGH_PLAYERS` | fewer than 3 players seated |
| `PLAYERS_OFFLINE` | someone seated isn't online |
| `NOT_ACTIVE` | the game isn't being played |
| `NOT_YOUR_TURN` | it is someone else's turn |
| `INVALID_BID` | not a legal raise, a face outside 2-6, or not whole numbers |
| `NO_BID` | there is no bid to challenge |

### Close codes

| Code | Reason | Client should |
| --- | --- | --- |
| 4001 | `Invalid ticket` or `Log in first` | stop; the user must log in again |
| 4003 | `Not in this game` | stop |
| 4004 | `Game not found` | stop |
| 1006 | dropped without a close (e.g. cut off by the heartbeat) | reconnect with a fresh ticket |

### Rooms, presence, and disconnects

- **One room per game.** The first socket to join loads the game from MongoDB;
  later sockets share it. Concurrent first joins share one load, so a game is
  never loaded twice.
- **Seats are not connections.** A seat (user, dice) lives in the game and is
  saved; whether a player is online is worked out from the room's open sockets.
  A player who reconnects gets their seat and their hidden dice back.
- **Heartbeat.** Every 10 seconds the server pings each socket. One that hasn't
  answered by the next ping is cut off, so a dropped Wi-Fi connection is noticed
  within about 20 seconds, not minutes.
- **No deadlock.** When it is an offline player's turn, the room starts a
  20-second timer and broadcasts the countdown. If they return in time the
  timer is cancelled; otherwise the turn passes to the next player with dice.

### Saving

Rooms live in memory while players are connected. The game is saved to MongoDB:

- when it starts (so later HTTP joins get 409),
- after every challenge (a new round with new dice, or the end of the game),
- when the last player leaves the room.

Completed games are saved, so restarting the API never loses them. Bids made
since the last save are kept only in memory; a restart mid-round returns that
round to its opening, with the same dice.

## Status codes (HTTP)

- `200` success, `201` created.
- `400` invalid input (e.g. missing fields, non-numeric coordinates, missing OAuth code).
- `401` not logged in, wrong credentials, or a failed GitHub login.
- `403` logged in, but not a player in that game.
- `404` no game with that id.
- `409` username taken, game not open to join, not your turn, or the game already started.

## Data

One MongoDB database with four collections:

| Collection | Holds |
| --- | --- |
| `users` | `username`, plus `passwordHash` (password accounts) or `githubId` (GitHub accounts) |
| `sessions` | `sessionId`, `userId` |
| `games` | Battleship games: `player1`, `player2`, `board1`, `board2`, `turn`, `status`, `winner` |
| `liarsDice` | Liar's Dice games: `status`, `creator`, `players` (`userId`, `username`, `dice`), `turn`, `currentBid`, `bidHistory`, `round`, `lastResult`, `winner` |

## Project structure

```
.
├── server.js                  # Hono server: auth, ticket, game routes, the /ws socket
├── db.js                      # MongoDB connection
├── auth.js                    # bcrypt password hashing helpers
├── models/
│   ├── users.js               # users, including GitHub find-or-create
│   ├── sessions.js            # session create/find/delete
│   ├── games.js               # Battleship games + board hiding
│   └── liarsDice.js           # Liar's Dice games, atomic join, per-viewer view
├── rules/
│   └── liarsDice.js           # pure game flow: start, bid, challenge, skip
├── socket/
│   ├── events.js              # the four socket events
│   ├── liarsDice.socket.js    # rooms, auth, messages, presence, turn timer
│   └── heartbeat.js           # ping/pong to find dead sockets
├── test/
│   ├── rules.test.js          # pure tests for rules/liarsDice.js
│   └── silentSocket.js        # a client that never answers pings (heartbeat test)
├── .env.example
└── .gitignore
```

## Built with

- [Hono](https://hono.dev/), `@hono/node-server` (including its WebSocket helper), `hono/cookie`, `hono/jwt`
- [`ws`](https://github.com/websockets/ws) for the socket server
- MongoDB (Node driver)
- bcrypt
- [@april-cs-npm/arcade-core](https://www.npmjs.com/package/@april-cs-npm/arcade-core)
- GitHub OAuth, implemented directly with `fetch` (no auth library or hosted auth product)

## Deployment

Deployed on Render as a web service. Build: `npm install`. Start: `npm start`.
Set `MONGODB_URI`, `TICKET_SECRET`, `GITHUB_CLIENT_ID`, and `GITHUB_CLIENT_SECRET`
in the Render dashboard (the production values, not the local ones). Render
provides `PORT`.

The production and development GitHub logins use separate OAuth apps, each with
its own client id and secret. The free tier sleeps when idle, so the first
request after inactivity may take up to a minute; nothing pings the service on
a timer to keep it awake.