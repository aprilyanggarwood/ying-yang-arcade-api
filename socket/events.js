import { handleMessage, leave } from './liarsDice.socket.js';
import { watch, unwatch } from './heartbeat.js';

// Called once for each socket that connects. Who it is, and which
// game, arrive later in its first message (the ticket).
export function socketEvents() {
  const conn = { ws: null, username: null, userId: null, gameId: null };
  return {
    onOpen: function (evt, ws) {
      conn.ws = ws;
      watch(conn);
    },
    onMessage: function (evt) { handleMessage(conn, evt.data); },
    onClose: function () {
      unwatch(conn);
      leave(conn);
    },
    onError: function () { console.error('Socket error'); }
  };
}