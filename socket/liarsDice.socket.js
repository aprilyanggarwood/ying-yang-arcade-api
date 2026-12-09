import { verify } from 'hono/jwt';
import { findLiarsDiceGame, saveLiarsDiceGame, liarsDiceForViewer } from '../models/liarsDice.js';
import { startGame, applyBid, MIN_PLAYERS, applyChallenge, skipTurn } from '../rules/liarsDice.js';

// send one message to one socket, if it's still open
function send(conn, msg) {
  if (conn.ws && conn.ws.readyState === WebSocket.OPEN) {
    conn.ws.send(JSON.stringify(msg));
  }
}

// every message from a client comes through here
export function handleMessage(conn, raw) {
  let msg;
  try {
    msg = JSON.parse(String(raw));
  } catch (e) {
    return send(conn, { type: 'error', code: 'BAD_MESSAGE' });
  }

  const type = msg && msg.type;
  if (type === 'auth') return authenticate(conn, msg);
  if (!conn.username) return conn.ws.close(4001, 'Log in first');

  const room = rooms[conn.gameId];
  if (!room) return send(conn, { type: 'error', code: 'NOT_IN_ROOM' });

  if (type === 'start') return onStart(conn, room);
  if (type === 'bid') return onBid(conn, room, msg);
  if (type === 'challenge') return onChallenge(conn, room); 

  send(conn, { type: 'error', code: 'UNKNOWN_TYPE' });
}

// the first message: who this is, and which game to join
async function authenticate(conn, msg) {
  if (conn.username || conn.authenticating) return;
  conn.authenticating = true;
  try {
    const ticket = await verify(String(msg.ticket), process.env.TICKET_SECRET, 'HS256');
    conn.username = ticket.username;
    conn.userId = ticket.userId;
  } catch (e) {
    return conn.ws.close(4001, 'Invalid ticket');
  } finally {
    conn.authenticating = false;
  }
  conn.gameId = String(msg.gameId);

  // join the game, or close the socket if not allowed
  await join(conn, String(msg.gameId));

}

// a socket closed: drop it from its room, and save the game if the room is now empty
export async function leave(conn) {
  const room = rooms[conn.gameId];
  if (!room) return;            // never joined a room
  room.conns.delete(conn);

  if (room.conns.size > 0) return broadcast(room);   // others see who left

  // nobody is left: stop the countdown, then save and remove the room
  clearTimeout(room.timer);
  room.timer = null;
  room.turnDeadline = null;

  await saveLiarsDiceGame(room.game);
  if (room.conns.size === 0) delete rooms[conn.gameId];
}


const rooms = {};     // gameId -> { game, conns: Set of conn }
const loading = {};   // gameId -> Promise of a room, while it's being loaded
const TURN_TIMEOUT_MS = 20_000;   // 20 seconds; the _ is just for readability


// usernames with at least one open socket in this room (two tabs count once)
function onlineUsernames(room) {
  return [...new Set([...room.conns].map((c) => c.username))];
}

// send every socket in the room its own view of the game
function broadcast(room) {
  const online = onlineUsernames(room);
  updateTurnTimer(room, online);
  const turnSecondsLeft = room.turnDeadline
    ? Math.ceil((room.turnDeadline - Date.now()) / 1000)
    : null;

  for (const conn of room.conns) {
    const game = liarsDiceForViewer(room.game, conn.userId);
    send(conn, { type: 'game', game, online, turnSecondsLeft });
  }
}

// the room for a game, loading it from MongoDB once if needed (null if no such game)
async function getRoom(gameId) {
  if (rooms[gameId]) return rooms[gameId];
  if (!loading[gameId]) {
    loading[gameId] = (async () => {
      try {
        const game = await findLiarsDiceGame(gameId);
        if (!game) return null;
        rooms[gameId] = { game, conns: new Set() };
        return rooms[gameId];
      } finally {
        delete loading[gameId];
      }
    })();
  }
  return await loading[gameId];
}


// put an authenticated socket into its game's room
async function join(conn, gameId) {
  const room = await getRoom(gameId);
  if (!room) return conn.ws.close(4004, 'Game not found');

  // while waiting, seats can change through REST joins, so refresh them
  if (room.game.status === 'waiting') {
    const fresh = await findLiarsDiceGame(gameId);
    if (fresh && room.game.status === 'waiting') room.game = fresh;
  }

  const seated = room.game.players.some((p) => String(p.userId) === conn.userId);
  if (!seated) return conn.ws.close(4003, 'Not in this game');

  conn.gameId = gameId;
  room.conns.add(conn);
  broadcast(room);
}


// the creator starts the game once everyone seated is online
async function onStart(conn, room) {
  const game = room.game;
  if (String(game.creator) !== conn.userId) {
    return send(conn, { type: 'error', code: 'NOT_CREATOR' });
  }
  if (game.status !== 'waiting') {
    return send(conn, { type: 'error', code: 'ALREADY_STARTED' });
  }
  if (game.players.length < MIN_PLAYERS) {
    return send(conn, { type: 'error', code: 'NOT_ENOUGH_PLAYERS' });
  }
  const online = onlineUsernames(room);
  if (!game.players.every((p) => online.includes(p.username))) {
    return send(conn, { type: 'error', code: 'PLAYERS_OFFLINE' });
  }

  room.game = startGame(game);
  await saveLiarsDiceGame(room.game);   // so REST joins now get 409
  broadcast(room);
}


// a player raises the bid
function onBid(conn, room, msg) {
  const bid = { quantity: msg.quantity, face: msg.face };   // only these two fields
  const result = applyBid(room.game, conn.username, bid);
  if (result.error) return send(conn, { type: 'error', code: result.error });
  room.game = result.game;
  broadcast(room);
}


// a player calls the current bid a lie
async function onChallenge(conn, room) {
  const result = applyChallenge(room.game, conn.username);
  if (result.error) return send(conn, { type: 'error', code: result.error });
  room.game = result.game;
  broadcast(room);
  await saveLiarsDiceGame(room.game);   // new round, new dice: keep them safe
}


// start or stop the countdown for an offline player's turn
function updateTurnTimer(room, online) {
  const game = room.game;
  const waitingOnOffline = game.status === 'active' && !online.includes(game.turn);

  if (!waitingOnOffline) {
    clearTimeout(room.timer);
    room.timer = null;
    room.turnDeadline = null;
    return;
  }
  if (room.timer) return;   // already counting down for this turn

  room.turnDeadline = Date.now() + TURN_TIMEOUT_MS;
  room.timer = setTimeout(() => onTurnTimeout(room), TURN_TIMEOUT_MS);
}

// 20 seconds passed: skip the turn if that player is still gone
function onTurnTimeout(room) {
  room.timer = null;
  const online = onlineUsernames(room);
  if (room.game.status === 'active' && !online.includes(room.game.turn)) {
    room.game = skipTurn(room.game);
  }
  broadcast(room);   // starts a new countdown if the next player is offline too
}