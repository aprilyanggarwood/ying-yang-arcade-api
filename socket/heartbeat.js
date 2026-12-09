// pings every open socket; one that doesn't answer by the next round is dead
const HEARTBEAT_MS = 10_000;
const watched = new Set();   // every open conn, logged in or not

export function watch(conn) {
  const raw = conn.ws.raw;
  conn.alive = true;
  raw.on('pong', () => { conn.alive = true; });
  watched.add(conn);
}

export function unwatch(conn) {
  watched.delete(conn);
}

setInterval(() => {
  for (const conn of watched) {
    if ( !conn.alive ) {
      conn.ws.raw.terminate();   // cut it off; onClose runs, then leave()
      continue;
    }
    conn.alive = false;          // assume dead until the pong comes back
    conn.ws.raw.ping();
  }
}, HEARTBEAT_MS);