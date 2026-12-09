// a client that never answers pings, to test that the server cuts it off
import WebSocket from 'ws';

const [ticket, gameId] = process.argv.slice(2);
const ws = new WebSocket('ws://localhost:3000/ws', { autoPong: false });

ws.on('open', () => ws.send(JSON.stringify({ type: 'auth', ticket, gameId })));
ws.on('message', (data) => console.log('online:', JSON.parse(data).online));
ws.on('close', (code) => console.log('closed by server, code', code));