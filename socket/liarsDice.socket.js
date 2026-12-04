import { verify } from 'hono/jwt';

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

  // temporary: replaced by join() in the next step
  send(conn, { type: 'welcome', username: conn.username, gameId: conn.gameId });
}

// temporary: replaced when we build rooms
export function leave(conn) {
  console.log('socket closed:', conn.username ?? '(never logged in)');
}